//! How someone comes to belong to a location: invites, join codes and join requests.

use super::*;

/// An emailed invitation to join a location. `id` is the hash of the token in the link,
/// so the token itself is never stored and the link resolves with a direct read.
#[derive(Clone, Debug, PartialEq)]
pub struct LocationInvite {
    pub id: String,
    pub location_id: String,
    pub instance_id: String,
    pub email: String,
    pub email_key: String,
    pub role: LocationRole,
    /// `None` when a super user or the CLI invited them without belonging to the location.
    pub invited_by_person_id: Option<String>,
    pub created_at: u64,
    /// Also the table's TTL, so an unaccepted invite removes itself.
    pub expires_at: u64,
}

/// A short-lived code, shown as a QR code by a unit's Admin, that lets anyone with a person
/// in the unit's instance join as a Member. `id` is the hash of the token in the link, so
/// the token itself is never stored.
#[derive(Clone, Debug, PartialEq)]
pub struct LocationJoinCode {
    pub id: String,
    pub location_id: String,
    pub instance_id: String,
    pub created_by_person_id: String,
    pub created_at: u64,
    /// Also the table's TTL. The TTL runs behind, so readers check the time too.
    pub expires_at: u64,
}

/// A person's request to join a location, waiting for an Admin. `user_id` and
/// `instance_id` are copied from the person, as [`LocationMember`]'s are.
#[derive(Clone, Debug, PartialEq)]
pub struct LocationJoinRequest {
    pub location_id: String,
    pub person_id: String,
    pub user_id: String,
    pub instance_id: String,
    pub created_at: u64,
}

pub trait JoinStore: Sync {
    fn put_location_invite(
        &self,
        invite: &LocationInvite,
    ) -> impl Future<Output = Result<()>> + Send;

    fn get_location_invite(
        &self,
        id: &str,
    ) -> impl Future<Output = Result<Option<LocationInvite>>> + Send;

    fn delete_location_invite(&self, id: &str) -> impl Future<Output = Result<()>> + Send;

    fn list_location_invites(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<LocationInvite>>> + Send;

    fn list_location_invites_by_email(
        &self,
        email: &str,
    ) -> impl Future<Output = Result<Vec<LocationInvite>>> + Send;

    fn put_location_join_code(
        &self,
        code: &LocationJoinCode,
    ) -> impl Future<Output = Result<()>> + Send;

    fn get_location_join_code(
        &self,
        id: &str,
    ) -> impl Future<Output = Result<Option<LocationJoinCode>>> + Send;

    /// Adds the request, or replaces the person's earlier one.
    fn put_location_join_request(
        &self,
        request: &LocationJoinRequest,
    ) -> impl Future<Output = Result<()>> + Send;

    fn get_location_join_request(
        &self,
        location_id: &str,
        person_id: &str,
    ) -> impl Future<Output = Result<Option<LocationJoinRequest>>> + Send;

    fn delete_location_join_request(
        &self,
        location_id: &str,
        person_id: &str,
    ) -> impl Future<Output = Result<()>> + Send;

    fn list_location_join_requests(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<LocationJoinRequest>>> + Send;

    /// Every request the user has pending, in any location.
    fn list_join_requests_for_user(
        &self,
        user_id: &str,
    ) -> impl Future<Output = Result<Vec<LocationJoinRequest>>> + Send;
}
