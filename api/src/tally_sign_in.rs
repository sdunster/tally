//! Tally sign-in: how users sign in to a member sign-in client (Tally;
//! [`crate::oauth_clients::Client::member_sign_in`]).
//!
//! The browser page (`web/src/tally/`) asks for an email, and the code it is sent is
//! redeemed straight for an OAuth authorization code ([`complete`]). Or it takes a
//! passkey instead ([`complete_with_passkey`]). An email signs in as the enabled user
//! with that email, and a passkey as the enabled user it is bound to. Nobody else is sent
//! a code, except through an invite link ([`crate::invites`]), which makes the account,
//! and an email at a domain an instance accepts ([`crate::signup`]): that gets a code
//! whether or not it has an account, so the page can't be used to learn which emails
//! exist, and redeeming the code makes the account. A disabled user is never re-created
//! or re-enabled.
//!
//! The token spans every instance the user has access to. Signing in with a code can
//! end in an offer to save a passkey ([`redeem`]): the page is given a sign-in ticket
//! instead of the app's redirect, saves a passkey with it, or doesn't, and then exchanges
//! it for the redirect ([`continue_sign_in`]).
//!
//! One email can be given a fixed code instead of a random one, through
//! [`REVIEW_SIGN_IN_VAR`], so App Store reviewers can sign in without the inbox. That
//! code is never emailed. Each sign-in with it is emailed to [`REVIEW_NOTIFY_VAR`], so a
//! leaked code is noticed.
//!
//! Every step logs its outcome (`tally sign-in: ...`), so someone who can't sign in can
//! be traced from the logs: the page never learns why a code wasn't sent. The code
//! itself is logged only in debug builds.

use anyhow::{Context, Result, anyhow};
use sha2::{Digest, Sha256};
use tracing::{info, warn};

use crate::app::{App, HasDb, HasMail};
use crate::auth::hash_token;
use crate::db::{self, AuthStore, EphemeralStore, LoginCodeAttempt};
use crate::graphql::error::ApiError;
use crate::mail::Handler as _;
use crate::oauth::DEFAULT_SCOPE;
use crate::oauth_clients::{Client, resolve_client};
use crate::oauth_http::{AuthCodePayload, OAUTH_CODE_STATE_KIND, OAUTH_CODE_TTL_S};

/// How long a code is valid.
pub const CODE_TTL_S: u64 = 10 * 60;
/// At most one code per email per this many seconds.
const RESEND_AFTER_S: u64 = 30;
/// How many times a code can be tried, right or wrong.
const MAX_ATTEMPTS: u64 = 5;
/// `<email>:<6 digits>`: that email is always sent that code. Unset or blank on every
/// environment but test.
pub const REVIEW_SIGN_IN_VAR: &str = "TALLY_REVIEW_SIGN_IN";
/// Where to email a notice of each sign-in as the [`REVIEW_SIGN_IN_VAR`] email. Unset or
/// blank sends none.
pub const REVIEW_NOTIFY_VAR: &str = "TALLY_REVIEW_NOTIFY_TO";

/// Who an email signs in as. See the module docs.
#[derive(Clone, Debug, PartialEq)]
pub struct Identity {
    pub user: db::User,
}

/// Who `email` signs in to Tally as, if anyone. See the module docs.
pub async fn identify<H: db::Handler>(db: &H, email: &str) -> db::Result<Option<Identity>> {
    let Some(id) = db.get_user_id_by_email(email).await? else {
        info!(email = %db::email_key(email), "tally sign-in: no user with this email");
        return Ok(None);
    };
    identify_id(db, &id).await
}

/// The enabled user with this ID, if any.
async fn identify_id<H: db::Handler>(db: &H, id: &str) -> db::Result<Option<Identity>> {
    let user = db.get_users(&[id]).await?.into_iter().next().flatten();
    if let Some(u) = &user
        && !u.enabled
    {
        info!(user_id = %u.id, "tally sign-in: the user is disabled, signing in as nobody");
    }
    Ok(user.filter(|u| u.enabled).map(|user| Identity { user }))
}

