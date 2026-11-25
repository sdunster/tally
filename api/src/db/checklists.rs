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
}
