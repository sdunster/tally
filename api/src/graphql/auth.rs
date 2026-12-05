use anyhow::Result;
use async_graphql::Context;
use async_graphql::ErrorExtensions;
use async_graphql::Guard;

use super::error::ApiError;
use crate::auth::AuthInfo;
use crate::db;

/// Build a guard-check failure carrying `extensions.code = "UNAUTHENTICATED"`.
/// Guard failures bypass the resolver entirely — there is no `anyhow::Result` for
/// an `ApiError` to ride through — so the code is set here directly rather than
/// via the central classification in `graphql::mod::RequestMetricsExtImpl`, which
/// only fills in a code when one isn't already present.
fn unauthenticated(message: &str) -> async_graphql::Error {
    async_graphql::Error::new(message).extend_with(|_, e| e.set("code", "UNAUTHENTICATED"))
}

#[derive(Eq, PartialEq, Copy, Clone)]
pub(crate) enum AuthRequirement {
    /// A user signed in to Tally ([`AuthInfo::Member`]).
    Member,
    SuperUser,
}

pub(crate) struct AuthGuard {
    requirement: AuthRequirement,
}

impl AuthGuard {
    pub(crate) fn new(requirement: AuthRequirement) -> Self {
        Self { requirement }
    }
}

impl Guard for AuthGuard {
    async fn check(&self, ctx: &Context<'_>) -> async_graphql::Result<()> {
        let Some(AuthInfo::Member { is_super, .. }) = ctx.data_opt::<AuthInfo>() else {
            return Err(unauthenticated("Must sign in"));
        };
        match self.requirement {
            AuthRequirement::Member => Ok(()),
            AuthRequirement::SuperUser if *is_super => Ok(()),
            AuthRequirement::SuperUser => {
                Err(ApiError::forbidden("Only a super user can do that").into())
            }
        }
    }
}

/// Check the caller may use a location's shared tools: a member of it, in either role,
/// may read and write them. A super user has no special access here: writes record the
/// caller's person, and they have none at a location they don't belong to.
pub(crate) fn require_member_location(
    ctx: &Context<'_>,
    location_id: &str,
    refusal: &str,
) -> Result<()> {
    match ctx.data_opt::<AuthInfo>() {
        Some(auth) if auth.membership(location_id).is_some() => Ok(()),
        Some(_) => Err(ApiError::forbidden("Not authorized for this location").into()),
        None => Err(ApiError::forbidden(refusal).into()),
    }
}

/// Check the caller is an Admin of the location: may invite and remove people and change
/// its settings.
pub(crate) fn require_location_admin(ctx: &Context<'_>, location_id: &str) -> Result<()> {
    match ctx
        .data_opt::<AuthInfo>()
        .and_then(|auth| auth.membership(location_id))
    {
        Some(membership) if membership.role == db::LocationRole::Admin => Ok(()),
        _ => Err(ApiError::forbidden("Only a location admin can do that").into()),
    }
}

/// Check the caller may use the shared contacts in `scope`. A location's contacts are
/// like its other shared tools (see [`require_member_location`]). Instance-wide contacts
/// can be read by anyone with a person in the instance, but only changed (`write`) by a
/// super user who has one.
pub(crate) fn require_shared_contact_access(
    ctx: &Context<'_>,
    scope: db::SharedContactScope<'_>,
    write: bool,
) -> Result<()> {
    const REFUSAL: &str = "Contacts are only available in Tally";
    match scope {
        db::SharedContactScope::Location(id) => require_member_location(ctx, id, REFUSAL),
        db::SharedContactScope::Instance(instance_id) => match ctx.data_opt::<AuthInfo>() {
            Some(auth @ AuthInfo::Member { is_super, .. }) => {
                if auth.person_in_instance(instance_id).is_none() {
                    Err(ApiError::forbidden("Not authorized for this instance").into())
                } else if *is_super || !write {
                    Ok(())
                } else {
                    Err(
                        ApiError::forbidden("Only a super user can change instance-wide contacts")
                            .into(),
                    )
                }
            }
            None => Err(ApiError::forbidden(REFUSAL).into()),
        },
    }
}

