//! Short-lived keyed state that expires on its own.

use super::*;

/// Generic short-lived key/value record in the `ephemeral_state` table. Namespaced
/// by `kind`, carries an opaque JSON `payload`, and is auto-deleted by DynamoDB TTL
/// after `expires_at`. Currently backs kiosk public-key enrollment; `webauthn_state`
/// is intended to migrate onto this shape later.
#[derive(Clone, Debug, PartialEq)]
pub struct EphemeralState {
    pub id: String,
    pub kind: String,
    pub payload: String,
    /// Unix timestamp; DynamoDB TTL auto-deletes after this.
    pub expires_at: u64,
}

pub trait EphemeralStore: Sync {
    /// Upsert a record into the `ephemeral_state` table (overwrites any existing
    /// item with the same `id`).
    fn put_ephemeral_state(
        &self,
        id: &str,
        kind: &str,
        payload: &str,
        expires_at: u64,
    ) -> impl Future<Output = Result<()>> + Send;

    fn get_ephemeral_state(
        &self,
        id: &str,
    ) -> impl Future<Output = Result<Option<EphemeralState>>> + Send;

    fn delete_ephemeral_state(&self, id: &str) -> impl Future<Output = Result<()>> + Send;
}
