use anyhow::Result;
use thiserror::Error;

use crate::app::App;
use crate::app::HasDb;
use crate::db::{self, LocationStore, UserStore};

#[derive(Debug, Error)]
pub enum AuthError {
    /// Token is definitively invalid — bad signature, expired, record not found, etc.
    #[error("{0}")]
    Permanent(String),
    /// Infrastructure failure during verification — DB down, network error, etc.
    #[error("{0}")]
    Transient(String),
}

pub(crate) fn classify_db_err(msg: &str, e: db::Error) -> AuthError {
    match e {
        db::Error::NotFound(_) => AuthError::Permanent(format!("{}: {:#}", msg, e)),
        _ => AuthError::Transient(format!("{}: {:#}", msg, e)),
    }
}

pub const CLIENT_VERSION_HEADER: &str = "X-Client-Version";
pub(crate) const MAX_CLIENT_VERSION_LEN: usize = 64;

/// One location the caller may use, and who they are there.
#[derive(Clone, Debug, PartialEq)]
pub struct Membership {
    pub location_id: String,
    pub instance_id: String,
    pub person_id: String,
    pub role: db::LocationRole,
}

#[derive(Clone, Debug)]
pub enum AuthInfo {
    /// A user signed in to Tally: an OAuth access token (`slat_`) whose grant names them.
    /// The token spans every instance the user has access to; a request that names a
    /// location picks the instance, and the person within it, through [`Membership`].
    Member {
        user_id: String,
        is_super: bool,
        memberships: Vec<Membership>,
        grant_id: String,
        /// The OAuth client the grant was made to, e.g. `tally-app` or `tally-web`.
        client_id: String,
    },
}

impl AuthInfo {
    /// The caller's membership of `location_id`, if they have one.
    pub fn membership(&self, location_id: &str) -> Option<&Membership> {
        let AuthInfo::Member { memberships, .. } = self;
        memberships.iter().find(|m| m.location_id == location_id)
    }

    /// The caller's person in `instance_id`, if they belong to a location in it.
    pub fn person_in_instance(&self, instance_id: &str) -> Option<&str> {
        let AuthInfo::Member { memberships, .. } = self;
        memberships
            .iter()
            .find(|m| m.instance_id == instance_id)
            .map(|m| m.person_id.as_str())
    }

    /// Every person the user has, one per instance.
    pub fn person_ids(&self) -> Vec<&str> {
        let AuthInfo::Member { memberships, .. } = self;
        let mut ids: Vec<&str> = memberships.iter().map(|m| m.person_id.as_str()).collect();
        ids.sort_unstable();
        ids.dedup();
        ids
    }

    /// The person acting when a request names no location or instance: the one in the
    /// lowest instance ID, so it is stable. Only meaningful to a user with one instance;
    /// a client with several passes an `instanceId`.
    pub fn default_person(&self) -> Option<&Membership> {
        let AuthInfo::Member { memberships, .. } = self;
        memberships
            .iter()
            .min_by(|a, b| (&a.instance_id, &a.location_id).cmp(&(&b.instance_id, &b.location_id)))
    }
}

/// Load what the signed-in user can use, as of now: their memberships and flags are read
/// on every request, so a removal or a disabled account takes effect at once.
pub(crate) async fn load_auth_info<A: App + HasDb>(
    app: &A,
    user_id: &str,
    grant_id: String,
    client_id: String,
) -> Result<AuthInfo, AuthError> {
    let user = app
        .db()
        .get_users(&[user_id])
        .await
        .map_err(|e| classify_db_err("fetch user from db", e))?
        .into_iter()
        .next()
        .flatten()
        .filter(|u| u.enabled)
        .ok_or_else(|| AuthError::Permanent("User not found".into()))?;
    let memberships = app
        .db()
        .list_memberships_for_user(user_id)
        .await
        .map_err(|e| classify_db_err("fetch memberships from db", e))?
        .into_iter()
        .map(|m| Membership {
            location_id: m.location_id,
            instance_id: m.instance_id,
            person_id: m.person_id,
            role: m.role,
        })
        .collect();
    Ok(AuthInfo::Member {
        user_id: user.id,
        is_super: user.is_super,
        memberships,
        grant_id,
        client_id,
    })
}

/// Dev-only auth override configured via CLI flags on the poem server. When set,
/// the server bypasses token verification entirely and treats every request as
/// the configured caller. Intended for local UI testing/screenshots only — never
/// enable in a deployed environment.
pub enum DevAuthConfig {
    /// Act as this user, resolved by record id or email.
    User { id_or_email: String },
}

/// Resolve a [`DevAuthConfig`] into an [`AuthInfo`] without any token check.
pub async fn resolve_dev_auth<A: App + HasDb>(
    app: &A,
    config: &DevAuthConfig,
) -> Result<AuthInfo, AuthError> {
    let DevAuthConfig::User { id_or_email } = config;
    let user_id = if id_or_email.contains('@') {
        app.db()
            .get_user_id_by_email(id_or_email)
            .await
            .map_err(|e| classify_db_err("dev auth: fetch user by email", e))?
            .ok_or_else(|| {
                AuthError::Permanent(format!("Dev auth user not found: {id_or_email}"))
            })?
    } else {
        id_or_email.clone()
    };
    load_auth_info(app, &user_id, "dev".to_string(), "dev".to_string()).await
}

/// What kind of caller made a request, used as a telemetry/logging dimension.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum CallerType {
    Member,
    #[default]
    Unauthenticated,
}

impl CallerType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Member => "member",
            Self::Unauthenticated => "unauthenticated",
        }
    }
}

impl std::fmt::Display for CallerType {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Maps an optional [`AuthInfo`] to `(caller_type, caller_id)` for telemetry/logging.
pub fn caller_info(auth: Option<&AuthInfo>) -> (CallerType, String) {
    match auth {
        None => (CallerType::Unauthenticated, "unknown".to_owned()),
        Some(AuthInfo::Member { user_id, .. }) => (CallerType::Member, user_id.clone()),
    }
}

/// SHA-256 hex of a token's secret; only this is ever stored.
pub(crate) fn hash_token(secret: &str) -> String {
    use sha2::{Digest, Sha256};
    hex::encode(Sha256::digest(secret.as_bytes()))
}

pub async fn verify_token<A: App + HasDb>(
    app: &A,
    token: &str,
    host: Option<&str>,
) -> Result<AuthInfo, AuthError> {
    if token.starts_with(crate::oauth::ACCESS_TOKEN_PREFIX) {
        let resource = crate::base_url::api_resource(host, crate::base_url::GRAPHQL_RESOURCE_PATH);
        return crate::oauth::verify_access_token(app, token, &resource).await;
    }
    Err(AuthError::Permanent("Unrecognised token".into()))
}

/// Verify an `Authorization` header. Returns `None` when there is no bearer token, so
/// the request proceeds unauthenticated (the guards then reject anything that requires
/// auth). Shared by the poem server and the Lambda handler. `host` is the request's
/// `Host` header; see [`verify_token`].
pub async fn verify_authorization_header<A: App + HasDb>(
    app: &A,
    auth_header: Option<&str>,
    host: Option<&str>,
) -> Option<Result<AuthInfo, AuthError>> {
    let token = auth_header?.strip_prefix("Bearer ")?;
    Some(verify_token(app, token, host).await)
}
