//! On Call: a location's on-call roles (Duty Officer, Duty Incident Commander, …) and
//! who holds each one now, used by the Tally app. The validation rules are in
//! [`crate::on_call`]; storage is described in SCHEMA.md. This module holds the GraphQL
//! type and the bodies of the `Location.onCallRoles` / `Query.onCallRole` fields and the
//! on-call mutations, which `query.rs` and `mutations.rs` call through thin resolvers.
//!
//! Access is [`require_on_call_access`] on the role's location throughout: any member
//! who can use the unit in Tally. The people put in a role must belong to the unit
//! (see [`check_people`]).

use anyhow::{Result, anyhow};
use async_graphql::dataloader::DataLoader;
use async_graphql::{Context, ID, MaybeUndefined, Object};
use std::collections::HashSet;
use std::sync::Arc;

use super::auth::require_on_call_access;
use super::dataloader::DatabaseLoader;
use super::documents::Document;
use super::error::{ApiError, ErrorCode};
use super::linked_documents;
use super::linked_notes;
use super::notes::Note;
use super::parties::{self, Party, PartyInput};
use super::query::{Location, Person};
use super::{LocationId, PersonId};
use crate::app::{App, HasDb};
use crate::db::{self, Handler, LocationStore, OnCallStore};
use crate::notifications::{Audience, NewNotification, notify};
use crate::on_call;

pub struct OnCallRole<A: App + HasDb + 'static> {
    _marker: std::marker::PhantomData<A>,
    rec: db::OnCallRole,
}

impl<A: App + HasDb + Send + Sync + 'static> OnCallRole<A> {
    pub fn new(rec: db::OnCallRole) -> Self {
        Self {
            _marker: Default::default(),
            rec,
        }
    }
}

