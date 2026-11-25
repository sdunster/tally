//! Sending to iPhones through the Apple Push Notification service, over HTTP/2 with
//! token-based authentication: an ES256 JWT signed with the team's APNs key (a `.p8`
//! from the Apple developer account).
//!
//! Configured by `APNS_KEY` (the `.p8` file's PEM; `\n` escapes are accepted for one-line
//! env values), `APNS_KEY_ID`, `APNS_TEAM_ID` and optionally `APNS_TOPIC` (the app's
//! bundle ID, `com.sdunster.tally` by default). With `APNS_KEY` unset nothing is sent to
//! iPhones.
//!
//! The payload's custom data sits under the top-level `body` key, because that is the
//! only place `expo-notifications` reads a remote notification's data from on iOS.

use std::sync::Mutex;
use std::time::Duration;

use anyhow::{Context as _, anyhow};
use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use p256::ecdsa::signature::Signer as _;
use p256::ecdsa::{Signature, SigningKey};
use p256::pkcs8::DecodePrivateKey as _;
use serde_json::{Value, json};

use super::{Outcome, PushMessage};
use crate::db::{ApnsEnvironment, PushDevice};

const PRODUCTION_HOST: &str = "https://api.push.apple.com";
const SANDBOX_HOST: &str = "https://api.sandbox.push.apple.com";
const DEFAULT_TOPIC: &str = "com.sdunster.tally";
/// Apple refuses a provider token older than an hour, and one replaced more often than
/// every 20 minutes; reuse each for 45.
const TOKEN_LIFETIME_SECS: u64 = 45 * 60;
/// How long APNs keeps trying a phone that is off: a day.
const EXPIRATION_SECS: u64 = 24 * 60 * 60;

pub struct Apns {
    key: SigningKey,
    key_id: String,
    team_id: String,
    topic: String,
    client: reqwest::Client,
    /// The current provider token and when it was made.
    token: Mutex<Option<(String, u64)>>,
}

impl Apns {
    /// From `APNS_KEY`, `APNS_KEY_ID`, `APNS_TEAM_ID` and `APNS_TOPIC`. `Ok(None)` when
    /// `APNS_KEY` is unset or blank; an error when it is set but the rest is wrong.
    pub fn from_env() -> anyhow::Result<Option<Self>> {
        let key = std::env::var("APNS_KEY").unwrap_or_default();
        if key.trim().is_empty() {
            return Ok(None);
        }
        let var = |name: &str| {
            std::env::var(name)
                .ok()
                .filter(|v| !v.trim().is_empty())
                .ok_or_else(|| anyhow!("{name} must be set when APNS_KEY is"))
        };
        let topic = std::env::var("APNS_TOPIC")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_TOPIC.to_string());
        Self::new(&key, &var("APNS_KEY_ID")?, &var("APNS_TEAM_ID")?, &topic).map(Some)
    }

    pub fn new(key_pem: &str, key_id: &str, team_id: &str, topic: &str) -> anyhow::Result<Self> {
        let pem = key_pem.replace("\\n", "\n");
        let key = SigningKey::from_pkcs8_pem(pem.trim())
            .map_err(|e| anyhow!("APNS_KEY isn't a PKCS#8 P-256 key: {e}"))?;
        let client = reqwest::Client::builder()
            .http2_prior_knowledge()
            .timeout(Duration::from_secs(10))
            .build()
            .context("building the APNs HTTP client")?;
        Ok(Self {
            key,
            key_id: key_id.trim().to_string(),
            team_id: team_id.trim().to_string(),
            topic: topic.trim().to_string(),
            client,
            token: Mutex::new(None),
        })
    }

    /// The provider token to send now, making a new one when the last is too old.
    fn provider_token(&self, now: u64) -> String {
        let mut cached = self.token.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((token, made)) = cached.as_ref()
            && now.saturating_sub(*made) < TOKEN_LIFETIME_SECS
        {
            return token.clone();
        }
        let token = provider_token(&self.key, &self.key_id, &self.team_id, now);
        *cached = Some((token.clone(), now));
        token
    }

    /// Drop the cached provider token, so the next send makes a new one.
    fn forget_token(&self) {
        *self.token.lock().unwrap_or_else(|e| e.into_inner()) = None;
    }

    pub async fn send(&self, device: &PushDevice, message: &PushMessage) -> Outcome {
        let host = match device.apns_environment {
            Some(ApnsEnvironment::Sandbox) => SANDBOX_HOST,
            Some(ApnsEnvironment::Production) | None => PRODUCTION_HOST,
        };
        let now = crate::clock::now_sec();
        let mut request = self
            .client
            .post(format!("{host}/3/device/{}", device.token))
            .bearer_auth(self.provider_token(now))
            .header("apns-topic", &self.topic)
            .header("apns-push-type", "alert")
            .header("apns-priority", "10")
            .header("apns-expiration", (now + EXPIRATION_SECS).to_string())
            .json(&payload(message));
        if let Some(id) = &message.collapse_id {
            request = request.header("apns-collapse-id", id);
        }
        let response = match request.send().await {
            Ok(r) => r,
            Err(e) => return Outcome::Retry(format!("APNs request failed: {e}")),
        };
        let status = response.status().as_u16();
        let reason = if status == 200 {
            None
        } else {
            response
                .json::<Value>()
                .await
                .ok()
                .and_then(|v| v.get("reason")?.as_str().map(str::to_string))
        };
        let outcome = classify(status, reason.as_deref());
        if reason.as_deref() == Some("ExpiredProviderToken") {
            self.forget_token();
        }
        outcome
    }
}