/// Who a passkey's owner signs in to Tally as, if anyone.
pub async fn identify_passkey_owner<H: db::Handler>(
    db: &H,
    owner: &db::PasskeyOwner,
) -> db::Result<Option<Identity>> {
    let db::PasskeyOwner::User(id) = owner;
    identify_id(db, id).await
}

/// The fixed code `config` (a [`REVIEW_SIGN_IN_VAR`] value) gives `email`, if any. A
/// malformed value gives nobody one, and is never quoted, since it holds the code.
pub fn review_code(config: &str, email: &str) -> Option<String> {
    let config = config.trim();
    if config.is_empty() {
        return None;
    }
    let parsed = config
        .rsplit_once(':')
        .filter(|(_, code)| code.len() == 6 && code.bytes().all(|b| b.is_ascii_digit()));
    let Some((review_email, code)) = parsed else {
        warn!("{REVIEW_SIGN_IN_VAR} is not <email>:<6 digits>; ignoring it");
        return None;
    };
    (db::email_key(review_email) == db::email_key(email)).then(|| code.to_string())
}

/// The notice of a sign-in as the review account, `(to, subject, body)`, when `email`
/// is the one `config` (a [`REVIEW_SIGN_IN_VAR`] value) names and `notify_to` (a
/// [`REVIEW_NOTIFY_VAR`] value) is set.
pub fn review_sign_in_notice(
    config: &str,
    notify_to: &str,
    email: &str,
    identity: &Identity,
    at: u64,
    ip: Option<&str>,
) -> Option<(String, String, String)> {
    let notify_to = notify_to.trim();
    if notify_to.is_empty() {
        return None;
    }
    review_code(config, email)?;
    let at = chrono::DateTime::from_timestamp(at as i64, 0)
        .unwrap_or_default()
        .with_timezone(&chrono_tz::Australia::Sydney)
        .format("%d %b %Y %H:%M:%S %Z");
    let body = format!(
        "The App Store review account just signed in to Tally.\n\nEmail: {}\nUser: {}\nTime: {at}\nIP: {}\n\nIf this wasn't a review, change {REVIEW_SIGN_IN_VAR}.",
        db::email_key(email),
        identity.user.id,
        ip.unwrap_or("unknown"),
    );
    Some((
        notify_to.to_string(),
        "Tally review account signed in".to_string(),
        body,
    ))
}

/// Email [`REVIEW_NOTIFY_VAR`] if `email` is the review account's. Best-effort: a
/// failure is logged and the sign-in goes ahead.
async fn notify_review_sign_in<A: HasMail>(app: &A, email: &str, identity: &Identity) {
    let config = std::env::var(REVIEW_SIGN_IN_VAR).unwrap_or_default();
    let notify_to = std::env::var(REVIEW_NOTIFY_VAR).unwrap_or_default();
    let ip = crate::request_context::current_ip();
    let Some((to, subject, body)) = review_sign_in_notice(
        &config,
        &notify_to,
        email,
        identity,
        crate::clock::now_sec(),
        ip.as_deref(),
    ) else {
        return;
    };
    info!("tally sign-in: review account signed in, notifying");
    if let Err(e) = app.mail().send_plain_text(&to, &subject, &body).await {
        warn!("Failed to send Tally review sign-in notice: {e:#}");
    }
}

fn code_hash(code: &str) -> String {
    hex::encode(Sha256::digest(code.trim().as_bytes()))
}

/// Whether `email` may be sent a code: it signs in as an enabled user ([`identify`]), or
/// has no account but is at a domain an instance accepts ([`crate::signup`]). A user who
/// exists but is disabled never qualifies, whatever their domain.
async fn can_be_sent_code<H: db::Handler>(db: &H, email: &str) -> Result<bool> {
    if db.get_user_id_by_email(email).await?.is_some() {
        return Ok(identify(db, email).await?.is_some());
    }
    Ok(!crate::signup::eligible_instances(db, email)
        .await?
        .is_empty())
}

/// Email a sign-in code to `email` if [`can_be_sent_code`]. Says nothing either way, so
/// it can't be used to test which emails can sign in.
pub async fn send_code<A: HasDb + HasMail>(app: &A, email: &str) -> Result<()> {
    if !can_be_sent_code(app.db(), email).await? {
        info!(email = %db::email_key(email), "tally sign-in: no one to send a code to");
        return Ok(());
    }
    deliver_code(app, email).await
}

