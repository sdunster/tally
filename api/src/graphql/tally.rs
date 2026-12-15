//! What Tally's apps share: who the caller is at a location ([`member_id`]), how members
//! are named on what they did ([`member_name`]), and the two entry points the apps
//! start from — `Query.tallyViewer` (the user and the units they can use) and
//! `Query.tallyLocation` (one unit's shared tools).
//!
//! A user acts through one person per instance, so everything a member writes records
//! the person they are at that location's instance.

use anyhow::{Result, anyhow};
use async_graphql::dataloader::DataLoader;
use async_graphql::{Context, ID, Object};
use std::sync::Arc;

use super::auth::{require_location_admin, require_member_location};
use super::calendar::{self, Calendar, CalendarEventOccurrence};
use super::checklists::{self, Checklist, ChecklistRun, ChecklistRunState};
use super::dataloader::DatabaseLoader;
use super::equipment::{self, Equipment};
use super::error::ApiError;
use super::location_share::{self, LocationShare};
use super::map::{self, MapLayer, MapPin};
use super::meetings::{self, Meeting};
use super::membership::{
    self, JoinRequest, LocationMemberEntry, PendingInvite, TallyInstance, TallyOnboarding,
};
use super::notes::{self, Note, NoteFolder};
use super::on_call::{self, OnCallRole};
use super::photos::{self, PhotoConnection};
use super::query::Person;
use super::reservations::{self, EquipmentReservation};
use super::shared_contacts::{self, SharedContact};
use super::sop_notes;
use super::tally_passkeys::{self, TallyPasskey};
use super::tally_sign_ins::{self, TallySignIn};
use super::tasks::{self, Task, TaskList, TaskView};
use super::{LocationId, PersonId};
use crate::app::{App, HasDb};
use crate::auth::AuthInfo;
use crate::db::{self, InstanceStore, LocationStore, UserStore};

/// The person the caller is at `location_id`, if they belong to it.
pub(crate) fn member_id<'a>(ctx: &'a Context<'_>, location_id: &str) -> Option<&'a str> {
    ctx.data_opt::<AuthInfo>()?
        .membership(location_id)
        .map(|m| m.person_id.as_str())
}

/// [`member_id`], refusing anyone who doesn't belong to the location.
pub(crate) fn require_member<'a>(ctx: &'a Context<'_>, location_id: &str) -> Result<&'a str> {
    member_id(ctx, location_id)
        .ok_or_else(|| ApiError::forbidden("Not authorized for this location").into())
}

/// The caller's person for a request that names no location: the one in `instance_id`,
/// or their [`default_person`](AuthInfo::default_person) without one.
pub(crate) fn viewer_person<'a>(
    ctx: &'a Context<'_>,
    instance_id: Option<&str>,
) -> Option<&'a str> {
    let auth = ctx.data_opt::<AuthInfo>()?;
    match instance_id {
        Some(id) => auth.person_in_instance(id),
        None => auth.default_person().map(|m| m.person_id.as_str()),
    }
}

/// "First Last" for the member `id`, as Tally names who made or changed something.
/// `None` for no ID, or a member who is gone.
pub(crate) async fn member_name<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    id: Option<&str>,
) -> Result<Option<String>> {
    let Some(id) = id else { return Ok(None) };
    let loader = ctx.data_unchecked::<DataLoader<DatabaseLoader<A>>>();
    Ok(loader
        .load_one(PersonId(ID(id.to_string())))
        .await
        .map_err(|e| anyhow!("Failed to load person via DataLoader: {}", e))?
        .flatten()
        .filter(|p| p.rec.deleted.is_none())
        .map(|p| p.rec.name.trim().to_string())
        .filter(|name| !name.is_empty()))
}

/// A name split at its first word, for clients that show first and last names.
pub(crate) fn split_name(name: &str) -> (&str, &str) {
    let name = name.trim();
    name.split_once(char::is_whitespace)
        .map_or((name, ""), |(first, rest)| (first, rest.trim()))
}

// ── tallyViewer ──────────────────────────────────────────────────────────────

