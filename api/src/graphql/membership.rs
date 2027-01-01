//! Instances, who belongs to a location, and invitations to join one. The rules for
//! accepting an invite are in [`crate::invites`]; creating and joining units without
//! one (join requests and join codes) are in [`crate::join`].

use anyhow::Result;
use async_graphql::{Context, Enum, ID, Object, SimpleObject};
use std::sync::Arc;

use super::auth::{require_location_admin, require_member_location};
use super::error::ApiError;
use super::query::Person;
use crate::app::{App, HasDb, HasMail};
use crate::auth::AuthInfo;
use crate::db::{self, InstanceStore, JoinStore, LocationStore, UserStore};
use crate::{invites, join};

#[derive(SimpleObject, Clone, Debug)]
pub struct TallyInstance {
    pub id: ID,
    pub name: String,
    /// The optional parts of Tally turned on for this instance, which a client offers
    /// only when listed.
    pub features: Vec<InstanceFeature>,
    /// What to tell someone who scans a unit's join code without the app: how to sign in
    /// to this organisation. Null when none was set.
    pub join_instructions: Option<String>,
}

impl From<db::Instance> for TallyInstance {
    fn from(i: db::Instance) -> Self {
        Self {
            id: ID(i.id),
            name: i.name,
            features: i.features.into_iter().map(Into::into).collect(),
            join_instructions: i.join_instructions,
        }
    }
}

/// An optional part of Tally, off unless an instance turns it on.
#[derive(Enum, Copy, Clone, Eq, PartialEq, Debug)]
pub enum InstanceFeature {
    /// Signing in and out of a unit (the Sign in app).
    SignIn,
    /// The unit's WiFi networks (the WiFi app).
    Wifi,
    /// Downloading the member and unit directories into Contacts and Units.
    ContactSync,
    /// Readiness checks (the Readiness app).
    Readiness,
}

impl From<InstanceFeature> for db::InstanceFeature {
    fn from(f: InstanceFeature) -> Self {
        match f {
            InstanceFeature::SignIn => db::InstanceFeature::SignIn,
            InstanceFeature::Wifi => db::InstanceFeature::Wifi,
            InstanceFeature::ContactSync => db::InstanceFeature::ContactSync,
            InstanceFeature::Readiness => db::InstanceFeature::Readiness,
        }
    }
}

impl From<db::InstanceFeature> for InstanceFeature {
    fn from(f: db::InstanceFeature) -> Self {
        match f {
            db::InstanceFeature::SignIn => InstanceFeature::SignIn,
            db::InstanceFeature::Wifi => InstanceFeature::Wifi,
            db::InstanceFeature::ContactSync => InstanceFeature::ContactSync,
            db::InstanceFeature::Readiness => InstanceFeature::Readiness,
        }
    }
}

/// A person's role at a location.
#[derive(Enum, Copy, Clone, Eq, PartialEq, Debug)]
#[graphql(name = "LocationRole")]
pub enum LocationRoleInput {
    Admin,
    Member,
}

impl From<LocationRoleInput> for db::LocationRole {
    fn from(role: LocationRoleInput) -> Self {
        match role {
            LocationRoleInput::Admin => db::LocationRole::Admin,
            LocationRoleInput::Member => db::LocationRole::Member,
        }
    }
}

impl From<db::LocationRole> for LocationRoleInput {
    fn from(role: db::LocationRole) -> Self {
        match role {
            db::LocationRole::Admin => LocationRoleInput::Admin,
            db::LocationRole::Member => LocationRoleInput::Member,
        }
    }
}

/// Someone who belongs to a location.
#[derive(SimpleObject, Clone, Debug)]
pub struct LocationMemberEntry {
    pub person_id: ID,
    pub name: String,
    pub role: LocationRoleInput,
}

/// An invitation not yet accepted, as a location's Admins see it.
#[derive(SimpleObject, Clone, Debug)]
pub struct PendingInvite {
    pub id: ID,
    pub email: String,
    pub role: LocationRoleInput,
    pub created_at: i64,
    pub expires_at: i64,
}

