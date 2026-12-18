//! The offline change feed behind `Query.syncRecords`: what changed in one scope (a unit,
//! or `instance#<id>` for the statewide shared contacts) since a cursor, so the app can
//! keep a read-only copy of a unit's records and fetch only what changed. See
//! `plans/offline-sync.md`, phase 2.
//!
//! **Snapshot.** Without a cursor, every live record of the requested types, a type at a
//! time and by ID within it, paged. Its feed position is when it started, so anything
//! that changes while it runs is fetched again by the next read. The last page has
//! `snapshot_complete`: the app then drops whatever of the scope it holds that the
//! snapshot didn't send.
//!
//! **Incremental.** The scope's change history (`audit_event`'s `scope-sk-index`) after
//! the cursor, keeping the requested types. Each record that changed is read as it is now
//! and sent once however often it changed: live, it's in the page; deleted or gone, it's in
//! `removed`. Every change to a synced type is recorded (the `NOT_RECORDED` test in
//! `crate::dynamodb::audit` makes sure), membership and members' details included.
//!
//! **Overlap.** A fresh incremental read starts [`OVERLAP_US`] before the cursor: the
//! index is eventually consistent and servers' clocks differ slightly, so an event can
//! appear late with an earlier sort key. Sending a record again is harmless. A read that
//! continues a page (`has_more`) carries on exactly where the last stopped, so a burst of
//! changes can't keep it re-reading the same window.
//!
//! **Cursor.** HMAC-signed so it can't be forged, and holding the epoch, environment,
//! scope and types. Anything that doesn't match is [`SyncError::CursorExpired`], and the
//! app takes a new snapshot. Raising [`EPOCH`] sends every app back for one, for example
//! after a stretch when changes went unrecorded (an older version serving writes).

use std::collections::{HashMap, HashSet};

use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use hmac::{Hmac, KeyInit, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;

use crate::db::{self, UserStore, sort_key};

/// The cursor format and feed generation. Raise it to make every app take a new snapshot.
pub const EPOCH: u32 = 2;
/// How far before its cursor a fresh incremental read starts; see the module docs.
pub const OVERLAP_US: u64 = 60_000_000;
/// Records in a page when the caller doesn't say.
pub const DEFAULT_LIMIT: usize = 500;
/// The most records a page may ask for.
pub const MAX_LIMIT: usize = 1000;
/// The most change events one incremental read goes through, so a long history of
/// changes to types the caller didn't ask for is read over several requests.
const MAX_EVENTS_READ: usize = 5000;
/// Change events read from the index at a time.
const EVENT_BATCH: usize = 500;

/// A kind of record the feed can send.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum SyncType {
    Member,
    SharedContact,
    Checklist,
    MapLayer,
    MapPin,
    Equipment,
    OnCallRole,
    Document,
    DocumentFolder,
    /// After `Equipment`, so a snapshot sends a vehicle before what's on it.
    StowedItem,
}

impl SyncType {
    pub const ALL: [SyncType; 10] = [
        SyncType::Member,
        SyncType::SharedContact,
        SyncType::Checklist,
        SyncType::MapLayer,
        SyncType::MapPin,
        SyncType::Equipment,
        SyncType::OnCallRole,
        SyncType::Document,
        SyncType::DocumentFolder,
        SyncType::StowedItem,
    ];

    /// Its `entity_type` in the change history.
    pub fn entity_type(self) -> &'static str {
        match self {
            SyncType::Member => "member",
            SyncType::SharedContact => "shared_contact",
            SyncType::Checklist => "checklist",
            SyncType::MapLayer => "map_layer",
            SyncType::MapPin => "map_pin",
            SyncType::Equipment => "equipment",
            SyncType::OnCallRole => "on_call_role",
            SyncType::Document => "document",
            SyncType::DocumentFolder => "document_folder",
            SyncType::StowedItem => "stowed_item",
        }
    }

    pub fn from_entity_type(s: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|t| t.entity_type() == s)
    }
}