/// The user with `email`, creating them if there is none. Two requests may race to create
/// the same user; the loser takes the winner's. The user may be disabled: the caller
/// checks.
pub async fn find_or_create_user<H: db::Handler>(db: &H, email: &str) -> Result<db::User> {
    let id = match db.get_user_id_by_email(email).await? {
        Some(id) => id,
        None => match db.create_user(email, false).await {
            Ok(user) => return Ok(user),
            // Lost a race with another request for the same email.
            Err(db::Error::Conflict(_)) => db
                .get_user_id_by_email(email)
                .await?
                .ok_or_else(|| anyhow!("User for {email} not found after conflict"))?,
            Err(e) => return Err(e.into()),
        },
    };
    db.get_users(&[&id])
        .await?
        .into_iter()
        .next()
        .flatten()
        .ok_or_else(|| anyhow!("User {id} not found"))
}

/// Email a code to `email` unless one was sent in the last [`RESEND_AFTER_S`]. A new
/// code replaces the last one, so an earlier email's code stops working.
pub async fn deliver_code<A: HasDb + HasMail>(app: &A, email: &str) -> Result<()> {
    let key = db::email_key(email);
    let now = crate::clock::now_sec();
    let review = std::env::var(REVIEW_SIGN_IN_VAR).unwrap_or_default();
    let fixed = review_code(&review, email);
    let is_review = fixed.is_some();
    let code = fixed.unwrap_or_else(|| crate::nonce::generate_code(6));
    let stored = app
        .db()
        .put_login_code(
            &key,
            &code_hash(&code),
            now + CODE_TTL_S,
            now,
            RESEND_AFTER_S,
        )
        .await?;
    if !stored {
        info!(email = %key, "tally sign-in: rate limit hit, not resending");
        return Ok(());
    }
    // Only in debug builds, so codes never reach production logs.
    #[cfg(debug_assertions)]
    info!("Tally sign-in code for email={key}: {code}");
    // The reviewers already have the fixed code, and nobody reads the review inbox.
    if is_review {
        info!(email = %key, "tally sign-in: review account's fixed code set, not emailing it");
        return Ok(());
    }

    let body = format!(
        "Your Tally sign-in code is: {code}\n\nThis code expires in 10 minutes. Do not share it.\n\nIf you did not request this code, you can ignore this email."
    );
    match app
        .mail()
        .send_plain_text(&key, "Your Tally sign-in code", &body)
        .await
    {
        Ok(()) => info!(email = %key, "tally sign-in: code sent"),
        Err(e) => warn!(email = %key, "Failed to send Tally sign-in code: {e:#}"),
    }
    Ok(())
}

/// Check `code` for `email`: true for the right code, which is used up, so only one
/// request gets true for it; false for a wrong, expired or used-up one. Every try counts
/// towards [`MAX_ATTEMPTS`]. A code that can't be tried any more is kept until it is
/// replaced or its TTL removes it, so [`RESEND_AFTER_S`] still applies.
pub async fn check_code<H: db::Handler>(db: &H, email: &str, code: &str) -> Result<bool> {
    let key = db::email_key(email);
    let now = crate::clock::now_sec();
    let record = match db.count_login_code_attempt(&key, now, MAX_ATTEMPTS).await? {
        LoginCodeAttempt::Counted(record) => record,
        LoginCodeAttempt::NoCode => {
            info!(email = %key, "tally sign-in: code refused, none is outstanding for this email");
            return Ok(false);
        }
        LoginCodeAttempt::Expired(record) => {
            info!(
                email = %key, expired_secs_ago = now - record.expires_at,
                "tally sign-in: code refused, it has expired"
            );
            return Ok(false);
        }
        LoginCodeAttempt::TooManyAttempts => {
            info!(email = %key, "tally sign-in: code refused, too many wrong attempts");
            return Ok(false);
        }
    };
    let hash = code_hash(code);
    if record.code_hash != hash {
        info!(
            email = %key, attempt = record.attempts, max_attempts = MAX_ATTEMPTS,
            "tally sign-in: code refused, it is wrong"
        );
        return Ok(false);
    }
    if !db.take_login_code(&key, &hash).await? {
        info!(email = %key, "tally sign-in: code refused, it has already been used");
        return Ok(false);
    }
    Ok(true)
}

