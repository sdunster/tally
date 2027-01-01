#![allow(clippy::too_many_arguments)]

use anyhow::{Result, anyhow};
use async_graphql::{Context, ID, MaybeUndefined, Object};
use std::sync::Arc;

use crate::app::{App, HasDb, HasMail, HasSesLoginAssertions, HasStorage};
use crate::db::AuthStore;

use super::agenda_items::{self, AgendaItem};
use super::assets::{self, Asset, AssetUpload, CreateAssetUploadInput};
use super::auth::{AuthGuard, AuthRequirement};
use super::calendar::{self, Calendar, CalendarColor, CalendarEvent, EventRepeat};
use super::checklists::{self, Checklist, ChecklistRun};
use super::documents::{self, Document, DocumentFolder};
use super::equipment::{self, Equipment, EquipmentStatus, EquipmentType};
use super::location_share::{self, LocationShare, LocationSharePositionInput};
use super::map::{self, MapLayer, MapPin, MapPinType};
use super::meetings::{self, Meeting};
use super::membership::{
    self, InstanceFeature, LocationJoinCode, LocationRoleInput, MyJoinRequest, PendingInvite,
    TallyInstance,
};
use super::notes::{self, Note, NoteFolder};
use super::notifications::{self, MarkNotificationsReadPayload};
use super::on_call::{self, OnCallRole};
use super::parties::PartyInput;
use super::photos::{self, Photo};
use super::push_devices::{self, PushPlatform, RegisterPushDeviceInput};
use super::query::Person;
use super::readiness::{
    self, CreateReadinessUploadInput, ReadinessCheck, ReadinessClass, ReadinessStepInput,
    ReadinessSubmission, SubmitReadinessCheckInput,
};
use super::reservations::{self, EquipmentReservation};
use super::seslogin_assertion::{self, SesLoginAssertion, SesLoginTarget};
use super::shared_contacts::{self, SharedContact};
use super::sop_notes;
use super::tally::TallyLocation;
use super::tasks::{self, Task, TaskList, TaskRecurrenceInput};

#[derive(async_graphql::SimpleObject)]
struct PasskeyChallenge {
    challenge_id: String,
    options_json: String,
}

pub struct MutationRoot<A: App + HasDb + HasMail + HasStorage + HasSesLoginAssertions + Send + Sync>
{
    pub(super) app: Arc<A>,
}

