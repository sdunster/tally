//! The GraphQL surface of SESLogin sign-in ([`crate::seslogin_assertion`]): the one
//! mutation that issues the short-lived assertion the app exchanges at SESLogin.
//!
//! Nothing is written, so unlike most mutations it doesn't care about read-only mode.
//! Every outcome is logged (`seslogin assertion: ...`) with the user, and the assertion's
//! `jti` when one was issued, but never the assertion.

use anyhow::Result;
use async_graphql::{Context, Enum, SimpleObject};
use std::sync::Arc;
use tracing::{info, warn};

use crate::app::{App, HasDb, HasSesLoginAssertions};
use crate::auth::AuthInfo;
use crate::clock::now_sec;
use crate::db::{InstanceStore, UserStore};
use crate::graphql::error::{ApiError, ErrorCode};
use crate::seslogin_assertion::{NSW_SES_INSTANCE_ID, SesLoginAssertions, authorize};

/// A SESLogin site the Sign in tab can use. Developers choose one in the app; everyone
/// else gets the server's default.
#[derive(Enum, Copy, Clone, Debug, PartialEq, Eq)]
pub enum SesLoginTarget {
    Prod,
    Preprod,
    Qa,
    Test,
    Local,
}

impl SesLoginTarget {
    /// A fixed list, so a caller can never name an arbitrary audience.
    pub fn base_url(self) -> &'static str {
        match self {
            SesLoginTarget::Prod => "https://seslogin.com",
            SesLoginTarget::Preprod => "https://preprod.seslogin.com",
            SesLoginTarget::Qa => "https://qa.seslogin.com",
            SesLoginTarget::Test => "https://test.seslogin.com",
            // A SESLogin API run with `make dev` in its repo. Its web UI is on :5173,
            // but the token endpoint and GraphQL are on :8000, and it checks `aud`
            // against this URL.
            SesLoginTarget::Local => "http://localhost:8000",
        }
    }
}

/// A signed assertion for SESLogin, and where to use it.
#[derive(SimpleObject, Clone, Debug)]
pub struct SesLoginAssertion {
    /// A short-lived JWT, signed by Tally. POST it to `tokenUrl` as the `assertion` of a
    /// `jwt-bearer` token request.
    pub assertion: String,
    /// SESLogin's OAuth token endpoint.
    pub token_url: String,
    /// SESLogin's GraphQL endpoint, which the token it issues is good for.
    pub graphql_url: String,
    /// When the assertion stops being accepted, in Unix seconds.
    pub expires_at: i64,
}

/// Body of `Mutation.sesLoginAssertion`.
pub(super) async fn issue<A: App + HasDb + HasSesLoginAssertions + Send + Sync + 'static>(
    ctx: &Context<'_>,
    target: Option<SesLoginTarget>,
) -> Result<SesLoginAssertion> {
    let Some(AuthInfo::Member { user_id, .. }) = ctx.data_opt::<AuthInfo>() else {
        return Err(ApiError::forbidden("Only available in Tally").into());
    };
    let app = ctx.data_unchecked::<Arc<A>>();
    let Some(assertions) = app.seslogin_assertions() else {
        info!(%user_id, "seslogin assertion: refused, not configured on this server");
        return Err(ApiError::new(
            ErrorCode::Internal,
            "Signing in to SESLogin isn't available right now",
        )
        .into());
    };
    let base_url = target.map_or(assertions.default_base_url(), |t| t.base_url());
    let db = app.db();
    let user = db.get_users(&[user_id]).await?.into_iter().next().flatten();
    let person = db
        .get_person_for_user_in_instance(user_id, NSW_SES_INSTANCE_ID)
        .await?;
    let instance = db
        .get_instances(&[NSW_SES_INSTANCE_ID])
        .await?
        .into_iter()
        .next()
        .flatten();
    if let Err(refusal) = authorize(user.as_ref(), person.as_ref(), instance.as_ref()) {
        info!(%user_id, "seslogin assertion: refused, {}", refusal.reason());
        return Err(ApiError::forbidden(refusal.message()).into());
    }
    // `authorize` has checked the user exists.
    let email = user.map(|u| u.email).unwrap_or_default();
    let issued = match assertions.issue(base_url, user_id, &email, now_sec()).await {
        Ok(issued) => issued,
        Err(e) => {
            warn!(%user_id, "seslogin assertion: signing failed: {e:#}");
            return Err(ApiError::new(
                ErrorCode::Internal,
                "Couldn't sign in to SESLogin. Try again in a moment",
            )
            .into());
        }
    };
    info!(%user_id, jti = %issued.jti, base_url, "seslogin assertion: issued");
    Ok(SesLoginAssertion {
        assertion: issued.jwt,
        token_url: SesLoginAssertions::token_url(base_url),
        graphql_url: SesLoginAssertions::graphql_url(base_url),
        expires_at: issued.expires_at as i64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_target_has_its_base_url() {
        let urls: Vec<_> = [
            SesLoginTarget::Prod,
            SesLoginTarget::Preprod,
            SesLoginTarget::Qa,
            SesLoginTarget::Test,
            SesLoginTarget::Local,
        ]
        .map(SesLoginTarget::base_url)
        .into();
        assert_eq!(
            urls,
            [
                "https://seslogin.com",
                "https://preprod.seslogin.com",
                "https://qa.seslogin.com",
                "https://test.seslogin.com",
                "http://localhost:8000",
            ]
        );
    }
}
