//! The change history: one append-only record of every change to a location's data, written
//! in the same transaction as the change itself, so it is complete and exact. It backs the
//! unit's audit log, each item's history, and equipment's status log. See SCHEMA.md's
//! `audit_event` section, and `crate::dynamodb::audit` for how writes record it.

use super::Result;
use std::future::Future;

/// One change to one record.
#[derive(Clone, Debug, PartialEq)]
pub struct AuditEvent {
    pub id: String,
    /// The location the record belongs to. `None` for something outside any location (a
    /// statewide shared contact), which then appears only in its own history.
    pub location_id: Option<String>,
    /// Whose list the record is on: its location's ID, or `instance#<id>` for an
    /// instance-wide record (a statewide shared contact, later instance-wide documents).
    /// `None` only for events recorded before scopes were (see `cli backfill-audit-scope`).
    pub scope: Option<String>,
    /// When, in Unix microseconds.
    pub at_us: u64,
    /// What kind of record, e.g. `task` or `equipment`.
    pub entity_type: String,
    pub entity_id: String,
    /// The record's version after the change (before it, for a hard delete).
    pub entity_version: u64,
    /// `created`, `updated`, `deleted` and `restored` for any record; a record type may
    /// name its own, e.g. `completed` or `status_changed`.
    pub action: String,
    /// The record's name or title as of the change, so the history reads well after a
    /// rename or delete.
    pub label: String,
    /// The fields that changed. A creation lists every field it was created with.
    pub changes: Vec<FieldChange>,
    /// Why, in the words of whoever made the change, where the change asks for one.
    pub comment: Option<String>,
    /// The member who made the change, at `location_id`.
    pub actor_person_id: Option<String>,
    /// The signed-in user who made it; `None` (with no person) is the system: an operator
    /// command or a background job.
    pub actor_user_id: Option<String>,
    /// How they were connected: `tally-app`, `tally-web`, `mcp` or `dev`.
    pub via: Option<String>,
    /// Their IP address. Kept for investigations; never returned by the API.
    pub ip: Option<String>,
}

impl AuditEvent {
    /// The field's change, if it changed.
    pub fn change(&self, field: &str) -> Option<&FieldChange> {
        self.changes.iter().find(|c| c.field == field)
    }

    /// The position in a location's or record's history: when, then the ID, which breaks
    /// ties. Zero-padded so it sorts as a string.
    pub fn sort_key(&self) -> String {
        sort_key(self.at_us, &self.id)
    }
}

pub fn sort_key(at_us: u64, id: &str) -> String {
    format!("{at_us:017}#{id}")
}

/// A field's value before and after a change, as JSON. `None` is absent (not yet set, or
/// cleared).
#[derive(Clone, Debug, PartialEq)]
pub struct FieldChange {
    pub field: String,
    pub before: Option<serde_json::Value>,
    pub after: Option<serde_json::Value>,
}

/// Whose history to read.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum AuditScope {
    /// Everything at a location.
    Location(String),
    /// One record's.
    Entity(String),
    /// Everything a person did (at every location they acted in).
    Person(String),
}

/// A page of history, newest first.
#[derive(Clone, Debug, PartialEq)]
pub struct AuditPage {
    pub events: Vec<AuditEvent>,
    /// Pass back as `before` for the next (older) page; `None` at the end.
    pub next: Option<String>,
}

pub trait AuditStore: Sync {
    /// Up to `limit` events of `scope`, newest first, older than the `before` cursor
    /// when one is given. Reads a GSI, so a change may take a moment to show up.
    fn list_audit_events(
        &self,
        scope: AuditScope,
        before: Option<&str>,
        limit: usize,
    ) -> impl Future<Output = Result<AuditPage>> + Send;

    /// Up to `limit` events of a scope's feed (a location's ID, or `instance#<id>`) with
    /// a sort key after `after`, oldest first: the offline change feed
    /// (`crate::record_sync`). `next` is set when more may follow. Reads a GSI, so a change
    /// may take a moment to show up.
    fn audit_feed(
        &self,
        scope: &str,
        after: &str,
        limit: usize,
    ) -> impl Future<Output = Result<AuditPage>> + Send;

    /// Every event of one record, oldest first.
    fn entity_history(
        &self,
        entity_id: &str,
    ) -> impl Future<Output = Result<Vec<AuditEvent>>> + Send;

    /// Write events that describe changes made before the history existed (an import),
    /// skipping any whose ID is already there. Not for recording new changes: those are
    /// written with the change itself.
    fn import_audit_events(
        &self,
        events: &[AuditEvent],
    ) -> impl Future<Output = Result<usize>> + Send;
}
