//! `GET /api/v1/sync`: Tally's offline sync, the contacts the app keeps on the device.
//! Same shape as SESLogin's feed so the app's sync loop is unchanged. This backend
//! receives no data from NSW SES, so it has no member or unit directory: `units` is left
//! out, and `contacts` holds only the people who share a unit with the caller, by name
//! and that unit, so the app's member search (assigning a task, filling an on-call role,
//! reserving equipment) can find them, with the mobile number they chose to share with
//! their units, if any. No email is sent.
//!
//! The cursor holds a hash of each list as last delivered, HMAC-signed so a client can't
//! forge one. `sharedContacts` is the whole list, by name, whenever it differs. `contacts`
//! is sent whole on a full sync only: when it has changed since the cursor's, the reply is
//! `410 cursor_expired`, which makes the app sync in full and drop anyone not received
//! (someone who left the unit or was deleted). Otherwise `410` means the cursor is unusable.
//!
//! No reply is a 403 or 404, which CloudFront would replace with the web app's
//! index.html.

use std::collections::{HashMap, HashSet};
use std::io::Write;

use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use hmac::{Hmac, KeyInit, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use tracing::{error, info};

use crate::app::{App, HasDb};
use crate::auth::{self, AuthError, AuthInfo};
use crate::db::{self, LocationStore, SharedContactStore, UserStore};
use crate::graphql::tally::split_name;

pub const SYNC_PATH: &str = "/api/v1/sync";

/// 2 added `m`. A version 1 cursor gets a 410, so every app syncs in full once and
/// receives its unit members.
const CURSOR_VERSION: u32 = 2;
/// A response with a byte body (it may be gzip-compressed).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reply {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

/// A contact added by hand: a location's (`locationId`) or statewide (no `locationId`).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SharedContact<'a> {
    id: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    location_id: Option<&'a str>,
    name: &'a str,
    #[serde(skip_serializing_if = "str::is_empty")]
    description: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    phone: Option<&'a str>,
    phone_can_sms: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    email: Option<&'a str>,
    updated_at: u64,
}

/// Someone who shares a unit with the caller. `locationId`/`unit` is the first such unit
/// by name; the app shows its name and indexes the person under it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
struct MemberContact {
    id: String,
    first_name: String,
    last_name: String,
    location_id: String,
    unit: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    mobile: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct Cursor {
    /// Format version.
    v: u32,
    /// The environment, so a cursor can't move between databases.
    e: String,
    /// Hash of the shared contact list last delivered.
    s: String,
    /// Hash of the member contact list last delivered.
    m: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncResponse<'a> {
    /// The caller's unit members on a full sync, else empty; see the module docs.
    contacts: &'a [MemberContact],
    #[serde(skip_serializing_if = "Option::is_none")]
    shared_contacts: Option<&'a [SharedContact<'a>]>,
    next_cursor: String,
    has_more: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    total: Option<usize>,
}

