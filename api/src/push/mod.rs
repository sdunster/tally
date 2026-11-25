//! Push notifications: the in-app inbox ([`crate::notifications`]) pushed to members'
//! phones.
//!
//! Producers don't call anything here. Every `notification` row [`crate::notifications::notify`]
//! writes reaches the push Lambda (`bin/push-lambda.rs`) through the table's DynamoDB
//! Stream, and [`deliver`] sends it to each device the recipient's user has registered.
//! That keeps the push off the request that caused it, retries it without the producer
//! knowing, and sends nothing when the inbox write failed.
//!
//! Devices belong to the user, not the person (a sign-in spans instances), and to the
//! OAuth grant that registered them: one app install, one grant, one device. Signing out
//! revokes the grant, which deletes its device ([`forget_grant`]).
//!
//! Delivery is at least once: a batch the Lambda retries is sent again. Each push carries
//! the notification's `sk` as its collapse ID, so the phone replaces the first copy with
//! the second rather than showing both.
//!
//! [`apns`] sends to iPhones and [`fcm`] to Android phones. Either is off when it isn't
//! configured, and [`Senders`] then reports that platform's devices
//! [`Outcome::Unsupported`].

pub mod apns;
pub mod fcm;
pub mod stream;

use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::sync::Arc;

use serde_json::{Map, Value, json};
use tokio::sync::Semaphore;
use tokio::task::JoinSet;
use tracing::{error, info, warn};

use crate::db::{self, NotificationRecord, PushDevice, PushPlatform};

/// A notification older than this when the Lambda sees it is dropped rather than pushed:
/// an on-call change hours late is worse than none. It is still in the inbox. Matches the
/// event source mapping's `maximum_record_age_in_seconds` (infra/lambda.tf).
pub const MAX_AGE_SECS: u64 = 60 * 60;
/// The most devices a user keeps. Registering past it drops the least recently
/// registered.
pub const MAX_DEVICES_PER_USER: usize = 20;
/// How many pushes are in flight at once.
const SEND_CONCURRENCY: usize = 16;
/// The longest body sent, in characters. APNs refuses a payload over 4KB.
const MAX_BODY_CHARS: usize = 1000;

/// What a phone shows, and what the app needs when it is tapped.
#[derive(Clone, Debug, PartialEq)]
pub struct PushMessage {
    pub title: String,
    pub body: Option<String>,
    /// Groups the phone's notifications: the location's ID.
    pub thread_id: Option<String>,
    /// Replaces an earlier push with the same ID rather than adding another.
    pub collapse_id: Option<String>,
    /// Handed to the app, with keys named as in the GraphQL `Notification` type.
    pub data: Map<String, Value>,
}

impl PushMessage {
    /// The push for one recipient's copy of a notification. `id` is the row's `sk`,
    /// which is the `Notification.id` the app marks read.
    pub fn for_notification(n: &NotificationRecord) -> Self {
        let mut data = Map::new();
        data.insert("id".into(), json!(n.sk));
        data.insert("source".into(), json!(n.source));
        data.insert("kind".into(), json!(n.kind));
        let optional = [
            ("locationId", &n.location_id),
            ("targetType", &n.target_type),
            ("targetId", &n.target_id),
        ];
        for (key, value) in optional {
            if let Some(v) = value {
                data.insert(key.into(), json!(v));
            }
        }
        Self {
            title: n.title.clone(),
            body: n.body.as_deref().map(truncate),
            thread_id: n.location_id.clone(),
            collapse_id: Some(n.sk.clone()),
            data,
        }
    }
}

fn truncate(s: &str) -> String {
    match s.char_indices().nth(MAX_BODY_CHARS) {
        Some((at, _)) => format!("{}…", &s[..at]),
        None => s.to_string(),
    }
}

/// How one send went.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Outcome {
    Delivered,
    /// The token is dead (the app was deleted, or the token isn't for this app): forget
    /// the device.
    Unregistered,
    /// Worth trying again later: throttled, or the service or network failed.
    Retry(String),
    /// Won't work on a retry either. Logged, and the device kept.
    Failed(String),
    /// Nothing is configured to send to this kind of device.
    Unsupported,
}

/// Something that sends a push to one device.
pub trait PushSender: Send + Sync + 'static {
    fn send(
        &self,
        device: &PushDevice,
        message: &PushMessage,
    ) -> impl Future<Output = Outcome> + Send;
}

/// Every push service there is a sender for, picked by the device's platform.
pub struct Senders {
    /// None where APNs isn't configured.
    pub apns: Option<apns::Apns>,
    /// None where FCM isn't configured.
    pub fcm: Option<fcm::Fcm>,
}