#[Object]
impl<A: App + HasDb + HasMail + HasStorage + HasSesLoginAssertions + Send + Sync + 'static>
    MutationRoot<A>
{
    /// A short-lived assertion, signed by Tally, to exchange at SESLogin for a token to
    /// sign in and out of attendance. Only for an NSW SES member signed in to Tally with
    /// their SES email, in an instance with the Sign in feature on. Tally sees none of
    /// the attendance data: the app talks to SESLogin directly. `target` picks the
    /// SESLogin site the assertion is for; omitted, the server's default.
    ///
    /// Any signed-in member who passes the checks above may name any target, so `target`
    /// is not restricted to developers. The app only offers the choice to developers (and
    /// on simulators, which the server can't tell), but the server doesn't need to
    /// enforce it: the assertion is still only for the caller's own verified email, and
    /// each SESLogin decides for itself whether to trust Tally's key.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn ses_login_assertion(
        &self,
        ctx: &Context<'_>,
        target: Option<SesLoginTarget>,
    ) -> Result<SesLoginAssertion> {
        seslogin_assertion::issue::<A>(ctx, target).await
    }

    /// Email an invitation to join a location. Admins only. Inviting the same email again
    /// replaces the earlier link.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn invite_to_location(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        email: String,
        #[graphql(default_with = "LocationRoleInput::Member")] role: LocationRoleInput,
    ) -> Result<PendingInvite> {
        membership::invite_to_location(ctx, self.app.as_ref(), &location_id, &email, role).await
    }

    /// Withdraw an invitation. Admins only.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn revoke_location_invite(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        membership::revoke_invite(ctx, self.app.as_ref(), &id).await
    }

    /// Email a code to prove the inbox an invite link was sent to. Needs no sign-in.
    async fn send_tally_invite_code(&self, token: String) -> Result<bool> {
        crate::invites::send_code(self.app.as_ref(), &token).await?;
        Ok(true)
    }

    /// Accept an invitation: `code` proves the inbox, and `name` is required when the
    /// invite's `needsName` is true. Returns the location's name. Needs no sign-in.
    async fn accept_tally_invite(
        &self,
        token: String,
        code: String,
        name: Option<String>,
    ) -> Result<String> {
        let location =
            crate::invites::accept(self.app.db(), &token, &code, name.as_deref()).await?;
        Ok(location.name)
    }

    /// Make the caller's person in an instance, with the name they give. Only for an email
    /// the instance accepts for sign-up; someone who already has a person there gets it
    /// back, not renamed.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_my_person(
        &self,
        ctx: &Context<'_>,
        instance_id: ID,
        name: String,
    ) -> Result<Person<A>> {
        Ok(Person::new(
            membership::create_my_person(ctx, self.app.as_ref(), &instance_id, &name).await?,
        ))
    }

    /// Create a unit in an instance the caller has a person in, and become its Admin. At
    /// most 3 a day per person. Names needn't be unique.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_my_location(
        &self,
        ctx: &Context<'_>,
        instance_id: ID,
        name: String,
    ) -> Result<TallyLocation<A>> {
        Ok(TallyLocation::new(
            membership::create_my_location(ctx, self.app.as_ref(), &instance_id, &name).await?,
        ))
    }

    /// Ask to join a unit, which tells its Admins. The caller needs a person in the unit's
    /// instance. Asking again returns the request already waiting.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn request_to_join_location(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
    ) -> Result<MyJoinRequest> {
        membership::request_to_join(ctx, self.app.as_ref(), &location_id).await
    }

    /// Withdraw the caller's own request to join a unit. Returns the unit's ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn cancel_join_request(&self, ctx: &Context<'_>, location_id: ID) -> Result<ID> {
        membership::cancel_join_request(ctx, self.app.as_ref(), &location_id).await
    }

    /// Let someone who asked to join in, as a Member, and tell them. Admins only. Returns
    /// the person's ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn approve_join_request(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        person_id: ID,
    ) -> Result<ID> {
        membership::approve_join_request(ctx, self.app.as_ref(), &location_id, &person_id).await
    }

    /// Turn down a request to join, without telling the person. Admins only. Returns the
    /// person's ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn decline_join_request(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        person_id: ID,
    ) -> Result<ID> {
        membership::decline_join_request(ctx, self.app.as_ref(), &location_id, &person_id).await
    }

    /// Make a join code for a unit, for its Admin's screen to show as a QR code. It works
    /// for 30 minutes, so ask for a fresh one before it runs out; any number may be live
    /// at once. Admins only.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_location_join_code(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
    ) -> Result<LocationJoinCode> {
        membership::create_join_code(ctx, self.app.as_ref(), &location_id).await
    }

    /// Join the unit a live join code is for, as a Member, with no approval. The caller
    /// needs a person in the unit's instance. A unit they already belong to is returned
    /// as it is.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn join_location_with_code(
        &self,
        ctx: &Context<'_>,
        token: String,
    ) -> Result<TallyLocation<A>> {
        Ok(TallyLocation::new(
            membership::join_with_code(ctx, self.app.as_ref(), &token).await?,
        ))
    }

    /// Change someone's role at a location. Admins only.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn set_location_member_role(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        person_id: ID,
        role: LocationRoleInput,
    ) -> Result<ID> {
        membership::set_member_role(ctx, self.app.as_ref(), &location_id, &person_id, role).await
    }

    /// Remove someone from a location: an Admin removing anyone, or anyone leaving. A
    /// location's last Admin can't be removed.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn remove_location_member(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        person_id: ID,
    ) -> Result<ID> {
        membership::remove_member(ctx, self.app.as_ref(), &location_id, &person_id).await
    }

    /// Rename a location. Admins only.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_location_name(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        name: String,
    ) -> Result<ID> {
        membership::update_location_name(ctx, self.app.as_ref(), &location_id, &name).await
    }

    /// Change the name the caller goes by in an instance. `instanceId` may be left out by
    /// someone with only one.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_my_name(
        &self,
        ctx: &Context<'_>,
        instance_id: Option<ID>,
        name: String,
    ) -> Result<ID> {
        membership::update_my_name(
            ctx,
            self.app.as_ref(),
            instance_id.as_ref().map(|id| id.as_str()),
            &name,
        )
        .await
    }

    /// Set the mobile number the caller shares with the members of their units in an
    /// instance; blank or null removes it. `instanceId` may be left out by someone with
    /// only one. Only digits, spaces, `()-` and a leading `+`, with 3 to 15 digits.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_my_mobile(
        &self,
        ctx: &Context<'_>,
        instance_id: Option<ID>,
        mobile: Option<String>,
    ) -> Result<ID> {
        membership::update_my_mobile(
            ctx,
            self.app.as_ref(),
            instance_id.as_ref().map(|id| id.as_str()),
            mobile.as_deref(),
        )
        .await
    }

    /// Create an instance. Super users only.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn create_instance(&self, name: String) -> Result<TallyInstance> {
        membership::create_instance(self.app.as_ref(), &name).await
    }

    /// Replace the optional parts of Tally an instance turns on. Super users only.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn set_instance_features(
        &self,
        instance_id: ID,
        features: Vec<InstanceFeature>,
    ) -> Result<TallyInstance> {
        membership::set_instance_features(self.app.as_ref(), &instance_id, features).await
    }

    /// Create a location in an instance and invite its first Admin. Super users only.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn create_location(
        &self,
        instance_id: ID,
        name: String,
        first_admin_email: String,
    ) -> Result<ID> {
        membership::create_location(self.app.as_ref(), &instance_id, &name, &first_admin_email)
            .await
    }

    /// Email a Tally sign-in code, if that email can sign in to Tally (see
    /// `tally_sign_in`). Always returns true to avoid email enumeration. Requires a
    /// valid Cloudflare Turnstile token.
    async fn request_tally_sign_in_code(
        &self,
        ctx: &Context<'_>,
        email: String,
        turnstile_token: String,
    ) -> bool {
        super::tally_sign_in::request_code(ctx, &*self.app, &email, &turnstile_token).await
    }

    /// Redeem a Tally sign-in code and authorize the app that opened the sign-in page,
    /// returning the URL (its redirect, with `code` and `state`) to send the browser
    /// to. Fails the same way for any wrong, expired or used-up code.
    async fn complete_tally_sign_in(
        &self,
        email: String,
        code: String,
        request: crate::tally_sign_in::AuthorizationRequest,
    ) -> Result<String> {
        super::tally_sign_in::complete(&*self.app, &email, &code, request).await
    }

    /// Redeem a Tally sign-in code. With `canSavePasskey` (the browser can make a
    /// passkey), someone with no passkey yet is offered one first: the answer is a
    /// `passkeyTicket` instead of the `redirectUrl`. Fails as `completeTallySignIn`
    /// does for a wrong code.
    async fn redeem_tally_sign_in_code(
        &self,
        email: String,
        code: String,
        request: crate::tally_sign_in::AuthorizationRequest,
        can_save_passkey: bool,
    ) -> Result<super::tally_sign_in::TallySignInStep> {
        crate::tally_sign_in::redeem(&*self.app, &email, &code, request, can_save_passkey)
            .await
            .map(Into::into)
    }

    /// Start saving a passkey with a sign-in ticket from `redeemTallySignInCode`:
    /// the user's who signed in, else the member's. Returns the options for
    /// `navigator.credentials.create`.
    async fn begin_tally_passkey_registration(
        &self,
        ctx: &Context<'_>,
        ticket: String,
    ) -> Result<PasskeyChallenge> {
        let webauthn = ctx.data_unchecked::<Arc<webauthn_rs::prelude::Webauthn>>();
        let challenge =
            crate::tally_sign_in::begin_passkey_registration(&*self.app, webauthn, &ticket).await?;
        Ok(PasskeyChallenge {
            challenge_id: challenge.challenge_id,
            options_json: challenge.options_json,
        })
    }

    /// Finish saving a passkey with a sign-in ticket. The ticket still has to be
    /// exchanged with `continueTallySignIn`.
    async fn finish_tally_passkey_registration(
        &self,
        ctx: &Context<'_>,
        ticket: String,
        challenge_id: String,
        credential_json: String,
    ) -> Result<bool> {
        let webauthn = ctx.data_unchecked::<Arc<webauthn_rs::prelude::Webauthn>>();
        crate::tally_sign_in::finish_passkey_registration(
            &*self.app,
            webauthn,
            &ticket,
            &challenge_id,
            &credential_json,
        )
        .await?;
        Ok(true)
    }

    /// Exchange a sign-in ticket for the URL to send the browser back to the app
    /// with, as `completeTallySignIn` returns. Uses the ticket up.
    async fn continue_tally_sign_in(&self, ticket: String) -> Result<String> {
        crate::tally_sign_in::continue_sign_in(&*self.app, &ticket).await
    }

    /// Sign in to Tally with a passkey: verify the assertion for a challenge from
    /// `beginPasskeyLogin` and authorize the app that opened the sign-in page as the
    /// passkey's owner, returning the URL to send the browser to as
    /// `completeTallySignIn` does. A user's passkey signs in as the member that
    /// user's email would.
    async fn complete_tally_passkey_sign_in(
        &self,
        ctx: &Context<'_>,
        challenge_id: String,
        credential_json: String,
        request: crate::tally_sign_in::AuthorizationRequest,
    ) -> Result<String> {
        let webauthn = ctx.data_unchecked::<Arc<webauthn_rs::prelude::Webauthn>>();
        crate::tally_sign_in::complete_with_passkey(
            &*self.app,
            webauthn,
            &challenge_id,
            &credential_json,
            request,
        )
        .await
    }

    /// Rename one of the passkeys that sign the signed-in member in to Tally
    /// (`TallyViewer.passkeys`). Tally members only; anyone else's passkey is
    /// `NOT_FOUND`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn rename_tally_passkey(
        &self,
        ctx: &Context<'_>,
        id: ID,
        name: String,
    ) -> Result<super::tally_passkeys::TallyPasskey> {
        super::tally_passkeys::rename(ctx, self.app.as_ref(), &id, &name).await
    }

    /// Delete one of the passkeys that sign the signed-in member in to Tally
    /// (`TallyViewer.passkeys`). Returns its ID. Tally members only; anyone else's
    /// passkey is `NOT_FOUND`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_tally_passkey(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        super::tally_passkeys::delete(ctx, self.app.as_ref(), &id).await
    }

    /// Sign one of the member's devices out of Tally (`TallyViewer.signIns`): its
    /// grant is deleted, so it can't refresh, and its access token stops working.
    /// This device's own may be revoked too. Returns its ID. Tally members only;
    /// anyone else's sign-in is `NOT_FOUND`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn revoke_tally_sign_in(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        super::tally_sign_ins::revoke(ctx, self.app.as_ref(), &id).await
    }

    /// Delete the signed-in user's account: their sign-in email, passkeys and every
    /// signed-in device, their unit memberships and join requests, any location they
    /// are sharing, and their name in every instance. What they added to a unit stays
    /// with the unit, shown as by a deleted member. `BAD_REQUEST` while they are the
    /// only Admin of a unit that has other members. Returns true; afterwards this
    /// device's token no longer works, so the app signs out.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_my_account(&self, ctx: &Context<'_>) -> Result<bool> {
        super::account::delete_my_account(ctx, self.app.as_ref()).await
    }

    /// A single-use, 10-minute ticket for adding a passkey from Tally: Tally opens
    /// `/tally/passkey#<ticket>` on the site it signs in to, which confirms an email with
    /// a code (`sendTallyPasskeySetupCode`, `verifyTallyPasskeySetupCode`) and then
    /// saves the passkey with `beginTallyPasskeySetup` and `finishTallyPasskeySetup`.
    /// The passkey is the user's. Tally members only.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn start_tally_passkey_setup(&self, ctx: &Context<'_>) -> Result<String> {
        super::tally_passkeys::start_setup(ctx, self.app.as_ref()).await
    }

    /// Email a Tally sign-in code to `email` for a ticket from
    /// `startTallyPasskeySetup`, if that email signs in as the ticket's member.
    /// Always `true` for a live ticket, so the answer says nothing about the email;
    /// `BAD_REQUEST` once the ticket has expired, been used, or its Tally sign-in has
    /// been revoked.
    async fn send_tally_passkey_setup_code(&self, ticket: String, email: String) -> Result<bool> {
        super::tally_passkeys::send_setup_code(&*self.app, &ticket, &email).await
    }

    /// Confirm the email for a passkey setup ticket with the code
    /// `sendTallyPasskeySetupCode` sent. `BAD_REQUEST` for a wrong, expired or
    /// used-up code.
    async fn verify_tally_passkey_setup_code(
        &self,
        ticket: String,
        email: String,
        code: String,
    ) -> Result<bool> {
        super::tally_passkeys::verify_setup_code(&*self.app, &ticket, &email, &code).await
    }

    /// Start saving a passkey with a ticket from `startTallyPasskeySetup`, once its
    /// email is confirmed (`BAD_REQUEST` before). Returns
    /// the options for `navigator.credentials.create`. The ticket is the
    /// authority; `BAD_REQUEST` once it has expired, been used, or its Tally
    /// sign-in has been revoked.
    async fn begin_tally_passkey_setup(
        &self,
        ctx: &Context<'_>,
        ticket: String,
    ) -> Result<PasskeyChallenge> {
        let webauthn = ctx.data_unchecked::<Arc<webauthn_rs::prelude::Webauthn>>();
        let challenge = super::tally_passkeys::begin_setup(&*self.app, webauthn, &ticket).await?;
        Ok(PasskeyChallenge {
            challenge_id: challenge.challenge_id,
            options_json: challenge.options_json,
        })
    }

    /// Finish saving a passkey with a ticket from `startTallyPasskeySetup`. Uses
    /// the ticket up and returns the URL to send the browser back to Tally with.
    async fn finish_tally_passkey_setup(
        &self,
        ctx: &Context<'_>,
        ticket: String,
        challenge_id: String,
        credential_json: String,
    ) -> Result<String> {
        let webauthn = ctx.data_unchecked::<Arc<webauthn_rs::prelude::Webauthn>>();
        super::tally_passkeys::finish_setup(
            &*self.app,
            webauthn,
            &ticket,
            &challenge_id,
            &credential_json,
        )
        .await
    }

    /// Add a task to a location's shared to-do list. Any member who can use the
    /// unit in Tally may. `dueDate` (`YYYY-MM-DD`, Sydney) hides the
    /// task until that day; a recurring task with no date is due today.
    /// `assigneeParties` assigns it to up to 20 parties: the unit's members (who are
    /// notified), its own shared contacts and free-text names; with none it is the
    /// whole unit's. `assigneeIds` is the older form, members only (by person ID); give
    /// one or the other.
    /// `photoAssetIds` attaches up to 10 photos, in order: ready images uploaded for this
    /// unit (with `createAssetUpload`), or ones from its photo stream.
    /// `noteIds` links up to 10 of the unit's notes, in order (live notes only).
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_task(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        title: String,
        description: Option<String>,
        list_id: Option<ID>,
        due_date: Option<String>,
        recurrence: Option<TaskRecurrenceInput>,
        assignee_ids: Option<Vec<ID>>,
        assignee_parties: Option<Vec<PartyInput>>,
        photo_asset_ids: Option<Vec<ID>>,
        note_ids: Option<Vec<ID>>,
        document_ids: Option<Vec<ID>>,
    ) -> Result<Task<A>> {
        tasks::create_task(
            ctx,
            self.app.as_ref(),
            tasks::CreateTaskArgs {
                location_id,
                title,
                description,
                list_id,
                due_date,
                recurrence,
                assignee_ids,
                assignee_parties,
                photo_asset_ids,
                note_ids,
                document_ids,
            },
        )
        .await
    }

    /// Change an open task. Omitted arguments are left as they are; `null` clears
    /// `description`, `listId`, `dueDate` or `recurrence`. `assigneeParties` replaces
    /// who it is assigned to (an empty list unassigns everyone); members newly assigned
    /// are notified. `assigneeIds`, the older form, replaces only the members, keeping
    /// any contacts and free-text names. Fails with `CONFLICT` if the task is no longer at
    /// `expectedVersion`.
    /// `photoAssetIds` replaces the attached photos (an empty list removes them all;
    /// omitted, they are left as they are).
    /// `noteIds` replaces the linked notes (an empty list unlinks them all; omitted, they
    /// are left as they are). The notes themselves are never changed.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_task(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        title: Option<String>,
        description: MaybeUndefined<String>,
        list_id: MaybeUndefined<ID>,
        due_date: MaybeUndefined<String>,
        recurrence: MaybeUndefined<TaskRecurrenceInput>,
        assignee_ids: Option<Vec<ID>>,
        assignee_parties: Option<Vec<PartyInput>>,
        photo_asset_ids: Option<Vec<ID>>,
        note_ids: Option<Vec<ID>>,
        document_ids: Option<Vec<ID>>,
    ) -> Result<Task<A>> {
        tasks::update_task(
            ctx,
            self.app.as_ref(),
            tasks::UpdateTaskArgs {
                id,
                expected_version,
                title,
                description,
                list_id,
                due_date,
                recurrence,
                assignee_ids,
                assignee_parties,
                photo_asset_ids,
                note_ids,
                document_ids,
            },
        )
        .await
    }

    /// Complete a task. A recurring task stays open, due again its interval after
    /// today; any other task is done. Fails with `CONFLICT` if someone else completed
    /// or changed it since `expectedVersion` was read.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn complete_task(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
    ) -> Result<Task<A>> {
        tasks::complete_task(ctx, self.app.as_ref(), &id, expected_version).await
    }

    /// Delete a task. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_task(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        tasks::delete_task(ctx, self.app.as_ref(), &id).await
    }

    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_task_list(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        name: String,
    ) -> Result<TaskList<A>> {
        tasks::create_task_list(ctx, self.app.as_ref(), &location_id, &name).await
    }

    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn rename_task_list(
        &self,
        ctx: &Context<'_>,
        id: ID,
        name: String,
    ) -> Result<TaskList<A>> {
        tasks::rename_task_list(ctx, self.app.as_ref(), &id, &name).await
    }

    /// Delete a task list. Its tasks stay on the location. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_task_list(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        tasks::delete_task_list(ctx, self.app.as_ref(), &id).await
    }

    /// Add a checklist to a location: a named list of things to check, such as a
    /// vehicle pre-start. Any member who can use the unit in Tally may. `items` are
    /// what to check, in order: 1 to 100 of them, one line each.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_checklist(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        name: String,
        description: Option<String>,
        items: Vec<String>,
    ) -> Result<Checklist<A>> {
        checklists::create_checklist(
            ctx,
            self.app.as_ref(),
            checklists::CreateChecklistArgs {
                location_id,
                name,
                description,
                items,
            },
        )
        .await
    }

    /// Change a checklist. Omitted arguments are left as they are; a `null`
    /// description clears it, and `items` replaces every item. Fails with `CONFLICT`
    /// if the checklist is no longer at `expectedVersion`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_checklist(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        name: Option<String>,
        description: MaybeUndefined<String>,
        items: Option<Vec<String>>,
    ) -> Result<Checklist<A>> {
        checklists::update_checklist(
            ctx,
            self.app.as_ref(),
            checklists::UpdateChecklistArgs {
                id,
                expected_version,
                name,
                description,
                items,
            },
        )
        .await
    }

    /// Delete a checklist. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_checklist(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        checklists::delete_checklist(ctx, self.app.as_ref(), &id).await
    }

    /// Start working through a checklist: a new run with a copy of its name and
    /// items, none checked. Any member who can use the unit in Tally may, and several
    /// runs of one checklist can be in progress at once.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn start_checklist(
        &self,
        ctx: &Context<'_>,
        checklist_id: ID,
    ) -> Result<ChecklistRun<A>> {
        checklists::start_checklist(ctx, self.app.as_ref(), &checklist_id).await
    }

    /// Check (or with `checked: false`, clear) the item at `index` of a run in
    /// progress. Any member of the unit may, not only who started it. Fails with
    /// `CONFLICT` once the run is finished.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn set_checklist_run_item(
        &self,
        ctx: &Context<'_>,
        id: ID,
        index: i32,
        checked: bool,
    ) -> Result<ChecklistRun<A>> {
        checklists::set_checklist_run_item(ctx, self.app.as_ref(), &id, index, checked).await
    }

    /// Finish a run, whether or not every item is checked. It can't be changed
    /// afterwards. Fails with `CONFLICT` if it is already finished.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn finish_checklist_run(&self, ctx: &Context<'_>, id: ID) -> Result<ChecklistRun<A>> {
        checklists::finish_checklist_run(ctx, self.app.as_ref(), &id).await
    }

    /// Delete a run, in progress or finished. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_checklist_run(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        checklists::delete_checklist_run(ctx, self.app.as_ref(), &id).await
    }

    /// Start uploading a JPEG or WebP image from Tally: creates a pending asset and
    /// returns a form to POST the file to (fields in order, then the file as a part
    /// named `file` last). Call `completeAssetUpload` once it is posted. Fails
    /// `RATE_LIMITED` after 200 uploads in a Sydney day, and `BAD_REQUEST` for a file
    /// type or size that isn't accepted or on an environment with no upload storage.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_asset_upload(
        &self,
        ctx: &Context<'_>,
        input: CreateAssetUploadInput,
    ) -> Result<AssetUpload<A>> {
        assets::create_asset_upload(ctx, self.app.as_ref(), input).await
    }

    /// Check the file arrived intact and make the asset ready. Completing an asset that
    /// is already ready returns it. `BAD_REQUEST` if the file hasn't arrived or isn't
    /// the image that was described.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn complete_asset_upload(&self, ctx: &Context<'_>, id: ID) -> Result<Asset<A>> {
        assets::complete_asset_upload(ctx, self.app.as_ref(), &id).await
    }

    /// Add a ready image the caller uploaded to a unit's photo stream. `NOT_FOUND` for
    /// an unknown asset, `BAD_REQUEST` if it isn't complete or belongs to another unit,
    /// `FORBIDDEN` if someone else uploaded it, `RATE_LIMITED` after 100 photos at the
    /// unit in a Sydney day.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_photo(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        asset_id: ID,
    ) -> Result<Photo<A>> {
        photos::create_photo(ctx, self.app.as_ref(), &location_id, &asset_id).await
    }

    /// Remove a photo from the stream for everyone now; it is deleted within seven days.
    /// There is no undo. `NOT_FOUND` if it is unknown or already hidden.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn hide_photo(&self, ctx: &Context<'_>, id: ID) -> Result<Photo<A>> {
        photos::hide_photo(ctx, self.app.as_ref(), &id).await
    }

    /// Add a note to a location's shared notebook. Any member who can use the
    /// unit in Tally may.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_note(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        title: String,
        content: Option<String>,
        folder_id: Option<ID>,
    ) -> Result<Note<A>> {
        notes::create_note(
            ctx,
            self.app.as_ref(),
            notes::CreateNoteArgs {
                location_id,
                title,
                content,
                folder_id,
            },
        )
        .await
    }

    /// Change a note. Omitted arguments are left as they are; `null` takes it out of
    /// its folder. Fails with `CONFLICT` if the note is no longer at
    /// `expectedVersion`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_note(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        title: Option<String>,
        content: Option<String>,
        folder_id: MaybeUndefined<ID>,
    ) -> Result<Note<A>> {
        notes::update_note(
            ctx,
            self.app.as_ref(),
            notes::UpdateNoteArgs {
                id,
                expected_version,
                title,
                content,
                folder_id,
            },
        )
        .await
    }

    /// Link one of the unit's notes as its standard operating procedure for a Tally
    /// screen, replacing any note linked there, or unlink the place with `noteId: null`.
    /// `BAD_REQUEST` if the note does not exist, is deleted or is another unit's. Any
    /// member who can use the unit in Tally may. Returns the unit, for `sopNotes`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn set_sop_note(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        place: sop_notes::SopPlace,
        note_id: Option<ID>,
    ) -> Result<TallyLocation<A>> {
        sop_notes::set_sop_note(ctx, self.app.as_ref(), &location_id, place.into(), note_id).await
    }

    /// Add a document (beta) to a unit's list. With `assetId` (a ready PDF uploaded with
    /// `createAssetUpload`) it is a PDF, titled after its file unless `title` is given,
    /// with `content` as its description; otherwise a note, which needs a `title`. Any
    /// member may. Fails with `QUOTA_EXCEEDED` when the unit's PDFs have no room.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_document(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        title: Option<String>,
        content: Option<String>,
        folder_id: Option<ID>,
        asset_id: Option<ID>,
    ) -> Result<Document<A>> {
        documents::create_document(
            ctx,
            self.app.as_ref(),
            documents::CreateDocumentArgs {
                location_id,
                title,
                content,
                folder_id,
                asset_id,
            },
        )
        .await
    }

    /// Change a document. Omitted arguments are left as they are; a `null` folder takes
    /// it out of its folder. Fails with `CONFLICT` if it is no longer at
    /// `expectedVersion`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_document(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        title: Option<String>,
        content: Option<String>,
        folder_id: MaybeUndefined<ID>,
    ) -> Result<Document<A>> {
        documents::update_document(
            ctx,
            self.app.as_ref(),
            documents::UpdateDocumentArgs {
                id,
                expected_version,
                title,
                content,
                folder_id,
            },
        )
        .await
    }

    /// Give a PDF document a new file (a ready PDF uploaded for its unit), keeping its
    /// title, description, links and history.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn replace_document_file(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        asset_id: ID,
    ) -> Result<Document<A>> {
        documents::replace_document_file(ctx, self.app.as_ref(), &id, expected_version, &asset_id)
            .await
    }

    /// Move a document to Recently deleted, from which it can be restored for 30 days.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_document(&self, ctx: &Context<'_>, id: ID) -> Result<Document<A>> {
        documents::delete_document(ctx, self.app.as_ref(), &id).await
    }

    /// Bring a document back from Recently deleted.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn restore_document(&self, ctx: &Context<'_>, id: ID) -> Result<Document<A>> {
        documents::restore_document(ctx, self.app.as_ref(), &id).await
    }

    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_document_folder(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        name: String,
    ) -> Result<DocumentFolder<A>> {
        documents::create_document_folder(ctx, self.app.as_ref(), &location_id, &name).await
    }

    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn rename_document_folder(
        &self,
        ctx: &Context<'_>,
        id: ID,
        name: String,
    ) -> Result<DocumentFolder<A>> {
        documents::rename_document_folder(ctx, self.app.as_ref(), &id, &name).await
    }

    /// Delete a document folder. Its documents stay on the list, unfiled. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_document_folder(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        documents::delete_document_folder(ctx, self.app.as_ref(), &id).await
    }

    /// Delete a note. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_note(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        notes::delete_note(ctx, self.app.as_ref(), &id).await
    }

    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_note_folder(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        name: String,
    ) -> Result<NoteFolder<A>> {
        notes::create_note_folder(ctx, self.app.as_ref(), &location_id, &name).await
    }

    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn rename_note_folder(
        &self,
        ctx: &Context<'_>,
        id: ID,
        name: String,
    ) -> Result<NoteFolder<A>> {
        notes::rename_note_folder(ctx, self.app.as_ref(), &id, &name).await
    }

    /// Delete a note folder. Its notes stay on the location. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_note_folder(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        notes::delete_note_folder(ctx, self.app.as_ref(), &id).await
    }

    /// Add a piece of equipment to a location's register, logged in `status` (in
    /// service unless given) with an optional `comment`. Any member who can use the
    /// unit in Tally may.
    /// `photoAssetIds` attaches up to 10 photos, in order: ready images uploaded for this
    /// unit (with `createAssetUpload`), or ones from its photo stream.
    /// `noteIds` links up to 10 of the unit's notes, in order (live notes only).
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_equipment(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        #[graphql(name = "type")] equipment_type: EquipmentType,
        name: String,
        description: Option<String>,
        #[graphql(default_with = "EquipmentStatus::InService")] status: EquipmentStatus,
        comment: Option<String>,
        photo_asset_ids: Option<Vec<ID>>,
        note_ids: Option<Vec<ID>>,
        document_ids: Option<Vec<ID>>,
    ) -> Result<Equipment<A>> {
        equipment::create_equipment(
            ctx,
            self.app.as_ref(),
            equipment::CreateEquipmentArgs {
                location_id,
                equipment_type,
                name,
                description,
                status,
                comment,
                photo_asset_ids,
                note_ids,
                document_ids,
            },
        )
        .await
    }

    /// Edit a piece of equipment's type, name, description or photos; omitted arguments
    /// are left as they are. The status is changed with `changeEquipmentStatus`. Fails
    /// with `CONFLICT` if it is no longer at `expectedVersion`.
    /// `photoAssetIds` replaces the attached photos (an empty list removes them all;
    /// omitted, they are left as they are).
    /// `noteIds` replaces the linked notes (an empty list unlinks them all; omitted, they
    /// are left as they are). The notes themselves are never changed.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_equipment(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        #[graphql(name = "type")] equipment_type: Option<EquipmentType>,
        name: Option<String>,
        description: Option<String>,
        photo_asset_ids: Option<Vec<ID>>,
        note_ids: Option<Vec<ID>>,
        document_ids: Option<Vec<ID>>,
    ) -> Result<Equipment<A>> {
        equipment::update_equipment(
            ctx,
            self.app.as_ref(),
            equipment::UpdateEquipmentArgs {
                id,
                expected_version,
                equipment_type,
                name,
                description,
                photo_asset_ids,
                note_ids,
                document_ids,
            },
        )
        .await
    }

    /// Delete a piece of equipment. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_equipment(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        equipment::delete_equipment(ctx, self.app.as_ref(), &id).await
    }

    /// Change a piece of equipment's status, logging it with `comment` saying why
    /// (required). Fails with `CONFLICT` if someone else changed it at the same moment.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn change_equipment_status(
        &self,
        ctx: &Context<'_>,
        id: ID,
        status: EquipmentStatus,
        comment: String,
    ) -> Result<Equipment<A>> {
        equipment::change_equipment_status(ctx, self.app.as_ref(), &id, status, &comment).await
    }

    /// Log that you have checked a piece of equipment, with an optional comment. The
    /// status is unchanged.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn check_equipment(
        &self,
        ctx: &Context<'_>,
        id: ID,
        comment: Option<String>,
    ) -> Result<Equipment<A>> {
        equipment::check_equipment(ctx, self.app.as_ref(), &id, comment.as_deref()).await
    }

    /// Reserve one or more pieces of a location's equipment from `startTime` to
    /// `endTime` (Unix seconds; the end must be in the future). It is for the up to 20
    /// `reservedForParties`: the unit's members (the caller among them or not), its own
    /// shared contacts and free-text names, such as someone outside the organisation;
    /// with none, the caller. The older `reservedForMemberIds` (members) and
    /// `reservedFor` (text) name one or the other, not both, and can't be given with
    /// `reservedForParties`. Overlapping another
    /// reservation is allowed: read `conflicts` on the result to warn about it. Any member
    /// who can use the unit in Tally may.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_equipment_reservation(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        equipment_ids: Vec<ID>,
        start_time: i64,
        end_time: i64,
        reserved_for: Option<String>,
        reserved_for_member_ids: Option<Vec<ID>>,
        reserved_for_parties: Option<Vec<PartyInput>>,
        description: Option<String>,
    ) -> Result<EquipmentReservation<A>> {
        reservations::create_reservation(
            ctx,
            self.app.as_ref(),
            reservations::CreateReservationArgs {
                location_id,
                equipment_ids,
                start_time,
                end_time,
                reserved_for,
                reserved_for_member_ids,
                reserved_for_parties,
                description,
            },
        )
        .await
    }

    /// Change a reservation; omitted arguments are left as they are. Who it is for
    /// changes when `reservedForParties`, `reservedFor` or `reservedForMemberIds` is
    /// given, decided as on create, so an empty `reservedForParties`, or `reservedFor:
    /// null` or blank with no members, makes it the caller's. A changed time range must end in the future. Fails with `CONFLICT` if it is no longer at `expectedVersion`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_equipment_reservation(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        equipment_ids: Option<Vec<ID>>,
        start_time: Option<i64>,
        end_time: Option<i64>,
        reserved_for: MaybeUndefined<String>,
        reserved_for_member_ids: Option<Vec<ID>>,
        reserved_for_parties: Option<Vec<PartyInput>>,
        description: Option<String>,
    ) -> Result<EquipmentReservation<A>> {
        reservations::update_reservation(
            ctx,
            self.app.as_ref(),
            reservations::UpdateReservationArgs {
                id,
                expected_version,
                equipment_ids,
                start_time,
                end_time,
                reserved_for,
                reserved_for_member_ids,
                reserved_for_parties,
                description,
            },
        )
        .await
    }

    /// Cancel (delete) a reservation. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_equipment_reservation(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        reservations::delete_reservation(ctx, self.app.as_ref(), &id).await
    }

    /// Add a pin to a location's shared map, optionally of a `type` (a plain pin
    /// without). Any member who can use the unit in Tally may.
    /// `photoAssetIds` attaches up to 10 photos, in order: ready images uploaded for this
    /// unit (with `createAssetUpload`), or ones from its photo stream.
    /// `noteIds` links up to 10 of the unit's notes, in order (live notes only).
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_map_pin(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        title: String,
        latitude: f64,
        longitude: f64,
        address: Option<String>,
        note: Option<String>,
        layer_id: Option<ID>,
        #[graphql(name = "type")] pin_type: Option<MapPinType>,
        photo_asset_ids: Option<Vec<ID>>,
        note_ids: Option<Vec<ID>>,
        document_ids: Option<Vec<ID>>,
    ) -> Result<MapPin<A>> {
        map::create_map_pin(
            ctx,
            self.app.as_ref(),
            map::CreateMapPinArgs {
                location_id,
                title,
                latitude,
                longitude,
                address,
                note,
                layer_id,
                pin_type,
                photo_asset_ids,
                note_ids,
                document_ids,
            },
        )
        .await
    }

    /// Change a map pin. Omitted arguments are left as they are; `layerId: null` takes
    /// it off its layer and `type: null` makes it a plain pin. Fails with `CONFLICT` if the pin is no longer at
    /// `expectedVersion`.
    /// `photoAssetIds` replaces the attached photos (an empty list removes them all;
    /// omitted, they are left as they are).
    /// `noteIds` replaces the linked notes (an empty list unlinks them all; omitted, they
    /// are left as they are). The notes themselves are never changed.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_map_pin(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        title: Option<String>,
        latitude: Option<f64>,
        longitude: Option<f64>,
        address: Option<String>,
        note: Option<String>,
        layer_id: MaybeUndefined<ID>,
        #[graphql(name = "type")] pin_type: MaybeUndefined<MapPinType>,
        photo_asset_ids: Option<Vec<ID>>,
        note_ids: Option<Vec<ID>>,
        document_ids: Option<Vec<ID>>,
    ) -> Result<MapPin<A>> {
        map::update_map_pin(
            ctx,
            self.app.as_ref(),
            map::UpdateMapPinArgs {
                id,
                expected_version,
                title,
                latitude,
                longitude,
                address,
                note,
                layer_id,
                pin_type,
                photo_asset_ids,
                note_ids,
                document_ids,
            },
        )
        .await
    }

    /// Delete a map pin. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_map_pin(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        map::delete_map_pin(ctx, self.app.as_ref(), &id).await
    }

    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_map_layer(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        name: String,
    ) -> Result<MapLayer<A>> {
        map::create_map_layer(ctx, self.app.as_ref(), &location_id, &name).await
    }

    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn rename_map_layer(
        &self,
        ctx: &Context<'_>,
        id: ID,
        name: String,
    ) -> Result<MapLayer<A>> {
        map::rename_map_layer(ctx, self.app.as_ref(), &id, &name).await
    }

    /// Delete a map layer. Its pins stay on the location's map. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_map_layer(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        map::delete_map_layer(ctx, self.app.as_ref(), &id).await
    }

    /// Add an event to a location's calendar, optionally in one of its calendars.
    /// Timed events take `startTime` and `endTime` (Unix seconds); all-day ones take
    /// `startDate` and optionally `endDate` (`YYYY-MM-DD`, inclusive; default one day).
    /// `repeat` makes it repeat daily or weekly, through `repeatUntil` or forever. Any
    /// member who can use the unit in Tally may.
    /// `noteIds` links up to 10 of the unit's notes, in order (live notes only).
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_calendar_event(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        calendar_id: Option<ID>,
        title: String,
        description: Option<String>,
        all_day: bool,
        start_time: Option<i64>,
        end_time: Option<i64>,
        start_date: Option<String>,
        end_date: Option<String>,
        repeat: Option<EventRepeat>,
        repeat_until: Option<String>,
        note_ids: Option<Vec<ID>>,
        document_ids: Option<Vec<ID>>,
    ) -> Result<CalendarEvent<A>> {
        calendar::create_event(
            ctx,
            self.app.as_ref(),
            calendar::CreateEventArgs {
                location_id,
                calendar_id,
                title,
                description,
                all_day,
                start_time,
                end_time,
                start_date,
                end_date,
                repeat,
                repeat_until,
                note_ids,
                document_ids,
            },
        )
        .await
    }

    /// Change an event, every occurrence of it. Omitted arguments are left as they are:
    /// `calendarId: null` takes it out of its calendar, `repeat: null` stops it
    /// repeating and `repeatUntil: null` makes it repeat forever. Giving a new start
    /// without an end keeps its length; changing `allDay` needs the new start. Fails
    /// with `CONFLICT` if it is no longer at `expectedVersion`.
    /// `noteIds` replaces the linked notes (an empty list unlinks them all; omitted, they
    /// are left as they are). The notes themselves are never changed.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_calendar_event(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        calendar_id: MaybeUndefined<ID>,
        title: Option<String>,
        description: Option<String>,
        all_day: Option<bool>,
        start_time: Option<i64>,
        end_time: Option<i64>,
        start_date: Option<String>,
        end_date: Option<String>,
        repeat: MaybeUndefined<EventRepeat>,
        repeat_until: MaybeUndefined<String>,
        note_ids: Option<Vec<ID>>,
        document_ids: Option<Vec<ID>>,
    ) -> Result<CalendarEvent<A>> {
        calendar::update_event(
            ctx,
            self.app.as_ref(),
            calendar::UpdateEventArgs {
                id,
                expected_version,
                calendar_id,
                title,
                description,
                all_day,
                start_time,
                end_time,
                start_date,
                end_date,
                repeat,
                repeat_until,
                note_ids,
                document_ids,
            },
        )
        .await
    }

    /// Delete an event, every occurrence of it. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_calendar_event(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        calendar::delete_event(ctx, self.app.as_ref(), &id).await
    }

    /// Add a meeting (Agendas) to a unit, planned for `startsAt` (Unix seconds). Any
    /// member who can use the unit in Tally may.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_meeting(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        title: String,
        description: Option<String>,
        starts_at: i64,
    ) -> Result<Meeting<A>> {
        meetings::create_meeting(
            ctx,
            self.app.as_ref(),
            meetings::CreateMeetingArgs {
                location_id,
                title,
                description,
                starts_at,
            },
        )
        .await
    }

    /// Change a meeting. Omitted arguments are left as they are. `startedAt` and
    /// `finishedAt` correct when it started and finished, once it has: they can't start
    /// or finish it, be in the future or be out of order (`BAD_REQUEST`). Fails with
    /// `CONFLICT` if it is no longer at `expectedVersion`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_meeting(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        title: Option<String>,
        description: Option<String>,
        starts_at: Option<i64>,
        started_at: Option<i64>,
        finished_at: Option<i64>,
    ) -> Result<Meeting<A>> {
        meetings::update_meeting(
            ctx,
            self.app.as_ref(),
            meetings::UpdateMeetingArgs {
                id,
                expected_version,
                title,
                description,
                starts_at,
                started_at,
                finished_at,
            },
        )
        .await
    }

    /// Delete a meeting. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_meeting(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        meetings::delete_meeting(ctx, self.app.as_ref(), &id).await
    }

    /// Start a meeting now: `startedAt` is set and its status becomes `IN_PROGRESS`. A
    /// finished meeting is reopened, keeping its original `startedAt`. One already in
    /// progress is refused with `BAD_REQUEST`. Fails with `CONFLICT` if it is no longer
    /// at `expectedVersion`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn start_meeting(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
    ) -> Result<Meeting<A>> {
        meetings::start_meeting(ctx, self.app.as_ref(), &id, expected_version).await
    }

    /// Finish a meeting that is in progress. Any other status is refused with
    /// `BAD_REQUEST`. Fails with `CONFLICT` if it is no longer at `expectedVersion`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn finish_meeting(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
    ) -> Result<Meeting<A>> {
        meetings::finish_meeting(ctx, self.app.as_ref(), &id, expected_version).await
    }

    /// Add a topic to a meeting's agenda (Agendas), at the end, at any status. `text`
    /// (Markdown as in Notes) is what it is about; a topic needs text or at least one
    /// link. The presenter (`presenterParty`: one of the unit's members, its own shared
    /// contacts or free text, such as a guest speaker) defaults to the caller;
    /// `noPresenter` is for a topic that is nobody's, and `presenterId` is the older,
    /// member-only form (give one of them). It may link up to ten each of the unit's tasks,
    /// equipment, on-call roles, calendar events, equipment reservations, photos (ready
    /// image assets) and notes
    /// (`taskIds`, `equipmentIds`, `onCallRoleIds`, `calendarEventIds`,
    /// `reservationIds`, `photoAssetIds`, `noteIds`), in the order given. Fails with
    /// `NOT_FOUND` if the meeting is missing or deleted and `BAD_REQUEST` for a link
    /// that is not usable or a topic with neither text nor a link.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_agenda_item(
        &self,
        ctx: &Context<'_>,
        meeting_id: ID,
        text: Option<String>,
        presenter_id: Option<ID>,
        presenter_party: Option<PartyInput>,
        no_presenter: Option<bool>,
        task_ids: Option<Vec<ID>>,
        equipment_ids: Option<Vec<ID>>,
        on_call_role_ids: Option<Vec<ID>>,
        calendar_event_ids: Option<Vec<ID>>,
        reservation_ids: Option<Vec<ID>>,
        photo_asset_ids: Option<Vec<ID>>,
        note_ids: Option<Vec<ID>>,
        document_ids: Option<Vec<ID>>,
    ) -> Result<AgendaItem<A>> {
        agenda_items::create_agenda_item(
            ctx,
            self.app.as_ref(),
            agenda_items::CreateAgendaItemArgs {
                meeting_id,
                text,
                presenter_id,
                presenter_party,
                no_presenter,
                task_ids,
                equipment_ids,
                on_call_role_ids,
                calendar_event_ids,
                reservation_ids,
                photo_asset_ids,
                note_ids,
                document_ids,
            },
        )
        .await
    }

    /// Change a topic. Omitted arguments are left as they are; `noPresenter`
    /// clears the presenter. A list of links replaces the topic's (`[]` clears it); ones
    /// already linked may stay whatever has become of them. A topic must keep text or at least
    /// one link (else `BAD_REQUEST`). Fails with `CONFLICT` if it is no longer at
    /// `expectedVersion`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_agenda_item(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        text: Option<String>,
        presenter_id: Option<ID>,
        presenter_party: Option<PartyInput>,
        no_presenter: Option<bool>,
        task_ids: Option<Vec<ID>>,
        equipment_ids: Option<Vec<ID>>,
        on_call_role_ids: Option<Vec<ID>>,
        calendar_event_ids: Option<Vec<ID>>,
        reservation_ids: Option<Vec<ID>>,
        photo_asset_ids: Option<Vec<ID>>,
        note_ids: Option<Vec<ID>>,
        document_ids: Option<Vec<ID>>,
    ) -> Result<AgendaItem<A>> {
        agenda_items::update_agenda_item(
            ctx,
            self.app.as_ref(),
            agenda_items::UpdateAgendaItemArgs {
                id,
                expected_version,
                text,
                presenter_id,
                presenter_party,
                no_presenter,
                task_ids,
                equipment_ids,
                on_call_role_ids,
                calendar_event_ids,
                reservation_ids,
                photo_asset_ids,
                note_ids,
                document_ids,
            },
        )
        .await
    }

    /// Delete a topic. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_agenda_item(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        agenda_items::delete_agenda_item(ctx, self.app.as_ref(), &id).await
    }

    /// Put a meeting's topics in the order of `itemIds`, which must name exactly its
    /// live topics, each once (else `BAD_REQUEST`). Returns them in the new order.
    /// Fails with `CONFLICT` if a topic changed while this ran.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn reorder_agenda_items(
        &self,
        ctx: &Context<'_>,
        meeting_id: ID,
        item_ids: Vec<ID>,
    ) -> Result<Vec<AgendaItem<A>>> {
        agenda_items::reorder_agenda_items(ctx, self.app.as_ref(), &meeting_id, item_ids).await
    }

    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_calendar(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        name: String,
        color: CalendarColor,
    ) -> Result<Calendar<A>> {
        calendar::create_calendar(ctx, self.app.as_ref(), &location_id, &name, color).await
    }

    /// Rename a calendar or change its colour; omitted arguments are left as they are.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_calendar(
        &self,
        ctx: &Context<'_>,
        id: ID,
        name: Option<String>,
        color: Option<CalendarColor>,
    ) -> Result<Calendar<A>> {
        calendar::update_calendar(ctx, self.app.as_ref(), &id, name.as_deref(), color).await
    }

    /// Delete a calendar. Its events stay, in no calendar. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_calendar(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        calendar::delete_calendar(ctx, self.app.as_ref(), &id).await
    }

    /// Share your position with a location's members for `durationMinutes` (5, 15, 30
    /// or 60), saying how often you will send it (`intervalSeconds`, 60 to 300).
    /// Replaces any share you already have. Any member who can use the unit in
    /// Tally may.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn start_location_share(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        duration_minutes: i32,
        interval_seconds: i32,
        position: LocationSharePositionInput,
    ) -> Result<LocationShare<A>> {
        location_share::start_location_share(
            ctx,
            self.app.as_ref(),
            location_share::StartLocationShareArgs {
                location_id,
                duration_minutes,
                interval_seconds,
                position,
            },
        )
        .await
    }

    /// Send your latest position for your share. Fails with `NOT_FOUND` once it has
    /// ended or been stopped: stop sending then.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_location_share(
        &self,
        ctx: &Context<'_>,
        position: LocationSharePositionInput,
    ) -> Result<LocationShare<A>> {
        location_share::update_location_share(ctx, self.app.as_ref(), position).await
    }

    /// Stop sharing your position; it stops showing straight away. False if you
    /// weren't sharing.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn stop_location_share(&self, ctx: &Context<'_>) -> Result<bool> {
        location_share::stop_location_share(ctx, self.app.as_ref()).await
    }

    /// Mark some of your notifications read (at most 200 IDs). One that is already read,
    /// or is not yours, is ignored. Returns how many you still have unread.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn mark_notifications_read(
        &self,
        ctx: &Context<'_>,
        ids: Vec<ID>,
        instance_id: Option<ID>,
    ) -> Result<MarkNotificationsReadPayload> {
        notifications::mark_notifications_read(
            ctx,
            self.app.as_ref(),
            ids,
            instance_id.as_ref().map(|id| id.as_str()),
        )
        .await
    }

    /// Mark all your notifications read. Returns how many you still have unread (usually
    /// none).
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn mark_all_notifications_read(
        &self,
        ctx: &Context<'_>,
        instance_id: Option<ID>,
    ) -> Result<MarkNotificationsReadPayload> {
        notifications::mark_all_notifications_read(
            ctx,
            self.app.as_ref(),
            instance_id.as_ref().map(|id| id.as_str()),
        )
        .await
    }

    /// Push your notifications to this device: the app calls it with the token the OS
    /// gave it, whenever it starts signed in with notifications allowed. Registered to
    /// you and this sign-in, so signing out stops its pushes. Registering a token again
    /// (or from another account on the same phone) replaces it.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn register_push_device(
        &self,
        ctx: &Context<'_>,
        input: RegisterPushDeviceInput,
    ) -> Result<bool> {
        push_devices::register(ctx, self.app.as_ref(), input).await
    }

    /// Stop pushing to this device. False if it wasn't registered to you.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn unregister_push_device(
        &self,
        ctx: &Context<'_>,
        platform: PushPlatform,
        token: String,
    ) -> Result<bool> {
        push_devices::unregister(ctx, self.app.as_ref(), platform, &token).await
    }

    /// Add an on-call role (e.g. Duty Officer) to a location, optionally with the people
    /// in it. Anyone in it needs a primary. `primaryParty` and the up to 20
    /// `secondaryParties` may be the unit's members, its own shared contacts or free
    /// text; `primaryPersonId` and `secondaryPersonIds` are the older, member-only forms
    /// (give one form of each, not both). Any member who can use the unit in Tally may.
    /// `noteIds` links up to 10 of the unit's notes, in order (live notes only).
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_on_call_role(
        &self,
        ctx: &Context<'_>,
        location_id: ID,
        name: String,
        description: Option<String>,
        phone: Option<String>,
        primary_person_id: Option<ID>,
        primary_party: Option<PartyInput>,
        secondary_person_ids: Option<Vec<ID>>,
        secondary_parties: Option<Vec<PartyInput>>,
        note_ids: Option<Vec<ID>>,
        document_ids: Option<Vec<ID>>,
    ) -> Result<OnCallRole<A>> {
        on_call::create_on_call_role(
            ctx,
            self.app.as_ref(),
            on_call::CreateOnCallRoleArgs {
                location_id,
                name,
                description,
                phone,
                primary_person_id,
                primary_party,
                secondary_person_ids,
                secondary_parties,
                note_ids,
                document_ids,
            },
        )
        .await
    }

    /// Change an on-call role, or who is in it. Omitted arguments are left as they are;
    /// `phone: null` removes the number and `primaryParty: null` (with
    /// `secondaryParties: []`) empties the role. `secondaryPersonIds`, the older form,
    /// replaces only the member secondaries, keeping contacts and texts while there is
    /// a primary. Fails with `CONFLICT` if the role is
    /// no longer at `expectedVersion`.
    /// `noteIds` replaces the linked notes (an empty list unlinks them all; omitted, they
    /// are left as they are). The notes themselves are never changed.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_on_call_role(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        name: Option<String>,
        description: Option<String>,
        phone: MaybeUndefined<String>,
        primary_person_id: MaybeUndefined<ID>,
        primary_party: MaybeUndefined<PartyInput>,
        secondary_person_ids: Option<Vec<ID>>,
        secondary_parties: Option<Vec<PartyInput>>,
        note_ids: Option<Vec<ID>>,
        document_ids: Option<Vec<ID>>,
    ) -> Result<OnCallRole<A>> {
        on_call::update_on_call_role(
            ctx,
            self.app.as_ref(),
            on_call::UpdateOnCallRoleArgs {
                id,
                expected_version,
                name,
                description,
                phone,
                primary_person_id,
                primary_party,
                secondary_person_ids,
                secondary_parties,
                note_ids,
                document_ids,
            },
        )
        .await
    }

    /// Delete an on-call role. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_on_call_role(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        on_call::delete_on_call_role(ctx, self.app.as_ref(), &id).await
    }

    /// Add a contact by hand: to a location's contacts (its Duty Officer phone, …), or,
    /// without `locationId`, to the statewide ones (the SOC, the EAP, …). Any member who
    /// can use the unit in Tally may add a unit's; only super users a statewide one.
    /// `phoneCanSms` is ignored without a phone.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_shared_contact(
        &self,
        ctx: &Context<'_>,
        location_id: Option<ID>,
        instance_id: Option<ID>,
        name: String,
        description: Option<String>,
        phone: Option<String>,
        phone_can_sms: Option<bool>,
        email: Option<String>,
    ) -> Result<SharedContact<A>> {
        shared_contacts::create_shared_contact(
            ctx,
            self.app.as_ref(),
            shared_contacts::CreateSharedContactArgs {
                location_id,
                instance_id,
                name,
                description,
                phone,
                phone_can_sms,
                email,
            },
        )
        .await
    }

    /// Change a shared contact. Omitted arguments are left as they are; `phone: null`
    /// and `email: null` remove them, and removing the phone turns `phoneCanSms` off.
    /// Fails with `CONFLICT` if the contact is no longer at `expectedVersion`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn update_shared_contact(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i32,
        name: Option<String>,
        description: Option<String>,
        phone: MaybeUndefined<String>,
        phone_can_sms: Option<bool>,
        email: MaybeUndefined<String>,
    ) -> Result<SharedContact<A>> {
        shared_contacts::update_shared_contact(
            ctx,
            self.app.as_ref(),
            shared_contacts::UpdateSharedContactArgs {
                id,
                expected_version,
                name,
                description,
                phone,
                phone_can_sms,
                email,
            },
        )
        .await
    }

    /// Delete a shared contact. Returns its ID.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn delete_shared_contact(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        shared_contacts::delete_shared_contact(ctx, self.app.as_ref(), &id).await
    }

    /// Add a type of equipment to an instance's readiness library. Super users only, as
    /// are all changes to the library.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn create_readiness_class(
        &self,
        ctx: &Context<'_>,
        instance_id: ID,
        name: String,
        description: Option<String>,
    ) -> Result<ReadinessClass<A>> {
        let description = description.unwrap_or_default();
        readiness::create_class(ctx, self.app.as_ref(), &instance_id, &name, &description).await
    }

    /// Change a type of equipment. Omitted arguments are left as they are. `CONFLICT` if
    /// it is no longer at `expectedVersion`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn update_readiness_class(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i64,
        name: Option<String>,
        description: Option<String>,
    ) -> Result<ReadinessClass<A>> {
        readiness::update_class(
            ctx,
            self.app.as_ref(),
            &id,
            expected_version,
            name,
            description,
        )
        .await
    }

    /// Delete a type of equipment that has no checks. Returns its ID. Submissions stay.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn delete_readiness_class(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        readiness::delete_class(ctx, self.app.as_ref(), &id).await
    }

    /// Add a check to a type of equipment, after its others unless `position` says.
    #[allow(clippy::too_many_arguments)]
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn create_readiness_check(
        &self,
        ctx: &Context<'_>,
        class_id: ID,
        name: String,
        description: Option<String>,
        position: Option<i64>,
        steps: Vec<ReadinessStepInput>,
    ) -> Result<ReadinessCheck<A>> {
        readiness::create_check(
            ctx,
            self.app.as_ref(),
            &class_id,
            readiness::CheckArgs {
                name: Some(name),
                description,
                position,
                steps: Some(steps),
            },
        )
        .await
    }

    /// Save a new version of a check, live at once. Omitted arguments are left as they
    /// are; `steps` replaces them all, and a step keeps its identity by its `id`. Earlier
    /// versions are kept for the submissions made with them. `CONFLICT` if the check is no
    /// longer at `expectedVersion`.
    #[allow(clippy::too_many_arguments)]
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn update_readiness_check(
        &self,
        ctx: &Context<'_>,
        id: ID,
        expected_version: i64,
        name: Option<String>,
        description: Option<String>,
        position: Option<i64>,
        steps: Option<Vec<ReadinessStepInput>>,
    ) -> Result<ReadinessCheck<A>> {
        readiness::update_check(
            ctx,
            self.app.as_ref(),
            &id,
            expected_version,
            readiness::CheckArgs {
                name,
                description,
                position,
                steps,
            },
        )
        .await
    }

    /// Delete a check. Returns its ID. Submissions of it stay, and still show its steps.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::SuperUser)")]
    async fn delete_readiness_check(&self, ctx: &Context<'_>, id: ID) -> Result<ID> {
        readiness::delete_check(ctx, self.app.as_ref(), &id).await
    }

    /// Start uploading a photo or video for Readiness, like `createAssetUpload`: post the
    /// file, then call `completeAssetUpload`. Anyone with a unit in the instance may, for a
    /// problem they report; only super users with `library: true`.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn create_readiness_upload(
        &self,
        ctx: &Context<'_>,
        input: CreateReadinessUploadInput,
    ) -> Result<AssetUpload<A>> {
        readiness::create_upload(ctx, self.app.as_ref(), input).await
    }

    /// Submit a completed readiness check. Anyone with a unit in the instance may.
    /// Submitting again with the same `key` returns the first submission. `BAD_REQUEST`,
    /// with a message fit to show, if something is missing.
    #[graphql(guard = "AuthGuard::new(AuthRequirement::Member)")]
    async fn submit_readiness_check(
        &self,
        ctx: &Context<'_>,
        input: SubmitReadinessCheckInput,
    ) -> Result<ReadinessSubmission<A>> {
        readiness::submit(ctx, self.app.as_ref(), input).await
    }

    /// Start a discoverable passkey login (no username required).
    /// Returns a JSON challenge to pass to the browser's WebAuthn API.
    async fn begin_passkey_login(&self, ctx: &Context<'_>) -> Result<PasskeyChallenge> {
        use webauthn_rs::prelude::*;

        let webauthn = ctx.data_unchecked::<Arc<Webauthn>>();
        let (rcr, auth_state) = webauthn
            .start_discoverable_authentication()
            .map_err(|e| anyhow!("Failed to start passkey login: {}", e))?;

        let options_json = serde_json::to_string(&rcr.public_key)
            .map_err(|e| anyhow!("Failed to serialize login options: {}", e))?;
        let state_json = serde_json::to_string(&auth_state)
            .map_err(|e| anyhow!("Failed to serialize auth state: {}", e))?;

        let challenge_id = nanoid::nanoid!(32);
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs();
        let expires_at = now + 5 * 60;

        self.app
            .db()
            .put_webauthn_state(
                &challenge_id,
                crate::passkey::LOGIN_STATE_KIND,
                None,
                &state_json,
                expires_at,
            )
            .await?;

        Ok(PasskeyChallenge {
            challenge_id,
            options_json,
        })
    }
}