/// Whose records: a unit's, or an instance's statewide ones.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Scope<'a> {
    Location(&'a str),
    Instance(&'a str),
}

impl<'a> Scope<'a> {
    /// A location ID, or `instance#<id>`, as `audit_event.scope` stores it.
    pub fn parse(s: &'a str) -> Option<Self> {
        match s.strip_prefix("instance#") {
            Some("") => None,
            Some(id) => Some(Scope::Instance(id)),
            None if s.is_empty() || s.contains('#') => None,
            None => Some(Scope::Location(s)),
        }
    }

    pub fn key(self) -> String {
        match self {
            Scope::Location(id) => id.to_string(),
            Scope::Instance(id) => format!("instance#{id}"),
        }
    }

    /// Whether the scope has records of that type. An instance has only shared contacts
    /// for now: instance-wide documents aren't built yet.
    pub fn has(self, t: SyncType) -> bool {
        match self {
            Scope::Location(_) => true,
            Scope::Instance(_) => t == SyncType::SharedContact,
        }
    }
}

/// One person in one unit: their membership and their own details.
#[derive(Clone, Debug, PartialEq)]
pub struct MemberRecord {
    pub location_id: String,
    pub person_id: String,
    pub name: String,
    pub mobile: Option<String>,
    pub role: db::LocationRole,
    /// When they joined, in Unix seconds.
    pub joined_at: u64,
}

/// A `member` record's ID: someone in two of the caller's units is two records.
pub fn member_record_id(location_id: &str, person_id: &str) -> String {
    format!("{location_id}#{person_id}")
}

/// A record as it is now.
#[derive(Clone, Debug)]
pub enum Record {
    Member(MemberRecord),
    SharedContact(db::SharedContact),
    Checklist(db::Checklist),
    MapLayer(db::MapLayer),
    MapPin(db::MapPin),
    Equipment(db::Equipment),
    OnCallRole(db::OnCallRole),
    Document(db::Document),
    DocumentFolder(db::DocumentFolder),
    StowedItem(db::StowedItem),
}

impl Record {
    pub fn sync_type(&self) -> SyncType {
        match self {
            Record::Member(_) => SyncType::Member,
            Record::SharedContact(_) => SyncType::SharedContact,
            Record::Checklist(_) => SyncType::Checklist,
            Record::MapLayer(_) => SyncType::MapLayer,
            Record::MapPin(_) => SyncType::MapPin,
            Record::Equipment(_) => SyncType::Equipment,
            Record::OnCallRole(_) => SyncType::OnCallRole,
            Record::Document(_) => SyncType::Document,
            Record::DocumentFolder(_) => SyncType::DocumentFolder,
            Record::StowedItem(_) => SyncType::StowedItem,
        }
    }

    /// Its ID in the feed: the row's, or for a member [`member_record_id`].
    pub fn id(&self) -> String {
        match self {
            Record::Member(m) => member_record_id(&m.location_id, &m.person_id),
            Record::SharedContact(r) => r.id.clone(),
            Record::Checklist(r) => r.id.clone(),
            Record::MapLayer(r) => r.id.clone(),
            Record::MapPin(r) => r.id.clone(),
            Record::Equipment(r) => r.id.clone(),
            Record::OnCallRole(r) => r.id.clone(),
            Record::Document(r) => r.id.clone(),
            Record::DocumentFolder(r) => r.id.clone(),
            Record::StowedItem(r) => r.id.clone(),
        }
    }
}

/// A record the app should drop: deleted, gone, or (for a member) left or deleted their
/// account.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Removed {
    pub sync_type: SyncType,
    pub id: String,
}

/// One page of the feed.
#[derive(Debug)]
pub struct Page {
    pub records: Vec<Record>,
    pub removed: Vec<Removed>,
    pub next_cursor: String,
    /// Ask again with `next_cursor` straight away.
    pub has_more: bool,
    /// The last page of a snapshot: the app drops the scope's records of these types
    /// that the snapshot didn't send.
    pub snapshot_complete: bool,
}

#[derive(Debug)]
pub enum SyncError {
    /// Take a new snapshot: the cursor is from another epoch, environment, scope or set of
    /// types, or isn't one this server signed.
    CursorExpired,
    Db(db::Error),
}

impl From<db::Error> for SyncError {
    fn from(e: db::Error) -> Self {
        SyncError::Db(e)
    }
}

/// What a page needs besides the store.
pub struct Request<'a> {
    pub scope: Scope<'a>,
    /// The types to send; normalised by [`normalise_types`].
    pub types: &'a [SyncType],
    pub cursor: Option<&'a str>,
    pub limit: usize,
    /// The key that signs cursors, and the environment (`DB_PREFIX`).
    pub key: &'a [u8],
    pub env: &'a str,
    pub now_us: u64,
}

