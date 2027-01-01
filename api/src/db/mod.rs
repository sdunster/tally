//! The data layer's interface: the record types, and the operations the rest of the API
//! may perform on them. [`crate::dynamodb`] is the implementation.
//!
//! Each domain has a module holding its record types and a `*Store` trait of its
//! operations ([`TaskStore`], [`NoteStore`], …). Everything is re-exported from here, so
//! callers write `db::Task` and never name a domain module. [`Handler`] is all of the
//! stores together, and is what the application is generic over.

use chrono::NaiveDate;
use nanoid::nanoid;
use std::future::Future;
use thiserror::Error;

mod agendas;
mod assets;
mod audit;
mod auth;
mod calendar;
mod checklists;
mod documents;
mod ephemeral;
mod equipment;
mod instances;
mod joining;
mod locate;
mod locations;
mod map;
mod notes;
mod notifications;
mod on_call;
mod push_devices;
mod readiness;
mod reservations;
mod shared_contacts;
mod stowage;
mod tasks;
mod users;

pub use agendas::*;
pub use assets::*;
pub use audit::*;
pub use auth::*;
pub use calendar::*;
pub use checklists::*;
pub use documents::*;
pub use ephemeral::*;
pub use equipment::*;
pub use instances::*;
pub use joining::*;
pub use locate::*;
pub use locations::*;
pub use map::*;
pub use notes::*;
pub use notifications::*;
pub use on_call::*;
pub use push_devices::*;
pub use readiness::*;
pub use reservations::*;
pub use shared_contacts::*;
pub use stowage::*;
pub use tasks::*;
pub use users::*;

/// Someone a record names: one of its location's members (by person ID), one of the
/// location's own shared contacts (by contact ID), or free text such as "Council".
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Party {
    Person(String),
    Contact(String),
    Text(String),
}

impl Party {
    pub fn person_id(&self) -> Option<&str> {
        match self {
            Party::Person(id) => Some(id),
            _ => None,
        }
    }
}

/// Who a record names besides its members, kept beside the members' person IDs: the
/// location's shared contacts, by ID (stored as a set, so in no particular order), and
/// free-text names, in order.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Others {
    pub contact_ids: Vec<String>,
    pub texts: Vec<String>,
}

impl Others {
    pub fn is_empty(&self) -> bool {
        self.contact_ids.is_empty() && self.texts.is_empty()
    }
}

const NANOID_ALPHABET: [char; 62] = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I',
    'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'a', 'b',
    'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's', 't', 'u',
    'v', 'w', 'x', 'y', 'z',
];

/// How a person's email is compared when looking them up by it: trimmed and
/// lowercased, since SES and the person typing it may not agree on case. Stored as the
/// person's `email_key`, which backs the `email_key-index`.
pub fn email_key(email: &str) -> String {
    email.trim().to_lowercase()
}

/// Generate a new unique ID for DB entities. Public so callers that need IDs
/// before the record exists (e.g. `cli id`, for pre-allocating an ID to reuse
/// verbatim across databases) use the exact same scheme rather than a
/// hand-rolled one that could silently drift from it.
///
/// Lives here rather than in [`crate::dynamodb`] so code that is independent of the AWS
/// implementation (the audit wrapper) can mint IDs too; `dynamodb::new_id` re-exports it.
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
    /// returned when a write would take a scope past its storage quota
    #[error("Quota exceeded: {0}")]
    QuotaExceeded(String),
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

/// Every store at once: the whole data layer, which is what [`crate::app::HasDb::db`]
/// hands out. Anything that implements all the stores is a `Handler`; there is nothing
/// to implement here.
///
/// A caller brings the stores it uses into scope (`use crate::db::{TaskStore, NoteStore}`),
/// so a module's imports say which parts of the data layer it touches.
///
/// Each store requires `Sync` so a `&impl Handler` can be held across `.await` inside the
/// `Send` futures the GraphQL/Poem stack builds.
pub trait Handler:
    InstanceStore
    + UserStore
    + LocationStore
    + JoinStore
    + AuthStore
    + EphemeralStore
    + TaskStore
    + ChecklistStore
    + NoteStore
    + DocumentStore
    + EquipmentStore
    + ReservationStore
    + MapStore
    + CalendarStore
    + OnCallStore
    + AgendaStore
    + SharedContactStore
    + StowageStore
    + ReadinessStore
    + LocateStore
    + NotificationStore
    + PushDeviceStore
    + AssetStore
    + AuditStore
{
}

impl<T> Handler for T where
    T: InstanceStore
        + UserStore
        + LocationStore
        + JoinStore
        + AuthStore
        + EphemeralStore
        + TaskStore
        + ChecklistStore
        + NoteStore
        + DocumentStore
        + EquipmentStore
        + ReservationStore
        + MapStore
        + CalendarStore
        + OnCallStore
        + AgendaStore
        + SharedContactStore
        + StowageStore
        + ReadinessStore
        + LocateStore
        + NotificationStore
        + PushDeviceStore
        + AssetStore
        + AuditStore
{
}