impl Senders {
    /// From the environment: see [`apns::Apns::from_env`] and [`fcm::Fcm::from_env`].
    pub fn from_env() -> anyhow::Result<Self> {
        Ok(Self {
            apns: apns::Apns::from_env()?,
            fcm: fcm::Fcm::from_env()?,
        })
    }
}

impl PushSender for Senders {
    async fn send(&self, device: &PushDevice, message: &PushMessage) -> Outcome {
        match device.platform {
            PushPlatform::Apns => match &self.apns {
                Some(apns) => apns.send(device, message).await,
                None => Outcome::Unsupported,
            },
            PushPlatform::Fcm => match &self.fcm {
                Some(fcm) => fcm.send(device, message).await,
                None => Outcome::Unsupported,
            },
        }
    }
}

/// Push each of `records` (new `notification` rows) to its recipient's devices. Returns,
/// for each record in order, whether it is done: false means it should be retried. A
/// record that is too old, for a deleted member, or for someone with no devices is done.
///
/// An error reading the database fails the whole batch.
pub async fn deliver<D, S>(
    db: &D,
    sender: &Arc<S>,
    records: &[NotificationRecord],
    now: u64,
) -> db::Result<Vec<bool>>
where
    D: db::Handler,
    S: PushSender,
{
    let mut done = vec![true; records.len()];
    let fresh: Vec<usize> = (0..records.len())
        .filter(|&i| {
            let r = &records[i];
            let fresh = now.saturating_sub(r.created_at) <= MAX_AGE_SECS;
            if !fresh {
                info!(kind = %r.kind, created_at = r.created_at, "push: too old, not sent");
            }
            fresh
        })
        .collect();
    if fresh.is_empty() {
        return Ok(done);
    }

    // Recipient person → their user, for members still here.
    let person_ids: Vec<String> = fresh
        .iter()
        .map(|&i| records[i].person_id.clone())
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();
    let user_of: HashMap<String, String> = db
        .get_persons(&person_ids)
        .await?
        .into_iter()
        .flatten()
        .filter(|p| p.deleted.is_none())
        .map(|p| (p.id, p.user_id))
        .collect();

    // Each user's live devices, read once.
    let mut devices_of: HashMap<String, Vec<PushDevice>> = HashMap::new();
    for user_id in user_of.values().collect::<HashSet<_>>() {
        let devices = db
            .list_push_devices_by_user(user_id)
            .await?
            .into_iter()
            .filter(|d| d.expires_at > now)
            .collect();
        devices_of.insert(user_id.clone(), devices);
    }

    let limit = Arc::new(Semaphore::new(SEND_CONCURRENCY));
    let mut sends = JoinSet::new();
    // One user can be two recipients of one event (a person in each of two instances):
    // send their phone one push, not two.
    let mut sent: HashSet<(&str, &str)> = HashSet::new();
    for &i in &fresh {
        let record = &records[i];
        let Some(devices) = user_of
            .get(&record.person_id)
            .and_then(|u| devices_of.get(u))
        else {
            continue;
        };
        let message = PushMessage::for_notification(record);
        for device in devices {
            if !sent.insert((record.notification_id.as_str(), device.id.as_str())) {
                continue;
            }
            let (sender, device, message, limit) = (
                sender.clone(),
                device.clone(),
                message.clone(),
                limit.clone(),
            );
            sends.spawn(async move {
                let _permit = limit.acquire_owned().await;
                let outcome = sender.send(&device, &message).await;
                (i, device, outcome)
            });
        }
    }

    let mut dead: HashMap<String, PushDevice> = HashMap::new();
    let (mut delivered, mut retry, mut failed) = (0usize, 0usize, 0usize);
    while let Some(joined) = sends.join_next().await {
        let (i, device, outcome) = match joined {
            Ok(r) => r,
            Err(e) => {
                // A panicking send can't name its record, so retry the whole batch.
                error!("push: send task failed: {e}");
                return Ok(vec![false; records.len()]);
            }
        };
        match outcome {
            Outcome::Delivered => delivered += 1,
            Outcome::Unregistered => {
                dead.insert(device.id.clone(), device);
            }
            Outcome::Retry(why) => {
                retry += 1;
                warn!(device_id = %device.id, kind = %records[i].kind, "push: will retry: {why}");
                done[i] = false;
            }
            Outcome::Failed(why) => {
                failed += 1;
                error!(device_id = %device.id, kind = %records[i].kind, "push: failed: {why}");
            }
            Outcome::Unsupported => {}
        }
    }
    for device in dead.values() {
        info!(device_id = %device.id, user_id = %device.user_id, "push: token is dead, forgetting the device");
        if let Err(e) = db.delete_push_device(&device.id).await {
            warn!(device_id = %device.id, "push: couldn't delete a dead device: {e}");
        }
    }
    info!(
        records = records.len(),
        delivered,
        retry,
        failed,
        unregistered = dead.len(),
        "push: batch sent"
    );
    Ok(done)
}