/// Sorted, without repeats, and only those the scope has.
pub fn normalise_types(scope: Scope<'_>, types: &[SyncType]) -> Vec<SyncType> {
    let mut types: Vec<SyncType> = types.iter().copied().filter(|t| scope.has(*t)).collect();
    types.sort();
    types.dedup();
    types
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Cursor {
    /// [`EPOCH`].
    v: u32,
    /// The environment, so a cursor can't move between databases.
    e: String,
    /// The scope's key.
    s: String,
    /// The types, as entity types, in order.
    t: Vec<String>,
    /// The feed position: the sort key read up to (a snapshot's is when it started).
    k: String,
    /// A snapshot in progress: the type to carry on with, and the last ID sent of it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    snap: Option<(String, String)>,
    /// Continues a page: read from `k` exactly, without the overlap.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    c: bool,
}

/// One page for `req`.
pub async fn sync_page<D: db::Handler>(db: &D, req: Request<'_>) -> Result<Page, SyncError> {
    let types = req.types;
    let limit = req.limit.clamp(1, MAX_LIMIT);
    let fresh = |k: String, snap: Option<(String, String)>, c: bool| Cursor {
        v: EPOCH,
        e: req.env.to_string(),
        s: req.scope.key(),
        t: types.iter().map(|t| t.entity_type().to_string()).collect(),
        k,
        snap,
        c,
    };
    let cursor = match req.cursor.filter(|c| !c.is_empty()) {
        None => {
            // Start the feed from now: the overlap catches what a lagging index left out
            // of the snapshot.
            fresh(
                sort_key(req.now_us, ""),
                types
                    .first()
                    .map(|t| (t.entity_type().to_string(), String::new())),
                false,
            )
        }
        Some(raw) => {
            let c = decode_cursor(req.key, raw).ok_or(SyncError::CursorExpired)?;
            let expected = fresh(String::new(), None, false);
            if c.v != expected.v || c.e != expected.e || c.s != expected.s || c.t != expected.t {
                return Err(SyncError::CursorExpired);
            }
            c
        }
    };

    let page = match &cursor.snap {
        Some((t, after)) => {
            let t = SyncType::from_entity_type(t).ok_or(SyncError::CursorExpired)?;
            snapshot_page(db, req.scope, types, t, after, limit).await?
        }
        None if types.is_empty() => Step {
            records: Vec::new(),
            removed: Vec::new(),
            next: Next::Feed {
                k: cursor.k.clone(),
                more: false,
            },
        },
        None => feed_page(db, req.scope, types, &cursor.k, cursor.c, limit).await?,
    };

    let (next, has_more, snapshot_complete) = match page.next {
        Next::Snapshot { t, after } => (
            fresh(
                cursor.k.clone(),
                Some((t.entity_type().into(), after)),
                false,
            ),
            true,
            false,
        ),
        // A finished snapshot goes straight on to read what changed while it ran.
        Next::SnapshotDone => (fresh(cursor.k.clone(), None, false), true, true),
        Next::Feed { k, more } => (fresh(k, None, more), more, false),
    };
    Ok(Page {
        records: page.records,
        removed: page.removed,
        next_cursor: encode_cursor(req.key, &next),
        has_more,
        snapshot_complete,
    })
}

struct Step {
    records: Vec<Record>,
    removed: Vec<Removed>,
    next: Next,
}

enum Next {
    Snapshot {
        t: SyncType,
        after: String,
    },
    SnapshotDone,
    /// Read up to `k`; `more` when there's more to read straight away.
    Feed {
        k: String,
        more: bool,
    },
}

/// Up to `limit` live records, from type `t` after ID `after` onwards.
async fn snapshot_page<D: db::Handler>(
    db: &D,
    scope: Scope<'_>,
    types: &[SyncType],
    t: SyncType,
    after: &str,
    limit: usize,
) -> Result<Step, SyncError> {
    let mut records = Vec::new();
    // Only the type the cursor stopped in starts part-way through.
    let mut from = after.to_string();
    for &t in types.iter().filter(|x| **x >= t) {
        let start = std::mem::take(&mut from);
        let mut rows = list_live(db, scope, t).await?;
        rows.sort_by_key(Record::id);
        rows.retain(|r| r.id() > start);
        let mut rows = rows.into_iter().peekable();
        let mut last = start;
        while records.len() < limit {
            match rows.next() {
                Some(r) => {
                    last = r.id();
                    records.push(r);
                }
                None => break,
            }
        }
        if rows.peek().is_some() {
            return Ok(Step {
                records,
                removed: Vec::new(),
                next: Next::Snapshot { t, after: last },
            });
        }
    }
    Ok(Step {
        records,
        removed: Vec::new(),
        next: Next::SnapshotDone,
    })
}

/// What changed after `k` (less the overlap unless `exact`), read as it is now.
async fn feed_page<D: db::Handler>(
    db: &D,
    scope: Scope<'_>,
    types: &[SyncType],
    k: &str,
    exact: bool,
    limit: usize,
) -> Result<Step, SyncError> {
    let from = if exact {
        k.to_string()
    } else {
        sort_key(sort_key_us(k).saturating_sub(OVERLAP_US), "")
    };
    let wanted: HashSet<SyncType> = types.iter().copied().collect();
    let mut keys: Vec<(SyncType, String)> = Vec::new();
    let mut seen: HashSet<(SyncType, String)> = HashSet::new();
    let mut read = 0;
    let mut position = from.clone();
    let mut more = false;
    'pages: loop {
        let page = db.audit_feed(&scope.key(), &position, EVENT_BATCH).await?;
        for e in &page.events {
            let key = SyncType::from_entity_type(&e.entity_type)
                .filter(|t| wanted.contains(t))
                .map(|t| (t, e.entity_id.clone()));
            if let Some(key) = key
                && !seen.contains(&key)
            {
                if keys.len() == limit {
                    more = true;
                    break 'pages;
                }
                seen.insert(key.clone());
                keys.push(key);
            }
            position = e.sort_key();
            read += 1;
            if read >= MAX_EVENTS_READ {
                more = true;
                break 'pages;
            }
        }
        if page.next.is_none() {
            break;
        }
    }
    // A fresh read that found nothing newer keeps its place rather than step back into
    // the overlap.
    let k = if more {
        position
    } else {
        position.max(k.to_string())
    };

    let (records, removed) = current(db, scope, &keys).await?;
    Ok(Step {
        records,
        removed,
        next: Next::Feed { k, more },
    })
}