/// The user signed in to Tally. When they have people in several instances, `member`,
/// `name` and `primaryLocationId` are for the one picked by `tallyViewer(instanceId:)`.
pub struct TallyViewer<A: App + HasDb + 'static> {
    _marker: std::marker::PhantomData<A>,
    person: Option<db::Person>,
    user_id: String,
    user_email: String,
    is_super: bool,
    is_dev: bool,
    /// The locations the user belongs to, in any instance.
    location_ids: Vec<String>,
    /// The picked person's locations, in a stable order.
    person_location_ids: Vec<String>,
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> TallyViewer<A> {
    /// The person the user is in the chosen instance; null if they have none there yet
    /// (see `onboarding`).
    async fn member(&self) -> Option<Person<A>> {
        self.person.clone().map(Person::new)
    }

    /// The person's name; empty if they have no person yet.
    async fn name(&self) -> &str {
        self.person.as_ref().map_or("", |p| p.name.as_str())
    }

    /// The mobile number the person shares with the members of their units, as they
    /// entered it; null if none.
    async fn mobile(&self) -> Option<&str> {
        self.person.as_ref().and_then(|p| p.mobile.as_deref())
    }

    /// The first of the person's units, in a stable order, as a default to open with.
    async fn primary_location_id(&self) -> Option<ID> {
        self.person_location_ids.first().cloned().map(ID)
    }

    /// Every unit the person belongs to in the chosen instance.
    async fn member_location_ids(&self) -> Vec<ID> {
        self.person_location_ids.iter().cloned().map(ID).collect()
    }

    /// The email the user signs in with.
    async fn user_email(&self) -> &str {
        &self.user_email
    }

    /// Whether the user may manage instances and locations, and instance-wide contacts.
    async fn is_super(&self) -> bool {
        self.is_super
    }

    /// Whether the user is a developer, so Tally offers them its environment picker.
    async fn is_dev(&self) -> bool {
        self.is_dev
    }

    /// The chosen instance, with its features; null if the user has no person yet.
    async fn instance(&self, ctx: &Context<'_>) -> Result<Option<TallyInstance>> {
        let Some(person) = &self.person else {
            return Ok(None);
        };
        let app = ctx.data_unchecked::<Arc<A>>();
        Ok(app
            .db()
            .get_instances(&[&person.instance_id])
            .await?
            .into_iter()
            .next()
            .flatten()
            .map(Into::into))
    }

    /// The instances the user has access to, by name. A client offering a choice shows
    /// this when there is more than one.
    async fn instances(&self, ctx: &Context<'_>) -> Result<Vec<TallyInstance>> {
        membership::viewer_instances::<A>(ctx).await
    }

    /// The instances the user may start in or has a person in, by name, with how far they
    /// have got: no person yet (they need to give a name), then the units they have asked
    /// to join. For a user with no units to create, request or scan their way into one.
    /// Empty for an email that no instance accepts and a user with no person.
    async fn onboarding(&self, ctx: &Context<'_>) -> Result<Vec<TallyOnboarding<A>>> {
        membership::viewer_onboarding::<A>(ctx, &self.user_id, &self.user_email).await
    }

    /// Every unit the user can use, in every instance, by name. A location's `instanceId`
    /// says which instance it is in.
    async fn locations(&self, ctx: &Context<'_>) -> Result<Vec<TallyLocation<A>>> {
        let app = ctx.data_unchecked::<Arc<A>>();
        let mut locations: Vec<db::Location> = app
            .db()
            .get_locations(&self.location_ids)
            .await?
            .into_iter()
            .flatten()
            .filter(|l| l.enabled)
            .collect();
        locations.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.id.cmp(&b.id)));
        Ok(locations.into_iter().map(TallyLocation::new).collect())
    }

    /// The passkeys that sign the user in, most recently added first. See
    /// `graphql::tally_passkeys`.
    async fn passkeys(&self, ctx: &Context<'_>) -> Result<Vec<TallyPasskey>> {
        tally_passkeys::list::<A>(ctx).await
    }

    /// The devices the user is signed in to Tally on (one per sign-in), this one first,
    /// then most recently used. See `graphql::tally_sign_ins`.
    async fn sign_ins(&self, ctx: &Context<'_>) -> Result<Vec<TallySignIn>> {
        tally_sign_ins::list::<A>(ctx).await
    }
}

/// The user's person in `instance_id`, or in their only onboarding instance when none is
/// named, for a user whose memberships don't show one.
async fn person_without_units<A: App + HasDb + Send + Sync + 'static>(
    app: &A,
    user_id: &str,
    email: &str,
    instance_id: Option<&str>,
) -> Result<Option<db::Person>> {
    if let Some(instance_id) = instance_id {
        return Ok(app
            .db()
            .get_person_for_user_in_instance(user_id, instance_id)
            .await?);
    }
    let mut instances = crate::join::onboarding(app.db(), user_id, email).await?;
    Ok(match instances.len() {
        1 => instances.remove(0).1,
        _ => None,
    })
}