/// Redeem `code` for `email`: who it signs in as, or `None` for a wrong, expired or
/// used-up code (or an email that no longer signs anyone in).
pub async fn redeem_code<H: db::Handler>(
    db: &H,
    email: &str,
    code: &str,
) -> Result<Option<Identity>> {
    if !check_code(db, email, code).await? {
        return Ok(None);
    }
    // A first sign-in from an email at an accepted domain makes the account. A user who
    // exists, even a disabled one, is never created again. The new user is used as is:
    // looking it up by email reads an index that can lag the write by a moment.
    let identity = match db.get_user_id_by_email(email).await? {
        Some(id) => identify_id(db, &id).await?,
        None if !crate::signup::eligible_instances(db, email)
            .await?
            .is_empty() =>
        {
            let user = find_or_create_user(db, email).await?;
            info!(
                email = %db::email_key(email), user_id = %user.id,
                "tally sign-in: made an account for an email at an accepted domain"
            );
            Some(user)
                .filter(|u| u.enabled)
                .map(|user| Identity { user })
        }
        None => {
            info!(email = %db::email_key(email), "tally sign-in: no user with this email");
            None
        }
    };
    if identity.is_none() {
        info!(
            email = %db::email_key(email),
            "tally sign-in: code was right, but the email no longer signs anyone in"
        );
    }
    Ok(identity)
}

/// The OAuth authorization request the sign-in page was opened with, as the app sent
/// it (camel-cased in GraphQL).
#[derive(async_graphql::InputObject, Clone, Debug, serde::Serialize, serde::Deserialize)]
#[graphql(name = "TallyAuthorizationInput")]
pub struct AuthorizationRequest {
    pub client_id: String,
    pub redirect_uri: String,
    pub code_challenge: String,
    pub code_challenge_method: String,
    pub scope: Option<String>,
    pub resource: Option<String>,
    pub state: Option<String>,
    /// Whether the person agreed to connect this app, which a dynamically registered
    /// client needs: nobody vouches for its name. Missing from a ticket saved before this.
    #[serde(default)]
    #[graphql(default)]
    pub approved: bool,
}

/// A checked request's client, and whether its redirect is an Expo Go development
/// build's (which only a developer may sign in to).
pub struct CheckedRequest {
    pub client: Client,
    pub is_development_build: bool,
}

/// Check the parts of a request that don't depend on who signs in: a client people sign in
/// to (a member sign-in client, or a dynamically registered one connecting to MCP), and one
/// of its redirects.
pub fn check_client<A: App>(
    app: &A,
    client_id: &str,
    redirect_uri: &str,
) -> Result<CheckedRequest> {
    let client = resolve_client(&app.server_secret().oauth_client_id_key(), client_id)
        .filter(|c| c.member_sign_in || !c.is_first_party())
        .ok_or_else(|| ApiError::bad_request("Unknown client"))?;
    let is_development_build = if client.allows_redirect_uri(redirect_uri) {
        false
    } else if client.allows_dev_redirect_uri(redirect_uri) {
        true
    } else {
        return Err(ApiError::bad_request("redirect_uri is not registered for this client").into());
    };
    Ok(CheckedRequest {
        client,
        is_development_build,
    })
}

/// Check everything about `request` that doesn't depend on who signs in: the
/// client and redirect ([`check_client`]), the resource, PKCE and scope.
fn check_request<A: App>(app: &A, request: &AuthorizationRequest) -> Result<CheckedRequest> {
    let checked = check_client(app, &request.client_id, &request.redirect_uri)?;
    if !checked.client.is_first_party() && !request.approved {
        return Err(ApiError::bad_request("This app needs your approval to connect").into());
    }
    if let Some(resource) = &request.resource
        && !checked.client.allows_resource_path(resource)
    {
        return Err(ApiError::bad_request("resource is not available to this client").into());
    }
    if request.code_challenge_method != "S256" {
        return Err(ApiError::bad_request("code_challenge_method must be S256").into());
    }
    // An S256 challenge is the unpadded base64url of a SHA-256 digest: 43 characters.
    if request.code_challenge.len() != 43
        || !request
            .code_challenge
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
    {
        return Err(ApiError::bad_request(
            "code_challenge does not look like a valid S256 challenge",
        )
        .into());
    }
    if let Some(scope) = &request.scope
        && scope != DEFAULT_SCOPE
    {
        return Err(ApiError::bad_request(format!("Unsupported scope: {scope:?}")).into());
    }
    Ok(checked)
}

