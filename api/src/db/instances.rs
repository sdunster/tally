//! Instances: an organisation and the features it has turned on.

use super::*;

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
    /// Readiness checks (the Readiness app). Unlike the others, this API serves it.
    Readiness,
}

impl InstanceFeature {
    pub fn as_str(self) -> &'static str {
        match self {
            InstanceFeature::SignIn => "SIGN_IN",
            InstanceFeature::Wifi => "WIFI",
            InstanceFeature::ContactSync => "CONTACT_SYNC",
            InstanceFeature::Readiness => "READINESS",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "SIGN_IN" => Some(InstanceFeature::SignIn),
            "WIFI" => Some(InstanceFeature::Wifi),
            "CONTACT_SYNC" => Some(InstanceFeature::ContactSync),
            "READINESS" => Some(InstanceFeature::Readiness),
            _ => None,
        }
    }
}

pub trait InstanceStore: Sync {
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
}