/// An APNs provider token: a JWT with header `{alg: ES256, kid}` and claims `{iss, iat}`,
/// signed with the APNs key.
pub fn provider_token(key: &SigningKey, key_id: &str, team_id: &str, now: u64) -> String {
    let header = URL_SAFE_NO_PAD.encode(json!({ "alg": "ES256", "kid": key_id }).to_string());
    let claims = URL_SAFE_NO_PAD.encode(json!({ "iss": team_id, "iat": now }).to_string());
    let signing_input = format!("{header}.{claims}");
    let signature: Signature = key.sign(signing_input.as_bytes());
    format!(
        "{signing_input}.{}",
        URL_SAFE_NO_PAD.encode(signature.to_bytes())
    )
}

/// The JSON body APNs is sent for `message`.
pub fn payload(message: &PushMessage) -> Value {
    let mut alert = json!({ "title": message.title });
    if let Some(body) = &message.body {
        alert["body"] = json!(body);
    }
    let mut aps = json!({ "alert": alert, "sound": "default" });
    if let Some(thread) = &message.thread_id {
        aps["thread-id"] = json!(thread);
    }
    json!({ "aps": aps, "body": message.data })
}

/// What an APNs response means for the device. See Apple's "Handling notification
/// responses from APNs".
pub fn classify(status: u16, reason: Option<&str>) -> Outcome {
    let why = || format!("APNs {status} {}", reason.unwrap_or("(no reason)"));
    match (status, reason) {
        (200, _) => Outcome::Delivered,
        // The app was removed, or the token was never for this app.
        (410, _) | (400, Some("BadDeviceToken" | "DeviceTokenNotForTopic")) => {
            Outcome::Unregistered
        }
        (403, Some("ExpiredProviderToken")) | (429, _) | (500 | 503, _) => Outcome::Retry(why()),
        _ => Outcome::Failed(why()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use p256::ecdsa::VerifyingKey;
    use p256::ecdsa::signature::Verifier as _;
    use p256::pkcs8::{EncodePrivateKey as _, LineEnding};
    use serde_json::Map;

    fn message() -> PushMessage {
        let mut data = Map::new();
        data.insert("id".into(), json!("sk1"));
        data.insert("targetType".into(), json!("task"));
        PushMessage {
            title: "Task assigned to you".into(),
            body: Some("Check the generator".into()),
            thread_id: Some("loc1".into()),
            collapse_id: Some("sk1".into()),
            data,
        }
    }

    #[test]
    fn payload_puts_data_under_body() {
        assert_eq!(
            payload(&message()),
            json!({
                "aps": {
                    "alert": { "title": "Task assigned to you", "body": "Check the generator" },
                    "sound": "default",
                    "thread-id": "loc1",
                },
                "body": { "id": "sk1", "targetType": "task" },
            })
        );
    }

    #[test]
    fn payload_without_body_or_thread() {
        let mut m = message();
        m.body = None;
        m.thread_id = None;
        let p = payload(&m);
        assert_eq!(
            p["aps"]["alert"],
            json!({ "title": "Task assigned to you" })
        );
        assert!(p["aps"].get("thread-id").is_none());
    }

    #[test]
    fn provider_token_is_a_verifiable_es256_jwt() {
        let key = SigningKey::random(&mut p256::elliptic_curve::rand_core::OsRng);
        let token = provider_token(&key, "KEY123", "TEAM456", 1_700_000_000);
        let parts: Vec<&str> = token.split('.').collect();
        assert_eq!(parts.len(), 3);
        let header: Value =
            serde_json::from_slice(&URL_SAFE_NO_PAD.decode(parts[0]).unwrap()).unwrap();
        assert_eq!(header, json!({ "alg": "ES256", "kid": "KEY123" }));
        let claims: Value =
            serde_json::from_slice(&URL_SAFE_NO_PAD.decode(parts[1]).unwrap()).unwrap();
        assert_eq!(claims, json!({ "iss": "TEAM456", "iat": 1_700_000_000 }));
        let sig_bytes = URL_SAFE_NO_PAD.decode(parts[2]).unwrap();
        assert_eq!(sig_bytes.len(), 64, "JWS ES256 is r||s, not DER");
        let sig = Signature::from_slice(&sig_bytes).unwrap();
        VerifyingKey::from(&key)
            .verify(format!("{}.{}", parts[0], parts[1]).as_bytes(), &sig)
            .unwrap();
    }

    #[test]
    fn reads_a_p8_key_with_escaped_newlines() {
        let key = SigningKey::random(&mut p256::elliptic_curve::rand_core::OsRng);
        let pem = key.to_pkcs8_pem(LineEnding::LF).unwrap();
        let one_line = pem.replace('\n', "\\n");
        let apns = Apns::new(&one_line, "K", "T", DEFAULT_TOPIC).unwrap();
        assert_eq!(apns.key, key);
        assert!(Apns::new("not a key", "K", "T", DEFAULT_TOPIC).is_err());
    }

    #[test]
    fn provider_token_is_reused_until_it_ages() {
        let key = SigningKey::random(&mut p256::elliptic_curve::rand_core::OsRng);
        let pem = key.to_pkcs8_pem(LineEnding::LF).unwrap();
        let apns = Apns::new(&pem, "K", "T", DEFAULT_TOPIC).unwrap();
        let first = apns.provider_token(1_000);
        assert_eq!(apns.provider_token(1_000 + TOKEN_LIFETIME_SECS - 1), first);
        let second = apns.provider_token(1_000 + TOKEN_LIFETIME_SECS);
        assert_ne!(second, first);
        // Signing is deterministic (RFC 6979), so check the cache rather than the token.
        apns.forget_token();
        assert!(apns.token.lock().unwrap().is_none());
        let third = apns.provider_token(2_000 + TOKEN_LIFETIME_SECS);
        assert_ne!(third, second);
        assert_eq!(
            apns.token.lock().unwrap().as_ref().map(|(_, made)| *made),
            Some(2_000 + TOKEN_LIFETIME_SECS)
        );
    }

    #[test]
    fn classifies_responses() {
        assert_eq!(classify(200, None), Outcome::Delivered);
        assert_eq!(classify(410, Some("Unregistered")), Outcome::Unregistered);
        assert_eq!(classify(400, Some("BadDeviceToken")), Outcome::Unregistered);
        assert_eq!(
            classify(400, Some("DeviceTokenNotForTopic")),
            Outcome::Unregistered
        );
        assert!(matches!(
            classify(429, Some("TooManyRequests")),
            Outcome::Retry(_)
        ));
        assert!(matches!(classify(503, None), Outcome::Retry(_)));
        assert!(matches!(
            classify(403, Some("ExpiredProviderToken")),
            Outcome::Retry(_)
        ));
        assert!(matches!(
            classify(403, Some("InvalidProviderToken")),
            Outcome::Failed(_)
        ));
        assert!(matches!(
            classify(413, Some("PayloadTooLarge")),
            Outcome::Failed(_)
        ));
    }
}