/// Body of `Query.tallyViewer`.
pub(super) async fn viewer<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    instance_id: Option<&str>,
) -> Result<TallyViewer<A>> {
    let Some(AuthInfo::Member {
        user_id,
        is_super,
        memberships,
        ..
    }) = ctx.data_opt::<AuthInfo>()
    else {
        return Err(ApiError::forbidden("Only available in Tally").into());
    };
    let app = ctx.data_unchecked::<Arc<A>>();
    let user = app
        .db()
        .get_users(&[user_id])
        .await?
        .into_iter()
        .next()
        .flatten()
        .ok_or_else(|| ApiError::not_found("User", user_id))?;
    let person_id = viewer_person(ctx, instance_id);
    let person = match person_id {
        Some(id) => app
            .db()
            .get_persons(&[id])
            .await?
            .into_iter()
            .next()
            .flatten(),
        // Someone with a person but no unit isn't in `memberships`: look the person up
        // directly, in the instance asked for or the only one they have.
        None => person_without_units(&**app, user_id, &user.email, instance_id).await?,
    };
    let mut person_location_ids: Vec<String> = memberships
        .iter()
        .filter(|m| Some(m.person_id.as_str()) == person_id)
        .map(|m| m.location_id.clone())
        .collect();
    person_location_ids.sort();
    Ok(TallyViewer {
        _marker: Default::default(),
        person,
        user_id: user.id,
        user_email: user.email,
        is_super: *is_super,
        is_dev: user.is_dev,
        location_ids: memberships.iter().map(|m| m.location_id.clone()).collect(),
        person_location_ids,
    })
}

// ── tallyLocation ────────────────────────────────────────────────────────────

/// A unit as Tally sees it: its name and its shared tools. Every list field checks the
/// caller may use this unit (see [`require_member_location`]).
pub struct TallyLocation<A: App + HasDb + 'static> {
    _marker: std::marker::PhantomData<A>,
    rec: db::Location,
}