/// Send `message` to every live device of `user_id` straight away (for `cli
/// send-test-push`). Returns each device with how it went.
pub async fn send_to_user<D: db::Handler, S: PushSender>(
    db: &D,
    sender: &S,
    user_id: &str,
    message: &PushMessage,
    now: u64,
) -> db::Result<Vec<(PushDevice, Outcome)>> {
    let mut results = Vec::new();
    for device in db.list_push_devices_by_user(user_id).await? {
        if device.expires_at <= now {
            continue;
        }
        let outcome = sender.send(&device, message).await;
        if outcome == Outcome::Unregistered {
            db.delete_push_device(&device.id).await?;
        }
        results.push((device, outcome));
    }
    Ok(results)
}

/// A device the app asks to register: see `registerPushDevice`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Registration {
    pub platform: PushPlatform,
    pub token: String,
    pub apns_environment: Option<db::ApnsEnvironment>,
    pub app_version: Option<String>,
}

/// Why a registration was refused.
#[derive(Clone, Debug, PartialEq, Eq, thiserror::Error)]
pub enum RegistrationError {
    #[error("That isn't a push token for this platform")]
    BadToken,
    #[error("An APNs token needs its apnsEnvironment")]
    MissingEnvironment,
    #[error("appVersion is too long")]
    BadAppVersion,
}

impl Registration {
    /// Check and normalise what the app sent: APNs tokens are hex (lowercased here, so
    /// the same token always has the same row), FCM tokens a URL-safe string.
    pub fn validated(mut self) -> Result<Self, RegistrationError> {
        match self.platform {
            PushPlatform::Apns => {
                let t = &self.token;
                if !(64..=200).contains(&t.len()) || !t.bytes().all(|b| b.is_ascii_hexdigit()) {
                    return Err(RegistrationError::BadToken);
                }
                self.token = t.to_ascii_lowercase();
                if self.apns_environment.is_none() {
                    return Err(RegistrationError::MissingEnvironment);
                }
            }
            PushPlatform::Fcm => {
                let t = &self.token;
                if t.is_empty()
                    || t.len() > 4096
                    || !t
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b"-_:.".contains(&b))
                {
                    return Err(RegistrationError::BadToken);
                }
                self.apns_environment = None;
            }
        }
        if self.app_version.as_ref().is_some_and(|v| v.len() > 32) {
            return Err(RegistrationError::BadAppVersion);
        }
        Ok(self)
    }
}

/// Register a (validated) device for `grant`'s user, replacing whatever that token or
/// that grant had registered before: a grant is one app install, so a new token from it
/// means the old one is gone.
pub async fn register<D: db::Handler>(
    db: &D,
    grant: &db::OAuthGrant,
    reg: Registration,
    now: u64,
) -> db::Result<PushDevice> {
    let id = db::push_device_id(reg.platform, &reg.token);
    let created_at = match db.get_push_device(&id).await? {
        Some(existing) if existing.user_id == grant.user_id => existing.created_at,
        _ => now,
    };
    let device = PushDevice {
        id,
        platform: reg.platform,
        token: reg.token,
        apns_environment: reg.apns_environment,
        user_id: grant.user_id.clone(),
        grant_id: grant.id.clone(),
        app_version: reg.app_version,
        created_at,
        updated_at: now,
        expires_at: grant.expires_at,
    };
    db.put_push_device(&device).await?;

    let mut others: Vec<PushDevice> = db
        .list_push_devices_by_user(&grant.user_id)
        .await?
        .into_iter()
        .filter(|d| d.id != device.id)
        .collect();
    let mut stale: Vec<String> = Vec::new();
    others.retain(|d| {
        let gone = d.grant_id == grant.id || d.expires_at <= now;
        if gone {
            stale.push(d.id.clone());
        }
        !gone
    });
    if others.len() >= MAX_DEVICES_PER_USER {
        others.sort_by_key(|d| std::cmp::Reverse(d.updated_at));
        stale.extend(others.drain(MAX_DEVICES_PER_USER - 1..).map(|d| d.id));
    }
    for id in stale {
        db.delete_push_device(&id).await?;
    }
    Ok(device)
}

/// Forget every device the grant registered. Call wherever a grant is revoked.
/// Best-effort, like [`crate::notifications::notify`]: the sign-out has happened either
/// way, and a device left behind is dropped when the grant's expiry passes.
pub async fn forget_grant<D: db::Handler>(db: &D, user_id: &str, grant_id: &str) {
    if let Err(e) = try_forget(db, user_id, Some(grant_id)).await {
        error!(
            user_id,
            grant_id, "push: couldn't forget a revoked grant's devices: {e}"
        );
    }
}

