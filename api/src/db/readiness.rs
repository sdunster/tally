//! Readiness: an instance's library of equipment checks, and the submissions of them. See
//! [`crate::readiness`] for the rules and SCHEMA.md's "Readiness" section for storage.

use super::*;
use crate::readiness::{Answer, Problem, Step};

/// The `scope` of an instance's own records, and the `location_id` of its assets, which
/// belong to no unit. Location IDs never have a `#`.
pub fn instance_scope(instance_id: &str) -> String {
    format!("instance#{instance_id}")
}

/// The instance an [`instance_scope`] names, or `None` for a location's ID.
pub fn scope_instance(scope: &str) -> Option<&str> {
    scope.strip_prefix("instance#")
}

/// A type of equipment that has checks of its own, e.g. "HCV Gen 2".
#[derive(Clone, Debug, PartialEq)]
pub struct ReadinessClass {
    pub id: String,
    pub instance_id: String,
    pub name: String,
    pub description: String,
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for ReadinessClass {
    fn id(&self) -> &str {
        &self.id
    }
}

/// A check as it is now. Each save also writes a [`ReadinessCheckVersion`].
#[derive(Clone, Debug, PartialEq)]
pub struct ReadinessCheck {
    pub id: String,
    pub instance_id: String,
    pub class_id: String,
    pub name: String,
    pub description: String,
    /// Orders a class's checks, lowest first.
    pub position: i64,
    pub steps: Vec<Step>,
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for ReadinessCheck {
    fn id(&self) -> &str {
        &self.id
    }
}

/// A check as one save left it. Never changed or deleted.
#[derive(Clone, Debug, PartialEq)]
pub struct ReadinessCheckVersion {
    /// [`readiness_version_id`].
    pub id: String,
    pub check_id: String,
    pub version: u64,
    pub name: String,
    pub steps: Vec<Step>,
    pub created_at: u64,
}

impl HasID for ReadinessCheckVersion {
    fn id(&self) -> &str {
        &self.id
    }
}

pub fn readiness_version_id(check_id: &str, version: u64) -> String {
    format!("{check_id}#{version}")
}

/// The editable fields of a check.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ReadinessCheckFields<'a> {
    pub name: &'a str,
    pub description: &'a str,
    pub position: i64,
    pub steps: &'a [Step],
}

/// Someone having worked through a check. Never changed. The class's and check's names and
/// the person's name and email are kept as they were, even once their account is deleted:
/// it is an audit record.
#[derive(Clone, Debug, PartialEq)]
pub struct ReadinessSubmission {
    pub id: String,
    pub instance_id: String,
    pub class_id: String,
    pub class_name: String,
    pub check_id: String,
    pub check_name: String,
    /// Which [`ReadinessCheckVersion`] they saw.
    pub check_version: u64,
    /// The call sign, or whatever else names the equipment.
    pub equipment_identifier: String,
    pub person_id: String,
    pub person_name: String,
    pub person_email: String,
    pub answers: Vec<Answer>,
    pub problems: Vec<Problem>,
    /// Whether the equipment can stay in use; asked only when there are problems.
    pub stays_online: Option<bool>,
    pub created_at: u64,
}

impl HasID for ReadinessSubmission {
    fn id(&self) -> &str {
        &self.id
    }
}

/// Which submissions to list; all that are given must match.
#[derive(Clone, Copy, Debug, Default)]
pub struct ReadinessSubmissionFilter<'a> {
    pub class_id: Option<&'a str>,
    /// Ignores case.
    pub equipment_identifier: Option<&'a str>,
    pub with_problems: bool,
}

/// A photo or video uploaded for use in checks: its asset, listed so it can be found.
#[derive(Clone, Debug, PartialEq)]
pub struct ReadinessMedia {
    /// The asset's ID.
    pub id: String,
    pub instance_id: String,
    pub created_at: u64,
}

impl HasID for ReadinessMedia {
    fn id(&self) -> &str {
        &self.id
    }
}

/// Lists are in no particular order and leave out what is deleted, unless they say
/// otherwise. An update or delete fails with [`Error::NotFound`] when the record does not
/// exist, is deleted, or is not at `expected_version` where one is given.
pub trait ReadinessStore: Sync {
    fn get_readiness_classes<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<ReadinessClass>>>> + Send;
    fn list_readiness_classes(
        &self,
        instance_id: &str,
    ) -> impl Future<Output = Result<Vec<ReadinessClass>>> + Send;
    fn create_readiness_class(
        &self,
        instance_id: &str,
        name: &str,
        description: &str,
        by: Option<&str>,
    ) -> impl Future<Output = Result<ReadinessClass>> + Send;
    fn update_readiness_class(
        &self,
        id: &str,
        name: &str,
        description: &str,
        by: Option<&str>,
        expected_version: u64,
    ) -> impl Future<Output = Result<ReadinessClass>> + Send;
    fn delete_readiness_class(
        &self,
        id: &str,
        by: Option<&str>,
    ) -> impl Future<Output = Result<()>> + Send;

    fn get_readiness_checks<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<ReadinessCheck>>>> + Send;
    fn list_readiness_checks(
        &self,
        class_id: &str,
    ) -> impl Future<Output = Result<Vec<ReadinessCheck>>> + Send;
    fn create_readiness_check(
        &self,
        id: &str,
        class: &ReadinessClass,
        fields: ReadinessCheckFields<'_>,
        by: Option<&str>,
    ) -> impl Future<Output = Result<ReadinessCheck>> + Send;
    fn update_readiness_check(
        &self,
        id: &str,
        fields: ReadinessCheckFields<'_>,
        by: Option<&str>,
        expected_version: u64,
    ) -> impl Future<Output = Result<ReadinessCheck>> + Send;
    /// Its versions stay, for the submissions made with them.
    fn delete_readiness_check(
        &self,
        id: &str,
        by: Option<&str>,
    ) -> impl Future<Output = Result<()>> + Send;
    fn get_readiness_check_version(
        &self,
        check_id: &str,
        version: u64,
    ) -> impl Future<Output = Result<Option<ReadinessCheckVersion>>> + Send;

    /// Writes the submission and its references to its photos and videos together, which
    /// must be ready and the instance's. [`Error::Conflict`] when the ID is taken.
    fn create_readiness_submission(
        &self,
        submission: &ReadinessSubmission,
    ) -> impl Future<Output = Result<()>> + Send;
    fn get_readiness_submissions<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<ReadinessSubmission>>>> + Send;
    /// Newest first, from after the submission with this time and ID, and whether there
    /// are more.
    fn list_readiness_submissions(
        &self,
        instance_id: &str,
        filter: ReadinessSubmissionFilter<'_>,
        after: Option<(u64, &str)>,
        limit: usize,
    ) -> impl Future<Output = Result<(Vec<ReadinessSubmission>, bool)>> + Send;

    fn put_readiness_media(
        &self,
        instance_id: &str,
        asset_id: &str,
    ) -> impl Future<Output = Result<()>> + Send;
    /// Newest first.
    fn list_readiness_media(
        &self,
        instance_id: &str,
        limit: usize,
    ) -> impl Future<Output = Result<Vec<ReadinessMedia>>> + Send;
}