/// The people with these IDs who still exist, in the order given.
pub(super) async fn load_people<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    ids: &[String],
) -> Result<Vec<Person<A>>> {
    let loader = ctx.data_unchecked::<DataLoader<DatabaseLoader<A>>>();
    let keys = ids.iter().map(|id| PersonId(ID(id.clone())));
    let mut found = loader
        .load_many(keys)
        .await
        .map_err(|e| anyhow!("Failed to load people via DataLoader: {}", e))?;
    Ok(ids
        .iter()
        .filter_map(|id| found.remove(&PersonId(ID(id.clone()))).flatten())
        .filter(|p| p.rec.deleted.is_none())
        .collect())
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> OnCallRole<A> {
    /// Every change to it, oldest first. See `ChangeEvent`.
    async fn history(&self, ctx: &Context<'_>) -> Result<Vec<super::history::ChangeEvent<A>>> {
        super::history::record_history::<A>(ctx, &self.rec.location_id, &self.rec.id).await
    }

    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    /// One line, e.g. "Duty Officer".
    async fn name(&self) -> &str {
        &self.rec.name
    }

    /// What the role is for, plain text; empty when there is none.
    async fn description(&self) -> &str {
        &self.rec.description
    }

    /// The linked notes (at most 10), in the order shown. One that was deleted or can
    /// no longer be read is left out.
    async fn notes(&self, ctx: &Context<'_>) -> Result<Vec<Note<A>>> {
        linked_notes::load(ctx, &self.rec.note_ids).await
    }

    /// The linked documents (beta), in the order shown; at most 10 with the notes. One that was deleted or can
    /// no longer be read is left out.
    async fn documents(&self, ctx: &Context<'_>) -> Result<Vec<Document<A>>> {
        linked_documents::load(ctx, &self.rec.document_ids).await
    }

    /// The linked notes' IDs, in order: pass these back, changed, as `noteIds`.
    async fn note_ids(&self) -> Vec<ID> {
        self.rec.note_ids.iter().cloned().map(ID).collect()
    }

    /// The linked documents' IDs, in order: pass these back, changed, as `documentIds`.
    async fn document_ids(&self) -> Vec<ID> {
        self.rec.document_ids.iter().cloned().map(ID).collect()
    }

    /// A number that reaches whoever holds the role, e.g. a duty phone that diverts to
    /// them; null when there is none. Kept as the unit wrote it.
    async fn phone(&self) -> Option<&str> {
        self.rec.phone.as_deref()
    }

    async fn location_id(&self) -> ID {
        ID(self.rec.location_id.clone())
    }

    async fn location(&self, ctx: &Context<'_>) -> Result<Location<A>> {
        let loader = ctx.data_unchecked::<DataLoader<DatabaseLoader<A>>>();
        loader
            .load_one(LocationId(ID(self.rec.location_id.clone())))
            .await
            .map_err(|e| anyhow!("Failed to load location via DataLoader: {}", e))?
            .flatten()
            .ok_or_else(|| anyhow!("Location with ID {} missing", self.rec.location_id))
    }

    /// Who is on call in the role now, when that is a member; null when nobody is, the
    /// primary is a contact or text (see `primaryParty`), or they have since been
    /// deleted.
    async fn primary(&self, ctx: &Context<'_>) -> Result<Option<Person<A>>> {
        let Some(id) = self.rec.primary.as_ref().and_then(|p| p.person_id()) else {
            return Ok(None);
        };
        let id = &id.to_string();
        Ok(load_people(ctx, std::slice::from_ref(id))
            .await?
            .into_iter()
            .next())
    }

    /// The members among everyone else in the role now, by name. Deleted people are
    /// left out. See `secondaryParties` for everyone.
    async fn secondaries(&self, ctx: &Context<'_>) -> Result<Vec<Person<A>>> {
        let mut people = load_people(ctx, &self.rec.secondary_person_ids).await?;
        people.sort_by_cached_key(|p| (p.rec.name.to_lowercase(), p.rec.id.clone()));
        Ok(people)
    }

    /// Who is on call in the role now: a member, one of the unit's shared contacts or
    /// free text (see `Party`). Null when nobody is, or they have since been deleted.
    async fn primary_party(&self, ctx: &Context<'_>) -> Result<Option<Party>> {
        match &self.rec.primary {
            Some(p) => parties::load_one::<A>(ctx, p).await,
            None => Ok(None),
        }
    }

    /// Everyone else in the role now: members, then contacts, by name, then texts.
    async fn secondary_parties(&self, ctx: &Context<'_>) -> Result<Vec<Party>> {
        parties::load::<A>(
            ctx,
            &self.rec.secondary_person_ids,
            &self.rec.secondary_others,
        )
        .await
    }

    /// When the people in the role last changed (Unix seconds); null while nobody is
    /// in it.
    async fn members_changed_at(&self) -> Option<i64> {
        self.rec.members_changed_at.map(|t| t as i64)
    }

    /// Bumped by every change; pass it back to `updateOnCallRole`.
    async fn version(&self) -> i32 {
        self.rec.version as i32
    }

    async fn created_at(&self) -> i64 {
        self.rec.created_at as i64
    }

    /// Name of the member who created the role.
    async fn created_by(&self, ctx: &Context<'_>) -> Result<Option<String>> {
        super::tally::member_name::<A>(ctx, self.rec.created_by.as_deref()).await
    }

    async fn updated_at(&self) -> i64 {
        self.rec.updated_at as i64
    }

    /// Name of the member who last changed the role.
    async fn updated_by(&self, ctx: &Context<'_>) -> Result<Option<String>> {
        super::tally::member_name::<A>(ctx, self.rec.updated_by.as_deref()).await
    }
}

// ── Reads ────────────────────────────────────────────────────────────────────

/// `Location.onCallRoles`, by name.
pub(super) async fn location_on_call_roles<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
) -> Result<Vec<OnCallRole<A>>> {
    require_on_call_access(ctx, location_id)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let mut roles = app.db().list_on_call_roles(location_id).await?;
    roles.sort_by(|a, b| (a.name.to_lowercase(), &a.id).cmp(&(b.name.to_lowercase(), &b.id)));
    Ok(roles.into_iter().map(OnCallRole::new).collect())
}

/// `Query.onCallRole`: null for a role that does not exist or was deleted.
pub(super) async fn on_call_role<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    id: &str,
) -> Result<Option<OnCallRole<A>>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let Some(rec) = first(app.db().get_on_call_roles(&[id]).await?) else {
        return Ok(None);
    };
    require_on_call_access(ctx, &rec.location_id)?;
    Ok(rec.deleted.is_none().then(|| OnCallRole::new(rec)))
}

// ── Writes ───────────────────────────────────────────────────────────────────

