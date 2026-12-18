//! `Query.syncRecords`: the offline change feed, for the app's read-only copy of a unit's
//! records. The feed itself is `crate::record_sync`; this wraps its records in the
//! types the rest of the API already returns, so a synced pin is the `MapPin` a client
//! already reads.

use anyhow::Result;
use async_graphql::{Context, Enum, ID, Object, SimpleObject};
use std::sync::Arc;

use super::auth::require_member_location;
use super::checklists::Checklist;
use super::documents::{Document, DocumentFolder};
use super::equipment::Equipment;
use super::error::{ApiError, ErrorCode};
use super::map::{MapLayer, MapPin};
use super::membership::LocationRoleInput;
use super::on_call::OnCallRole;
use super::shared_contacts::SharedContact;
use super::stowage::StowedItem;
use super::tally::split_name;
use crate::app::{App, HasDb};
use crate::auth::AuthInfo;
use crate::record_sync::{self, Record, Scope};

/// A kind of record `syncRecords` can send.
#[derive(Enum, Copy, Clone, Eq, PartialEq, Debug)]
pub enum SyncType {
    /// A person in the unit: `SyncMember`.
    Member,
    SharedContact,
    Checklist,
    MapLayer,
    MapPin,
    Equipment,
    OnCallRole,
    Document,
    DocumentFolder,
    StowedItem,
}

impl From<SyncType> for record_sync::SyncType {
    fn from(t: SyncType) -> Self {
        match t {
            SyncType::Member => Self::Member,
            SyncType::SharedContact => Self::SharedContact,
            SyncType::Checklist => Self::Checklist,
            SyncType::MapLayer => Self::MapLayer,
            SyncType::MapPin => Self::MapPin,
            SyncType::Equipment => Self::Equipment,
            SyncType::OnCallRole => Self::OnCallRole,
            SyncType::Document => Self::Document,
            SyncType::DocumentFolder => Self::DocumentFolder,
            SyncType::StowedItem => Self::StowedItem,
        }
    }
}

impl From<record_sync::SyncType> for SyncType {
    fn from(t: record_sync::SyncType) -> Self {
        use record_sync::SyncType as T;
        match t {
            T::Member => Self::Member,
            T::SharedContact => Self::SharedContact,
            T::Checklist => Self::Checklist,
            T::MapLayer => Self::MapLayer,
            T::MapPin => Self::MapPin,
            T::Equipment => Self::Equipment,
            T::OnCallRole => Self::OnCallRole,
            T::Document => Self::Document,
            T::DocumentFolder => Self::DocumentFolder,
            T::StowedItem => Self::StowedItem,
        }
    }
}

/// One person in one unit, as the offline copy holds them.
#[derive(SimpleObject)]
pub struct SyncMember {
    /// `<locationId>#<personId>`: someone in two of your units is two records.
    id: ID,
    person_id: ID,
    location_id: ID,
    name: String,
    first_name: String,
    last_name: String,
    /// The mobile number they share with their units; null when they haven't.
    mobile: Option<String>,
    role: LocationRoleInput,
    /// When they joined the unit, in Unix seconds.
    joined_at: i64,
}

impl From<record_sync::MemberRecord> for SyncMember {
    fn from(m: record_sync::MemberRecord) -> Self {
        let (first, last) = split_name(&m.name);
        Self {
            id: ID(record_sync::member_record_id(&m.location_id, &m.person_id)),
            first_name: first.to_string(),
            last_name: last.to_string(),
            person_id: ID(m.person_id),
            location_id: ID(m.location_id),
            name: m.name,
            mobile: m.mobile,
            role: m.role.into(),
            joined_at: m.joined_at as i64,
        }
    }
}

/// A record to drop from the offline copy.
#[derive(SimpleObject)]
pub struct RemovedRecord {
    #[graphql(name = "type")]
    sync_type: SyncType,
    id: ID,
}