/// The Unix microseconds a sort key starts with.
fn sort_key_us(k: &str) -> u64 {
    k.split('#')
        .next()
        .and_then(|n| n.parse().ok())
        .unwrap_or(0)
}

/// Each key as it is now, in the order given: live records, and the rest removed.
async fn current<D: db::Handler>(
    db: &D,
    scope: Scope<'_>,
    keys: &[(SyncType, String)],
) -> Result<(Vec<Record>, Vec<Removed>), SyncError> {
    let mut by_type: HashMap<SyncType, Vec<&str>> = HashMap::new();
    for (t, id) in keys {
        by_type.entry(*t).or_default().push(id);
    }
    let mut live: HashMap<(SyncType, String), Record> = HashMap::new();
    for (t, ids) in by_type {
        for record in get_live(db, scope, t, &ids).await? {
            // A member's event names the person; its record ID adds the unit.
            let id = match &record {
                Record::Member(m) => m.person_id.clone(),
                r => r.id(),
            };
            live.insert((t, id), record);
        }
    }
    let mut records = Vec::new();
    let mut removed = Vec::new();
    for (t, id) in keys {
        match live.remove(&(*t, id.clone())) {
            Some(r) => records.push(r),
            None => removed.push(Removed {
                sync_type: *t,
                id: match (t, scope) {
                    (SyncType::Member, Scope::Location(loc)) => member_record_id(loc, id),
                    _ => id.clone(),
                },
            }),
        }
    }
    Ok((records, removed))
}

/// Every live record of type `t` in the scope.
async fn list_live<D: db::Handler>(
    db: &D,
    scope: Scope<'_>,
    t: SyncType,
) -> Result<Vec<Record>, SyncError> {
    let loc = match scope {
        Scope::Location(id) => id,
        Scope::Instance(instance) => {
            return Ok(match t {
                SyncType::SharedContact => db
                    .list_shared_contacts(db::SharedContactScope::Instance(instance))
                    .await?
                    .into_iter()
                    .filter(|c| c.deleted.is_none())
                    .map(Record::SharedContact)
                    .collect(),
                _ => Vec::new(),
            });
        }
    };
    let doc_scope = db::DocumentScope::Location(loc);
    Ok(match t {
        SyncType::Member => {
            let members = db.list_location_members(loc).await?;
            members_now(db, members).await?
        }
        SyncType::SharedContact => live(
            db.list_shared_contacts(db::SharedContactScope::Location(loc))
                .await?,
            |r| r.deleted,
            Record::SharedContact,
        ),
        SyncType::Checklist => live(
            db.list_checklists(loc).await?,
            |r| r.deleted,
            Record::Checklist,
        ),
        SyncType::MapLayer => live(
            db.list_map_layers(loc).await?,
            |r| r.deleted,
            Record::MapLayer,
        ),
        SyncType::MapPin => live(db.list_map_pins(loc).await?, |r| r.deleted, Record::MapPin),
        SyncType::Equipment => live(
            db.list_equipment(loc).await?,
            |r| r.deleted,
            Record::Equipment,
        ),
        SyncType::OnCallRole => live(
            db.list_on_call_roles(loc).await?,
            |r| r.deleted,
            Record::OnCallRole,
        ),
        SyncType::Document => live(
            db.list_documents(doc_scope, false).await?,
            |r| r.deleted,
            Record::Document,
        ),
        SyncType::DocumentFolder => live(
            db.list_document_folders(doc_scope).await?,
            |r| r.deleted,
            Record::DocumentFolder,
        ),
        SyncType::StowedItem => live(
            db.list_stowed_items(loc).await?,
            |r| r.deleted,
            Record::StowedItem,
        ),
    })
}