fn first<T>(rows: Vec<Option<T>>) -> Option<T> {
    rows.into_iter().next().flatten()
}

fn bad_request(message: String) -> anyhow::Error {
    ApiError::bad_request(message).into()
}

fn caller_id<'a>(ctx: &'a Context<'_>, location_id: &str) -> Option<&'a str> {
    super::tally::member_id(ctx, location_id)
}

/// A live role the caller may change.
async fn load_role(ctx: &Context<'_>, db: &impl Handler, id: &str) -> Result<db::OnCallRole> {
    let rec = first(db.get_on_call_roles(&[id]).await?)
        .filter(|r| r.deleted.is_none())
        .ok_or_else(|| ApiError::not_found("On-call role", id))?;
    require_on_call_access(ctx, &rec.location_id)?;
    Ok(rec)
}

/// Check that everyone being linked to something at `location_id` (put in a role,
/// assigned a task, reserved for, presenting) is a live person who belongs to that
/// location. `already` are the people linked before this write: they may stay even if
/// they have since been deleted or left the unit, so a role can still be edited after
/// its primary leaves, and records made when anyone in the instance could be named keep
/// saving.
pub(super) async fn check_people(
    db: &impl Handler,
    location_id: &str,
    ids: &[&str],
    already: &[&str],
) -> Result<()> {
    let new: Vec<&str> = ids
        .iter()
        .copied()
        .filter(|id| !already.contains(id))
        .collect();
    if new.is_empty() {
        return Ok(());
    }
    let location = db
        .get_locations(&[location_id])
        .await?
        .into_iter()
        .next()
        .flatten()
        .ok_or_else(|| ApiError::not_found("Location", location_id))?;
    let found = db.get_persons(&new).await?;
    for (id, person) in new.iter().zip(found) {
        if !person.is_some_and(|p| p.deleted.is_none() && p.instance_id == location.instance_id) {
            return Err(ApiError::not_found("Person", id).into());
        }
    }
    let members = db.list_location_members(location_id).await?;
    if first_outsider(&new, &members).is_some() {
        return Err(ApiError::bad_request(format!(
            "Only members of {} can be chosen",
            location.name
        ))
        .into());
    }
    Ok(())
}

/// The first of `ids` who isn't among `members`.
fn first_outsider<'a>(ids: &[&'a str], members: &[db::LocationMember]) -> Option<&'a str> {
    let members: HashSet<&str> = members.iter().map(|m| m.person_id.as_str()).collect();
    ids.iter().copied().find(|id| !members.contains(id))
}

/// Everyone in a role as stored, primary first.
fn everyone(rec: &db::OnCallRole) -> Vec<db::Party> {
    rec.primary
        .iter()
        .cloned()
        .chain(crate::parties::join(
            &rec.secondary_person_ids,
            &rec.secondary_others,
        ))
        .collect()
}

/// The primary given by `primaryPersonId` (the older, member-only form) or
/// `primaryParty`, at most one of them: `Undefined` when neither is.
fn primary_arg(
    person_id: &MaybeUndefined<ID>,
    party: &MaybeUndefined<PartyInput>,
) -> Result<MaybeUndefined<db::Party>> {
    Ok(match (person_id, party) {
        (MaybeUndefined::Undefined, MaybeUndefined::Undefined) => MaybeUndefined::Undefined,
        (MaybeUndefined::Undefined, MaybeUndefined::Null)
        | (MaybeUndefined::Null, MaybeUndefined::Undefined) => MaybeUndefined::Null,
        (MaybeUndefined::Value(id), MaybeUndefined::Undefined) => {
            MaybeUndefined::Value(db::Party::Person(id.0.clone()))
        }
        (MaybeUndefined::Undefined, MaybeUndefined::Value(p)) => MaybeUndefined::Value(
            parties::from_inputs(std::slice::from_ref(p))?
                .pop()
                .ok_or_else(|| anyhow!("No party"))?,
        ),
        _ => return Err(parties::both_given("primaryPersonId", "primaryParty")),
    })
}