/// The sync endpoint. Framework-agnostic: both `server.rs` and the Lambda handler wrap it.
pub async fn sync<A: App + HasDb>(
    app: &A,
    host: Option<&str>,
    authorization: Option<&str>,
    accept_encoding: Option<&str>,
    query: &str,
) -> Reply {
    let Some(token) = authorization.and_then(|h| h.strip_prefix("Bearer ")) else {
        return unauthorized();
    };
    let memberships = match auth::verify_token(app, token, host).await {
        Ok(AuthInfo::Member { memberships, .. }) => memberships,
        Err(e @ AuthError::Permanent(_)) => {
            info!("sync: auth rejected: {e}");
            return unauthorized();
        }
        Err(AuthError::Transient(msg)) => {
            error!("sync: transient auth error: {msg}");
            return error_reply(503, "unavailable");
        }
    };

    let params = parse_query(query);
    let key = app.server_secret().sync_cursor_key();
    let env = db_prefix();
    let delivered = match params.get("cursor").filter(|c| !c.is_empty()) {
        None => None,
        Some(raw) => match decode_cursor(&key, raw) {
            Some(c) if c.v == CURSOR_VERSION && c.e == env => Some(c),
            _ => return error_reply(410, "cursor_expired"),
        },
    };
    let full_sync = delivered.is_none();

    let members = match load_member_contacts(app, &memberships).await {
        Ok(members) => members,
        Err(e) => return db_failure("list unit members", e),
    };
    let members_version = list_version(&members);
    // Incremental syncs can't remove a contact without a tombstone, so a changed member
    // list sends the app back for a full sync instead.
    if delivered.as_ref().is_some_and(|c| c.m != members_version) {
        return error_reply(410, "cursor_expired");
    }

    let locations: HashSet<&str> = memberships.iter().map(|m| m.location_id.as_str()).collect();
    let instances: HashSet<&str> = memberships.iter().map(|m| m.instance_id.as_str()).collect();
    let mut rows = match app.db().list_all_shared_contacts().await {
        Ok(rows) => rows,
        Err(e) => return db_failure("list shared contacts", e),
    };
    rows.retain(|c| match &c.location_id {
        Some(id) => locations.contains(id.as_str()),
        None => instances.contains(c.instance_id.as_str()),
    });
    rows.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.id.cmp(&b.id)));
    let shared: Vec<SharedContact> = rows.iter().map(shared_contact).collect();
    let version = list_version(&shared);

    let next_cursor = encode_cursor(
        &key,
        &Cursor {
            v: CURSOR_VERSION,
            e: env,
            s: version.clone(),
            m: members_version,
        },
    );
    let response = SyncResponse {
        contacts: if full_sync { &members[..] } else { &[] },
        shared_contacts: (delivered.as_ref().map(|c| c.s.as_str()) != Some(version.as_str()))
            .then_some(&shared[..]),
        next_cursor,
        has_more: false,
        total: full_sync.then_some(members.len()),
    };
    match serde_json::to_vec(&response) {
        Ok(body) => json_reply(200, body, accept_encoding),
        Err(e) => {
            error!("sync: serializing the response failed: {e}");
            error_reply(503, "unavailable")
        }
    }
}

/// Everyone in the caller's enabled units, the caller included; see [`member_contacts`].
async fn load_member_contacts<A: App + HasDb>(
    app: &A,
    memberships: &[auth::Membership],
) -> db::Result<Vec<MemberContact>> {
    let mut location_ids: Vec<&str> = memberships.iter().map(|m| m.location_id.as_str()).collect();
    location_ids.sort_unstable();
    location_ids.dedup();
    let locations = app.db().get_locations(&location_ids).await?;

    let mut units = Vec::new();
    for location in locations.into_iter().flatten().filter(|l| l.enabled) {
        let members = app.db().list_location_members(&location.id).await?;
        units.push((location, members.into_iter().map(|m| m.person_id).collect()));
    }

    let mut person_ids: Vec<&str> = units
        .iter()
        .flat_map(|(_, ids): &(db::Location, Vec<String>)| ids.iter().map(String::as_str))
        .collect();
    person_ids.sort_unstable();
    person_ids.dedup();
    let people: HashMap<String, db::Person> = app
        .db()
        .get_persons(&person_ids)
        .await?
        .into_iter()
        .flatten()
        .map(|p| (p.id.clone(), p))
        .collect();
    Ok(member_contacts(&units, &people))
}

/// One contact per live person in `units` (each unit with its members' person IDs), at
/// the first of their units by name. By ID, so the list hashes the same until it changes.
fn member_contacts(
    units: &[(db::Location, Vec<String>)],
    people: &HashMap<String, db::Person>,
) -> Vec<MemberContact> {
    let mut by_name: Vec<&(db::Location, Vec<String>)> = units.iter().collect();
    by_name.sort_by(|(a, _), (b, _)| a.name.cmp(&b.name).then_with(|| a.id.cmp(&b.id)));

    let mut contacts: HashMap<&str, MemberContact> = HashMap::new();
    for (location, person_ids) in by_name {
        for id in person_ids {
            let Some(person) = people.get(id).filter(|p| p.deleted.is_none()) else {
                continue;
            };
            contacts.entry(id.as_str()).or_insert_with(|| {
                let (first, last) = split_name(&person.name);
                MemberContact {
                    id: person.id.clone(),
                    first_name: first.to_string(),
                    last_name: last.to_string(),
                    location_id: location.id.clone(),
                    unit: location.name.clone(),
                    mobile: person.mobile.clone(),
                }
            });
        }
    }
    let mut contacts: Vec<MemberContact> = contacts.into_values().collect();
    contacts.sort_by(|a, b| a.id.cmp(&b.id));
    contacts
}