/// The live records of type `t` among `ids`, if they're in the scope. A member's IDs are
/// person IDs.
async fn get_live<D: db::Handler>(
    db: &D,
    scope: Scope<'_>,
    t: SyncType,
    ids: &[&str],
) -> Result<Vec<Record>, SyncError> {
    let in_location = |location_id: &str| scope == Scope::Location(location_id);
    let key = scope.key();
    Ok(match t {
        SyncType::Member => {
            let Scope::Location(loc) = scope else {
                return Ok(Vec::new());
            };
            let wanted: HashSet<&str> = ids.iter().copied().collect();
            let mut members = db.list_location_members(loc).await?;
            members.retain(|m| wanted.contains(m.person_id.as_str()));
            members_now(db, members).await?
        }
        SyncType::SharedContact => live(
            found(db.get_shared_contacts(ids).await?, |r| {
                db::SharedContactScope::of(r.location_id.as_deref(), &r.instance_id)
                    == match scope {
                        Scope::Location(id) => db::SharedContactScope::Location(id),
                        Scope::Instance(id) => db::SharedContactScope::Instance(id),
                    }
            }),
            |r| r.deleted,
            Record::SharedContact,
        ),
        SyncType::Checklist => live(
            found(db.get_checklists(ids).await?, |r| {
                in_location(&r.location_id)
            }),
            |r| r.deleted,
            Record::Checklist,
        ),
        SyncType::MapLayer => live(
            found(db.get_map_layers(ids).await?, |r| {
                in_location(&r.location_id)
            }),
            |r| r.deleted,
            Record::MapLayer,
        ),
        SyncType::MapPin => live(
            found(db.get_map_pins(ids).await?, |r| in_location(&r.location_id)),
            |r| r.deleted,
            Record::MapPin,
        ),
        SyncType::Equipment => live(
            found(db.get_equipment(ids).await?, |r| {
                in_location(&r.location_id)
            }),
            |r| r.deleted,
            Record::Equipment,
        ),
        SyncType::OnCallRole => live(
            found(db.get_on_call_roles(ids).await?, |r| {
                in_location(&r.location_id)
            }),
            |r| r.deleted,
            Record::OnCallRole,
        ),
        SyncType::Document => live(
            found(db.get_documents(ids).await?, |r| r.scope == key),
            |r| r.deleted,
            Record::Document,
        ),
        SyncType::DocumentFolder => live(
            found(db.get_document_folders(ids).await?, |r| r.scope == key),
            |r| r.deleted,
            Record::DocumentFolder,
        ),
        SyncType::StowedItem => live(
            found(db.get_stowed_items(ids).await?, |r| {
                in_location(&r.location_id)
            }),
            |r| r.deleted,
            Record::StowedItem,
        ),
    })
}

fn found<T>(rows: Vec<Option<T>>, keep: impl Fn(&T) -> bool) -> Vec<T> {
    rows.into_iter().flatten().filter(|r| keep(r)).collect()
}

fn live<T>(
    rows: Vec<T>,
    deleted: impl Fn(&T) -> Option<u64>,
    wrap: fn(T) -> Record,
) -> Vec<Record> {
    rows.into_iter()
        .filter(|r| deleted(r).is_none())
        .map(wrap)
        .collect()
}