impl From<db::LocationInvite> for PendingInvite {
    fn from(i: db::LocationInvite) -> Self {
        Self {
            id: ID(i.id),
            email: i.email,
            role: i.role.into(),
            created_at: i.created_at as i64,
            expires_at: i.expires_at as i64,
        }
    }
}

/// What an invite link is for, shown before accepting it.
#[derive(SimpleObject, Clone, Debug)]
pub struct TallyInvite {
    pub email: String,
    pub location_name: String,
    pub instance_name: String,
    pub role: LocationRoleInput,
    /// Whether accepting needs a name: this email has no person in the instance yet.
    pub needs_name: bool,
}

/// A request to join a unit that the caller made and is still waiting on.
#[derive(SimpleObject, Clone, Debug)]
pub struct MyJoinRequest {
    pub location_id: ID,
    pub location_name: String,
    pub created_at: i64,
}

/// Someone waiting for a unit's Admins to let them in.
#[derive(SimpleObject, Clone, Debug)]
pub struct JoinRequest {
    pub person_id: ID,
    pub name: String,
    pub email: String,
    pub created_at: i64,
}

/// A unit of an instance, as someone choosing one to join sees it. It says nothing of who
/// belongs.
#[derive(SimpleObject, Clone, Debug)]
pub struct InstanceLocation {
    pub id: ID,
    pub name: String,
    /// Whether the caller already belongs to it.
    pub viewer_is_member: bool,
    /// Whether the caller has a join request waiting there.
    pub viewer_has_requested: bool,
}

/// What a unit's join code is for, shown before joining with it.
#[derive(SimpleObject, Clone, Debug)]
pub struct JoinCodePreview {
    pub location_name: String,
    pub instance_name: String,
    /// The instance's instructions for signing in, if it set any.
    pub join_instructions: Option<String>,
    /// When the code stops working, in Unix seconds.
    pub expires_at: i64,
}

/// A new join code for a unit, to show as a QR code.
#[derive(SimpleObject, Clone, Debug)]
pub struct LocationJoinCode {
    /// The link the QR code holds: opened in Tally it joins the unit at once.
    pub url: String,
    /// When the code stops working, in Unix seconds. Ask for another before then.
    pub expires_at: i64,
}

/// One instance a signed-in user can join units in, and how far they have got.
pub struct TallyOnboarding<A: App + HasDb + Send + Sync> {
    instance: db::Instance,
    person: Option<db::Person>,
    join_requests: Vec<MyJoinRequest>,
    _marker: std::marker::PhantomData<A>,
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> TallyOnboarding<A> {
    /// The instance: one the user's email is accepted at, or where they already have a
    /// person.
    async fn instance(&self) -> TallyInstance {
        self.instance.clone().into()
    }

    /// The user's person in the instance. Null means they must give a name first
    /// (`createMyPerson`).
    async fn person(&self) -> Option<Person<A>> {
        self.person.clone().map(Person::new)
    }

    /// The requests to join units in this instance the user is waiting on, oldest first.
    async fn join_requests(&self) -> Vec<MyJoinRequest> {
        self.join_requests.clone()
    }
}

fn first<T>(rows: Vec<Option<T>>) -> Option<T> {
    rows.into_iter().next().flatten()
}

async fn load_location<A: HasDb>(app: &A, id: &str) -> Result<db::Location> {
    first(app.db().get_locations(&[id]).await?)
        .ok_or_else(|| ApiError::not_found("Location", id).into())
}

/// Body of `Query.instances`.
pub(super) async fn instances<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
) -> Result<Vec<TallyInstance>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let mut rows = app.db().list_instances().await?;
    rows.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(rows.into_iter().map(Into::into).collect())
}