/// Check the caller may use a location's Tasks (its shared to-do list): read them,
/// and also create, edit, complete and delete them and manage its task lists. See
/// [`require_member_location`].
pub(crate) fn require_task_access(ctx: &Context<'_>, location_id: &str) -> Result<()> {
    require_member_location(ctx, location_id, "Tasks are only available in Tally")
}

/// Check the caller may use a location's Checklists: read them, and also create, edit
/// and delete them. See [`require_member_location`].
pub(crate) fn require_checklist_access(ctx: &Context<'_>, location_id: &str) -> Result<()> {
    require_member_location(ctx, location_id, "Checklists are only available in Tally")
}

/// Check the caller may use a location's Notes (its shared notebook). See
/// [`require_member_location`].
pub(crate) fn require_note_access(ctx: &Context<'_>, location_id: &str) -> Result<()> {
    require_member_location(ctx, location_id, "Notes are only available in Tally")
}

/// Check the caller may use a list of documents: for now only a unit's, by its members.
/// Instance-wide documents are not built yet, so their scope is refused.
pub(crate) fn require_document_access(
    ctx: &Context<'_>,
    scope: db::DocumentScope<'_>,
) -> Result<()> {
    match scope {
        db::DocumentScope::Location(id) => {
            require_member_location(ctx, id, "Documents are only available in Tally")
        }
        db::DocumentScope::Instance(_) => {
            Err(ApiError::forbidden("Instance-wide documents aren't available yet").into())
        }
    }
}

/// Check the caller may use a location's Map (its shared map pins and layers). See
/// [`require_member_location`].
pub(crate) fn require_map_access(ctx: &Context<'_>, location_id: &str) -> Result<()> {
    require_member_location(ctx, location_id, "The map is only available in Tally")
}

/// Check the caller may use a location's On Call roles. See [`require_member_location`].
pub(crate) fn require_on_call_access(ctx: &Context<'_>, location_id: &str) -> Result<()> {
    require_member_location(ctx, location_id, "On Call is only available in Tally")
}

/// Check the caller may use a location's Equipment register, log and reservations. See
/// [`require_member_location`].
pub(crate) fn require_equipment_access(ctx: &Context<'_>, location_id: &str) -> Result<()> {
    require_member_location(ctx, location_id, "Equipment is only available in Tally")
}

/// Check the caller may upload and complete assets (photos and, later, files) for a
/// location. See [`require_member_location`].
pub(crate) fn require_asset_access(ctx: &Context<'_>, location_id: &str) -> Result<()> {
    require_member_location(ctx, location_id, "Uploads are only available in Tally")
}

/// Check the caller may see and add to a location's Photos. See [`require_member_location`].
pub(crate) fn require_photo_access(ctx: &Context<'_>, location_id: &str) -> Result<()> {
    require_member_location(ctx, location_id, "Photos are only available in Tally")
}

/// Check the caller may use a location's Calendar. See [`require_member_location`].
pub(crate) fn require_calendar_access(ctx: &Context<'_>, location_id: &str) -> Result<()> {
    require_member_location(ctx, location_id, "The calendar is only available in Tally")
}

/// Check the caller may use a location's meetings (Agendas). See [`require_member_location`].
pub(crate) fn require_meeting_access(ctx: &Context<'_>, location_id: &str) -> Result<()> {
    require_member_location(ctx, location_id, "Agendas are only available in Tally")
}

/// Check the caller may use location sharing ("Locate") at a location: share their own
/// position with it, and see who is sharing there. See [`require_member_location`].
pub(crate) fn require_location_share_access(ctx: &Context<'_>, location_id: &str) -> Result<()> {
    require_member_location(
        ctx,
        location_id,
        "Location sharing is only available in Tally",
    )
}
