//! The GraphQL surface of Tally sign-in ([`crate::tally_sign_in`]): the
//! unauthenticated fields the sign-in page (`web/src/tally/`) calls.
//!
//! - `tallySignInRequest(clientId, redirectUri)` checks the link the app opened the
//!   page with, before anyone types an email.
//! - `requestTallySignInCode(email, turnstileToken)` emails a code, if that email
//!   can sign in; it answers `true` either way.
//! - `completeTallySignIn(...)` redeems the code and returns the URL to send the
//!   browser back to the app with an authorization code.
//! - `completeTallyPasskeySignIn(...)` does the same for a passkey, after the page
//!   has had a challenge from `beginPasskeyLogin` (shared with the admin login).
//! - `redeemTallySignInCode(...)` redeems a code too, but may answer with a ticket
//!   to save a passkey with first (`beginTallyPasskeyRegistration`,
//!   `finishTallyPasskeyRegistration`), then exchange for the redirect
//!   (`continueTallySignIn`). The page uses it; `completeTallySignIn` stays for a
//!   page loaded before it existed.

use anyhow::Result;
use async_graphql::{Context, SimpleObject};
use tracing::{info, warn};

use super::ClientIp;
use crate::app::{App, HasDb, HasMail};
use crate::tally_sign_in::{self, AuthorizationRequest};

/// What the sign-in page shows about the app that opened it.
#[derive(SimpleObject, Clone, Debug)]
pub struct TallySignInRequest {
    pub client_name: String,
    /// A development build, redirecting to the Expo server on a developer's machine.
    /// Only a developer account can finish signing in to one.
    pub is_development_build: bool,
    /// Set for a connected app (an AI assistant using MCP), which registered itself, so its
    /// name can't be trusted: the site signing in leads to. The page must ask before it lets
    /// anyone sign in, and send `approved: true`.
    pub connected_app_host: Option<String>,
}

pub(super) fn sign_in_request<A: App>(
    app: &A,
    client_id: &str,
    redirect_uri: &str,
) -> Result<TallySignInRequest> {
    let checked = tally_sign_in::check_client(app, client_id, redirect_uri)?;
    let connected_app_host = (!checked.client.is_first_party()).then(|| {
        url::Url::parse(redirect_uri)
            .ok()
            .and_then(|u| u.host_str().map(str::to_string))
            .unwrap_or_else(|| redirect_uri.to_string())
    });
    Ok(TallySignInRequest {
        connected_app_host,
        client_name: checked.client.client_name,
        is_development_build: checked.is_development_build,
    })
}

/// Where redeeming a code leads: back to the app (`redirectUrl`), or first to an
/// offer to save a passkey (`passkeyTicket`, for `beginTallyPasskeyRegistration`,
/// `finishTallyPasskeyRegistration` and `continueTallySignIn`). Exactly one is set.
#[derive(SimpleObject, Clone, Debug)]
pub struct TallySignInStep {
    pub redirect_url: Option<String>,
    pub passkey_ticket: Option<String>,
}

impl From<tally_sign_in::SignInStep> for TallySignInStep {
    fn from(step: tally_sign_in::SignInStep) -> Self {
        match step {
            tally_sign_in::SignInStep::Redirect(url) => Self {
                redirect_url: Some(url),
                passkey_ticket: None,
            },
            tally_sign_in::SignInStep::OfferPasskey { ticket } => Self {
                redirect_url: None,
                passkey_ticket: Some(ticket),
            },
        }
    }
}

/// Email a code unless Turnstile fails. Always `true`, so the answer says nothing
/// about the email.
pub(super) async fn request_code<A: HasDb + HasMail>(
    ctx: &Context<'_>,
    app: &A,
    email: &str,
    turnstile_token: &str,
) -> bool {
    let remote_ip = ctx.data_opt::<ClientIp>().and_then(|ip| ip.0.as_deref());
    let key = crate::db::email_key(email);
    match crate::turnstile::verify(turnstile_token, remote_ip).await {
        Ok(true) => {}
        Ok(false) => {
            info!(email = %key, "Turnstile challenge failed for requestTallySignInCode");
            return true;
        }
        Err(e) => {
            warn!(email = %key, "Turnstile error in requestTallySignInCode: {e:#}");
            return true;
        }
    }
    if let Err(e) = tally_sign_in::send_code(app, email).await {
        warn!(email = %key, "requestTallySignInCode failed: {e:#}");
    }
    true
}

pub(super) async fn complete<A: App + HasDb + HasMail>(
    app: &A,
    email: &str,
    code: &str,
    request: AuthorizationRequest,
) -> Result<String> {
    tally_sign_in::complete(app, email, code, request).await
}