/// The instances the caller has a person in, by name.
pub(super) async fn viewer_instances<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
) -> Result<Vec<TallyInstance>> {
    let Some(AuthInfo::Member { memberships, .. }) = ctx.data_opt::<AuthInfo>() else {
        return Ok(Vec::new());
    };
    let mut ids: Vec<&str> = memberships.iter().map(|m| m.instance_id.as_str()).collect();
    ids.sort_unstable();
    ids.dedup();
    let app = ctx.data_unchecked::<Arc<A>>();
    let mut rows: Vec<db::Instance> = app
        .db()
        .get_instances(&ids)
        .await?
        .into_iter()
        .flatten()
        .collect();
    rows.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(rows.into_iter().map(Into::into).collect())
}

/// Body of `Query.tallyInvite`. Null for a link that is unknown or has expired.
pub(super) async fn invite<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    token: &str,
) -> Result<Option<TallyInvite>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let Some(invite) = invites::read(app.db(), token).await? else {
        return Ok(None);
    };
    let location = load_location(&**app, &invite.location_id).await?;
    let instance = first(app.db().get_instances(&[&invite.instance_id]).await?)
        .ok_or_else(|| ApiError::not_found("Instance", &invite.instance_id))?;
    let needs_name = invites::needs_name(app.db(), &invite).await?;
    Ok(Some(TallyInvite {
        email: invite.email,
        location_name: location.name,
        instance_name: instance.name,
        role: invite.role.into(),
        needs_name,
    }))
}

/// Body of `TallyLocation.members`, by name.
pub(super) async fn location_members<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
) -> Result<Vec<LocationMemberEntry>> {
    require_member_location(ctx, location_id, "Only available in Tally")?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let members = app.db().list_location_members(location_id).await?;
    let ids: Vec<&str> = members.iter().map(|m| m.person_id.as_str()).collect();
    let people = app.db().get_persons(&ids).await?;
    let mut entries: Vec<LocationMemberEntry> = members
        .iter()
        .zip(people)
        .filter_map(|(m, p)| {
            let p = p.filter(|p| p.deleted.is_none())?;
            Some(LocationMemberEntry {
                person_id: ID(p.id),
                name: p.name,
                role: m.role.into(),
            })
        })
        .collect();
    entries.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(entries)
}

/// Body of `TallyLocation.pendingInvites`. Admins only.
pub(super) async fn location_invites<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
) -> Result<Vec<PendingInvite>> {
    require_location_admin(ctx, location_id)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let now = crate::clock::now_sec();
    let mut rows = app.db().list_location_invites(location_id).await?;
    rows.retain(|i| now < i.expires_at);
    rows.sort_by(|a, b| a.email.cmp(&b.email));
    Ok(rows.into_iter().map(Into::into).collect())
}

/// Body of `inviteToLocation`.
pub(super) async fn invite_to_location<A: HasDb + HasMail>(
    ctx: &Context<'_>,
    app: &A,
    location_id: &str,
    email: &str,
    role: LocationRoleInput,
) -> Result<PendingInvite> {
    require_location_admin(ctx, location_id)?;
    let location = load_location(app, location_id).await?;
    let person_id = super::tally::member_id(ctx, location_id)
        .ok_or_else(|| ApiError::forbidden("Only a location admin can do that"))?;
    let inviter = first(app.db().get_persons(&[person_id]).await?);
    Ok(
        invites::send(app, &location, inviter.as_ref(), email, role.into())
            .await?
            .into(),
    )
}

/// Body of `revokeLocationInvite`. Returns the invite's ID.
pub(super) async fn revoke_invite<A: HasDb>(ctx: &Context<'_>, app: &A, id: &str) -> Result<ID> {
    let invite = app
        .db()
        .get_location_invite(id)
        .await?
        .ok_or_else(|| ApiError::not_found("Invite", id))?;
    require_location_admin(ctx, &invite.location_id)?;
    app.db().delete_location_invite(id).await?;
    Ok(ID(id.to_string()))
}

/// Refuse a change that would leave the location with no Admin.
async fn refuse_last_admin<A: HasDb>(app: &A, location_id: &str, person_id: &str) -> Result<()> {
    let members = app.db().list_location_members(location_id).await?;
    let others = members
        .iter()
        .any(|m| m.person_id != person_id && m.role == db::LocationRole::Admin);
    let is_admin = members
        .iter()
        .any(|m| m.person_id == person_id && m.role == db::LocationRole::Admin);
    if is_admin && !others {
        return Err(ApiError::bad_request("A location needs at least one admin").into());
    }
    Ok(())
}