/// Redeem `code` for `email` and mint an authorization code for `request`, returning
/// the URL to send the browser to (the client's redirect, with `code` and `state`).
pub async fn complete<A: App + HasDb + HasMail>(
    app: &A,
    email: &str,
    code: &str,
    request: AuthorizationRequest,
) -> Result<String> {
    let checked = check_request(app, &request).inspect_err(|e| log_refused_request(email, e))?;
    let identity = redeem_code(app.db(), email, code)
        .await?
        .ok_or_else(|| ApiError::bad_request("That code is wrong or has expired"))?;
    check_development_build(&checked, &identity)?;
    notify_review_sign_in(app, email, &identity).await;
    info!(
        email = %db::email_key(email), user_id = %identity.user.id,
        "tally sign-in: signed in with a code"
    );
    authorize(app, identity, checked, request).await
}

/// Log a sign-in refused before the code is looked at: the app's link was bad.
fn log_refused_request(email: &str, e: &anyhow::Error) {
    info!(email = %db::email_key(email), "tally sign-in: request refused: {e:#}");
}

/// `completeTallyPasskeySignIn`'s answer to a passkey that was refused
/// ([`crate::passkey::verify_login`]). A fault of ours is an error without an
/// [`ApiError`], for which the page says that signing in failed and to try again.
pub const PASSKEY_NOT_RECOGNISED: &str =
    "That passkey wasn't recognised. Try again, or sign in with your email.";
/// Its answer to a passkey whose owner signs in to Tally as nobody: a disabled or
/// deleted user.
pub const PASSKEY_NO_MEMBER: &str =
    "That passkey's account can't sign in to Tally any more. Sign in with your email instead.";

/// Verify a passkey sign-in (the challenge `beginPasskeyLogin` issued, and the
/// browser's assertion) and mint an authorization code for `request` as whoever the
/// passkey's owner signs in as ([`identify_passkey_owner`]). Returns the URL to send
/// the browser to, as [`complete`] does.
pub async fn complete_with_passkey<A: App + HasDb>(
    app: &A,
    webauthn: &webauthn_rs::prelude::Webauthn,
    challenge_id: &str,
    credential_json: &str,
    request: AuthorizationRequest,
) -> Result<String> {
    let checked = check_request(app, &request)?;
    let credential =
        crate::passkey::verify_login(app.db(), webauthn, challenge_id, credential_json)
            .await?
            .ok_or_else(|| ApiError::bad_request(PASSKEY_NOT_RECOGNISED))?;
    let identity = identify_passkey_owner(app.db(), &credential.owner)
        .await?
        .ok_or_else(|| {
            info!(
                passkey_id = %credential.id, owner = ?credential.owner,
                "tally sign-in: passkey refused, its owner signs in as nobody"
            );
            ApiError::bad_request(PASSKEY_NO_MEMBER)
        })?;
    check_development_build(&checked, &identity)?;
    info!(
        "tally sign-in: passkey {} signed in as user {}",
        credential.id, identity.user.id
    );
    authorize(app, identity, checked, request).await
}

/// Only a developer may sign in to a development build.
fn check_development_build(checked: &CheckedRequest, identity: &Identity) -> Result<()> {
    if checked.is_development_build && !identity.user.is_dev {
        info!(
            user_id = %identity.user.id,
            "tally sign-in: refused, a development build needs a developer account"
        );
        return Err(ApiError::forbidden(
            "This is a development build; only a developer account can sign in to it",
        )
        .into());
    }
    Ok(())
}

