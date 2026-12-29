//! Sign-in state: email login codes, OAuth grants, passkeys and WebAuthn challenges.

use super::*;

#[derive(Clone, Debug, PartialEq)]
pub struct LoginCode {
    pub email: String,
    pub code_hash: String,
    pub expires_at: u64,
    pub attempts: u64,
    pub last_sent_at: u64,
}

/// What [`AuthStore::count_login_code_attempt`] found.
#[derive(Clone, Debug, PartialEq)]
pub enum LoginCodeAttempt {
    /// The attempt is counted, and is in this code's `attempts`. Compare the guess with
    /// this code only.
    Counted(LoginCode),
    /// The email has no code.
    NoCode,
    Expired(LoginCode),
    /// Every attempt this code allows has been made.
    TooManyAttempts,
}

/// One authorized OAuth client for a user (MCP and, later, other audiences). Holds
/// both the current access and refresh token hashes — a grant is the unit of
/// revocation, so rotating either token rewrites the same row rather than creating a
/// new one. `expires_at` is the absolute cap (also the DynamoDB TTL attribute):
/// `refresh_expires_at` slides forward on every rotation but never past it.
#[derive(Clone, Debug, PartialEq)]
pub struct OAuthGrant {
    pub id: String,
    /// The user the grant acts for.
    pub user_id: String,
    pub client_id: String,
    pub client_name: String,
    pub redirect_uri: String,
    /// The audience (RFC 8707 `resource`) this grant's tokens are bound to, e.g.
    /// `<base>/mcp`. Checked on every use so a token minted for one audience can't
    /// authenticate against another.
    pub resource: String,
    pub scope: String,
    pub access_token_hash: String,
    pub access_expires_at: u64,
    pub refresh_token_hash: String,
    pub refresh_expires_at: u64,
    pub expires_at: u64,
    pub created_at: u64,
    pub last_used_at: Option<u64>,
}

impl HasID for OAuthGrant {
    fn id(&self) -> &str {
        &self.id
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum OAuthGrantUpdateShape {
    /// Refresh-token rotation: replace both secrets, sliding `refresh_expires_at`
    /// forward (capped by the grant's `expires_at` — enforced by the caller in
    /// `oauth.rs`, not here). Compare-and-swap on `expected_refresh_token_hash`, so
    /// of two concurrent refreshes with the same token only one wins; the loser gets
    /// [`Error::NotFound`], the same as a missing grant.
    Rotate {
        expected_refresh_token_hash: String,
        access_token_hash: String,
        access_expires_at: u64,
        refresh_token_hash: String,
        refresh_expires_at: u64,
    },
    TouchLastUsed,
}

/// Whose passkey a [`WebauthnCredential`] is. A user's passkey signs in to the admin
/// site (and to Tally, as that user's member); a member's is for Tally sign-in only,
/// and is made only for a member who signs in with no user alongside them.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PasskeyOwner {
    /// A user ID: stored as `user_id`.
    User(String),
}

#[derive(Clone, Debug, PartialEq)]
pub struct WebauthnCredential {
    /// Credential ID (base64url) — partition key in DynamoDB.
    pub id: String,
    pub owner: PasskeyOwner,
    /// User-supplied label (e.g. "MacBook Touch ID").
    pub name: String,
    /// JSON-serialized webauthn_rs::prelude::Passkey (contains counter, public key, etc.).
    pub passkey_json: String,
    pub created_at: u64,
    pub last_used_at: Option<u64>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum WebauthnCredentialUpdate {
    Rename(String),
    TouchLastUsed { passkey_json: String },
}

/// Short-lived challenge state stored between the two WebAuthn round-trips.
#[derive(Clone, Debug, PartialEq)]
pub struct WebauthnState {
    /// Opaque challenge ID returned to the client.
    pub id: String,
    pub kind: String,
    /// Set for registration states.
    pub user_id: Option<String>,
    /// JSON-serialized PasskeyRegistration or DiscoverableAuthentication.
    pub state_json: String,
    /// Unix timestamp; DynamoDB TTL auto-deletes after this.
    pub expires_at: u64,
}

/// Each login code method checks and writes in one step, so the limits hold however many
/// requests arrive together. There is deliberately no plain read, delete or increment to
/// build a check out of. To redeem a code: count the attempt, compare the hash, then take
/// the code.
pub trait AuthStore: Sync {
    /// Store a code sent at `now`, with no attempts made, unless the email's last one was
    /// sent less than `min_interval` seconds ago. True if it was stored: only then email it.
    fn put_login_code(
        &self,
        email: &str,
        code_hash: &str,
        expires_at: u64,
        now: u64,
        min_interval: u64,
    ) -> impl Future<Output = Result<bool>> + Send;