/// Body of `setLocationMemberRole`. Returns the person's ID.
pub(super) async fn set_member_role<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    location_id: &str,
    person_id: &str,
    role: LocationRoleInput,
) -> Result<ID> {
    require_location_admin(ctx, location_id)?;
    app.db()
        .get_location_member(location_id, person_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Member", person_id))?;
    if role == LocationRoleInput::Member {
        refuse_last_admin(app, location_id, person_id).await?;
    }
    app.db()
        .set_location_member_role(location_id, person_id, role.into())
        .await?;
    Ok(ID(person_id.to_string()))
}

/// Body of `removeLocationMember`: an Admin removing anyone, or someone leaving.
pub(super) async fn remove_member<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    location_id: &str,
    person_id: &str,
) -> Result<ID> {
    if super::tally::member_id(ctx, location_id) != Some(person_id) {
        require_location_admin(ctx, location_id)?;
    }
    refuse_last_admin(app, location_id, person_id).await?;
    app.db()
        .delete_location_member(location_id, person_id)
        .await?;
    Ok(ID(person_id.to_string()))
}

/// Body of `updateLocationName`.
pub(super) async fn update_location_name<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    location_id: &str,
    name: &str,
) -> Result<ID> {
    require_location_admin(ctx, location_id)?;
    let name = invites::validate_name(name).map_err(ApiError::bad_request)?;
    app.db()
        .update_location(location_id, db::LocationUpdateShape::Name { name: &name })
        .await?;
    Ok(ID(location_id.to_string()))
}

/// Body of `updateMyName`: the caller's name in one instance, or in the only one they
/// have when `instanceId` is left out. Returns the person's ID.
pub(super) async fn update_my_name<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    instance_id: Option<&str>,
    name: &str,
) -> Result<ID> {
    let person_id = super::tally::viewer_person(ctx, instance_id)
        .ok_or_else(|| ApiError::bad_request("You don't belong to that instance"))?
        .to_string();
    let name = invites::validate_name(name).map_err(ApiError::bad_request)?;
    app.db()
        .update_person(
            &person_id,
            db::PersonUpdate {
                name: Some(&name),
                ..Default::default()
            },
        )
        .await?;
    Ok(ID(person_id))
}

/// Body of `updateMyMobile`: the caller's mobile number in one instance, or in the only
/// one they have when `instanceId` is left out. Blank removes it. Returns the person's ID.
pub(super) async fn update_my_mobile<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    instance_id: Option<&str>,
    mobile: Option<&str>,
) -> Result<ID> {
    let person_id = super::tally::viewer_person(ctx, instance_id)
        .ok_or_else(|| ApiError::bad_request("You don't belong to that instance"))?
        .to_string();
    let mobile = crate::on_call::validate_phone(mobile.unwrap_or_default())
        .map_err(ApiError::bad_request)?;
    app.db()
        .update_person(
            &person_id,
            db::PersonUpdate {
                mobile: Some(mobile.as_deref()),
                ..Default::default()
            },
        )
        .await?;
    Ok(ID(person_id))
}

/// Body of `createInstance`.
pub(super) async fn create_instance<A: HasDb>(app: &A, name: &str) -> Result<TallyInstance> {
    let name = invites::validate_name(name).map_err(ApiError::bad_request)?;
    Ok(app.db().create_instance(None, &name).await?.into())
}

/// Body of `setInstanceFeatures`: replace an instance's features.
pub(super) async fn set_instance_features<A: HasDb>(
    app: &A,
    instance_id: &str,
    features: Vec<InstanceFeature>,
) -> Result<TallyInstance> {
    let features = features.into_iter().map(Into::into).collect();
    app.db()
        .set_instance_features(instance_id, &features)
        .await?;
    first(app.db().get_instances(&[instance_id]).await?)
        .map(Into::into)
        .ok_or_else(|| ApiError::not_found("Instance", instance_id).into())
}