/// Mint an authorization code for `identity` and return the client's redirect URL
/// with `code` and `state`.
async fn authorize<A: HasDb>(
    app: &A,
    identity: Identity,
    checked: CheckedRequest,
    request: AuthorizationRequest,
) -> Result<String> {
    let authorization_code = crate::nonce::generate_nonce(32);
    let payload = AuthCodePayload {
        user_id: identity.user.id,
        client_id: request.client_id,
        client_name: checked.client.client_name,
        redirect_uri: request.redirect_uri.clone(),
        code_challenge: request.code_challenge,
        scope: request.scope,
        resource: request.resource,
    };
    app.db()
        .put_ephemeral_state(
            &crate::oauth_http::oauth_code_state_id(&hash_token(&authorization_code)),
            OAUTH_CODE_STATE_KIND,
            &serde_json::to_string(&payload).context("serializing authorization code payload")?,
            crate::clock::now_sec() + OAUTH_CODE_TTL_S,
        )
        .await?;

    let mut url = url::Url::parse(&request.redirect_uri)
        .map_err(|_| anyhow!("redirect_uri is not a valid URL"))?;
    url.query_pairs_mut()
        .append_pair("code", &authorization_code);
    if let Some(state) = &request.state {
        url.query_pairs_mut().append_pair("state", state);
    }
    Ok(url.to_string())
}

// ── Saving a passkey after a code ───────────────────────────────────────────

/// The `ephemeral_state` kind of a sign-in ticket.
pub const TICKET_STATE_KIND: &str = "tally_signin";
/// The `webauthn_state` kind of a passkey registration challenge made with one.
pub const REGISTRATION_STATE_KIND: &str = "tally_reg";
/// How long a ticket lasts: long enough to save a passkey, at a stretch.
pub const TICKET_TTL_S: u64 = 10 * 60;
/// What a passkey saved here is called, until its owner renames it.
pub const SAVED_PASSKEY_NAME: &str = "Saved at Tally sign-in";
/// The answer to a ticket that is unknown, expired or used.
pub const TICKET_EXPIRED: &str = "Your sign-in timed out. Start over to sign in again.";

/// What redeeming a code leads to.
#[derive(Debug, PartialEq)]
pub enum SignInStep {
    /// Back to the app, with this URL.
    Redirect(String),
    /// Offer to save a passkey, with this ticket, before going back.
    OfferPasskey { ticket: String },
}

/// Who signed in with a code, and the request they did it for: everything
/// [`continue_sign_in`] needs, so the authorization code is only minted then
/// (it would expire while the person decided).
#[derive(serde::Serialize, serde::Deserialize)]
struct Ticket {
    user_id: String,
    request: AuthorizationRequest,
}

fn ticket_state_id(ticket: &str) -> String {
    format!("{TICKET_STATE_KIND}_{}", hash_token(ticket))
}

/// Whose a passkey saved after signing in as `identity` is.
pub fn passkey_owner(identity: &Identity) -> db::PasskeyOwner {
    db::PasskeyOwner::User(identity.user.id.clone())
}

/// Whether `identity` has no passkey that signs in to Tally yet.
async fn has_no_passkey<H: db::Handler>(db: &H, identity: &Identity) -> db::Result<bool> {
    Ok(db
        .count_webauthn_credentials_by_owner(&passkey_owner(identity))
        .await?
        == 0)
}

/// Redeem `code` for `email`, as [`complete`] does, but when `can_save_passkey`
/// (the browser can make one) and the person has none yet, offer to save one
/// first: answer with a ticket instead of the app's redirect.
pub async fn redeem<A: App + HasDb + HasMail>(
    app: &A,
    email: &str,
    code: &str,
    request: AuthorizationRequest,
    can_save_passkey: bool,
) -> Result<SignInStep> {
    let checked = check_request(app, &request).inspect_err(|e| log_refused_request(email, e))?;
    let identity = redeem_code(app.db(), email, code)
        .await?
        .ok_or_else(|| ApiError::bad_request("That code is wrong or has expired"))?;
    check_development_build(&checked, &identity)?;
    notify_review_sign_in(app, email, &identity).await;

    let offer_passkey = can_save_passkey && has_no_passkey(app.db(), &identity).await?;
    info!(
        email = %db::email_key(email), user_id = %identity.user.id,
        can_save_passkey, offer_passkey,
        "tally sign-in: signed in with a code"
    );
    if !offer_passkey {
        return Ok(SignInStep::Redirect(
            authorize(app, identity, checked, request).await?,
        ));
    }
    let ticket = crate::nonce::generate_nonce(32);
    let payload = Ticket {
        user_id: identity.user.id,
        request,
    };
    app.db()
        .put_ephemeral_state(
            &ticket_state_id(&ticket),
            TICKET_STATE_KIND,
            &serde_json::to_string(&payload).context("serializing sign-in ticket")?,
            crate::clock::now_sec() + TICKET_TTL_S,
        )
        .await?;
    Ok(SignInStep::OfferPasskey { ticket })
}

