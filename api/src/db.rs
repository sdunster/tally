use chrono::NaiveDate;
use nanoid::nanoid;
use std::future::Future;
use thiserror::Error;

const NANOID_ALPHABET: [char; 62] = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I',
    'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'a', 'b',
    'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's', 't', 'u',
    'v', 'w', 'x', 'y', 'z',
];

/// Generate a new unique ID for DB entities. Public so callers that need IDs
/// before the record exists (e.g. `cli id`, for pre-allocating an ID to reuse
/// verbatim across databases) use the exact same scheme rather than a
/// hand-rolled one that could silently drift from it.
///
/// Lives here rather than in `dynamodb.rs` so code that is independent of the AWS
/// implementation (the audit wrapper) can mint IDs too; `dynamodb::new_id` re-exports it.
/// How a person's email is compared when looking them up by it: trimmed and
/// lowercased, since SES and the person typing it may not agree on case. Stored as the
/// person's `email_key`, which backs the `email_key-index`.
pub fn email_key(email: &str) -> String {
    email.trim().to_lowercase()
}

pub fn new_id() -> String {
    // https://alex7kom.github.io/nano-nanoid-cc/?alphabet=0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz&size=12&speed=1000&speedUnit=hour
    nanoid!(12, &NANOID_ALPHABET)
}

/// these errors are separated into groups because we want to handle them differently
#[derive(Error, Debug)]
pub enum Error {
    /// returned when a queried record does not exist
    #[error("Record not found: {0}")]
    NotFound(String),
    /// returned when a DB row cannot be deserialized into the expected type
    #[error("Hydration error: {0}")]
    Hydration(String),
    /// this is an unexpected error, probably fine to ignore and retry
    #[error("Infrastructure error: {0}")]
    Infrastructure(String),
    /// returned when a row violates an expected data-integrity invariant
    #[error("Data integrity error: {0}")]
    Integrity(String),
    /// type conversion error ie convert string ID to integer
    #[error("Data type conversion error: {0}")]
    TypeConversion(String),
    /// returned when a conditional write finds the row changed since the caller read it
    /// (a stale expected version, a period already ended, or a member's badge state)
    #[error("Conflict: {0}")]
    Conflict(String),
    #[error("Mutation disabled")]
    MutationDisabled,
}

pub type Result<T> = std::result::Result<T, Error>;

/// Collapse the results of a lookup on an attribute that is *expected* to be unique
/// (but not enforced as unique by the data model) down to at most one row. Returns an
/// `Integrity` error if more than one row shares the attribute, so callers that assume
/// uniqueness fail loudly rather than silently picking an arbitrary match. The CLI
/// deliberately bypasses this to print every matching row when debugging duplicates.
pub fn at_most_one<T>(mut matches: Vec<T>, describe: impl FnOnce() -> String) -> Result<Option<T>> {
    if matches.len() > 1 {
        return Err(Error::Integrity(describe()));
    }
    Ok(matches.pop())
}

pub trait HasID {
    fn id(&self) -> &str;
}

/// One tenant of Tally: an organisation whose locations and people are separate from
/// every other instance's. NSW SES is the first. A location belongs to exactly one, so
/// any request that names a location also names its instance.
#[derive(Clone, Debug, PartialEq)]
pub struct Instance {
    pub id: String,
    pub name: String,
    /// The optional parts of Tally turned on for this instance. Stored as the
    /// `features` list; absent means none.
    pub features: std::collections::BTreeSet<InstanceFeature>,
    /// Email domains whose owners may sign in and make a person here without an invite
    /// (see [`crate::signup`]). Stored lowercased; absent means none.
    pub signup_email_domains: std::collections::BTreeSet<String>,
    /// What the web join page tells someone who scans a join code without the app. Absent
    /// shows a generic line.
    pub join_instructions: Option<String>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for Instance {
    fn id(&self) -> &str {
        &self.id
    }
}

/// A part of Tally an instance can turn on. All are off for a new instance. The API
/// doesn't serve these itself: they need NSW SES data that only SESLogin, NSW SES's
/// attendance system, has, and this backend receives none. The flag tells the app
/// whether to offer them, which only makes sense on SESLogin for now.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum InstanceFeature {
    /// Signing in and out of a unit (the Sign in app).
    SignIn,
    /// The unit's WiFi networks (the WiFi app).
    Wifi,
    /// Downloading the member and unit directories into Contacts and Units.
    ContactSync,
}

impl InstanceFeature {
    pub fn as_str(self) -> &'static str {
        match self {
            InstanceFeature::SignIn => "SIGN_IN",
            InstanceFeature::Wifi => "WIFI",
            InstanceFeature::ContactSync => "CONTACT_SYNC",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "SIGN_IN" => Some(InstanceFeature::SignIn),
            "WIFI" => Some(InstanceFeature::Wifi),
            "CONTACT_SYNC" => Some(InstanceFeature::ContactSync),
            _ => None,
        }
    }
}

/// An account: the email someone signs in with, and what their passkeys are bound to.
/// A user acts through a [`Person`] in each instance they have access to.
#[derive(Clone, Debug, PartialEq)]
pub struct User {
    pub id: String,
    pub email: String,
    pub enabled: bool,
    /// May manage instances and locations, and write instance-wide contacts.
    pub is_super: bool,
    /// Offered the app's environment picker.
    pub is_dev: bool,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for User {
    fn id(&self) -> &str {
        &self.id
    }
}

/// What can change on a [`User`]. `None` leaves a flag alone.
#[derive(Clone, Copy, Debug, Default)]
pub struct UserUpdate {
    pub enabled: Option<bool>,
    pub is_super: Option<bool>,
    pub is_dev: Option<bool>,
}

/// A user within one instance, with the name they entered there. A user has at most one
/// per instance (enforced by [`Handler::create_person`]). Everything a member does
/// records this ID.
#[derive(Clone, Debug, PartialEq)]
pub struct Person {
    pub id: String,
    pub user_id: String,
    pub instance_id: String,
    pub name: String,
    pub created_at: u64,
    pub updated_at: u64,
    pub deleted: Option<u64>,
}

impl HasID for Person {
    fn id(&self) -> &str {
        &self.id
    }
}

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

/// A place in Tally where a unit can show the note holding its standard operating
/// procedure for that tool. Each unit links at most one note per place, stored on the
/// `location` row as one attribute per place (see [`attribute`](Self::attribute)).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum SopPlace {
    OnCall,
    Equipment,
    EquipmentBorrowing,
    Tasks,
    Calendar,
    Map,
    Reservations,
    Notes,
    Photos,
}

impl SopPlace {
    /// Every place, in the order Tally lists them.
    pub const ALL: [SopPlace; 9] = [
        SopPlace::OnCall,
        SopPlace::Equipment,
        SopPlace::EquipmentBorrowing,
        SopPlace::Tasks,
        SopPlace::Calendar,
        SopPlace::Map,
        SopPlace::Reservations,
        SopPlace::Notes,
        SopPlace::Photos,
    ];

    /// The `location` attribute holding this place's note ID.
    pub fn attribute(self) -> &'static str {
        match self {
            SopPlace::OnCall => "sop_note_on_call",
            SopPlace::Equipment => "sop_note_equipment",
            SopPlace::EquipmentBorrowing => "sop_note_equipment_borrowing",
            SopPlace::Tasks => "sop_note_tasks",
            SopPlace::Calendar => "sop_note_calendar",
            SopPlace::Map => "sop_note_map",
            SopPlace::Reservations => "sop_note_reservations",
            SopPlace::Notes => "sop_note_notes",
            SopPlace::Photos => "sop_note_photos",
        }
    }

    /// The place's name as used in the `note_ref` owner and GraphQL (`ON_CALL`, …).
    pub fn as_str(self) -> &'static str {
        match self {
            SopPlace::OnCall => "ON_CALL",
            SopPlace::Equipment => "EQUIPMENT",
            SopPlace::EquipmentBorrowing => "EQUIPMENT_BORROWING",
            SopPlace::Tasks => "TASKS",
            SopPlace::Calendar => "CALENDAR",
            SopPlace::Map => "MAP",
            SopPlace::Reservations => "RESERVATIONS",
            SopPlace::Notes => "NOTES",
            SopPlace::Photos => "PHOTOS",
        }
    }
}

/// How often a recurring [`Task`] comes back once it is completed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TaskRecurrenceUnit {
    Days,
    Weeks,
}

impl TaskRecurrenceUnit {
    /// Stable string stored in the `recurrence_unit` attribute.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Days => "days",
            Self::Weeks => "weeks",
        }
    }

    /// Inverse of [`TaskRecurrenceUnit::as_str`].
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "days" => Some(Self::Days),
            "weeks" => Some(Self::Weeks),
            _ => None,
        }
    }
}

/// A recurring task comes back `every` days or weeks after it is completed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TaskRecurrence {
    pub every: u32,
    pub unit: TaskRecurrenceUnit,
}