    /// Count an attempt at the email's code, if it is live at `now` and has had fewer than
    /// `max_attempts`. A code that can't be tried is left in place, so that the wait before
    /// the next one still applies.
    fn count_login_code_attempt(
        &self,
        email: &str,
        now: u64,
        max_attempts: u64,
    ) -> impl Future<Output = Result<LoginCodeAttempt>> + Send;

    /// Use up the email's code if it is still the one with `code_hash`. True for exactly one
    /// caller, and only that one may sign in.
    fn take_login_code(
        &self,
        email: &str,
        code_hash: &str,
    ) -> impl Future<Output = Result<bool>> + Send;

    /// Caller supplies the id (and every other field), as with `create_user_token`.
    fn create_oauth_grant(&self, grant: &OAuthGrant) -> impl Future<Output = Result<()>> + Send;

    fn get_oauth_grant(&self, id: &str) -> impl Future<Output = Result<Option<OAuthGrant>>> + Send;

    fn update_oauth_grant(
        &self,
        id: &str,
        change: OAuthGrantUpdateShape,
    ) -> impl Future<Output = Result<()>> + Send;

    fn delete_oauth_grant(&self, id: &str) -> impl Future<Output = Result<()>> + Send;

    /// Backs the "connected apps" list: every grant a user has authorized.
    fn list_oauth_grants_by_user(
        &self,
        user_id: &str,
    ) -> impl Future<Output = Result<Vec<OAuthGrant>>> + Send;

    fn create_webauthn_credential(
        &self,
        id: &str,
        owner: &PasskeyOwner,
        name: &str,
        passkey_json: &str,
    ) -> impl Future<Output = Result<WebauthnCredential>> + Send;

    fn get_webauthn_credential(
        &self,
        id: &str,
    ) -> impl Future<Output = Result<Option<WebauthnCredential>>> + Send;

    /// The owner's passkeys: a user's through `user_id-index`, a member's through
    /// `person_id-index`.
    fn list_webauthn_credentials_by_owner(
        &self,
        owner: &PasskeyOwner,
    ) -> impl Future<Output = Result<Vec<WebauthnCredential>>> + Send;

    fn count_webauthn_credentials_by_owner(
        &self,
        owner: &PasskeyOwner,
    ) -> impl Future<Output = Result<usize>> + Send;

    fn update_webauthn_credential(
        &self,
        id: &str,
        change: WebauthnCredentialUpdate,
    ) -> impl Future<Output = Result<()>> + Send;

    fn delete_webauthn_credential(&self, id: &str) -> impl Future<Output = Result<()>> + Send;

    fn put_webauthn_state(
        &self,
        id: &str,
        kind: &str,
        user_id: Option<&str>,
        state_json: &str,
        expires_at: u64,
    ) -> impl Future<Output = Result<()>> + Send;

    fn get_webauthn_state(
        &self,
        id: &str,
    ) -> impl Future<Output = Result<Option<WebauthnState>>> + Send;

    fn delete_webauthn_state(&self, id: &str) -> impl Future<Output = Result<()>> + Send;
}