/// The secondaries given by `secondaryPersonIds` (the older, member-only form) or
/// `secondaryParties`, at most one of them: `None` when neither is. Member IDs replace
/// only the members, so `keep` (the contacts and texts already in the role) stay.
fn secondaries_arg(
    person_ids: Option<&[ID]>,
    given: Option<&[PartyInput]>,
    keep: &db::Others,
) -> Result<Option<Vec<db::Party>>> {
    Ok(match (person_ids, given) {
        (Some(_), Some(_)) => {
            return Err(parties::both_given(
                "secondaryPersonIds",
                "secondaryParties",
            ));
        }
        (Some(ids), None) => {
            let ids: Vec<String> = ids.iter().map(|id| id.0.clone()).collect();
            Some(crate::parties::join(&ids, keep))
        }
        (None, Some(given)) => Some(parties::from_inputs(given)?),
        (None, None) => None,
    })
}

/// A save that lost a race: the role was changed since it was read.
fn conflict() -> anyhow::Error {
    ApiError::new(
        ErrorCode::Conflict,
        "This role was changed by someone else. Refresh and try again.",
    )
    .into()
}

/// Tell the people newly put in `rec` (the role as saved) that they are: the primary if
/// they were not already, and each secondary who was not already a secondary. Someone
/// moved between primary and secondary is told of the new position. `previous_primary`
/// and `previous_secondaries` are the role before the change (empty for a new role).
async fn notify_assigned(
    app: &(impl HasDb + Sync),
    rec: &db::OnCallRole,
    previous_primary: Option<&str>,
    previous_secondaries: &[String],
) {
    let send = |person_id: String, title: String| {
        notify(
            app,
            NewNotification::new("oncall", "oncall.assigned", &title)
                .location(&rec.location_id)
                .target("on_call_role", &rec.id),
            Audience::Members(vec![person_id]),
        )
    };
    if let Some(primary) = rec
        .primary
        .as_ref()
        .and_then(|p| p.person_id())
        .filter(|p| Some(*p) != previous_primary)
    {
        send(
            primary.to_string(),
            format!("You're now primary for {}", rec.name),
        )
        .await;
    }
    for person_id in rec
        .secondary_person_ids
        .iter()
        .filter(|p| !previous_secondaries.contains(p))
    {
        send(
            person_id.clone(),
            format!("You're now a secondary for {}", rec.name),
        )
        .await;
    }
}

pub(super) struct CreateOnCallRoleArgs {
    pub location_id: ID,
    pub name: String,
    pub description: Option<String>,
    pub phone: Option<String>,
    pub primary_person_id: Option<ID>,
    pub primary_party: Option<PartyInput>,
    pub secondary_person_ids: Option<Vec<ID>>,
    pub secondary_parties: Option<Vec<PartyInput>>,
    pub note_ids: Option<Vec<ID>>,
    pub document_ids: Option<Vec<ID>>,
}

pub(super) async fn create_on_call_role<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    args: CreateOnCallRoleArgs,
) -> Result<OnCallRole<A>> {
    require_on_call_access(ctx, &args.location_id)?;
    first(app.db().get_locations(&[&args.location_id]).await?)
        .ok_or_else(|| ApiError::not_found("Location", args.location_id.as_str()))?;
    let name = on_call::validate_name(&args.name).map_err(bad_request)?;
    let description = on_call::validate_description(args.description.as_deref().unwrap_or(""))
        .map_err(bad_request)?;
    let phone =
        on_call::validate_phone(args.phone.as_deref().unwrap_or("")).map_err(bad_request)?;
    let person_id = args
        .primary_person_id
        .map_or(MaybeUndefined::Undefined, MaybeUndefined::Value);
    let party = args
        .primary_party
        .map_or(MaybeUndefined::Undefined, MaybeUndefined::Value);
    let primary = match primary_arg(&person_id, &party)? {
        MaybeUndefined::Value(p) => Some(p),
        _ => None,
    };
    let secondaries = secondaries_arg(
        args.secondary_person_ids.as_deref(),
        args.secondary_parties.as_deref(),
        &db::Others::default(),
    )?
    .unwrap_or_default();
    let secondaries =
        on_call::validate_members(primary.as_ref(), &secondaries).map_err(bad_request)?;
    let all: Vec<db::Party> = primary.iter().cloned().chain(secondaries.clone()).collect();
    parties::check(app.db(), &args.location_id, &all, &[]).await?;
    let (secondary_people, secondary_others) = crate::parties::split(&secondaries);
    let note_ids = linked_notes::validate(
        app,
        &args.location_id,
        args.note_ids.as_deref().unwrap_or(&[]),
        &[],
    )
    .await?;
    let document_ids = linked_documents::validate(
        app,
        &args.location_id,
        args.document_ids.as_deref().unwrap_or(&[]),
        &[],
    )
    .await?;
    linked_documents::check_total(&note_ids, &document_ids)?;
    let id = db::new_id();
    linked_notes::add_refs(
        app,
        linked_notes::ON_CALL_ROLE,
        &id,
        &args.location_id,
        &linked_notes::added(&[], &note_ids),
    )
    .await?;
    linked_documents::add_refs(
        app,
        linked_documents::ON_CALL_ROLE,
        &id,
        &args.location_id,
        &linked_documents::added(&[], &document_ids),
    )
    .await?;
    let rec = app
        .db()
        .create_on_call_role(db::NewOnCallRole {
            id: &id,
            location_id: &args.location_id,
            name: &name,
            description: &description,
            phone: phone.as_deref(),
            primary: primary.as_ref(),
            secondary_person_ids: &secondary_people,
            secondary_others: &secondary_others,
            note_ids: &note_ids,
            document_ids: &document_ids,
            created_by: caller_id(ctx, &args.location_id),
        })
        .await?;
    notify_assigned(app, &rec, None, &[]).await;
    Ok(OnCallRole::new(rec))
}