/// Body of `createLocation`: a new location in an instance, inviting its first Admin.
pub(super) async fn create_location<A: HasDb + HasMail>(
    app: &A,
    instance_id: &str,
    name: &str,
    first_admin_email: &str,
) -> Result<ID> {
    first(app.db().get_instances(&[instance_id]).await?)
        .ok_or_else(|| ApiError::not_found("Instance", instance_id))?;
    let name = invites::validate_name(name).map_err(ApiError::bad_request)?;
    let location = app.db().create_location(instance_id, &name, None).await?;
    invites::send(
        app,
        &location,
        None,
        first_admin_email,
        db::LocationRole::Admin,
    )
    .await?;
    Ok(ID(location.id))
}

// ── Joining without an invite ────────────────────────────────────────────────

fn caller_user_id<'a>(ctx: &'a Context<'_>) -> Result<&'a str> {
    match ctx.data_opt::<AuthInfo>() {
        Some(AuthInfo::Member { user_id, .. }) => Ok(user_id),
        None => Err(ApiError::forbidden("Only available in Tally").into()),
    }
}

/// The caller's join requests, oldest first, with the names of the units.
async fn my_requests<H: db::Handler>(
    db: &H,
    user_id: &str,
) -> Result<Vec<(db::LocationJoinRequest, String)>> {
    let mut requests = db.list_join_requests_for_user(user_id).await?;
    requests.sort_by(|a, b| {
        a.created_at
            .cmp(&b.created_at)
            .then_with(|| a.location_id.cmp(&b.location_id))
    });
    let ids: Vec<&str> = requests.iter().map(|r| r.location_id.as_str()).collect();
    let locations = db.get_locations(&ids).await?;
    Ok(requests
        .into_iter()
        .zip(locations)
        .filter_map(|(r, l)| {
            let l = l.filter(|l| l.enabled)?;
            Some((r, l.name))
        })
        .collect())
}

/// Body of `TallyViewer.onboarding`.
pub(super) async fn viewer_onboarding<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    user_id: &str,
    email: &str,
) -> Result<Vec<TallyOnboarding<A>>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let instances = join::onboarding(app.db(), user_id, email).await?;
    let requests = my_requests(app.db(), user_id).await?;
    Ok(instances
        .into_iter()
        .map(|(instance, person)| {
            let join_requests = requests
                .iter()
                .filter(|(r, _)| r.instance_id == instance.id)
                .map(|(r, name)| MyJoinRequest {
                    location_id: ID(r.location_id.clone()),
                    location_name: name.clone(),
                    created_at: r.created_at as i64,
                })
                .collect();
            TallyOnboarding {
                instance,
                person,
                join_requests,
                _marker: Default::default(),
            }
        })
        .collect())
}

/// Body of `Query.instanceLocations`: the instance's enabled units, by name, for someone
/// with a person in it.
pub(super) async fn instance_locations<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    instance_id: &str,
) -> Result<Vec<InstanceLocation>> {
    let user_id = caller_user_id(ctx)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    join::require_person(app.db(), user_id, instance_id).await?;
    let auth = ctx.data_opt::<AuthInfo>();
    let requested: std::collections::HashSet<String> = app
        .db()
        .list_join_requests_for_user(user_id)
        .await?
        .into_iter()
        .map(|r| r.location_id)
        .collect();
    let mut locations: Vec<db::Location> = app
        .db()
        .list_locations_for_instance(instance_id)
        .await?
        .into_iter()
        .filter(|l| l.enabled)
        .collect();
    locations.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.id.cmp(&b.id)));
    Ok(locations
        .into_iter()
        .map(|l| InstanceLocation {
            viewer_is_member: auth.is_some_and(|a| a.membership(&l.id).is_some()),
            viewer_has_requested: requested.contains(&l.id),
            id: ID(l.id),
            name: l.name,
        })
        .collect())
}