/// One item on a location's shared to-do list ("Tasks"). See SCHEMA.md's `task` section.
///
/// Dates are Sydney-local calendar dates. `show_date` is the day the task starts
/// appearing: its `due_date` when it has one, otherwise the day it was created. A task
/// is `open` until it is completed (non-recurring) or deleted; a recurring task is
/// never completed for good, it moves its dates forward instead.
#[derive(Clone, Debug, PartialEq)]
pub struct Task {
    pub id: String,
    pub location_id: String,
    pub list_id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub due_date: Option<NaiveDate>,
    pub show_date: NaiveDate,
    pub recurrence: Option<TaskRecurrence>,
    /// The members the task is assigned to, by person ID (from any unit, like an
    /// on-call role). Empty means nobody in particular: it is the whole unit's.
    pub assignee_ids: Vec<String>,
    /// Photos attached to it, as ready asset IDs at its location, in the order shown (at
    /// most [`MAX_ATTACHED_PHOTOS`]). Each has an `asset_ref` owned by it.
    pub photo_asset_ids: Vec<String>,
    /// Notes linked to it, as IDs of live notes at its location, in the order shown (at
    /// most [`MAX_LINKED_NOTES`]). Each has a `note_ref` owned by it.
    pub note_ids: Vec<String>,
    /// Whether the task is still to be done, i.e. it carries `open_location_id` and so
    /// is in `open_location_id-show_date-index`.
    pub open: bool,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    /// When a non-recurring task was completed, and by which user.
    pub completed_at: Option<u64>,
    pub completed_by: Option<String>,
    /// When a recurring task was last completed, and by which user.
    pub last_completed_at: Option<u64>,
    pub last_completed_by: Option<String>,
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for Task {
    fn id(&self) -> &str {
        &self.id
    }
}

/// The fields of a task being created. See [`Task`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewTask<'a> {
    /// Made by the caller with [`new_id`], so the photos' `asset_ref`s, which name it, can
    /// be written before it.
    pub id: &'a str,
    pub location_id: &'a str,
    pub list_id: Option<&'a str>,
    pub title: &'a str,
    pub description: Option<&'a str>,
    pub due_date: Option<NaiveDate>,
    pub show_date: NaiveDate,
    pub recurrence: Option<TaskRecurrence>,
    pub assignee_ids: &'a [String],
    pub photo_asset_ids: &'a [String],
    pub note_ids: &'a [String],
    pub created_by: Option<&'a str>,
}

/// Which open tasks of a location to list, by `show_date`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TaskShowDates {
    /// Showing on or before this day: what is due now.
    OnOrBefore(NaiveDate),
    /// Showing only after this day: what is scheduled.
    After(NaiveDate),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ListTasksQuery {
    /// Open tasks of a location, in `show_date` order.
    Open {
        location_id: String,
        show_dates: TaskShowDates,
    },
}