/// One page of `syncRecords`. Records are as they are now, each at most once.
pub struct RecordSyncPage<A: App + HasDb + 'static> {
    members: Vec<SyncMember>,
    shared_contacts: Vec<SharedContact<A>>,
    checklists: Vec<Checklist<A>>,
    map_layers: Vec<MapLayer<A>>,
    map_pins: Vec<MapPin<A>>,
    equipment: Vec<Equipment<A>>,
    on_call_roles: Vec<OnCallRole<A>>,
    documents: Vec<Document<A>>,
    document_folders: Vec<DocumentFolder<A>>,
    stowed_items: Vec<StowedItem<A>>,
    removed: Vec<RemovedRecord>,
    next_cursor: String,
    has_more: bool,
    snapshot_complete: bool,
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> RecordSyncPage<A> {
    async fn members(&self) -> &[SyncMember] {
        &self.members
    }
    async fn shared_contacts(&self) -> &[SharedContact<A>] {
        &self.shared_contacts
    }
    async fn checklists(&self) -> &[Checklist<A>] {
        &self.checklists
    }
    async fn map_layers(&self) -> &[MapLayer<A>] {
        &self.map_layers
    }
    async fn map_pins(&self) -> &[MapPin<A>] {
        &self.map_pins
    }
    async fn equipment(&self) -> &[Equipment<A>] {
        &self.equipment
    }
    async fn on_call_roles(&self) -> &[OnCallRole<A>] {
        &self.on_call_roles
    }
    /// Notes with their text, and PDFs without their file: `Query.documentDownload`
    /// gives a link to it.
    async fn documents(&self) -> &[Document<A>] {
        &self.documents
    }
    async fn document_folders(&self) -> &[DocumentFolder<A>] {
        &self.document_folders
    }
    /// What's stowed on the unit's vehicles. One whose vehicle has been deleted is still
    /// sent.
    async fn stowed_items(&self) -> &[StowedItem<A>] {
        &self.stowed_items
    }
    /// Records deleted, gone, or (members) no longer in the unit.
    async fn removed(&self) -> &[RemovedRecord] {
        &self.removed
    }
    /// Pass back as `cursor` next time, or straight away when `hasMore`.
    async fn next_cursor(&self) -> &str {
        &self.next_cursor
    }
    /// Ask again with `nextCursor` now: there's more to read.
    async fn has_more(&self) -> bool {
        self.has_more
    }
    /// The last page of a snapshot (a read without a cursor): drop this scope's records of
    /// the requested types that the snapshot didn't send.
    async fn snapshot_complete(&self) -> bool {
        self.snapshot_complete
    }
}

/// Body of `Query.syncRecords`.
pub(super) async fn sync_records<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    scope: &str,
    types: Vec<SyncType>,
    cursor: Option<String>,
    limit: Option<i32>,
) -> Result<RecordSyncPage<A>> {
    let scope =
        Scope::parse(scope).ok_or_else(|| ApiError::bad_request("Not a unit or instance scope"))?;
    match scope {
        Scope::Location(id) => require_member_location(ctx, id, "Only available in Tally")?,
        Scope::Instance(id) => match ctx.data_opt::<AuthInfo>() {
            Some(auth) if auth.person_in_instance(id).is_some() => {}
            _ => return Err(ApiError::forbidden("Not authorized for this instance").into()),
        },
    }
    let requested: Vec<record_sync::SyncType> = types.into_iter().map(Into::into).collect();
    let types = record_sync::normalise_types(scope, &requested);
    let app = ctx.data_unchecked::<Arc<A>>();
    let key = app.server_secret().record_sync_cursor_key();
    let env = std::env::var("DB_PREFIX").unwrap_or_default();
    let limit = limit.map_or(record_sync::DEFAULT_LIMIT, |l| l.max(1) as usize);
    let page = record_sync::sync_page(
        app.db(),
        record_sync::Request {
            scope,
            types: &types,
            cursor: cursor.as_deref(),
            limit,
            key: &key,
            env: &env,
            now_us: crate::clock::now_us(),
        },
    )
    .await
    .map_err(|e| match e {
        record_sync::SyncError::CursorExpired => anyhow::Error::from(ApiError::new(
            ErrorCode::CursorExpired,
            "Sync cursor expired: take a new snapshot",
        )),
        record_sync::SyncError::Db(e) => e.into(),
    })?;

    let mut out = RecordSyncPage {
        members: Vec::new(),
        shared_contacts: Vec::new(),
        checklists: Vec::new(),
        map_layers: Vec::new(),
        map_pins: Vec::new(),
        equipment: Vec::new(),
        on_call_roles: Vec::new(),
        documents: Vec::new(),
        document_folders: Vec::new(),
        stowed_items: Vec::new(),
        removed: page
            .removed
            .into_iter()
            .map(|r| RemovedRecord {
                sync_type: r.sync_type.into(),
                id: ID(r.id),
            })
            .collect(),
        next_cursor: page.next_cursor,
        has_more: page.has_more,
        snapshot_complete: page.snapshot_complete,
    };
    for record in page.records {
        match record {
            Record::Member(m) => out.members.push(m.into()),
            Record::SharedContact(r) => out.shared_contacts.push(SharedContact::new(r)),
            Record::Checklist(r) => out.checklists.push(Checklist::new(r)),
            Record::MapLayer(r) => out.map_layers.push(MapLayer::new(r)),
            Record::MapPin(r) => out.map_pins.push(MapPin::new(r)),
            Record::Equipment(r) => out.equipment.push(Equipment::new(r)),
            Record::OnCallRole(r) => out.on_call_roles.push(OnCallRole::new(r)),
            Record::Document(r) => out.documents.push(Document::new(r)),
            Record::DocumentFolder(r) => out.document_folders.push(DocumentFolder::new(r)),
            Record::StowedItem(r) => out.stowed_items.push(StowedItem::new(r)),
        }
    }
    Ok(out)
}
