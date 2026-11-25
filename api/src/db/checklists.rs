//! Checklists.

use super::*;

/// A checklist a location's members can run ("Checklists"): a named, ordered list of
/// things to check, such as a vehicle pre-start. See SCHEMA.md's `checklist` section.
///
/// It is the template. Each time someone works through it they start a
/// [`ChecklistRun`], which copies the name and items, so editing or deleting a
/// checklist never changes what an earlier run recorded.
#[derive(Clone, Debug, PartialEq)]
pub struct Checklist {
    pub id: String,
    pub location_id: String,
    /// One line of plain text.
    pub name: String,
    /// Plain text: when to run it, what it is for.
    pub description: Option<String>,
    /// What to check, one line each, in the order shown. Never empty.
    pub items: Vec<String>,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    /// Bumped by every [`ChecklistUpdateShape`] write.
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for Checklist {
    fn id(&self) -> &str {
        &self.id
    }
}

/// The fields of a checklist being created. See [`Checklist`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewChecklist<'a> {
    pub location_id: &'a str,
    pub name: &'a str,
    pub description: Option<&'a str>,
    pub items: &'a [String],
    pub created_by: Option<&'a str>,
}

/// Every write to a checklist. Each fails with [`Error::NotFound`] when it does not
/// exist, is deleted or — except for `Delete` — is no longer at `expected_version`.
/// Each returns the checklist as it is after the write.
#[derive(Clone, Debug, PartialEq)]
pub enum ChecklistUpdateShape<'a> {
    /// Replace the editable fields. An absent description is removed.
    Fields {
        name: &'a str,
        description: Option<&'a str>,
        items: &'a [String],
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete the checklist. Its runs are left alone.
    Delete { by: Option<&'a str> },
}

/// One time through a [`Checklist`]: who started it, which items have been checked, by
/// whom and when, and who finished it. See SCHEMA.md's `checklist_run` section.
///
/// `name` and `items` are copied from the checklist when the run starts, so the run
/// keeps saying what was checked even if the checklist is edited or deleted later. A run
/// is in progress until it is finished; after that it can't be changed, only deleted.
#[derive(Clone, Debug, PartialEq)]
pub struct ChecklistRun {
    pub id: String,
    pub location_id: String,
    /// The checklist it was started from, which may since have been deleted.
    pub checklist_id: String,
    pub name: String,
    pub items: Vec<String>,
    /// One entry per item, in the same order: the check, for an item that is checked.
    pub checks: Vec<Option<ChecklistCheck>>,
    /// Who started it.
    pub created_by: Option<String>,
    pub finished_at: Option<u64>,
    pub finished_by: Option<String>,
    pub deleted: Option<u64>,
    /// When it was started.
    pub created_at: u64,
    pub updated_at: u64,
}

/// An item of a [`ChecklistRun`] being checked.
#[derive(Clone, Debug, PartialEq)]
pub struct ChecklistCheck {
    pub at: u64,
    pub by: Option<String>,
}

impl HasID for ChecklistRun {
    fn id(&self) -> &str {
        &self.id
    }
}

/// The fields of a run being started. See [`ChecklistRun`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewChecklistRun<'a> {
    pub location_id: &'a str,
    pub checklist_id: &'a str,
    pub name: &'a str,
    pub items: &'a [String],
    pub created_by: Option<&'a str>,
}

/// Every write to a checklist run. Each fails with [`Error::NotFound`] when the run
/// does not exist, is deleted or — except for `Delete` — is already finished. Each
/// returns the run as it is after the write.
///
/// Checking is not versioned: two people can check different items of the same run at
/// once, and checking the same item twice just keeps the later check.
#[derive(Clone, Debug, PartialEq)]
pub enum ChecklistRunUpdateShape<'a> {
    /// Check the item at `index` (0-based), which the caller has made sure exists.
    Check { index: usize, by: Option<&'a str> },
    /// Clear the check on the item at `index`.
    Uncheck { index: usize },
    /// Finish the run, whether or not every item is checked.
    Finish { by: Option<&'a str> },
    /// Soft-delete the run, in progress or finished.
    Delete,
}

pub trait ChecklistStore: Sync {
    fn get_checklists<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Checklist>>>> + Send;
    /// A location's checklists, deleted ones left out, in no particular order.
    fn list_checklists(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<Checklist>>> + Send;
    fn create_checklist(
        &self,
        checklist: NewChecklist<'_>,
    ) -> impl Future<Output = Result<Checklist>> + Send;
    fn update_checklist(
        &self,
        id: &str,
        change: ChecklistUpdateShape<'_>,
    ) -> impl Future<Output = Result<Checklist>> + Send;

    fn get_checklist_runs<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<ChecklistRun>>>> + Send;
    /// A location's runs in progress, in no particular order. Reads a GSI, so a write
    /// may take a moment to show up.
    fn list_open_checklist_runs(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<ChecklistRun>>> + Send;
    /// A location's finished runs, most recently started first: at most `limit`, only
    /// those started before `started_before` (Unix seconds) when given, and only those
    /// of `checklist_id` when given. Deleted ones are left out. Reads a GSI too.
    fn list_finished_checklist_runs(
        &self,
        location_id: &str,
        checklist_id: Option<&str>,
        started_before: Option<u64>,
        limit: usize,
    ) -> impl Future<Output = Result<Vec<ChecklistRun>>> + Send;
    fn create_checklist_run(
        &self,
        run: NewChecklistRun<'_>,
    ) -> impl Future<Output = Result<ChecklistRun>> + Send;
    fn update_checklist_run(
        &self,
        id: &str,
        change: ChecklistRunUpdateShape<'_>,
    ) -> impl Future<Output = Result<ChecklistRun>> + Send;
}
