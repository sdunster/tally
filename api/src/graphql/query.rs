use anyhow::Result;
use async_graphql::{Context, ID, Object};
use std::sync::Arc;

use crate::app::{App, HasDb, HasStorage};
use crate::db;

use super::agenda_items::{self, AgendaItem};
use super::auth::{AuthGuard, AuthRequirement};
use super::calendar::{self, CalendarEvent};
use super::checklists::{self, Checklist, ChecklistRun};
use super::documents::{self, Document, DocumentDownload, DocumentFolder, DocumentUsage};
use super::equipment::{self, Equipment};
use super::location_share::{self, LocationShare};
use super::map::{self, MapPin};
use super::meetings::{self, Meeting};
use super::membership::{self, InstanceLocation, JoinCodePreview, TallyInstance, TallyInvite};
use super::notes::{self, Note};
use super::notifications::{self, NotificationConnection};
use super::on_call::{self, OnCallRole};
use super::readiness::{
    self, ReadinessCheck, ReadinessClass, ReadinessMedia, ReadinessSubmission,
    ReadinessSubmissionPage,
};
use super::reservations::{self, EquipmentReservation};
use super::shared_contacts::{self, SharedContact};
use super::tally::{self, TallyViewer};
use super::tasks::{self, Task};
use crate::documents as documents_flag;

/// Someone Tally knows by name: a user's identity within one instance.
pub struct Person<A: App + HasDb + Send + Sync> {
    pub(super) rec: db::Person,
    _marker: std::marker::PhantomData<A>,
}

impl<A: App + HasDb + Send + Sync> Person<A> {
    pub fn new(rec: db::Person) -> Self {
        Self {
            rec,
            _marker: Default::default(),
        }
    }
}

impl<A: App + HasDb + Send + Sync> Clone for Person<A> {
    fn clone(&self) -> Self {
        Self::new(self.rec.clone())
    }
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> Person<A> {
    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    /// The name they entered.
    async fn name(&self) -> &str {
        &self.rec.name
    }

    /// The first word of `name`, for clients that show names in two parts.
    async fn first_name(&self) -> &str {
        tally::split_name(&self.rec.name).0
    }

    /// The rest of `name` after its first word.
    async fn last_name(&self) -> &str {
        tally::split_name(&self.rec.name).1
    }

    async fn instance_id(&self) -> ID {
        ID(self.rec.instance_id.clone())
    }
}

/// A unit, as other Tally types link to it.
pub struct Location<A: App + HasDb + Send + Sync> {
    pub(super) rec: db::Location,
    _marker: std::marker::PhantomData<A>,
}

impl<A: App + HasDb + Send + Sync> Location<A> {
    pub fn new(rec: db::Location) -> Self {
        Self {
            rec,
            _marker: Default::default(),
        }
    }
}

impl<A: App + HasDb + Send + Sync> Clone for Location<A> {
    fn clone(&self) -> Self {
        Self::new(self.rec.clone())
    }
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> Location<A> {
    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    async fn name(&self) -> &str {
        &self.rec.name
    }

    async fn instance_id(&self) -> ID {
        ID(self.rec.instance_id.clone())
    }
}

pub struct QueryRoot<A: App + HasDb + Send + Sync> {
    _marker: std::marker::PhantomData<A>,
}

impl<A: App + HasDb + Send + Sync> QueryRoot<A> {
    pub fn new() -> Self {
        Self {
            _marker: Default::default(),
        }
    }
}

impl<A: App + HasDb + Send + Sync> Default for QueryRoot<A> {
    fn default() -> Self {
        Self::new()
    }
}

#[Object]
impl<A: App + HasDb + HasStorage + Send + Sync + 'static> QueryRoot<A> {
    /// Every instance, for a super user managing them.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn instances(&self, ctx: &Context<'_>) -> Result<Vec<TallyInstance>> {
        membership::instances::<A>(ctx).await
    }