impl<A: App + HasDb + Send + Sync + 'static> TallyLocation<A> {
    pub fn new(rec: db::Location) -> Self {
        Self {
            _marker: Default::default(),
            rec,
        }
    }
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> TallyLocation<A> {
    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    async fn name(&self) -> &str {
        &self.rec.name
    }

    async fn instance_id(&self) -> ID {
        ID(self.rec.instance_id.clone())
    }

    /// Whether the caller is an Admin here: may invite and remove people.
    async fn viewer_is_admin(&self, ctx: &Context<'_>) -> bool {
        require_location_admin(ctx, &self.rec.id).is_ok()
    }

    /// What changed at the unit, newest first: its audit log. `first` events (50 by
    /// default, at most 200) after the `after` cursor. `entityTypes` keeps only those
    /// kinds of record (see `ChangeEvent.entityType`); `personId` only what that member
    /// did; `entityId` only one record's changes. Every member may read it.
    async fn activity(
        &self,
        ctx: &Context<'_>,
        first: Option<i32>,
        after: Option<String>,
        entity_types: Option<Vec<String>>,
        person_id: Option<ID>,
        entity_id: Option<ID>,
    ) -> Result<
        async_graphql::connection::Connection<
            String,
            super::history::ChangeEvent<A>,
            async_graphql::connection::EmptyFields,
            async_graphql::connection::EmptyFields,
        >,
    > {
        super::history::location_activity::<A>(
            ctx,
            &self.rec.id,
            first,
            after,
            entity_types,
            person_id,
            entity_id,
        )
        .await
    }

    /// Everyone who belongs to the unit, by name.
    async fn members(&self, ctx: &Context<'_>) -> Result<Vec<LocationMemberEntry>> {
        membership::location_members::<A>(ctx, &self.rec.id).await
    }

    /// People waiting for an Admin to let them in, oldest first. Admins only.
    async fn join_requests(&self, ctx: &Context<'_>) -> Result<Vec<JoinRequest>> {
        membership::location_join_requests::<A>(ctx, &self.rec.id).await
    }

    /// Invitations not yet accepted. Admins only.
    async fn pending_invites(&self, ctx: &Context<'_>) -> Result<Vec<PendingInvite>> {
        membership::location_invites::<A>(ctx, &self.rec.id).await
    }

    /// The unit's open tasks (its shared to-do list): by default those due now,
    /// overdue first. `listId` narrows to one of its task lists; without it every
    /// task at the unit is listed, whichever list it is on. See `graphql::tasks`.
    async fn tasks(
        &self,
        ctx: &Context<'_>,
        #[graphql(default)] view: TaskView,
        list_id: Option<ID>,
    ) -> Result<Vec<Task<A>>> {
        tasks::location_tasks(ctx, &self.rec.id, view, list_id).await
    }

    /// The unit's task lists, by name.
    async fn task_lists(&self, ctx: &Context<'_>) -> Result<Vec<TaskList<A>>> {
        tasks::location_task_lists(ctx, &self.rec.id).await
    }

    /// The unit's checklists, by name: lists of things to check that its members
    /// define, such as a vehicle pre-start. See `graphql::checklists`.
    async fn checklists(&self, ctx: &Context<'_>) -> Result<Vec<Checklist<A>>> {
        checklists::location_checklists(ctx, &self.rec.id).await
    }

    /// The unit's checklist runs, most recently started first: those in progress by
    /// default, or the finished ones (the results) with `state: FINISHED`.
    /// `checklistId` narrows to one checklist's runs. At most `limit` (default 50, at
    /// most 200); for the next page pass the last run's `startedAt` as `startedBefore`.
    async fn checklist_runs(
        &self,
        ctx: &Context<'_>,
        #[graphql(default)] state: ChecklistRunState,
        checklist_id: Option<ID>,
        started_before: Option<i64>,
        #[graphql(default = 50)] limit: i32,
    ) -> Result<Vec<ChecklistRun<A>>> {
        checklists::location_checklist_runs(
            ctx,
            &self.rec.id,
            state,
            checklist_id,
            started_before,
            limit,
        )
        .await
    }

    /// The unit's photos, newest first by when they were taken (else when they were
    /// added), for 30 days. `first` is at most 200. Pass the previous page's `endCursor`
    /// as `after`. See `graphql::photos`.
    async fn photos(
        &self,
        ctx: &Context<'_>,
        #[graphql(default_with = "Some(60)")] first: Option<i64>,
        after: Option<String>,
    ) -> Result<PhotoConnection<A>> {
        photos::location_photos(ctx, &self.rec.id, first, after).await
    }

    /// How many more photos the unit may add today (100 a Sydney day), never below 0.
    async fn photo_uploads_remaining_today(&self, ctx: &Context<'_>) -> Result<i64> {
        photos::uploads_remaining_today::<A>(ctx, &self.rec.id).await
    }

    /// The unit's notes (its shared notebook), most recently changed first.
    /// `folderId` narrows to one of its note folders; without it every note at the
    /// unit is listed, whichever folder it is in. `search` keeps notes whose title
    /// contains it, ignoring case. See `graphql::notes`.
    async fn notes(
        &self,
        ctx: &Context<'_>,
        folder_id: Option<ID>,
        search: Option<String>,
    ) -> Result<Vec<Note<A>>> {
        notes::location_notes(ctx, &self.rec.id, folder_id, search).await
    }

    /// The unit's note folders, by name.
    async fn note_folders(&self, ctx: &Context<'_>) -> Result<Vec<NoteFolder<A>>> {
        notes::location_note_folders(ctx, &self.rec.id).await
    }

    /// The unit's equipment register, by name. `search` keeps equipment whose name or
    /// description contains it, ignoring case. See `graphql::equipment`.
    async fn equipment(
        &self,
        ctx: &Context<'_>,
        search: Option<String>,
    ) -> Result<Vec<Equipment<A>>> {
        equipment::location_equipment(ctx, &self.rec.id, search).await
    }

    /// The unit's equipment reservations that end after `endingAfter` (Unix seconds,
    /// default now) — those still to come or under way — by start time.
    /// `equipmentId` narrows to reservations of one piece of equipment. See
    /// `graphql::reservations`.
    async fn equipment_reservations(
        &self,
        ctx: &Context<'_>,
        ending_after: Option<i64>,
        equipment_id: Option<ID>,
    ) -> Result<Vec<EquipmentReservation<A>>> {
        reservations::location_reservations(ctx, &self.rec.id, ending_after, equipment_id).await
    }

    /// The unit's reservations a reservation of `equipmentIds` from `startTime` to
    /// `endTime` would overlap, by start time, leaving out `excludeId` (the one being
    /// edited). Overlaps are allowed; this is so a client can warn before saving.
    async fn equipment_reservation_conflicts(
        &self,
        ctx: &Context<'_>,
        equipment_ids: Vec<ID>,
        start_time: i64,
        end_time: i64,
        exclude_id: Option<ID>,
    ) -> Result<Vec<EquipmentReservation<A>>> {
        reservations::location_reservation_conflicts(
            ctx,
            &self.rec.id,
            equipment_ids,
            start_time,
            end_time,
            exclude_id,
        )
        .await
    }

    /// The pins on the unit's shared map, by title. `layerId` narrows to one of its map
    /// layers; without it every pin at the unit is listed, whichever layer it is on.
    /// See `graphql::map`.
    async fn map_pins(&self, ctx: &Context<'_>, layer_id: Option<ID>) -> Result<Vec<MapPin<A>>> {
        map::location_map_pins(ctx, &self.rec.id, layer_id).await
    }

    /// The unit's map layers, by name.
    async fn map_layers(&self, ctx: &Context<'_>) -> Result<Vec<MapLayer<A>>> {
        map::location_map_layers(ctx, &self.rec.id).await
    }

    /// The unit's calendars, by name. See `graphql::calendar`.
    async fn calendars(&self, ctx: &Context<'_>) -> Result<Vec<Calendar<A>>> {
        calendar::location_calendars(ctx, &self.rec.id).await
    }

    /// Every occurrence of the unit's events that overlaps `from`–`to` (Unix seconds,
    /// at most 400 days apart), repeats expanded, by start; at most 5,000. All-day
    /// occurrences are included when one of their dates overlaps the window in any
    /// time zone, so a client should check them against its own days. Events in every
    /// calendar, and in none, are listed: a client picking calendars filters on
    /// `event.calendarId`.
    async fn calendar_events(
        &self,
        ctx: &Context<'_>,
        from: i64,
        to: i64,
    ) -> Result<Vec<CalendarEventOccurrence<A>>> {
        calendar::location_calendar_events(ctx, &self.rec.id, from, to).await
    }

    /// The unit's meetings (Agendas) scheduled from `startsAfter` (inclusive) to
    /// `startsBefore` (exclusive), Unix seconds, either optional: oldest first, or
    /// newest first with `newestFirst`. At most `limit` (default 50, at most 200).
    /// See `graphql::meetings`.
    async fn meetings(
        &self,
        ctx: &Context<'_>,
        starts_after: Option<i64>,
        starts_before: Option<i64>,
        #[graphql(default = false)] newest_first: bool,
        #[graphql(default = 50)] limit: i32,
    ) -> Result<Vec<Meeting<A>>> {
        meetings::location_meetings(
            ctx,
            &self.rec.id,
            starts_after,
            starts_before,
            newest_first,
            limit,
        )
        .await
    }

    /// Everyone sharing their position with the unit ("Locate"), most recently updated
    /// first. A share shows until 7 minutes after its latest position, so this
    /// includes shares that have just ended (`active: false`). See
    /// `graphql::location_share`.
    async fn location_shares(&self, ctx: &Context<'_>) -> Result<Vec<LocationShare<A>>> {
        location_share::location_shares(ctx, &self.rec.id).await
    }

    /// The unit's on-call roles (Duty Officer, …) and who holds each now, by name. See
    /// `graphql::on_call`.
    async fn on_call_roles(&self, ctx: &Context<'_>) -> Result<Vec<OnCallRole<A>>> {
        on_call::location_on_call_roles(ctx, &self.rec.id).await
    }

    /// The unit's standard operating procedure notes: one per Tally screen that has a
    /// linked note that still exists, in a fixed order. See `graphql::sop_notes`.
    async fn sop_notes(&self, ctx: &Context<'_>) -> Result<Vec<sop_notes::SopNote<A>>> {
        sop_notes::location_sop_notes(ctx, &self.rec).await
    }

    /// The contacts added by hand to the unit (its Duty Officer phone, …), by name. The
    /// statewide ones are `Query.stateContacts`. See `graphql::shared_contacts`.
    async fn shared_contacts(&self, ctx: &Context<'_>) -> Result<Vec<SharedContact<A>>> {
        shared_contacts::location_shared_contacts(ctx, &self.rec.id).await
    }
}

/// Body of `Query.tallyLocation`: a unit the member may use, or an error.
pub(super) async fn location<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    id: &str,
) -> Result<TallyLocation<A>> {
    require_member_location(ctx, id, "Only available in Tally")?;
    let loader = ctx.data_unchecked::<DataLoader<DatabaseLoader<A>>>();
    let location = loader
        .load_one(LocationId(ID(id.to_string())))
        .await
        .map_err(|e| anyhow!("Failed to load location via DataLoader: {}", e))?
        .flatten()
        .ok_or_else(|| ApiError::not_found("Location", id))?;
    Ok(TallyLocation::new(location.rec))
}
