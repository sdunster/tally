//! The places a user is signed in to Tally, which Tally's settings list and can sign
//! out of remotely: `TallyViewer.signIns` and `revokeTallySignIn`.
//!
//! Each is an OAuth grant from Tally sign-in ([`crate::tally_sign_in`]): one per device
//! (each sign-in makes its own). Revoking deletes the grant, so its refresh token stops
//! working at once and its access token at its next use. Anyone else's grant answers
//! "not found", the same as a missing one.

use anyhow::Result;
use async_graphql::{Context, ID, SimpleObject};
use std::sync::Arc;

use super::error::{ApiError, ErrorCode};
use crate::app::{App, HasDb};
use crate::auth::AuthInfo;
use crate::db::{self, AuthStore};

/// A device the member is signed in to Tally on.
#[derive(SimpleObject, Clone, Debug)]
pub struct TallySignIn {
    pub id: ID,
    /// The app, as it was registered ("Tally").
    pub client_name: String,
    /// When they signed in, Unix seconds.
    pub created_at: i64,
    /// When it was last used, Unix seconds; null if never since signing in.
    pub last_used_at: Option<i64>,
    /// When it signs out by itself if not used again, Unix seconds.
    pub refresh_expires_at: i64,
    /// Whether it is the sign-in making this request: this device.
    pub is_current: bool,
}

const NOT_FOUND: &str = "Sign-in not found";

/// The caller's user ID and grant ID.
fn caller<'a>(ctx: &'a Context<'_>) -> Result<(&'a str, &'a str)> {
    match ctx.data_opt::<AuthInfo>() {
        Some(AuthInfo::Member {
            user_id, grant_id, ..
        }) => Ok((user_id, grant_id)),
        None => Err(ApiError::forbidden("Only available in Tally").into()),
    }
}

/// Whether `grant` is one of the caller's live sign-ins.
fn is_callers(grant: &db::OAuthGrant, user_id: &str, now: u64) -> bool {
    grant.user_id == user_id && grant.expires_at > now && grant.refresh_expires_at > now
}

/// Body of `TallyViewer.signIns`: most recently used first, this device first of all.
pub(super) async fn list<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
) -> Result<Vec<TallySignIn>> {
    let (user_id, current) = caller(ctx)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let now = crate::clock::now_sec();
    let mut grants = app.db().list_oauth_grants_by_user(user_id).await?;
    grants.retain(|g| is_callers(g, user_id, now));
    let mut sign_ins: Vec<TallySignIn> = grants
        .into_iter()
        .map(|g| TallySignIn {
            is_current: g.id == current,
            id: ID(g.id),
            client_name: g.client_name,
            created_at: g.created_at as i64,
            last_used_at: g.last_used_at.map(|t| t as i64),
            refresh_expires_at: g.refresh_expires_at as i64,
        })
        .collect();
    sign_ins.sort_by_key(|s| {
        (
            std::cmp::Reverse(s.is_current),
            std::cmp::Reverse(s.last_used_at.unwrap_or(s.created_at)),
        )
    });
    Ok(sign_ins)
}

/// Body of `revokeTallySignIn`. Returns the grant's ID.
pub(super) async fn revoke<A: App + HasDb>(ctx: &Context<'_>, app: &A, id: &str) -> Result<ID> {
    let (user_id, _) = caller(ctx)?;
    let now = crate::clock::now_sec();
    app.db()
        .get_oauth_grant(id)
        .await?
        .filter(|g| is_callers(g, user_id, now))
        .ok_or_else(|| anyhow::Error::from(ApiError::new(ErrorCode::NotFound, NOT_FOUND)))?;
    app.db().delete_oauth_grant(id).await?;
    crate::push::forget_grant(app.db(), user_id, id).await;
    tracing::info!(user_id = %user_id, grant_id = %id, "tally: signed out a device");
    Ok(ID(id.to_string()))
}