/// Forget every device of the user (their account is being deleted).
pub async fn forget_user<D: db::Handler>(db: &D, user_id: &str) -> db::Result<()> {
    try_forget(db, user_id, None).await
}

async fn try_forget<D: db::Handler>(
    db: &D,
    user_id: &str,
    grant_id: Option<&str>,
) -> db::Result<()> {
    for device in db.list_push_devices_by_user(user_id).await? {
        if grant_id.is_none_or(|g| g == device.grant_id) {
            db.delete_push_device(&device.id).await?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn record() -> NotificationRecord {
        NotificationRecord {
            person_id: "p1".into(),
            sk: "0001700000000000#abc".into(),
            notification_id: "abc".into(),
            source: "tasks".into(),
            kind: "task.assigned".into(),
            location_id: Some("loc1".into()),
            actor_person_id: Some("p2".into()),
            title: "Task assigned to you".into(),
            body: Some("Check the generator".into()),
            target_type: Some("task".into()),
            target_id: Some("t1".into()),
            created_at: 1_700_000_000,
            read_at: None,
            expires_at: 1_700_000_000 + 90 * 86400,
        }
    }

    #[test]
    fn message_carries_what_the_app_opens() {
        let m = PushMessage::for_notification(&record());
        assert_eq!(m.title, "Task assigned to you");
        assert_eq!(m.body.as_deref(), Some("Check the generator"));
        assert_eq!(m.thread_id.as_deref(), Some("loc1"));
        assert_eq!(m.collapse_id.as_deref(), Some("0001700000000000#abc"));
        assert_eq!(
            Value::Object(m.data),
            json!({
                "id": "0001700000000000#abc",
                "source": "tasks",
                "kind": "task.assigned",
                "locationId": "loc1",
                "targetType": "task",
                "targetId": "t1",
            })
        );
    }

    #[test]
    fn message_leaves_out_absent_fields() {
        let mut r = record();
        r.location_id = None;
        r.target_type = None;
        r.target_id = None;
        r.body = None;
        let m = PushMessage::for_notification(&r);
        assert_eq!(m.thread_id, None);
        assert_eq!(m.body, None);
        assert!(!m.data.contains_key("locationId"));
        assert!(!m.data.contains_key("targetId"));
    }

    #[test]
    fn long_bodies_are_cut_on_a_character() {
        let mut r = record();
        r.body = Some("é".repeat(MAX_BODY_CHARS + 5));
        let body = PushMessage::for_notification(&r).body.unwrap();
        assert_eq!(body.chars().count(), MAX_BODY_CHARS + 1);
        assert!(body.ends_with('…'));
    }

    fn reg(platform: PushPlatform, token: &str) -> Registration {
        Registration {
            platform,
            token: token.into(),
            apns_environment: Some(db::ApnsEnvironment::Production),
            app_version: Some("0.4.0".into()),
        }
    }

    #[test]
    fn apns_tokens_must_be_hex_and_are_lowercased() {
        let ok = reg(PushPlatform::Apns, &"AB".repeat(32))
            .validated()
            .unwrap();
        assert_eq!(ok.token, "ab".repeat(32));
        assert_eq!(
            reg(PushPlatform::Apns, "abcd").validated(),
            Err(RegistrationError::BadToken)
        );
        assert_eq!(
            reg(PushPlatform::Apns, &"zz".repeat(32)).validated(),
            Err(RegistrationError::BadToken)
        );
        let mut no_env = reg(PushPlatform::Apns, &"ab".repeat(32));
        no_env.apns_environment = None;
        assert_eq!(
            no_env.validated(),
            Err(RegistrationError::MissingEnvironment)
        );
    }

    #[test]
    fn fcm_tokens_are_url_safe_and_drop_the_apns_environment() {
        let ok = reg(PushPlatform::Fcm, "dGVzdA:APA91b-x_y")
            .validated()
            .unwrap();
        assert_eq!(ok.apns_environment, None);
        assert_eq!(
            reg(PushPlatform::Fcm, "has space").validated(),
            Err(RegistrationError::BadToken)
        );
        assert_eq!(
            reg(PushPlatform::Fcm, "").validated(),
            Err(RegistrationError::BadToken)
        );
    }

    #[test]
    fn app_version_is_capped() {
        let mut r = reg(PushPlatform::Apns, &"ab".repeat(32));
        r.app_version = Some("x".repeat(33));
        assert_eq!(r.validated(), Err(RegistrationError::BadAppVersion));
    }
}