    /// What an invite link is for, and whether accepting it will need a name. Open to
    /// anyone holding the link: it is how someone with no account starts.
    async fn tally_invite(&self, ctx: &Context<'_>, token: String) -> Result<Option<TallyInvite>> {
        membership::invite::<A>(ctx, &token).await
    }

    /// What a unit's join code is for, shown before joining with it. Null for a code that
    /// is unknown or has expired. Open to anyone holding the code, signed in or not: it
    /// is what the web page behind a scanned QR code shows.
    async fn location_join_code(
        &self,
        ctx: &Context<'_>,
        token: String,
    ) -> Result<Option<JoinCodePreview>> {
        membership::join_code_preview::<A>(ctx, &token).await
    }

    /// The units of an instance, by name, for choosing one to ask to join. The caller
    /// needs a person in the instance. It lists no one's members.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn instance_locations(
        &self,
        ctx: &Context<'_>,
        instance_id: ID,
    ) -> Result<Vec<InstanceLocation>> {
        membership::instance_locations::<A>(ctx, &instance_id).await
    }

    /// The member signed in to Tally, and the units they can use there. Tally members
    /// only; see `graphql::tally`.
    async fn tally_viewer(
        &self,
        ctx: &Context<'_>,
        instance_id: Option<ID>,
    ) -> Result<TallyViewer<A>> {
        tally::viewer(ctx, instance_id.as_ref().map(|id| id.as_str())).await
    }

    /// One unit's shared Tally tools — tasks, notes, map, calendar, equipment, on call
    /// and who is sharing their position. Tally members only, at a unit they can use.
    async fn tally_location(&self, ctx: &Context<'_>, id: ID) -> Result<tally::TallyLocation<A>> {
        tally::location(ctx, &id).await
    }

    /// One task, open or completed; null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn task(&self, ctx: &Context<'_>, id: ID) -> Result<Option<Task<A>>> {
        tasks::task(ctx, &id).await
    }

    /// One checklist; null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn checklist(&self, ctx: &Context<'_>, id: ID) -> Result<Option<Checklist<A>>> {
        checklists::checklist(ctx, &id).await
    }

    /// One run of a checklist, in progress or finished; null if it does not exist or
    /// was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn checklist_run(&self, ctx: &Context<'_>, id: ID) -> Result<Option<ChecklistRun<A>>> {
        checklists::checklist_run(ctx, &id).await
    }

    /// A unit's documents (beta), notes and PDFs together, most recently changed first.
    /// `folderId` keeps one folder's; `search` matches titles.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn documents(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        folder_id: Option<ID>,
        search: Option<String>,
    ) -> Result<Vec<Document<A>>> {
        documents::documents(ctx, &location_id, folder_id, search).await
    }

    /// A unit's Recently deleted documents, which can be restored until their `purgeAt`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn deleted_documents(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
    ) -> Result<Vec<Document<A>>> {
        documents::deleted_documents(ctx, &location_id).await
    }

    /// A unit's document folders, by name.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn document_folders(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
    ) -> Result<Vec<DocumentFolder<A>>> {
        documents::document_folders(ctx, &location_id).await
    }

    /// One document; null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn document(&self, ctx: &Context<'_>, id: ID) -> Result<Option<Document<A>>> {
        documents::document(ctx, &id).await
    }

    /// How much of a unit's space for PDFs is used.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn document_usage(&self, ctx: &Context<'_>, location_id: ID) -> Result<DocumentUsage> {
        documents::document_usage::<A>(ctx, &location_id).await
    }

    /// A link that opens a PDF document's file for the next hour.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn document_download(&self, ctx: &Context<'_>, id: ID) -> Result<DocumentDownload> {
        documents::document_download::<A>(ctx, &id).await
    }

    /// Whether Notes has been replaced by Documents: when true, the app hides Notes.
    /// Set by the `NOTES_RETIRED` environment variable at the cutover.
    async fn notes_retired(&self) -> bool {
        documents_flag::notes_retired()
    }

    /// One note; null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn note(&self, ctx: &Context<'_>, id: ID) -> Result<Option<Note<A>>> {
        notes::note(ctx, &id).await
    }

    /// One piece of equipment; null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn equipment(&self, ctx: &Context<'_>, id: ID) -> Result<Option<Equipment<A>>> {
        equipment::equipment(ctx, &id).await
    }

    /// One equipment reservation; null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn equipment_reservation(
        &self,
        ctx: &Context<'_>,
        id: ID,
    ) -> Result<Option<EquipmentReservation<A>>> {
        reservations::reservation(ctx, &id).await
    }

    /// One map pin; null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn map_pin(&self, ctx: &Context<'_>, id: ID) -> Result<Option<MapPin<A>>> {
        map::map_pin(ctx, &id).await
    }

    /// One calendar event; null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn calendar_event(&self, ctx: &Context<'_>, id: ID) -> Result<Option<CalendarEvent<A>>> {
        calendar::calendar_event(ctx, &id).await
    }

    /// One meeting (Agendas); null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn meeting(&self, ctx: &Context<'_>, id: ID) -> Result<Option<Meeting<A>>> {
        meetings::meeting(ctx, &id).await
    }

    /// One agenda item (Agendas topic); null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn agenda_item(&self, ctx: &Context<'_>, id: ID) -> Result<Option<AgendaItem<A>>> {
        agenda_items::agenda_item(ctx, &id).await
    }

    /// The caller's own location share while it still shows (until 7 minutes after its
    /// latest position); null otherwise.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn my_location_share(&self, ctx: &Context<'_>) -> Result<Option<LocationShare<A>>> {
        location_share::my_location_share(ctx).await
    }

    /// The caller's in-app notifications, newest first. `unreadOnly` lists just the ones
    /// not yet read. At most 200 per page, 50 by default; a notification about a location
    /// the caller can no longer access is left out.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn my_notifications(
        &self,
        ctx: &Context<'_>,
        first: Option<i32>,
        after: Option<String>,
        unread_only: Option<bool>,
        instance_id: Option<ID>,
    ) -> Result<NotificationConnection> {
        notifications::my_notifications::<A>(
            ctx,
            first,
            after,
            unread_only,
            instance_id.as_ref().map(|id| id.as_str()),
        )
        .await
    }

    /// How many notifications the caller has unread, counting no further than 100 (show
    /// "99+" above 99).
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn my_unread_notification_count(
        &self,
        ctx: &Context<'_>,
        instance_id: Option<ID>,
    ) -> Result<i32> {
        notifications::my_unread_notification_count::<A>(
            ctx,
            instance_id.as_ref().map(|id| id.as_str()),
        )
        .await
    }

    /// One on-call role; null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn on_call_role(&self, ctx: &Context<'_>, id: ID) -> Result<Option<OnCallRole<A>>> {
        on_call::on_call_role(ctx, &id).await
    }

    /// What changed in one scope since `cursor`, for the app's offline copy: a unit's ID,
    /// or `instance#<id>` for the statewide shared contacts. Without a cursor, a snapshot of
    /// every live record of `types`, paged. Each page is at most `limit` records (500 by
    /// default, at most 1,000). Fails with `CURSOR_EXPIRED` when the cursor can't be used
    /// (take a new snapshot), and `FORBIDDEN` when the caller isn't in the unit (drop its
    /// records). An instance scope has only `SHARED_CONTACT`; other types are ignored there.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn sync_records(
        &self,
        ctx: &Context<'_>,
        scope: ID,
        types: Vec<super::record_sync::SyncType>,
        cursor: Option<String>,
        limit: Option<i32>,
    ) -> Result<super::record_sync::RecordSyncPage<A>> {
        super::record_sync::sync_records(ctx, &scope, types, cursor, limit).await
    }

    /// Tasks (completed ones too), calendar events, equipment reservations, meetings and
    /// agenda topics in `locationIds` with every word of `text`, each at the start of a
    /// word, ignoring case and accents; nothing for fewer than two letters or digits.
    /// The app's offline copy finds the rest. A group for each of `types` (all by
    /// default), each at most `limit` (5 by default, at most 50). Each unit's newest 2,000
    /// of each type are searched. The caller must be in every unit.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn search(
        &self,
        ctx: &Context<'_>,
        location_ids: Vec<ID>,
        text: String,
        types: Option<Vec<super::search::SearchType>>,
        limit: Option<i32>,
    ) -> Result<super::search::SearchResults> {
        super::search::search::<A>(ctx, location_ids, &text, types, limit).await
    }

    /// The statewide contacts added by hand (the SOC, the EAP, peer support, …), by name.
    /// Every member signed in to Tally may read them; only super users change them. A
    /// unit's own are `TallyLocation.sharedContacts`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn state_contacts(
        &self,
        ctx: &Context<'_>,
        instance_id: Option<ID>,
    ) -> Result<Vec<SharedContact<A>>> {
        shared_contacts::state_contacts(ctx, instance_id.as_ref().map(|id| id.as_str())).await
    }

    /// One shared contact, a unit's or statewide; null if it does not exist or was
    /// deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn shared_contact(&self, ctx: &Context<'_>, id: ID) -> Result<Option<SharedContact<A>>> {
        shared_contacts::shared_contact(ctx, &id).await
    }

    /// The types of equipment with readiness checks in an instance, by name.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn readiness_classes(
        &self,
        ctx: &Context<'_>,
        instance_id: ID,
    ) -> Result<Vec<ReadinessClass<A>>> {
        readiness::classes(ctx, &instance_id).await
    }

    /// One type of equipment; null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn readiness_class(
        &self,
        ctx: &Context<'_>,
        id: ID,
    ) -> Result<Option<ReadinessClass<A>>> {
        readiness::class(ctx, &id).await
    }

    /// One readiness check as last saved; null if it does not exist or was deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn readiness_check(
        &self,
        ctx: &Context<'_>,
        id: ID,
    ) -> Result<Option<ReadinessCheck<A>>> {
        readiness::check(ctx, &id).await
    }

    /// An instance's submitted readiness checks, newest first. Super users only.
    /// `equipmentIdentifier` ignores case; `withProblems: true` leaves out those without.
    #[allow(clippy::too_many_arguments)]
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn readiness_submissions(
        &self,
        ctx: &Context<'_>,
        instance_id: ID,
        class_id: Option<ID>,
        equipment_identifier: Option<String>,
        with_problems: Option<bool>,
        #[graphql(desc = "How many, at most 200; 50 if omitted.")] first: Option<i32>,
        after: Option<String>,
    ) -> Result<ReadinessSubmissionPage<A>> {
        readiness::submissions(
            ctx,
            &instance_id,
            readiness::SubmissionsArgs {
                class_id,
                equipment_identifier,
                with_problems,
                first,
                after,
            },
        )
        .await
    }

    /// One submitted readiness check. Super users only.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn readiness_submission(
        &self,
        ctx: &Context<'_>,
        id: ID,
    ) -> Result<Option<ReadinessSubmission<A>>> {
        readiness::submission(ctx, &id).await
    }

    /// Photos and videos uploaded for use in an instance's checks, newest first. Super
    /// users only.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn readiness_media(
        &self,
        ctx: &Context<'_>,
        instance_id: ID,
        #[graphql(desc = "How many, at most 100; 50 if omitted.")] first: Option<i32>,
    ) -> Result<Vec<ReadinessMedia<A>>> {
        readiness::library_media(ctx, &instance_id, first).await
    }

    /// Check the link the Tally sign-in page was opened with: a member sign-in client
    /// and one of its redirects. Needs no sign-in.
    async fn tally_sign_in_request(
        &self,
        ctx: &Context<'_>,
        client_id: String,
        redirect_uri: String,
    ) -> Result<super::tally_sign_in::TallySignInRequest> {
        let app = ctx.data_unchecked::<Arc<A>>();
        super::tally_sign_in::sign_in_request(&**app, &client_id, &redirect_uri)
    }
}