fn shared_contact(c: &db::SharedContact) -> SharedContact<'_> {
    SharedContact {
        id: &c.id,
        location_id: c.location_id.as_deref(),
        name: &c.name,
        description: &c.description,
        phone: c.phone.as_deref(),
        phone_can_sms: c.phone_can_sms,
        email: c.email.as_deref(),
        updated_at: c.updated_at,
    }
}

/// A short hash of a list as it is serialized: equal exactly when the list is.
fn list_version<T: Serialize>(items: &[T]) -> String {
    use sha2::Digest;
    let json = serde_json::to_vec(items).expect("sync lists are plain serde structs");
    BASE64_URL_SAFE_NO_PAD.encode(&Sha256::digest(&json)[..12])
}

fn db_prefix() -> String {
    std::env::var("DB_PREFIX").unwrap_or_default()
}

fn parse_query(query: &str) -> HashMap<String, String> {
    url::form_urlencoded::parse(query.as_bytes())
        .into_owned()
        .collect()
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

fn db_failure(what: &str, e: db::Error) -> Reply {
    error!("sync: {what}: {e}");
    error_reply(500, "server_error")
}

fn unauthorized() -> Reply {
    let mut reply = error_reply(401, "unauthorized");
    reply
        .headers
        .push(("WWW-Authenticate".to_string(), "Bearer".to_string()));
    reply
}

fn error_reply(status: u16, error: &str) -> Reply {
    json_reply(
        status,
        serde_json::to_vec(&serde_json::json!({ "error": error }))
            .expect("error body always serializes"),
        None,
    )
}

/// gzip the body when the client accepts it. A full sync of ~12k members, with their
/// phones, tags and units, is several MB of JSON, which compresses roughly tenfold.
fn json_reply(status: u16, body: Vec<u8>, accept_encoding: Option<&str>) -> Reply {
    let mut headers = vec![
        ("Content-Type".to_string(), "application/json".to_string()),
        ("Cache-Control".to_string(), "no-store".to_string()),
    ];
    let accepts_gzip = accept_encoding.is_some_and(|h| {
        h.split(',')
            .any(|enc| enc.split(';').next().unwrap_or("").trim() == "gzip")
    });
    let body = if accepts_gzip {
        let mut encoder = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
        match encoder.write_all(&body).and_then(|_| encoder.finish()) {
            Ok(gz) => {
                headers.push(("Content-Encoding".to_string(), "gzip".to_string()));
                gz
            }
            // Writing to a Vec can't fail; if it somehow did, send it uncompressed.
            Err(_) => body,
        }
    } else {
        body
    };
    headers.push(("Vary".to_string(), "Accept-Encoding".to_string()));
    Reply {
        status,
        headers,
        body,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn location(id: &str, name: &str) -> db::Location {
        db::Location {
            id: id.to_string(),
            instance_id: "nsw".to_string(),
            name: name.to_string(),
            enabled: true,
            sop_notes: Default::default(),
            created_by_person_id: None,
            created_at: 0,
            updated_at: 0,
        }
    }

    fn person(id: &str, name: &str) -> db::Person {
        db::Person {
            id: id.to_string(),
            user_id: format!("user-{id}"),
            instance_id: "nsw".to_string(),
            name: name.to_string(),
            mobile: None,
            created_at: 0,
            updated_at: 0,
            deleted: None,
        }
    }

    fn people(list: Vec<db::Person>) -> HashMap<String, db::Person> {
        list.into_iter().map(|p| (p.id.clone(), p)).collect()
    }

    fn ids(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn members_of_every_unit_once_at_their_first_unit_by_name() {
        let units = vec![
            (location("l-w", "Wollongong"), ids(&["p1", "p2"])),
            (location("l-k", "Kiama"), ids(&["p2", "p3"])),
        ];
        let mut sam = person("p2", "Sam  van Dyke");
        sam.mobile = Some("0400 000 000".into());
        let people = people(vec![person("p1", "Alex Smith"), sam, person("p3", "Jo")]);
        let contacts = member_contacts(&units, &people);
        assert_eq!(
            contacts,
            vec![
                MemberContact {
                    id: "p1".into(),
                    first_name: "Alex".into(),
                    last_name: "Smith".into(),
                    location_id: "l-w".into(),
                    unit: "Wollongong".into(),
                    mobile: None,
                },
                MemberContact {
                    id: "p2".into(),
                    first_name: "Sam".into(),
                    last_name: "van Dyke".into(),
                    location_id: "l-k".into(),
                    unit: "Kiama".into(),
                    mobile: Some("0400 000 000".into()),
                },
                MemberContact {
                    id: "p3".into(),
                    first_name: "Jo".into(),
                    last_name: "".into(),
                    location_id: "l-k".into(),
                    unit: "Kiama".into(),
                    mobile: None,
                },
            ]
        );
    }

    #[test]
    fn deleted_and_missing_people_are_left_out() {
        let units = vec![(location("l-k", "Kiama"), ids(&["p1", "gone", "deleted"]))];
        let mut deleted = person("deleted", "Del Eted");
        deleted.deleted = Some(1);
        let people = people(vec![person("p1", "Alex Smith"), deleted]);
        let contacts = member_contacts(&units, &people);
        assert_eq!(
            contacts.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(),
            ["p1"]
        );
    }

    #[test]
    fn member_list_hash_ignores_unit_and_member_order() {
        let people = people(vec![person("p1", "Alex Smith"), person("p2", "Sam Lee")]);
        let a = member_contacts(
            &[
                (location("l-k", "Kiama"), ids(&["p1"])),
                (location("l-w", "Wollongong"), ids(&["p2", "p1"])),
            ],
            &people,
        );
        let b = member_contacts(
            &[
                (location("l-w", "Wollongong"), ids(&["p1", "p2"])),
                (location("l-k", "Kiama"), ids(&["p1"])),
            ],
            &people,
        );
        assert_eq!(list_version(&a), list_version(&b));

        let renamed = member_contacts(&[(location("l-k", "Kiama"), ids(&["p1"]))], &people);
        assert_ne!(list_version(&a), list_version(&renamed));
    }

    #[test]
    fn a_new_mobile_number_changes_the_member_list() {
        let units = [(location("l-k", "Kiama"), ids(&["p1"]))];
        let before = member_contacts(&units, &people(vec![person("p1", "Alex Smith")]));
        let mut alex = person("p1", "Alex Smith");
        alex.mobile = Some("0400 000 000".into());
        let after = member_contacts(&units, &people(vec![alex]));
        assert_ne!(list_version(&before), list_version(&after));
    }

    #[test]
    fn contacts_serialize_as_the_app_expects_with_only_a_shared_mobile() {
        let mut contact = MemberContact {
            id: "p1".into(),
            first_name: "Alex".into(),
            last_name: "Smith".into(),
            location_id: "l-k".into(),
            unit: "Kiama".into(),
            mobile: None,
        };
        assert_eq!(
            serde_json::to_value(&contact).unwrap(),
            serde_json::json!({
                "id": "p1",
                "firstName": "Alex",
                "lastName": "Smith",
                "locationId": "l-k",
                "unit": "Kiama",
            })
        );
        contact.mobile = Some("0400 000 000".into());
        assert_eq!(
            serde_json::to_value(&contact).unwrap()["mobile"],
            "0400 000 000"
        );
    }

    #[test]
    fn cursors_round_trip_and_version_1_cursors_are_unusable() {
        let key = b"test-key";
        let cursor = Cursor {
            v: CURSOR_VERSION,
            e: "prod".into(),
            s: "shared".into(),
            m: "members".into(),
        };
        let raw = encode_cursor(key, &cursor);
        let back = decode_cursor(key, &raw).unwrap();
        assert_eq!(
            (back.v, back.s.as_str(), back.m.as_str()),
            (2, "shared", "members")
        );
        assert!(decode_cursor(b"other-key", &raw).is_none());

        // What a version 1 server issued: no `m`, so it doesn't decode, and the app gets 410.
        let payload = BASE64_URL_SAFE_NO_PAD.encode(br#"{"v":1,"e":"prod","s":"shared"}"#);
        let sig = BASE64_URL_SAFE_NO_PAD.encode(hmac_sha256(key, payload.as_bytes()));
        assert!(decode_cursor(key, &format!("{payload}.{sig}")).is_none());
    }
}
