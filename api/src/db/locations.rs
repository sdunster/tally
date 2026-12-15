//! Locations (units) and who belongs to them.

use super::*;

/// A unit: the place Tally's tools are shared within.
#[derive(Clone, Debug, PartialEq)]
pub struct Location {
    pub id: String,
    pub instance_id: String,
    pub name: String,
    pub enabled: bool,
    /// The note each Tally place links as the unit's standard operating procedure
    /// (note IDs, which may name a note deleted since). A place with none is absent.
    pub sop_notes: std::collections::BTreeMap<SopPlace, String>,
    /// The person who created the unit themselves (`createMyLocation`), which limits how
    /// many they can make in a day. Absent for units made by a super user or the CLI.
    pub created_by_person_id: Option<String>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for Location {
    fn id(&self) -> &str {
        &self.id
    }
}

pub enum LocationUpdateShape<'a> {
    Name {
        name: &'a str,
    },
    /// Links the unit's note for one [`SopPlace`] (`Some`), or unlinks it (`None`, which
    /// removes the attribute). Touches nothing else, `updated_at` included.
    SopNote {
        place: SopPlace,
        note_id: Option<&'a str>,
    },
}

/// What a person may do at a location beyond using its tools.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum LocationRole {
    /// May also invite and remove people and edit the location's settings.
    Admin,
    Member,
}

impl LocationRole {
    pub fn as_str(self) -> &'static str {
        match self {
            LocationRole::Admin => "ADMIN",
            LocationRole::Member => "MEMBER",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "ADMIN" => Some(LocationRole::Admin),
            "MEMBER" => Some(LocationRole::Member),
            _ => None,
        }
    }
}

/// A person's membership of a location. `user_id` and `instance_id` are copied from the
/// person, so one query on the user finds everything they can use.
#[derive(Clone, Debug, PartialEq)]
pub struct LocationMember {
    pub location_id: String,
    pub person_id: String,
    pub user_id: String,
    pub instance_id: String,
    pub role: LocationRole,
    pub created_at: u64,
    pub updated_at: u64,
}

pub trait LocationStore: Sync {
    /// `created_by_person_id` is the person making the unit themselves, if any.
    fn create_location(
        &self,
        instance_id: &str,
        name: &str,
        created_by_person_id: Option<&str>,
    ) -> impl Future<Output = Result<Location>> + Send;

    fn get_locations<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Location>>>> + Send;

    fn list_locations_for_instance(
        &self,
        instance_id: &str,
    ) -> impl Future<Output = Result<Vec<Location>>> + Send;

    fn update_location(
        &self,
        id: &str,
        change: LocationUpdateShape<'_>,
    ) -> impl Future<Output = Result<()>> + Send;

    /// Adds the membership, recording that they joined. `by` is the person acting when
    /// the request context can't say: someone joining a unit they aren't in yet. Returns
    /// false, changing nothing, when they're already a member.
    fn add_location_member(
        &self,
        member: &LocationMember,
        by: Option<&str>,
    ) -> impl Future<Output = Result<bool>> + Send;

    /// Changes a member's role, recording it. [`Error::NotFound`] when they aren't a
    /// member. Returns the membership after.
    fn set_location_member_role(
        &self,
        location_id: &str,
        person_id: &str,
        role: LocationRole,
    ) -> impl Future<Output = Result<LocationMember>> + Send;

    fn get_location_member(
        &self,
        location_id: &str,
        person_id: &str,
    ) -> impl Future<Output = Result<Option<LocationMember>>> + Send;

    /// Removes the membership, recording it. Does nothing when they aren't a member.
    fn delete_location_member(
        &self,
        location_id: &str,
        person_id: &str,
    ) -> impl Future<Output = Result<()>> + Send;

    fn list_location_members(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<LocationMember>>> + Send;

    /// Every location the user belongs to, in any instance.
    fn list_memberships_for_user(
        &self,
        user_id: &str,
    ) -> impl Future<Output = Result<Vec<LocationMember>>> + Send;
}