pub(super) struct UpdateOnCallRoleArgs {
    pub id: ID,
    pub expected_version: i32,
    pub name: Option<String>,
    pub description: Option<String>,
    pub phone: MaybeUndefined<String>,
    pub primary_person_id: MaybeUndefined<ID>,
    pub primary_party: MaybeUndefined<PartyInput>,
    pub secondary_person_ids: Option<Vec<ID>>,
    pub secondary_parties: Option<Vec<PartyInput>>,
    pub note_ids: Option<Vec<ID>>,
    pub document_ids: Option<Vec<ID>>,
}

pub(super) async fn update_on_call_role<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    args: UpdateOnCallRoleArgs,
) -> Result<OnCallRole<A>> {
    let rec = load_role(ctx, app.db(), &args.id).await?;
    let expected_version = u64::try_from(args.expected_version).unwrap_or(u64::MAX);
    if rec.version != expected_version {
        return Err(conflict());
    }
    let name = match &args.name {
        Some(n) => on_call::validate_name(n).map_err(bad_request)?,
        None => rec.name.clone(),
    };
    let description = match &args.description {
        Some(d) => on_call::validate_description(d).map_err(bad_request)?,
        None => rec.description.clone(),
    };
    let phone = match &args.phone {
        MaybeUndefined::Undefined => rec.phone.clone(),
        MaybeUndefined::Null => None,
        MaybeUndefined::Value(p) => on_call::validate_phone(p).map_err(bad_request)?,
    };
    let primary = match primary_arg(&args.primary_person_id, &args.primary_party)? {
        MaybeUndefined::Undefined => rec.primary.clone(),
        MaybeUndefined::Null => None,
        MaybeUndefined::Value(p) => Some(p),
    };
    // An older client empties a role with `primaryPersonId: null` and no secondary IDs;
    // any contacts and texts go with them, since secondaries need a primary.
    let keep = if primary.is_some() {
        rec.secondary_others.clone()
    } else {
        db::Others::default()
    };
    let secondaries = secondaries_arg(
        args.secondary_person_ids.as_deref(),
        args.secondary_parties.as_deref(),
        &keep,
    )?
    .unwrap_or_else(|| crate::parties::join(&rec.secondary_person_ids, &rec.secondary_others));
    let secondaries =
        on_call::validate_members(primary.as_ref(), &secondaries).map_err(bad_request)?;

    let before = everyone(&rec);
    let after: Vec<db::Party> = primary.iter().cloned().chain(secondaries.clone()).collect();
    parties::check(app.db(), &rec.location_id, &after, &before).await?;
    // The people changed if the primary did, or who else is in the role did; the order
    // secondaries were sent in does not count.
    let unchanged = rec.primary == primary
        && crate::parties::same(
            &crate::parties::join(&rec.secondary_person_ids, &rec.secondary_others),
            &secondaries,
        );
    let (secondary_people, secondary_others) = crate::parties::split(&secondaries);
    let members_changed_at = if primary.is_none() {
        None
    } else if unchanged {
        rec.members_changed_at
    } else {
        Some(crate::clock::now_sec())
    };

    let note_ids = match &args.note_ids {
        Some(ids) => linked_notes::validate(app, &rec.location_id, ids, &rec.note_ids).await?,
        None => rec.note_ids.clone(),
    };
    let document_ids = match &args.document_ids {
        Some(ids) => {
            linked_documents::validate(app, &rec.location_id, ids, &rec.document_ids).await?
        }
        None => rec.document_ids.clone(),
    };
    linked_documents::check_total(&note_ids, &document_ids)?;
    linked_notes::add_refs(
        app,
        linked_notes::ON_CALL_ROLE,
        &rec.id,
        &rec.location_id,
        &linked_notes::added(&rec.note_ids, &note_ids),
    )
    .await?;
    linked_documents::add_refs(
        app,
        linked_documents::ON_CALL_ROLE,
        &rec.id,
        &rec.location_id,
        &linked_documents::added(&rec.document_ids, &document_ids),
    )
    .await?;
    let previous_notes = rec.note_ids.clone();
    let previous_documents = rec.document_ids.clone();

    let previous = (
        rec.primary
            .as_ref()
            .and_then(|p| p.person_id())
            .map(str::to_string),
        rec.secondary_person_ids.clone(),
    );
    let rec = app
        .db()
        .update_on_call_role(
            &rec.id,
            db::OnCallRoleUpdateShape::Fields {
                name: &name,
                description: &description,
                phone: phone.as_deref(),
                primary: primary.as_ref(),
                secondary_person_ids: &secondary_people,
                secondary_others: &secondary_others,
                members_changed_at,
                note_ids: &note_ids,
                document_ids: &document_ids,
                by: caller_id(ctx, &rec.location_id),
                expected_version,
            },
        )
        .await
        .map_err(|e| match e {
            db::Error::NotFound(_) => conflict(),
            e => e.into(),
        })?;
    linked_notes::drop_refs(
        app,
        linked_notes::ON_CALL_ROLE,
        &rec.id,
        &linked_notes::added(&rec.note_ids, &previous_notes),
    )
    .await;
    linked_documents::drop_refs(
        app,
        linked_documents::ON_CALL_ROLE,
        &rec.id,
        &linked_documents::added(&rec.document_ids, &previous_documents),
    )
    .await;
    notify_assigned(app, &rec, previous.0.as_deref(), &previous.1).await;
    Ok(OnCallRole::new(rec))
}