/// The members whose person still exists, with their details.
async fn members_now<D: UserStore>(
    db: &D,
    members: Vec<db::LocationMember>,
) -> Result<Vec<Record>, SyncError> {
    let ids: Vec<&str> = members.iter().map(|m| m.person_id.as_str()).collect();
    let people = db.get_persons(&ids).await?;
    Ok(members
        .iter()
        .zip(people)
        .filter_map(|(m, p)| {
            let p = p.filter(|p| p.deleted.is_none())?;
            Some(Record::Member(MemberRecord {
                location_id: m.location_id.clone(),
                person_id: m.person_id.clone(),
                name: p.name,
                mobile: p.mobile,
                role: m.role,
                joined_at: m.created_at,
            }))
        })
        .collect())
}

fn encode_cursor(key: &[u8], cursor: &Cursor) -> String {
    let payload = serde_json::to_vec(cursor).expect("Cursor always serializes");
    let payload_b64 = BASE64_URL_SAFE_NO_PAD.encode(payload);
    let sig_b64 = BASE64_URL_SAFE_NO_PAD.encode(hmac_sha256(key, payload_b64.as_bytes()));
    format!("{payload_b64}.{sig_b64}")
}

/// `None` for anything malformed or not signed with `key`.
fn decode_cursor(key: &[u8], raw: &str) -> Option<Cursor> {
    let (payload_b64, sig_b64) = raw.split_once('.')?;
    let given = BASE64_URL_SAFE_NO_PAD.decode(sig_b64).ok()?;
    let expected = hmac_sha256(key, payload_b64.as_bytes());
    if !crate::oauth::constant_time_eq(&expected, &given) {
        return None;
    }
    serde_json::from_slice(&BASE64_URL_SAFE_NO_PAD.decode(payload_b64).ok()?).ok()
}

fn hmac_sha256(key: &[u8], msg: &[u8]) -> [u8; 32] {
    let mut mac = Hmac::<Sha256>::new_from_slice(key).expect("HMAC accepts a key of any length");
    mac.update(msg);
    mac.finalize().into_bytes().into()
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &[u8] = b"test-key";

    fn cursor() -> Cursor {
        Cursor {
            v: EPOCH,
            e: "test-".into(),
            s: "L".into(),
            t: vec!["member".into(), "map_pin".into()],
            k: sort_key(5, "x"),
            snap: None,
            c: false,
        }
    }

    #[test]
    fn scopes_parse_and_print() {
        assert_eq!(Scope::parse("L1"), Some(Scope::Location("L1")));
        assert_eq!(Scope::parse("instance#I"), Some(Scope::Instance("I")));
        assert_eq!(Scope::parse("instance#"), None);
        assert_eq!(Scope::parse(""), None);
        assert_eq!(Scope::parse("a#b"), None);
        assert_eq!(Scope::Instance("I").key(), "instance#I");
    }

    #[test]
    fn an_instance_has_only_shared_contacts() {
        let types = normalise_types(
            Scope::Instance("I"),
            &[SyncType::MapPin, SyncType::SharedContact, SyncType::Member],
        );
        assert_eq!(types, [SyncType::SharedContact]);
        let types = normalise_types(
            Scope::Location("L"),
            &[SyncType::MapPin, SyncType::Member, SyncType::MapPin],
        );
        assert_eq!(types, [SyncType::Member, SyncType::MapPin]);
    }

    #[test]
    fn every_type_names_its_entity_type() {
        for t in SyncType::ALL {
            assert_eq!(SyncType::from_entity_type(t.entity_type()), Some(t));
        }
        assert_eq!(SyncType::from_entity_type("task"), None);
    }

    #[test]
    fn cursors_round_trip_and_refuse_tampering() {
        let raw = encode_cursor(KEY, &cursor());
        assert_eq!(decode_cursor(KEY, &raw), Some(cursor()));
        assert_eq!(decode_cursor(b"other-key", &raw), None);

        let (_, sig) = raw.split_once('.').unwrap();
        let mut forged = cursor();
        forged.s = "L2".into();
        let payload = BASE64_URL_SAFE_NO_PAD.encode(serde_json::to_vec(&forged).unwrap());
        assert_eq!(decode_cursor(KEY, &format!("{payload}.{sig}")), None);
        assert_eq!(decode_cursor(KEY, "garbage"), None);
    }

    #[test]
    fn a_sort_key_starts_with_its_time() {
        assert_eq!(sort_key_us(&sort_key(1_234, "abc")), 1_234);
        assert_eq!(sort_key_us(&sort_key(7, "")), 7);
        assert_eq!(sort_key_us("nonsense"), 0);
    }
}