/// The ticket, and who it signs in as now: its user, while still enabled.
async fn read_ticket<H: db::Handler>(db: &H, ticket: &str) -> Result<(Ticket, Identity)> {
    let expired = || ApiError::bad_request(TICKET_EXPIRED);
    let state = db
        .get_ephemeral_state(&ticket_state_id(ticket))
        .await?
        .filter(|s| s.kind == TICKET_STATE_KIND && crate::clock::now_sec() < s.expires_at)
        .ok_or_else(|| {
            info!("tally sign-in: ticket refused, unknown, used or expired");
            expired()
        })?;
    let payload: Ticket = serde_json::from_str(&state.payload).context("reading sign-in ticket")?;
    let identity = identify_id(db, &payload.user_id).await?.ok_or_else(|| {
        info!(
            user_id = %payload.user_id,
            "tally sign-in: ticket refused, its user is disabled or missing"
        );
        expired()
    })?;
    Ok((payload, identity))
}

/// Start saving a passkey with a sign-in ticket. See [`redeem`].
pub async fn begin_passkey_registration<A: HasDb>(
    app: &A,
    webauthn: &webauthn_rs::prelude::Webauthn,
    ticket: &str,
) -> Result<crate::passkey::RegistrationChallenge> {
    let (_, identity) = read_ticket(app.db(), ticket).await?;
    // What their password manager shows the passkey as.
    let display_name = identity.user.email.clone();
    crate::passkey::start_registration(
        app.db(),
        webauthn,
        &passkey_owner(&identity),
        &display_name,
        REGISTRATION_STATE_KIND,
        &ticket_state_id(ticket),
    )
    .await
}

/// Finish saving a passkey with a sign-in ticket, for the user who signed in
/// ([`passkey_owner`]). The ticket stays good for
/// [`continue_sign_in`].
pub async fn finish_passkey_registration<A: HasDb>(
    app: &A,
    webauthn: &webauthn_rs::prelude::Webauthn,
    ticket: &str,
    challenge_id: &str,
    credential_json: &str,
) -> Result<db::WebauthnCredential> {
    let (_, identity) = read_ticket(app.db(), ticket).await?;
    crate::passkey::finish_registration(
        app.db(),
        webauthn,
        challenge_id,
        REGISTRATION_STATE_KIND,
        &ticket_state_id(ticket),
        credential_json,
        &passkey_owner(&identity),
        SAVED_PASSKEY_NAME,
    )
    .await
    .inspect(|credential| {
        info!(
            passkey_id = %credential.id, owner = ?credential.owner,
            "tally sign-in: saved a passkey"
        )
    })
    .map_err(|e| {
        info!(
            user_id = %identity.user.id,
            "tally sign-in: saving a passkey failed: {e:#}"
        );
        ApiError::bad_request("That passkey couldn't be saved. Try again, or continue without one.")
            .into()
    })
}

/// Use up a sign-in ticket and mint the authorization code it was issued for,
/// returning the app's redirect URL as [`complete`] does.
pub async fn continue_sign_in<A: App + HasDb>(app: &A, ticket: &str) -> Result<String> {
    let (payload, identity) = read_ticket(app.db(), ticket).await?;
    app.db()
        .delete_ephemeral_state(&ticket_state_id(ticket))
        .await?;
    let checked = check_request(app, &payload.request)?;
    check_development_build(&checked, &identity)?;
    info!(
        user_id = %identity.user.id,
        "tally sign-in: continuing after the passkey offer"
    );
    authorize(app, identity, checked, payload.request).await
}