pub(super) async fn delete_on_call_role<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
) -> Result<ID> {
    let rec = load_role(ctx, app.db(), id).await?;
    app.db()
        .update_on_call_role(
            &rec.id,
            db::OnCallRoleUpdateShape::Delete {
                by: caller_id(ctx, &rec.location_id),
            },
        )
        .await
        .map_err(|e| match e {
            db::Error::NotFound(_) => ApiError::not_found("On-call role", id).into(),
            e => anyhow::Error::from(e),
        })?;
    linked_notes::drop_refs(
        app,
        linked_notes::ON_CALL_ROLE,
        &rec.id,
        &linked_notes::added(&[], &rec.note_ids),
    )
    .await;
    linked_documents::drop_refs(
        app,
        linked_documents::ON_CALL_ROLE,
        &rec.id,
        &linked_documents::added(&[], &rec.document_ids),
    )
    .await;
    Ok(ID(rec.id))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn member(person_id: &str) -> db::LocationMember {
        db::LocationMember {
            location_id: "loc".into(),
            person_id: person_id.into(),
            user_id: format!("user-{person_id}"),
            instance_id: "inst".into(),
            role: db::LocationRole::Member,
            created_at: 0,
            updated_at: 0,
        }
    }

    #[test]
    fn only_people_outside_the_unit_are_outsiders() {
        let members = [member("a"), member("b")];
        assert_eq!(first_outsider(&["a", "b"], &members), None);
        assert_eq!(first_outsider(&[], &members), None);
        assert_eq!(first_outsider(&["a", "x", "y"], &members), Some("x"));
        assert_eq!(first_outsider(&["a"], &[]), Some("a"));
    }
}