/// Body of `Query.locationJoinCode`. Null for a code that is unknown or has expired.
pub(super) async fn join_code_preview<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    token: &str,
) -> Result<Option<JoinCodePreview>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let Some(code) = join::read_code(app.db(), token).await? else {
        return Ok(None);
    };
    let Some(location) =
        first(app.db().get_locations(&[&code.location_id]).await?).filter(|l| l.enabled)
    else {
        return Ok(None);
    };
    let Some(instance) = first(app.db().get_instances(&[&code.instance_id]).await?) else {
        return Ok(None);
    };
    Ok(Some(JoinCodePreview {
        location_name: location.name,
        instance_name: instance.name,
        join_instructions: instance.join_instructions,
        expires_at: code.expires_at as i64,
    }))
}

/// Body of `createMyPerson`.
pub(super) async fn create_my_person<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    instance_id: &str,
    name: &str,
) -> Result<db::Person> {
    let user = join::load_user(app.db(), caller_user_id(ctx)?).await?;
    join::create_my_person(app.db(), &user, instance_id, name).await
}

/// Body of `createMyLocation`.
pub(super) async fn create_my_location<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    instance_id: &str,
    name: &str,
) -> Result<db::Location> {
    join::create_my_location(app.db(), caller_user_id(ctx)?, instance_id, name).await
}

/// Body of `requestToJoinLocation`.
pub(super) async fn request_to_join<A: HasDb + HasMail + Sync>(
    ctx: &Context<'_>,
    app: &A,
    location_id: &str,
) -> Result<MyJoinRequest> {
    let (request, location) = join::request_to_join(app, caller_user_id(ctx)?, location_id).await?;
    Ok(MyJoinRequest {
        location_id: ID(request.location_id),
        location_name: location.name,
        created_at: request.created_at as i64,
    })
}

/// Body of `cancelJoinRequest`. Returns the location's ID.
pub(super) async fn cancel_join_request<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    location_id: &str,
) -> Result<ID> {
    join::cancel(app.db(), caller_user_id(ctx)?, location_id).await?;
    Ok(ID(location_id.to_string()))
}

/// Body of `TallyLocation.joinRequests`, oldest first. Admins only.
pub(super) async fn location_join_requests<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
) -> Result<Vec<JoinRequest>> {
    require_location_admin(ctx, location_id)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    Ok(join::list_requests(app.db(), location_id)
        .await?
        .into_iter()
        .map(|p| JoinRequest {
            person_id: ID(p.request.person_id),
            name: p.name,
            email: p.email,
            created_at: p.request.created_at as i64,
        })
        .collect())
}

/// Body of `approveJoinRequest`. Admins only. Returns the person's ID.
pub(super) async fn approve_join_request<A: HasDb + Sync>(
    ctx: &Context<'_>,
    app: &A,
    location_id: &str,
    person_id: &str,
) -> Result<ID> {
    require_location_admin(ctx, location_id)?;
    join::approve(app, location_id, person_id).await?;
    Ok(ID(person_id.to_string()))
}

/// Body of `declineJoinRequest`. Admins only. Returns the person's ID.
pub(super) async fn decline_join_request<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    location_id: &str,
    person_id: &str,
) -> Result<ID> {
    require_location_admin(ctx, location_id)?;
    join::decline(app.db(), location_id, person_id).await?;
    Ok(ID(person_id.to_string()))
}

/// Body of `createLocationJoinCode`. Admins only.
pub(super) async fn create_join_code<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    location_id: &str,
) -> Result<LocationJoinCode> {
    require_location_admin(ctx, location_id)?;
    let location = load_location(app, location_id).await?;
    let person_id = super::tally::member_id(ctx, location_id)
        .ok_or_else(|| ApiError::forbidden("Only a location admin can do that"))?;
    let (token, expires_at) = join::create_code(app.db(), &location, person_id).await?;
    Ok(LocationJoinCode {
        url: join::join_url(&crate::base_url::web_base_url(), &token),
        expires_at: expires_at as i64,
    })
}

/// Body of `joinLocationWithCode`.
pub(super) async fn join_with_code<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    token: &str,
) -> Result<db::Location> {
    join::join_with_code(app.db(), caller_user_id(ctx)?, token).await
}
