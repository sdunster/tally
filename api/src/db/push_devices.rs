//! Push devices: the phones a user's notifications are pushed to. See SCHEMA.md's
//! `push_device` section and [`crate::push`].

use sha2::{Digest, Sha256};

use super::*;

/// Which push service a device's token is for.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum PushPlatform {
    /// Apple Push Notification service: an iPhone or iPad.
    Apns,
    /// Firebase Cloud Messaging: an Android phone. Stored, but nothing sends to it yet.
    Fcm,
}

impl PushPlatform {
    pub fn as_str(self) -> &'static str {
        match self {
            PushPlatform::Apns => "APNS",
            PushPlatform::Fcm => "FCM",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "APNS" => Some(PushPlatform::Apns),
            "FCM" => Some(PushPlatform::Fcm),
            _ => None,
        }
    }
}

/// Which APNs an iOS token belongs to: a token from a build signed for development only
/// works against the sandbox, and one from an App Store, TestFlight or ad hoc build only
/// against production.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ApnsEnvironment {
    Production,
    Sandbox,
}

impl ApnsEnvironment {
    pub fn as_str(self) -> &'static str {
        match self {
            ApnsEnvironment::Production => "PRODUCTION",
            ApnsEnvironment::Sandbox => "SANDBOX",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "PRODUCTION" => Some(ApnsEnvironment::Production),
            "SANDBOX" => Some(ApnsEnvironment::Sandbox),
            _ => None,
        }
    }
}

/// One app install that can receive pushes, registered by the app while signed in.
#[derive(Clone, Debug, PartialEq)]
pub struct PushDevice {
    /// [`push_device_id`] of the platform and token, so registering a token again (or
    /// from a different account on a shared phone) replaces its row.
    pub id: String,
    pub platform: PushPlatform,
    /// The token the push service gave the app: hex for APNs.
    pub token: String,
    /// Set for [`PushPlatform::Apns`] only.
    pub apns_environment: Option<ApnsEnvironment>,
    /// Whose notifications it receives. GSI `user_id-index`.
    pub user_id: String,
    /// The OAuth grant (sign-in) that registered it. Revoking the grant deletes it.
    pub grant_id: String,
    pub app_version: Option<String>,
    /// Unix seconds.
    pub created_at: u64,
    pub updated_at: u64,
    /// Unix seconds; the grant's own absolute expiry, and the table's TTL.
    pub expires_at: u64,
}

impl HasID for PushDevice {
    fn id(&self) -> &str {
        &self.id
    }
}

/// A device row's `id`: hex SHA-256 of `<platform>#<token>`. The token itself is kept in
/// the row, not the key, so the key leaks nothing in logs.
pub fn push_device_id(platform: PushPlatform, token: &str) -> String {
    let mut h = Sha256::new();
    h.update(platform.as_str().as_bytes());
    h.update(b"#");
    h.update(token.as_bytes());
    hex::encode(h.finalize())
}

pub trait PushDeviceStore: Sync {
    /// Write the device, replacing any row with its `id`.
    fn put_push_device(&self, device: &PushDevice) -> impl Future<Output = Result<()>> + Send;

    fn get_push_device(&self, id: &str) -> impl Future<Output = Result<Option<PushDevice>>> + Send;

    /// Every device registered to the user, including any past `expires_at` the TTL
    /// hasn't removed yet. Reads a GSI, so a device registered a moment ago may be missing.
    fn list_push_devices_by_user(
        &self,
        user_id: &str,
    ) -> impl Future<Output = Result<Vec<PushDevice>>> + Send;

    /// Delete the device. One that doesn't exist is not an error.
    fn delete_push_device(&self, id: &str) -> impl Future<Output = Result<()>> + Send;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn device_id_depends_on_platform_and_token() {
        let a = push_device_id(PushPlatform::Apns, "abc");
        assert_eq!(a.len(), 64);
        assert_eq!(a, push_device_id(PushPlatform::Apns, "abc"));
        assert_ne!(a, push_device_id(PushPlatform::Fcm, "abc"));
        assert_ne!(a, push_device_id(PushPlatform::Apns, "abd"));
    }

    #[test]
    fn enums_round_trip() {
        for p in [PushPlatform::Apns, PushPlatform::Fcm] {
            assert_eq!(PushPlatform::parse(p.as_str()), Some(p));
        }
        for e in [ApnsEnvironment::Production, ApnsEnvironment::Sandbox] {
            assert_eq!(ApnsEnvironment::parse(e.as_str()), Some(e));
        }
        assert_eq!(PushPlatform::parse("apns"), None);
    }
}