/// Every write to a task. Each one fails with [`Error::NotFound`] when the task does not
/// exist, is deleted or — for all but `Delete` — is no longer open or no longer at
/// `expected_version`, so two people completing the same task cannot both succeed.
/// Each returns the task as it is after the write.
#[derive(Clone, Debug, PartialEq)]
pub enum TaskUpdateShape<'a> {
    /// Replace the editable fields. Absent optionals are removed.
    Fields {
        list_id: Option<&'a str>,
        title: &'a str,
        description: Option<&'a str>,
        due_date: Option<NaiveDate>,
        show_date: NaiveDate,
        recurrence: Option<TaskRecurrence>,
        /// Empty removes every assignee.
        assignee_ids: &'a [String],
        /// Empty removes every photo.
        photo_asset_ids: &'a [String],
        /// Empty removes every link.
        note_ids: &'a [String],
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Complete one occurrence of a recurring task: it stays open and is due again on
    /// `next_date`.
    CompleteOccurrence {
        next_date: NaiveDate,
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Complete a non-recurring task for good: it stops being open.
    Complete {
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete the task. It stops being open.
    Delete { by: Option<&'a str> },
}

/// A named list a location's tasks can be put on. Every task belongs to its location;
/// a list is an optional way to group some of them.
#[derive(Clone, Debug, PartialEq)]
pub struct TaskList {
    pub id: String,
    pub location_id: String,
    pub name: String,
    pub created_by: Option<String>,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for TaskList {
    fn id(&self) -> &str {
        &self.id
    }
}

/// Every write to a task list. Each fails with [`Error::NotFound`] when the list does
/// not exist or is deleted, and returns the list as it is after the write. Deleting a
/// list leaves its tasks alone: they keep `list_id` and stay on their location.
#[derive(Clone, Debug, PartialEq)]
pub enum TaskListUpdateShape<'a> {
    Name { name: &'a str },
    Delete,
}

/// A note in a location's shared notebook ("Notes"). See SCHEMA.md's `note` section.
///
/// Every note belongs to its location; `folder_id` optionally files it in one of the
/// location's [`NoteFolder`]s. `content` is plain text for now (empty when absent).
#[derive(Clone, Debug, PartialEq)]
pub struct Note {
    pub id: String,
    pub location_id: String,
    pub folder_id: Option<String>,
    pub title: String,
    pub content: String,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for Note {
    fn id(&self) -> &str {
        &self.id
    }
}

/// The fields of a note being created. See [`Note`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewNote<'a> {
    pub location_id: &'a str,
    pub folder_id: Option<&'a str>,
    pub title: &'a str,
    pub content: &'a str,
    pub created_by: Option<&'a str>,
}

/// Every write to a note. Each fails with [`Error::NotFound`] when the note does not
/// exist, is deleted or — for `Fields` — is no longer at `expected_version`, so two
/// people saving the same note cannot silently overwrite each other. Each returns the
/// note as it is after the write.
#[derive(Clone, Debug, PartialEq)]
pub enum NoteUpdateShape<'a> {
    /// Replace the editable fields. An absent folder, or empty content, is removed.
    Fields {
        folder_id: Option<&'a str>,
        title: &'a str,
        content: &'a str,
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete the note.
    Delete { by: Option<&'a str> },
}

/// A named folder a location's notes can be filed in.
#[derive(Clone, Debug, PartialEq)]
pub struct NoteFolder {
    pub id: String,
    pub location_id: String,
    pub name: String,
    pub created_by: Option<String>,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for NoteFolder {
    fn id(&self) -> &str {
        &self.id
    }
}

/// Every write to a note folder. Each fails with [`Error::NotFound`] when the folder
/// does not exist or is deleted, and returns the folder as it is after the write.
/// Deleting a folder leaves its notes alone: they keep `folder_id` and stay on their
/// location.
#[derive(Clone, Debug, PartialEq)]
pub enum NoteFolderUpdateShape<'a> {
    Name { name: &'a str },
    Delete,
}

/// A piece of equipment in a location's register ("Equipment"). See SCHEMA.md's
/// `equipment` section and [`crate::equipment`] for the rules.
///
/// `equipment_type` and `status` hold [`crate::equipment::EquipmentType::as_str`] and
/// [`crate::equipment::EquipmentStatus::as_str`] values. The status is only changed by
/// [`Handler::add_equipment_log_entry`], so every change is in the log.
#[derive(Clone, Debug, PartialEq)]
pub struct Equipment {
    pub id: String,
    pub location_id: String,
    pub equipment_type: String,
    pub name: String,
    pub description: String,
    pub status: String,
    /// When the status last changed (or the equipment was added).
    pub status_changed_at: u64,
    /// When someone last logged that they checked it.
    pub last_checked_at: Option<u64>,
    /// Photos attached to it, as ready asset IDs at its location, in the order shown (at
    /// most [`MAX_ATTACHED_PHOTOS`]). Each has an `asset_ref` owned by it.
    pub photo_asset_ids: Vec<String>,
    /// Notes linked to it, as IDs of live notes at its location, in the order shown (at
    /// most [`MAX_LINKED_NOTES`]). Each has a `note_ref` owned by it.
    pub note_ids: Vec<String>,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    /// Bumped by every [`EquipmentUpdateShape`] write, not by log entries.
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for Equipment {
    fn id(&self) -> &str {
        &self.id
    }
}

/// A piece of equipment being added. Its first log entry, a status change from nothing
/// to `status` with `comment`, is written with it.
#[derive(Clone, Debug, PartialEq)]
pub struct NewEquipment<'a> {
    /// Made by the caller with [`new_id`], so the photos' `asset_ref`s, which name it, can
    /// be written before it.
    pub id: &'a str,
    pub location_id: &'a str,
    pub equipment_type: &'a str,
    pub name: &'a str,
    pub description: &'a str,
    pub status: &'a str,
    pub comment: &'a str,
    pub photo_asset_ids: &'a [String],
    pub note_ids: &'a [String],
    pub created_by: Option<&'a str>,
}

/// Every write to a piece of equipment other than a log entry. Each fails with
/// [`Error::NotFound`] when it does not exist, is deleted or — for `Fields` — is no
/// longer at `expected_version`. Each returns the equipment as it is after the write.
#[derive(Clone, Debug, PartialEq)]
pub enum EquipmentUpdateShape<'a> {
    /// Replace the editable fields. Empty description is removed.
    Fields {
        equipment_type: &'a str,
        name: &'a str,
        description: &'a str,
        /// Empty removes every photo.
        photo_asset_ids: &'a [String],
        /// Empty removes every link.
        note_ids: &'a [String],
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete the equipment. Its log is kept.
    Delete { by: Option<&'a str> },
}

/// One line of a piece of equipment's log.
#[derive(Clone, Debug, PartialEq)]
pub struct EquipmentLogEntry {
    pub id: String,
    pub equipment_id: String,
    pub location_id: String,
    pub kind: EquipmentLogKind,
    /// The status before a status change; `None` for the entry written when the
    /// equipment was added, and for checks.
    pub from_status: Option<String>,
    /// The status after a status change, or the status it was checked in.
    pub status: String,
    /// Why, in the words of whoever made the entry; may be empty for a check.
    pub comment: String,
    pub created_by: Option<String>,
    pub created_at: u64,
    /// When it was written, in Unix microseconds: orders entries made within the same
    /// second.
    pub created_us: u64,
}

impl HasID for EquipmentLogEntry {
    fn id(&self) -> &str {
        &self.id
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EquipmentLogKind {
    StatusChange,
    Check,
}

impl EquipmentLogKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::StatusChange => "status_change",
            Self::Check => "check",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "status_change" => Some(Self::StatusChange),
            "check" => Some(Self::Check),
            _ => None,
        }
    }
}

/// What a new log entry records.
#[derive(Clone, Debug, PartialEq)]
pub enum EquipmentLogChange<'a> {
    /// The status changed from `from` to `to`.
    Status { from: &'a str, to: &'a str },
    /// Someone checked it, in `status`; the status is unchanged.
    Check { status: &'a str },
}

/// A log entry being added to a piece of equipment.
#[derive(Clone, Debug, PartialEq)]
pub struct NewEquipmentLogEntry<'a> {
    pub equipment_id: &'a str,
    pub location_id: &'a str,
    pub change: EquipmentLogChange<'a>,
    pub comment: &'a str,
    pub by: Option<&'a str>,
}

/// A booking of one or more pieces of a location's equipment for a time range
/// ("Reservations"). See SCHEMA.md's `equipment_reservation` section and
/// [`crate::reservations`] for the rules.
///
/// It is for the members in `reserved_for_person_ids` (the member who made it, unless
/// changed) or, when `reserved_for_text` is set, for whoever that names; never both.
/// Overlapping reservations are allowed; the API reports them as a warning.
#[derive(Clone, Debug, PartialEq)]
pub struct EquipmentReservation {
    pub id: String,
    pub location_id: String,
    /// At least one, with no repeats. Stored as a set, so in no particular order.
    pub equipment_ids: Vec<String>,
    pub start_time: u64,
    pub end_time: u64,
    /// Person IDs, with no repeats; empty when `reserved_for_text` is set. Stored as a
    /// set, so in no particular order.
    pub reserved_for_person_ids: Vec<String>,
    pub reserved_for_text: Option<String>,
    pub description: String,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    /// Bumped by every [`EquipmentReservationUpdateShape`] write.
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for EquipmentReservation {
    fn id(&self) -> &str {
        &self.id
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct NewEquipmentReservation<'a> {
    pub location_id: &'a str,
    pub equipment_ids: &'a [String],
    pub start_time: u64,
    pub end_time: u64,
    pub reserved_for_person_ids: &'a [String],
    pub reserved_for_text: Option<&'a str>,
    pub description: &'a str,
    pub created_by: Option<&'a str>,
}

/// Every write to a reservation. Each fails with [`Error::NotFound`] when it does not
/// exist, is deleted or — for `Fields` — is no longer at `expected_version`. Each
/// returns the reservation as it is after the write.
#[derive(Clone, Debug, PartialEq)]
pub enum EquipmentReservationUpdateShape<'a> {
    /// Replace the editable fields. Empty `reserved_for_person_ids`, an absent
    /// `reserved_for_text` or an empty description is removed.
    Fields {
        equipment_ids: &'a [String],
        start_time: u64,
        end_time: u64,
        reserved_for_person_ids: &'a [String],
        reserved_for_text: Option<&'a str>,
        description: &'a str,
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete the reservation.
    Delete { by: Option<&'a str> },
}

/// A pin on a location's shared map ("Map"). See SCHEMA.md's `map_pin` section.
///
/// Every pin belongs to its location; `layer_id` optionally puts it on one of the
/// location's [`MapLayer`]s. `latitude` / `longitude` are WGS 84 degrees. `address` and
/// `note` are free text, empty when absent. `pin_type` is a
/// [`MapPinType::as_str`](crate::map::MapPinType::as_str), absent for a plain pin.
#[derive(Clone, Debug, PartialEq)]
pub struct MapPin {
    pub id: String,
    pub location_id: String,
    pub layer_id: Option<String>,
    pub pin_type: Option<String>,
    pub title: String,
    pub latitude: f64,
    pub longitude: f64,
    pub address: String,
    pub note: String,
    /// Photos attached to it, as ready asset IDs at its location, in the order shown (at
    /// most [`MAX_ATTACHED_PHOTOS`]). Each has an `asset_ref` owned by it.
    pub photo_asset_ids: Vec<String>,
    /// Notes linked to it, as IDs of live notes at its location, in the order shown (at
    /// most [`MAX_LINKED_NOTES`]). Each has a `note_ref` owned by it.
    pub note_ids: Vec<String>,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for MapPin {
    fn id(&self) -> &str {
        &self.id
    }
}

/// The fields of a map pin being created. See [`MapPin`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewMapPin<'a> {
    /// Made by the caller with [`new_id`], so the photos' `asset_ref`s, which name it, can
    /// be written before it.
    pub id: &'a str,
    pub location_id: &'a str,
    pub layer_id: Option<&'a str>,
    pub pin_type: Option<&'a str>,
    pub title: &'a str,
    pub latitude: f64,
    pub longitude: f64,
    pub address: &'a str,
    pub note: &'a str,
    pub photo_asset_ids: &'a [String],
    pub note_ids: &'a [String],
    pub created_by: Option<&'a str>,
}

/// Every write to a map pin. Each fails with [`Error::NotFound`] when the pin does not
/// exist, is deleted or — for `Fields` — is no longer at `expected_version`, so two
/// people saving the same pin cannot silently overwrite each other. Each returns the
/// pin as it is after the write.
#[derive(Clone, Debug, PartialEq)]
pub enum MapPinUpdateShape<'a> {
    /// Replace the editable fields. An absent layer or type, or an empty address or
    /// note, is removed.
    Fields {
        layer_id: Option<&'a str>,
        pin_type: Option<&'a str>,
        title: &'a str,
        latitude: f64,
        longitude: f64,
        address: &'a str,
        note: &'a str,
        /// Empty removes every photo.
        photo_asset_ids: &'a [String],
        /// Empty removes every link.
        note_ids: &'a [String],
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete the pin.
    Delete { by: Option<&'a str> },
}

/// A named layer a location's map pins can be put on.
#[derive(Clone, Debug, PartialEq)]
pub struct MapLayer {
    pub id: String,
    pub location_id: String,
    pub name: String,
    pub created_by: Option<String>,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for MapLayer {
    fn id(&self) -> &str {
        &self.id
    }
}

/// Every write to a map layer. Each fails with [`Error::NotFound`] when the layer does
/// not exist or is deleted, and returns the layer as it is after the write. Deleting a
/// layer leaves its pins alone: they keep `layer_id` and stay on their location's map.
#[derive(Clone, Debug, PartialEq)]
pub enum MapLayerUpdateShape<'a> {
    Name { name: &'a str },
    Delete,
}

/// A named, coloured calendar a location's events can be put in ("Calendar"). See
/// SCHEMA.md's `calendar` section.
///
/// `color` holds a [`crate::calendar::CalendarColor::as_str`] value.
#[derive(Clone, Debug, PartialEq)]
pub struct Calendar {
    pub id: String,
    pub location_id: String,
    pub name: String,
    pub color: String,
    pub created_by: Option<String>,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for Calendar {
    fn id(&self) -> &str {
        &self.id
    }
}

/// Every write to a calendar. Each fails with [`Error::NotFound`] when the calendar does
/// not exist or is deleted, and returns it as it is after the write. Deleting a calendar
/// leaves its events alone: they keep `calendar_id` and show as in no calendar.
#[derive(Clone, Debug, PartialEq)]
pub enum CalendarUpdateShape<'a> {
    Fields { name: &'a str, color: &'a str },
    Delete,
}

/// An event in a location's shared calendar ("Calendar"). See SCHEMA.md's
/// `calendar_event` section and [`crate::calendar`] for the rules.
///
/// `calendar_id` optionally puts it in one of the location's [`Calendar`]s. `last_end`
/// is [`crate::calendar::last_end`] of its timing and recurrence, stored for the index
/// that finds the events reaching a window.
#[derive(Clone, Debug, PartialEq)]
pub struct CalendarEvent {
    pub id: String,
    pub location_id: String,
    pub calendar_id: Option<String>,
    pub title: String,
    pub description: String,
    pub timing: crate::calendar::Timing,
    pub recurrence: Option<crate::calendar::Recurrence>,
    pub last_end: u64,
    /// Notes linked to it, as IDs of live notes at its location, in the order shown (at
    /// most [`MAX_LINKED_NOTES`]). Each has a `note_ref` owned by it.
    pub note_ids: Vec<String>,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    /// Bumped by every [`CalendarEventUpdateShape`] write.
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for CalendarEvent {
    fn id(&self) -> &str {
        &self.id
    }
}

/// The fields of an event being created. See [`CalendarEvent`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewCalendarEvent<'a> {
    /// Made by the caller with [`new_id`], so the notes' `note_ref`s, which name it, can
    /// be written before it.
    pub id: &'a str,
    pub location_id: &'a str,
    pub calendar_id: Option<&'a str>,
    pub title: &'a str,
    pub description: &'a str,
    pub timing: crate::calendar::Timing,
    pub recurrence: Option<crate::calendar::Recurrence>,
    pub note_ids: &'a [String],
    pub created_by: Option<&'a str>,
}

/// Every write to an event. Each fails with [`Error::NotFound`] when it does not exist,
/// is deleted or — for `Fields` — is no longer at `expected_version`. Each returns the
/// event as it is after the write.
#[derive(Clone, Debug, PartialEq)]
pub enum CalendarEventUpdateShape<'a> {
    /// Replace the editable fields. An absent calendar or recurrence, or an empty
    /// description, is removed.
    Fields {
        calendar_id: Option<&'a str>,
        title: &'a str,
        description: &'a str,
        timing: crate::calendar::Timing,
        recurrence: Option<crate::calendar::Recurrence>,
        /// Empty removes every link.
        note_ids: &'a [String],
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete the event.
    Delete { by: Option<&'a str> },
}

/// A meeting in a location's Agendas ("Agendas" in Tally): a scheduled meeting with its
/// agenda items and minutes. See SCHEMA.md's `meeting` section.
///
/// Its status is derived, see [`Meeting::status`]. Deleting a meeting leaves its
/// [`AgendaItem`]s alone: they become unreachable.
#[derive(Clone, Debug, PartialEq)]
pub struct Meeting {
    pub id: String,
    pub location_id: String,
    /// One line of plain text.
    pub title: String,
    /// Plain text (where, purpose); empty when absent.
    pub description: String,
    /// The scheduled start, Unix seconds.
    pub starts_at: u64,
    /// When it was started; absent until then.
    pub started_at: Option<u64>,
    /// When it was finished; absent until then, and cleared when it is started again.
    pub finished_at: Option<u64>,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    /// Bumped by every [`MeetingUpdateShape`] write.
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

/// Where a [`Meeting`] is in its life.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MeetingStatus {
    Planned,
    InProgress,
    Finished,
}

impl Meeting {
    /// Not started is planned, started and not finished is in progress, finished is
    /// finished.
    pub fn status(&self) -> MeetingStatus {
        if self.finished_at.is_some() {
            MeetingStatus::Finished
        } else if self.started_at.is_some() {
            MeetingStatus::InProgress
        } else {
            MeetingStatus::Planned
        }
    }
}

impl HasID for Meeting {
    fn id(&self) -> &str {
        &self.id
    }
}

/// The fields of a meeting being created. See [`Meeting`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewMeeting<'a> {
    pub location_id: &'a str,
    pub title: &'a str,
    pub description: &'a str,
    pub starts_at: u64,
    pub created_by: Option<&'a str>,
}

/// Every write to a meeting. Each fails with [`Error::NotFound`] when it does not exist,
/// is deleted or — except for `Delete` — is no longer at `expected_version`. Each
/// returns the meeting as it is after the write.
#[derive(Clone, Debug, PartialEq)]
pub enum MeetingUpdateShape<'a> {
    /// Replace the editable fields. An empty description is removed.
    Fields {
        title: &'a str,
        description: &'a str,
        starts_at: u64,
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Record it as started at `at` (Unix seconds) and clear `finished_at`, so starting
    /// a finished meeting reopens it. The caller decides `at`, so a reopened meeting can
    /// keep its original start.
    Start {
        at: u64,
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Record it as finished at `at` (Unix seconds).
    Finish {
        at: u64,
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete the meeting.
    Delete { by: Option<&'a str> },
}

/// A topic on a meeting's agenda, with one Markdown text box for what it is about and the
/// minutes taken against it. See SCHEMA.md's `agenda_item` section.
///
/// The link lists each hold up to 10 IDs of things at the same location, in the order
/// shown; they may name something deleted since, which readers leave out. Photos and
/// notes have `asset_ref`s and `note_ref`s owned by `agenda_item#<id>`.
#[derive(Clone, Debug, PartialEq)]
pub struct AgendaItem {
    pub id: String,
    pub meeting_id: String,
    /// The meeting's location, copied from it.
    pub location_id: String,
    /// The item's single text box, Markdown as in Notes; empty when absent. An item
    /// with no text names at least one link (the API enforces this, not the database).
    pub text: String,
    /// Person ID of the member presenting it.
    pub presenter_id: String,
    /// 1-based order on the agenda.
    pub position: u64,
    pub task_ids: Vec<String>,
    pub equipment_ids: Vec<String>,
    pub on_call_role_ids: Vec<String>,
    pub photo_asset_ids: Vec<String>,
    pub note_ids: Vec<String>,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    /// Bumped by every [`AgendaItemUpdateShape`] write.
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for AgendaItem {
    fn id(&self) -> &str {
        &self.id
    }
}

/// The fields of an agenda item being created. See [`AgendaItem`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewAgendaItem<'a> {
    /// Made by the caller with [`new_id`], so the photos' `asset_ref`s and the notes'
    /// `note_ref`s, which name it, can be written before it.
    pub id: &'a str,
    pub meeting_id: &'a str,
    pub location_id: &'a str,
    pub text: &'a str,
    pub presenter_id: &'a str,
    pub position: u64,
    pub task_ids: &'a [String],
    pub equipment_ids: &'a [String],
    pub on_call_role_ids: &'a [String],
    pub photo_asset_ids: &'a [String],
    pub note_ids: &'a [String],
    pub created_by: Option<&'a str>,
}

/// Every write to an agenda item. Each fails with [`Error::NotFound`] when it does not
/// exist, is deleted or — except for `Delete` — is no longer at `expected_version`.
/// Each returns the item as it is after the write.
#[derive(Clone, Debug, PartialEq)]
pub enum AgendaItemUpdateShape<'a> {
    /// Replace the editable fields. An empty text and an empty list are removed.
    Fields {
        text: &'a str,
        presenter_id: &'a str,
        task_ids: &'a [String],
        equipment_ids: &'a [String],
        on_call_role_ids: &'a [String],
        photo_asset_ids: &'a [String],
        note_ids: &'a [String],
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Move it to `position` on the agenda.
    Position {
        position: u64,
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete the item.
    Delete { by: Option<&'a str> },
}

/// An on-call role at a location ("On Call"), such as Duty Officer, and who holds it
/// now. See SCHEMA.md's `on_call_role` section.
///
/// A role with anyone in it has exactly one primary; `secondary_person_ids` are the
/// others sharing it and is empty when the primary is absent.
#[derive(Clone, Debug, PartialEq)]
pub struct OnCallRole {
    pub id: String,
    pub location_id: String,
    pub name: String,
    /// Plain text; empty when absent.
    pub description: String,
    /// A number that reaches whoever holds the role (e.g. a diverted duty phone).
    pub phone: Option<String>,
    pub primary_person_id: Option<String>,
    pub secondary_person_ids: Vec<String>,
    /// When the people in the role last changed, or when it was created with people in
    /// it. Absent while nobody has been put in it.
    pub members_changed_at: Option<u64>,
    /// Notes linked to it, as IDs of live notes at its location, in the order shown (at
    /// most [`MAX_LINKED_NOTES`]). Each has a `note_ref` owned by it.
    pub note_ids: Vec<String>,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for OnCallRole {
    fn id(&self) -> &str {
        &self.id
    }
}

/// The fields of an on-call role being created. See [`OnCallRole`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewOnCallRole<'a> {
    /// Made by the caller with [`new_id`], so the notes' `note_ref`s, which name it, can
    /// be written before it.
    pub id: &'a str,
    pub location_id: &'a str,
    pub name: &'a str,
    pub description: &'a str,
    pub phone: Option<&'a str>,
    pub primary_person_id: Option<&'a str>,
    pub secondary_person_ids: &'a [String],
    pub note_ids: &'a [String],
    pub created_by: Option<&'a str>,
}

/// Every write to an on-call role. Each fails with [`Error::NotFound`] when the role
/// does not exist, is deleted or — for `Fields` — is no longer at `expected_version`.
/// Each returns the role as it is after the write.
#[derive(Clone, Debug, PartialEq)]
pub enum OnCallRoleUpdateShape<'a> {
    /// Replace the editable fields. Absent values, an empty description and an empty
    /// list of secondaries are removed.
    Fields {
        name: &'a str,
        description: &'a str,
        phone: Option<&'a str>,
        primary_person_id: Option<&'a str>,
        secondary_person_ids: &'a [String],
        members_changed_at: Option<u64>,
        /// Empty removes every link.
        note_ids: &'a [String],
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete the role.
    Delete { by: Option<&'a str> },
}

/// A contact added by hand to Tally's Contacts ("shared contacts"): a location's own,
/// such as its Duty Officer phone, or a statewide one, such as the SOC, the EAP or peer
/// support. See SCHEMA.md's `shared_contact` section.
#[derive(Clone, Debug, PartialEq)]
pub struct SharedContact {
    pub id: String,
    /// The location the contact belongs to; `None` for an instance-wide one.
    pub location_id: Option<String>,
    /// Always set: the instance the contact is in, directly or through its location.
    pub instance_id: String,
    pub name: String,
    /// Plain text; empty when absent.
    pub description: String,
    pub phone: Option<String>,
    /// Whether `phone` takes text messages. Always false without a phone.
    pub phone_can_sms: bool,
    pub email: Option<String>,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for SharedContact {
    fn id(&self) -> &str {
        &self.id
    }
}

/// Which list a shared contact is on: one location's, or the statewide one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SharedContactScope<'a> {
    Location(&'a str),
    /// Every location in the instance.
    Instance(&'a str),
}

impl<'a> SharedContactScope<'a> {
    /// The scope of a contact row: its location, or else its instance.
    pub fn of(location_id: Option<&'a str>, instance_id: &'a str) -> Self {
        match location_id {
            Some(id) => Self::Location(id),
            None => Self::Instance(instance_id),
        }
    }

    pub fn location_id(self) -> Option<&'a str> {
        match self {
            Self::Location(id) => Some(id),
            Self::Instance(_) => None,
        }
    }
}

/// The fields of a shared contact being created. See [`SharedContact`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewSharedContact<'a> {
    pub scope: SharedContactScope<'a>,
    pub instance_id: &'a str,
    pub name: &'a str,
    pub description: &'a str,
    pub phone: Option<&'a str>,
    pub phone_can_sms: bool,
    pub email: Option<&'a str>,
    pub created_by: Option<&'a str>,
}

/// Every write to a shared contact. Each fails with [`Error::NotFound`] when the contact
/// does not exist, is deleted or — for `Fields` — is no longer at `expected_version`.
/// Each returns the contact as it is after the write. A contact never moves between
/// scopes.
#[derive(Clone, Debug, PartialEq)]
pub enum SharedContactUpdateShape<'a> {
    /// Replace the editable fields. Absent values and an empty description are removed.
    Fields {
        name: &'a str,
        description: &'a str,
        phone: Option<&'a str>,
        phone_can_sms: bool,
        email: Option<&'a str>,
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete the contact.
    Delete { by: Option<&'a str> },
}

#[derive(Clone, Debug, PartialEq)]
pub struct LoginCode {
    pub email: String,
    pub code_hash: String,
    pub expires_at: u64,
    pub attempts: u64,
    pub last_sent_at: u64,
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

/// Where a device was when it reported in for a [`LocationShare`]: WGS 84 degrees,
/// metres and metres per second, as the phone reported them.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SharedPosition {
    pub latitude: f64,
    pub longitude: f64,
    /// Radius of uncertainty of the position, in metres.
    pub accuracy: Option<f64>,
    /// Metres above the WGS 84 ellipsoid.
    pub altitude: Option<f64>,
    pub altitude_accuracy: Option<f64>,
    /// Direction of travel, degrees clockwise from true north (0 ≤ heading < 360).
    pub heading: Option<f64>,
    pub speed: Option<f64>,
    /// Unix seconds when the device took the fix, never later than when it was stored.
    pub recorded_at: u64,
}

/// A user sharing their position with a location's members ("Locate"), for a fixed
/// time. One per user: starting another replaces it. Only the latest position is kept.
/// See SCHEMA.md's `location_share` section.
#[derive(Clone, Debug, PartialEq)]
pub struct LocationShare {
    /// The sharing member's person ID; also the table's key (`id`).
    pub person_id: String,
    pub location_id: String,
    pub position: SharedPosition,
    /// How often the device said it would report in, in seconds.
    pub interval_secs: u64,
    pub started_at: u64,
    /// When sharing stops: later reports are refused.
    pub ends_at: u64,
    /// When the latest position arrived.
    pub updated_at: u64,
    /// When the share stops showing, a while after the latest position (the table's TTL).
    pub expires_at: u64,
}

impl HasID for LocationShare {
    fn id(&self) -> &str {
        &self.person_id
    }
}

// ── Availability ─────────────────────────────────────────────────────────────

/// What a member says about part of a day. See [`Availability`].
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum AvailabilityStatus {
    Available,
    /// Can come if the unit is short.
    IfNeeded,
    Unavailable,
}

impl AvailabilityStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            AvailabilityStatus::Available => "AVAILABLE",
            AvailabilityStatus::IfNeeded => "IF_NEEDED",
            AvailabilityStatus::Unavailable => "UNAVAILABLE",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "AVAILABLE" => Some(AvailabilityStatus::Available),
            "IF_NEEDED" => Some(AvailabilityStatus::IfNeeded),
            "UNAVAILABLE" => Some(AvailabilityStatus::Unavailable),
            _ => None,
        }
    }
}

/// A member's answer for one date at one location: whether the unit can call on them
/// that day and that night. One per member, location and date; a member who hasn't
/// answered has none. See SCHEMA.md's `availability` section.
#[derive(Clone, Debug, PartialEq)]
pub struct Availability {
    pub location_id: String,
    pub person_id: String,
    pub date: NaiveDate,
    /// `None` for no answer.
    pub day: Option<AvailabilityStatus>,
    pub night: Option<AvailabilityStatus>,
    /// One line; empty when there is none.
    pub note: String,
    pub updated_at: u64,
    /// Unix timestamp; DynamoDB TTL auto-deletes after this.
    pub expires_at: u64,
}

// ── Notifications ────────────────────────────────────────────────────────────

/// One notification in one user's inbox. An event notifying several users is stored as
/// a full copy per recipient, sharing `notification_id`, so reading an inbox is a
/// single query. See SCHEMA.md's `notification` section.
#[derive(Clone, Debug, PartialEq)]
pub struct NotificationRecord {
    /// The recipient: a member, by person ID. The table's hash key.
    pub person_id: String,
    /// See [`notification_sk`]. The table's range key, and the paging cursor.
    pub sk: String,
    /// Shared by every recipient's copy of one event.
    pub notification_id: String,
    /// The producing app, e.g. `reservations`.
    pub source: String,
    /// What happened, e.g. `reservation.for_you`.
    pub kind: String,
    pub location_id: Option<String>,
    /// The member whose action caused it, if a member did.
    pub actor_person_id: Option<String>,
    pub title: String,
    pub body: Option<String>,
    /// What tapping the notification should open, e.g. `reservation` and its ID.
    pub target_type: Option<String>,
    pub target_id: Option<String>,
    /// Unix seconds.
    pub created_at: u64,
    /// Unix seconds; None while unread.
    pub read_at: Option<u64>,
    /// Unix seconds; the table's TTL.
    pub expires_at: u64,
}

impl NotificationRecord {
    pub fn is_read(&self) -> bool {
        self.read_at.is_some()
    }
}

/// The `sk` of a `notification` item: the creation time in milliseconds zero-padded to
/// 13 digits, `#`, then the event's `notification_id`. Lexical order is time order
/// (until the year 2286), so newest first is a descending query, and the ID keeps it
/// unique when two events share a millisecond.
pub fn notification_sk(created_ms: u64, notification_id: &str) -> String {
    format!("{created_ms:013}#{notification_id}")
}

// ── Assets and photos ────────────────────────────────────────────────────────

/// How long a photo stays in its unit's stream after it was added.
pub const PHOTO_LIFETIME_SECS: u64 = 30 * 24 * 60 * 60;

/// How long a hidden photo lingers before the sweep removes it: its `expires_at` becomes
/// the earlier of itself and the time it was hidden plus this.
pub const HIDDEN_PHOTO_GRACE_SECS: u64 = 7 * 24 * 60 * 60;

/// The most photos a task, piece of equipment or map pin can have attached.
pub const MAX_ATTACHED_PHOTOS: usize = 10;

/// The most notes a task, map pin, piece of equipment, calendar event or on-call role
/// can link to.
pub const MAX_LINKED_NOTES: usize = 10;

/// How long an asset may stay `pending` (its upload not completed) before DynamoDB's TTL
/// removes the row.
pub const PENDING_ASSET_TTL_SECS: u64 = 24 * 60 * 60;

/// The `kind` of an `ephemeral_state` item that is a daily counter rather than a
/// key/value record. See SCHEMA.md.
pub const COUNTER_KIND: &str = "counter";

/// What an asset is. Files other than images come later.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AssetKind {
    Image,
}

impl AssetKind {
    /// Stable string stored in the `kind` attribute.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Image => "image",
        }
    }

    /// Inverse of [`AssetKind::as_str`].
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "image" => Some(Self::Image),
            _ => None,
        }
    }
}

/// Where an asset is in its life: `Pending` until its upload is completed, `Ready` once
/// the file is in place, `Deleting` while the (future) garbage collector removes it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AssetStatus {
    Pending,
    Ready,
    Deleting,
}

impl AssetStatus {
    /// Stable string stored in the `status` attribute.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Ready => "ready",
            Self::Deleting => "deleting",
        }
    }

    /// Inverse of [`AssetStatus::as_str`].
    pub fn parse(s: &str) -> Option<Self> {
        Some(match s {
            "pending" => Self::Pending,
            "ready" => Self::Ready,
            "deleting" => Self::Deleting,
            _ => return None,
        })
    }
}

/// An uploaded file, scoped to a location. See SCHEMA.md's `asset` section.
#[derive(Clone, Debug, PartialEq)]
pub struct Asset {
    pub id: String,
    pub location_id: String,
    pub kind: AssetKind,
    pub status: AssetStatus,
    pub content_type: String,
    pub byte_size: u64,
    pub original_filename: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    /// Unix seconds, from the original's metadata.
    pub taken_at: Option<u64>,
    pub camera_make: Option<String>,
    pub camera_model: Option<String>,
    /// Person ID of the uploading member.
    pub created_by: String,
    pub created_at: u64,
    pub completed_at: Option<u64>,
    /// DynamoDB TTL; present only while `Pending`.
    pub expires_at: Option<u64>,
}

impl HasID for Asset {
    fn id(&self) -> &str {
        &self.id
    }
}

/// The fields of an asset being created (always `Pending`). See [`Asset`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewAsset<'a> {
    pub location_id: &'a str,
    pub kind: AssetKind,
    pub content_type: &'a str,
    pub byte_size: u64,
    pub original_filename: Option<&'a str>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub taken_at: Option<u64>,
    pub camera_make: Option<&'a str>,
    pub camera_model: Option<&'a str>,
    pub created_by: &'a str,
}

/// One owner's use of an asset: an `asset_ref` row. See SCHEMA.md.
#[derive(Clone, Debug, PartialEq)]
pub struct AssetRef {
    pub asset_id: String,
    /// `<owner_type>#<owner_id>`; see [`asset_owner`].
    pub owner: String,
    pub location_id: String,
    pub created_at: u64,
}

/// The `owner` of an [`AssetRef`], e.g. `photo#abc123`.
pub fn asset_owner(owner_type: &str, owner_id: &str) -> String {
    format!("{owner_type}#{owner_id}")
}

/// One owner's link to a note: a `note_ref` row. See SCHEMA.md.
#[derive(Clone, Debug, PartialEq)]
pub struct NoteRef {
    pub note_id: String,
    /// `<owner_type>#<owner_id>`; see [`note_owner`].
    pub owner: String,
    pub location_id: String,
    pub created_at: u64,
}

/// The `owner` of a [`NoteRef`], e.g. `task#abc123`.
pub fn note_owner(owner_type: &str, owner_id: &str) -> String {
    format!("{owner_type}#{owner_id}")
}

/// A photo in a unit's Tally photo stream. See SCHEMA.md's `photo` section.
#[derive(Clone, Debug, PartialEq)]
pub struct Photo {
    pub id: String,
    pub location_id: String,
    pub asset_id: String,
    /// Person ID of the member who added it.
    pub created_by: String,
    pub created_at: u64,
    /// Unix seconds, copied from the asset.
    pub taken_at: Option<u64>,
    /// Photos older than this are not shown, and are swept.
    pub expires_at: u64,
    /// Equal to `location_id` while the photo is visible in the stream; absent once it
    /// is hidden or swept.
    pub visible_location_id: Option<String>,
    pub hidden_at: Option<u64>,
    pub hidden_by: Option<String>,
    /// Soft delete, set by the sweep.
    pub deleted: Option<u64>,
    pub version: u64,
}

impl HasID for Photo {
    fn id(&self) -> &str {
        &self.id
    }
}

impl Photo {
    /// When the photo was taken, or failing that added: what the stream orders by.
    pub fn sort_time(&self) -> u64 {
        photo_sort_time(self.taken_at, self.created_at)
    }

    /// The photo's `sort_key`, the range key of the stream index.
    pub fn sort_key(&self) -> String {
        photo_sort_key(self.taken_at, self.created_at, &self.id)
    }

    /// Whether the photo is in its unit's stream: not hidden, not swept.
    pub fn is_visible(&self) -> bool {
        self.visible_location_id.is_some() && self.deleted.is_none()
    }
}

/// The fields of a photo being created. `taken_at` is the asset's. See [`Photo`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewPhoto<'a> {
    pub location_id: &'a str,
    pub asset_id: &'a str,
    pub created_by: &'a str,
    pub taken_at: Option<u64>,
}

/// What a photo is ordered by in the stream: when it was taken, else when it was added.
pub fn photo_sort_time(taken_at: Option<u64>, created_at: u64) -> u64 {
    taken_at.unwrap_or(created_at)
}

/// A photo's `sort_key`: [`photo_sort_time`] zero-padded to 10 digits (so keys sort as the
/// times do, until the year 2286), then `#` and the photo's id to keep keys unique.
pub fn photo_sort_key(taken_at: Option<u64>, created_at: u64, id: &str) -> String {
    format!("{:010}#{}", photo_sort_time(taken_at, created_at), id)
}

/// The photo id at the end of a `sort_key`, or `None` if it is not one.
pub fn photo_id_from_sort_key(sort_key: &str) -> Option<&str> {
    let (time, id) = sort_key.split_once('#')?;
    (!time.is_empty() && time.bytes().all(|b| b.is_ascii_digit()) && !id.is_empty()).then_some(id)
}

/// A photo's `expires_at` once hidden at `hidden_at`: the earlier of what it was and
/// `hidden_at` plus [`HIDDEN_PHOTO_GRACE_SECS`].
pub fn hidden_photo_expires_at(expires_at: u64, hidden_at: u64) -> u64 {
    expires_at.min(hidden_at + HIDDEN_PHOTO_GRACE_SECS)
}

// ── Audit log ────────────────────────────────────────────────────────────────

/// `Sync` is required so a `&impl Handler` (including the erased handle returned by
/// [`crate::app::HasDb::db`]) can be held across `.await` inside the `Send` futures the
/// GraphQL/Poem stack builds. Both implementors (`dynamodb::Handler`, `mockdb::Handler`)
/// are already `Sync`.
pub trait Handler: Sync {
    // ── Instances ─────────────────────────────────────────────────────────────

    /// `id` is `None` for a generated ID; the NSW SES instance is seeded with a fixed one.
    fn create_instance(
        &self,
        id: Option<&str>,
        name: &str,
    ) -> impl Future<Output = Result<Instance>> + Send;
    fn get_instances<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Instance>>>> + Send;
    fn list_instances(&self) -> impl Future<Output = Result<Vec<Instance>>> + Send;
    /// Replaces the instance's features. `NotFound` if there's no such instance.
    fn set_instance_features(
        &self,
        id: &str,
        features: &std::collections::BTreeSet<InstanceFeature>,
    ) -> impl Future<Output = Result<()>> + Send;
    /// Replaces the instance's signup email domains (stored lowercased); none removes them.
    /// `NotFound` if there's no such instance.
    fn set_instance_signup_domains(
        &self,
        id: &str,
        domains: &std::collections::BTreeSet<String>,
    ) -> impl Future<Output = Result<()>> + Send;
    /// Sets the instance's join instructions; `None` clears them. `NotFound` if there's no
    /// such instance.
    fn set_instance_join_instructions(
        &self,
        id: &str,
        instructions: Option<&str>,
    ) -> impl Future<Output = Result<()>> + Send;

    // ── Users and people ──────────────────────────────────────────────────────

    fn get_users<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<User>>>> + Send;
    /// The ID of the user with this email (compared as [`email_key`]), if any.
    fn get_user_id_by_email(
        &self,
        email: &str,
    ) -> impl Future<Output = Result<Option<String>>> + Send;
    /// Fails with [`Error::Conflict`] if a user already has this email.
    fn create_user(&self, email: &str, is_super: bool)
    -> impl Future<Output = Result<User>> + Send;
    fn update_user(&self, id: &str, change: UserUpdate) -> impl Future<Output = Result<()>> + Send;
    fn get_persons<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Person>>>> + Send;
    /// Fails with [`Error::Conflict`] if the user already has a person in the instance.
    fn create_person(
        &self,
        user_id: &str,
        instance_id: &str,
        name: &str,
    ) -> impl Future<Output = Result<Person>> + Send;
    /// The user's live person in the instance, read consistently: one made a moment ago
    /// is found, which [`list_persons_for_user`](Self::list_persons_for_user) (an index)
    /// may not show yet.
    fn get_person_for_user_in_instance(
        &self,
        user_id: &str,
        instance_id: &str,
    ) -> impl Future<Output = Result<Option<Person>>> + Send;
    /// Every live person the user has, one per instance.
    fn list_persons_for_user(
        &self,
        user_id: &str,
    ) -> impl Future<Output = Result<Vec<Person>>> + Send;
    fn update_person_name(&self, id: &str, name: &str) -> impl Future<Output = Result<()>> + Send;

    // ── Locations and membership ──────────────────────────────────────────────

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
    /// Adds the membership, or replaces it (changing a role).
    fn put_location_member(
        &self,
        member: &LocationMember,
    ) -> impl Future<Output = Result<()>> + Send;
    fn get_location_member(
        &self,
        location_id: &str,
        person_id: &str,
    ) -> impl Future<Output = Result<Option<LocationMember>>> + Send;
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

    // ── Invites ───────────────────────────────────────────────────────────────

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

    // ── Join codes and requests ───────────────────────────────────────────────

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

    // ── Email login codes ────────────────────────────────────────────────────

    fn put_login_code(
        &self,
        email: &str,
        code_hash: &str,
        expires_at: u64,
        last_sent_at: u64,
    ) -> impl Future<Output = Result<()>> + Send;

    fn get_login_code(&self, email: &str)
    -> impl Future<Output = Result<Option<LoginCode>>> + Send;

    fn delete_login_code(&self, email: &str) -> impl Future<Output = Result<()>> + Send;

    fn increment_login_code_attempts(&self, email: &str)
    -> impl Future<Output = Result<()>> + Send;

    // ── User tokens (opaque, hashed, sliding expiry) ─────────────────────────

    // ── OAuth grants (MCP access/refresh tokens) ─────────────────────────────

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

    // ── WebAuthn passkey credentials ─────────────────────────────────────────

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

    // ── WebAuthn challenge state ──────────────────────────────────────────────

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

    // ── Generic ephemeral state ───────────────────────────────────────────────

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

    // ── Tasks ─────────────────────────────────────────────────────────────────

    fn get_tasks<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Task>>>> + Send;
    /// Open tasks only, deleted ones never; in `show_date` order. Reads a GSI, so a
    /// write may take a moment to show up.
    fn list_tasks(&self, query: ListTasksQuery) -> impl Future<Output = Result<Vec<Task>>> + Send;
    fn create_task(&self, task: NewTask<'_>) -> impl Future<Output = Result<Task>> + Send;
    fn update_task(
        &self,
        id: &str,
        change: TaskUpdateShape<'_>,
    ) -> impl Future<Output = Result<Task>> + Send;

    fn get_task_lists<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<TaskList>>>> + Send;
    /// A location's task lists, deleted ones left out.
    fn list_task_lists(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<TaskList>>> + Send;
    fn create_task_list(
        &self,
        location_id: &str,
        name: &str,
        created_by: Option<&str>,
    ) -> impl Future<Output = Result<TaskList>> + Send;
    fn update_task_list(
        &self,
        id: &str,
        change: TaskListUpdateShape<'_>,
    ) -> impl Future<Output = Result<TaskList>> + Send;

    // ── Notes ─────────────────────────────────────────────────────────────────

    fn get_notes<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Note>>>> + Send;
    /// A location's notes, deleted ones left out, in no particular order. Reads a GSI,
    /// so a write may take a moment to show up.
    fn list_notes(&self, location_id: &str) -> impl Future<Output = Result<Vec<Note>>> + Send;
    fn create_note(&self, note: NewNote<'_>) -> impl Future<Output = Result<Note>> + Send;
    fn update_note(
        &self,
        id: &str,
        change: NoteUpdateShape<'_>,
    ) -> impl Future<Output = Result<Note>> + Send;

    fn get_note_folders<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<NoteFolder>>>> + Send;
    /// A location's note folders, deleted ones left out.
    fn list_note_folders(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<NoteFolder>>> + Send;
    fn create_note_folder(
        &self,
        location_id: &str,
        name: &str,
        created_by: Option<&str>,
    ) -> impl Future<Output = Result<NoteFolder>> + Send;
    fn update_note_folder(
        &self,
        id: &str,
        change: NoteFolderUpdateShape<'_>,
    ) -> impl Future<Output = Result<NoteFolder>> + Send;

    // ── Equipment ─────────────────────────────────────────────────────────────

    fn get_equipment<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Equipment>>>> + Send;
    /// A location's equipment, deleted ones left out, in no particular order. Reads a
    /// GSI, so a write may take a moment to show up.
    fn list_equipment(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<Equipment>>> + Send;
    /// Add a piece of equipment together with its first log entry, atomically.
    fn create_equipment(
        &self,
        equipment: NewEquipment<'_>,
    ) -> impl Future<Output = Result<(Equipment, EquipmentLogEntry)>> + Send;
    fn update_equipment(
        &self,
        id: &str,
        change: EquipmentUpdateShape<'_>,
    ) -> impl Future<Output = Result<Equipment>> + Send;
    /// Append a log entry and, atomically with it, apply it to the equipment: a status
    /// change sets the status, a check stamps `last_checked_at`. Fails with
    /// [`Error::NotFound`] when the equipment does not exist, is deleted or is no longer
    /// in the status the entry starts from (`from`, or a check's `status`), so the log
    /// never records a change from a status it was not in. Returns the equipment after
    /// the write and the new entry.
    fn add_equipment_log_entry(
        &self,
        entry: NewEquipmentLogEntry<'_>,
    ) -> impl Future<Output = Result<(Equipment, EquipmentLogEntry)>> + Send;
    /// A piece of equipment's log, in no particular order. Kept when the equipment is
    /// deleted.
    fn list_equipment_log(
        &self,
        equipment_id: &str,
    ) -> impl Future<Output = Result<Vec<EquipmentLogEntry>>> + Send;

    // ── Equipment reservations ────────────────────────────────────────────────

    fn get_equipment_reservations<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<EquipmentReservation>>>> + Send;
    /// A location's reservations that end after `ending_after` (Unix seconds), deleted
    /// ones left out, in no particular order. Reads a GSI keyed on the end time, so past
    /// reservations cost nothing, and a write may take a moment to show up.
    fn list_equipment_reservations(
        &self,
        location_id: &str,
        ending_after: u64,
    ) -> impl Future<Output = Result<Vec<EquipmentReservation>>> + Send;
    fn create_equipment_reservation(
        &self,
        reservation: NewEquipmentReservation<'_>,
    ) -> impl Future<Output = Result<EquipmentReservation>> + Send;
    fn update_equipment_reservation(
        &self,
        id: &str,
        change: EquipmentReservationUpdateShape<'_>,
    ) -> impl Future<Output = Result<EquipmentReservation>> + Send;

    // ── Map ───────────────────────────────────────────────────────────────────

    fn get_map_pins<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<MapPin>>>> + Send;
    /// A location's map pins, deleted ones left out, in no particular order. Reads a
    /// GSI, so a write may take a moment to show up.
    fn list_map_pins(&self, location_id: &str) -> impl Future<Output = Result<Vec<MapPin>>> + Send;
    fn create_map_pin(&self, pin: NewMapPin<'_>) -> impl Future<Output = Result<MapPin>> + Send;
    fn update_map_pin(
        &self,
        id: &str,
        change: MapPinUpdateShape<'_>,
    ) -> impl Future<Output = Result<MapPin>> + Send;

    fn get_map_layers<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<MapLayer>>>> + Send;
    /// A location's map layers, deleted ones left out.
    fn list_map_layers(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<MapLayer>>> + Send;
    fn create_map_layer(
        &self,
        location_id: &str,
        name: &str,
        created_by: Option<&str>,
    ) -> impl Future<Output = Result<MapLayer>> + Send;
    fn update_map_layer(
        &self,
        id: &str,
        change: MapLayerUpdateShape<'_>,
    ) -> impl Future<Output = Result<MapLayer>> + Send;

    // ── Calendar ──────────────────────────────────────────────────────────────

    fn get_calendars<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Calendar>>>> + Send;
    /// A location's calendars, deleted ones left out.
    fn list_calendars(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<Calendar>>> + Send;
    fn create_calendar(
        &self,
        location_id: &str,
        name: &str,
        color: &str,
        created_by: Option<&str>,
    ) -> impl Future<Output = Result<Calendar>> + Send;
    fn update_calendar(
        &self,
        id: &str,
        change: CalendarUpdateShape<'_>,
    ) -> impl Future<Output = Result<Calendar>> + Send;

    fn get_calendar_events<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<CalendarEvent>>>> + Send;
    /// A location's events whose last occurrence ends after `ending_after` (Unix
    /// seconds), deleted ones left out, in no particular order. Reads a GSI keyed on
    /// `last_end`, so finished events cost nothing, and a write may take a moment to
    /// show up.
    fn list_calendar_events(
        &self,
        location_id: &str,
        ending_after: u64,
    ) -> impl Future<Output = Result<Vec<CalendarEvent>>> + Send;
    fn create_calendar_event(
        &self,
        event: NewCalendarEvent<'_>,
    ) -> impl Future<Output = Result<CalendarEvent>> + Send;
    fn update_calendar_event(
        &self,
        id: &str,
        change: CalendarEventUpdateShape<'_>,
    ) -> impl Future<Output = Result<CalendarEvent>> + Send;

    // ── On Call ───────────────────────────────────────────────────────────────

    fn get_on_call_roles<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<OnCallRole>>>> + Send;
    /// A location's on-call roles, deleted ones left out, in no particular order. Reads
    /// a GSI, so a write may take a moment to show up.
    fn list_on_call_roles(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<OnCallRole>>> + Send;
    fn create_on_call_role(
        &self,
        role: NewOnCallRole<'_>,
    ) -> impl Future<Output = Result<OnCallRole>> + Send;
    fn update_on_call_role(
        &self,
        id: &str,
        change: OnCallRoleUpdateShape<'_>,
    ) -> impl Future<Output = Result<OnCallRole>> + Send;

    // ── Agendas ───────────────────────────────────────────────────────────────

    fn get_meetings<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Meeting>>>> + Send;
    /// A location's meetings by `starts_at`, deleted ones left out. `starts_after` is
    /// inclusive and `starts_before` exclusive (Unix seconds); either may be absent.
    /// Oldest first, or newest first with `newest_first`, at most `limit`. Reads a GSI,
    /// so a write may take a moment to show up.
    fn list_meetings(
        &self,
        location_id: &str,
        starts_after: Option<u64>,
        starts_before: Option<u64>,
        newest_first: bool,
        limit: usize,
    ) -> impl Future<Output = Result<Vec<Meeting>>> + Send;
    fn create_meeting(
        &self,
        meeting: NewMeeting<'_>,
    ) -> impl Future<Output = Result<Meeting>> + Send;
    fn update_meeting(
        &self,
        id: &str,
        change: MeetingUpdateShape<'_>,
    ) -> impl Future<Output = Result<Meeting>> + Send;

    fn get_agenda_items<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<AgendaItem>>>> + Send;
    /// A meeting's items, deleted ones left out, in no particular order (sort by
    /// `position`). Reads a GSI, so a write may take a moment to show up.
    fn list_agenda_items(
        &self,
        meeting_id: &str,
    ) -> impl Future<Output = Result<Vec<AgendaItem>>> + Send;
    fn create_agenda_item(
        &self,
        item: NewAgendaItem<'_>,
    ) -> impl Future<Output = Result<AgendaItem>> + Send;
    fn update_agenda_item(
        &self,
        id: &str,
        change: AgendaItemUpdateShape<'_>,
    ) -> impl Future<Output = Result<AgendaItem>> + Send;

    // ── Shared contacts ───────────────────────────────────────────────────────

    fn get_shared_contacts<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<SharedContact>>>> + Send;
    /// A location's shared contacts, or the statewide ones, deleted ones left out, in no
    /// particular order. Reads a GSI, so a write may take a moment to show up.
    fn list_shared_contacts(
        &self,
        scope: SharedContactScope<'_>,
    ) -> impl Future<Output = Result<Vec<SharedContact>>> + Send;
    /// Every live shared contact, every location's and the statewide ones, in no
    /// particular order: one strongly consistent scan, for the offline sync, which sends
    /// a member all of theirs at once, including a write made just before. The table is
    /// small (a few contacts per location).
    fn list_all_shared_contacts(&self) -> impl Future<Output = Result<Vec<SharedContact>>> + Send;
    fn create_shared_contact(
        &self,
        contact: NewSharedContact<'_>,
    ) -> impl Future<Output = Result<SharedContact>> + Send;
    fn update_shared_contact(
        &self,
        id: &str,
        change: SharedContactUpdateShape<'_>,
    ) -> impl Future<Output = Result<SharedContact>> + Send;

    // ── Locate ────────────────────────────────────────────────────────────────

    /// Shares by user ID, whether or not they have ended or lapsed.
    fn get_location_shares<T: AsRef<str> + Sync>(
        &self,
        person_ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<LocationShare>>>> + Send;
    /// A location's shares, in no particular order. Includes any that have lapsed but
    /// not yet been removed by the TTL, so callers check `expires_at`. Reads a GSI, so a
    /// write may take a moment to show up.
    fn list_location_shares(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<LocationShare>>> + Send;
    /// Store a new share, replacing any the user already has.
    fn put_location_share(&self, share: &LocationShare) -> impl Future<Output = Result<()>> + Send;
    /// Record a newer position on a share. Fails with [`Error::NotFound`] when the user
    /// has no share, or it ended at or before `updated_at`. Returns the share as it is
    /// after the write.
    fn update_location_share_position(
        &self,
        person_id: &str,
        position: &SharedPosition,
        updated_at: u64,
        expires_at: u64,
    ) -> impl Future<Output = Result<LocationShare>> + Send;
    /// Remove the user's share; returns it, or None if they had none.
    fn delete_location_share(
        &self,
        person_id: &str,
    ) -> impl Future<Output = Result<Option<LocationShare>>> + Send;

    // ── Availability ──────────────────────────────────────────────────────────

    /// Every member's answers at a location for the dates `from` to `to`, both
    /// inclusive, in no particular order.
    fn list_availability(
        &self,
        location_id: &str,
        from: NaiveDate,
        to: NaiveDate,
    ) -> impl Future<Output = Result<Vec<Availability>>> + Send;
    /// Store a member's answer for a date, replacing any they already gave.
    fn put_availability(
        &self,
        availability: &Availability,
    ) -> impl Future<Output = Result<()>> + Send;
    /// Remove a member's answer for a date, if they gave one.
    fn delete_availability(
        &self,
        location_id: &str,
        date: NaiveDate,
        person_id: &str,
    ) -> impl Future<Output = Result<()>> + Send;

    // ── Notifications ─────────────────────────────────────────────────────────

    /// Store notifications (one per recipient), in batches. Anything DynamoDB defers is
    /// retried; an error means some may not have been written.
    fn put_notifications(
        &self,
        records: Vec<NotificationRecord>,
    ) -> impl Future<Output = Result<()>> + Send;
    /// A user's notifications, newest first, starting after the `after_sk` cursor (a
    /// previous row's `sk`) when given. `unread_only` lists only unread ones. Unread
    /// rows come through a GSI, so a notification written or marked read a moment ago
    /// may not show yet. Includes any past `expires_at` the TTL hasn't removed.
    fn list_notifications(
        &self,
        person_id: &str,
        after_sk: Option<&str>,
        limit: usize,
        unread_only: bool,
    ) -> impl Future<Output = Result<Vec<NotificationRecord>>> + Send;
    /// How many notifications the user has unread, counting no further than `cap`.
    /// Reads a GSI, so it can lag a write by a moment.
    fn count_unread_notifications(
        &self,
        person_id: &str,
        cap: usize,
    ) -> impl Future<Output = Result<usize>> + Send;
    /// Mark the user's notifications with these `sk`s read at `read_at`. One that is
    /// already read, or no longer exists, is left alone and is not an error.
    fn mark_notifications_read(
        &self,
        person_id: &str,
        sks: &[String],
        read_at: u64,
    ) -> impl Future<Output = Result<()>> + Send;

    // ── Perpetual trophies ────────────────────────────────────────────────────

    // ── Assets and photos ─────────────────────────────────────────────────────

    /// Create a `Pending` asset whose `expires_at` is [`PENDING_ASSET_TTL_SECS`] away.
    fn create_asset(&self, asset: NewAsset<'_>) -> impl Future<Output = Result<Asset>> + Send;
    fn get_assets<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Asset>>>> + Send;
    /// Mark a pending asset `Ready` with the content type found in its file, stamp
    /// `completed_at` and drop its `expires_at`. Fails with [`Error::NotFound`] when the
    /// asset does not exist or is not pending.
    fn complete_asset(
        &self,
        id: &str,
        content_type: &str,
    ) -> impl Future<Output = Result<Asset>> + Send;
    /// Every owner using the asset. Strongly consistent: a garbage collector must not
    /// miss a reference that was just written.
    fn list_asset_refs(&self, asset_id: &str)
    -> impl Future<Output = Result<Vec<AssetRef>>> + Send;
    /// Record that `owner` (see [`asset_owner`]) uses the asset, atomically checking the
    /// asset is `Ready` and at `location_id`. Fails with [`Error::NotFound`] when it is
    /// not. Writing a reference that already exists is not an error.
    fn put_asset_ref(
        &self,
        asset_id: &str,
        owner: &str,
        location_id: &str,
    ) -> impl Future<Output = Result<()>> + Send;
    /// Remove an owner's reference. One that is already gone is not an error.
    fn delete_asset_ref(
        &self,
        asset_id: &str,
        owner: &str,
    ) -> impl Future<Output = Result<()>> + Send;

    /// Every owner linking to the note. Strongly consistent. A row can be stray (see
    /// SCHEMA.md's `note_ref`), so a reader must check the owner still names the note.
    fn list_note_refs(&self, note_id: &str) -> impl Future<Output = Result<Vec<NoteRef>>> + Send;
    /// Record that `owner` (see [`note_owner`]) links to the note. Writing a reference
    /// that already exists is not an error. Unlike [`Handler::put_asset_ref`] it checks
    /// nothing about the note: callers validate it first, and a note is never collected.
    fn put_note_ref(
        &self,
        note_id: &str,
        owner: &str,
        location_id: &str,
    ) -> impl Future<Output = Result<()>> + Send;
    /// Remove an owner's reference. One that is already gone is not an error.
    fn delete_note_ref(
        &self,
        note_id: &str,
        owner: &str,
    ) -> impl Future<Output = Result<()>> + Send;

    /// Create a visible photo and its `photo#<id>` reference to the asset in one
    /// transaction, which fails with [`Error::NotFound`] unless the asset is `Ready` and
    /// at the photo's location. `expires_at` is [`PHOTO_LIFETIME_SECS`] after now.
    fn create_photo(&self, photo: NewPhoto<'_>) -> impl Future<Output = Result<Photo>> + Send;
    fn get_photos<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Photo>>>> + Send;
    /// A page of a unit's visible photos, newest [`Photo::sort_key`] first, skipping
    /// those with `expires_at <= now`. `after_sort_key` is the last key of the previous
    /// page (or `None` for the first). Returns at most `limit` photos, and whether more
    /// follow: a page is only short when the stream has run out.
    fn list_visible_photos(
        &self,
        location_id: &str,
        after_sort_key: Option<&str>,
        limit: usize,
        now: u64,
    ) -> impl Future<Output = Result<(Vec<Photo>, bool)>> + Send;
    /// Take a visible photo out of the stream, and bring its `expires_at` forward by
    /// [`hidden_photo_expires_at`]. Fails with [`Error::NotFound`] when the photo does not
    /// exist, is already hidden or is swept.
    fn hide_photo(
        &self,
        id: &str,
        hidden_by: &str,
        now: u64,
    ) -> impl Future<Output = Result<Photo>> + Send;
    /// Up to `limit` photos not yet swept whose `expires_at` is at or before `now`,
    /// oldest first.
    fn list_photos_due_for_sweep(
        &self,
        now: u64,
        limit: usize,
    ) -> impl Future<Output = Result<Vec<Photo>>> + Send;
    /// Soft-delete a photo (stamping `deleted` with `now`, leaving the stream and the
    /// sweep index) and remove its asset reference, in one transaction. Fails with
    /// [`Error::NotFound`] when the photo does not exist or is already swept.
    fn sweep_photo(&self, id: &str, now: u64) -> impl Future<Output = Result<()>> + Send;

    /// Add one to the daily counter `id` (see SCHEMA.md; the caller composes
    /// `counter#<name>#<key>#<Sydney date>`) unless it has already reached `limit`, and
    /// set its TTL to `expires_at`. Returns the new count, or `None` if it was at the
    /// limit and was left alone.
    fn increment_daily_counter(
        &self,
        id: &str,
        limit: u64,
        expires_at: u64,
    ) -> impl Future<Output = Result<Option<u64>>> + Send;
    /// A daily counter's count, 0 if it has none yet.
    fn get_daily_counter(&self, id: &str) -> impl Future<Output = Result<u64>> + Send;

    // ── Audit log ─────────────────────────────────────────────────────────────
}
