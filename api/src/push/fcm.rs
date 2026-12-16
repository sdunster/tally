//! Sending to Android phones through Firebase Cloud Messaging's HTTP v1 API.
//!
//! Authenticated as a Google service account that may send for the Firebase project:
//! a JWT signed with its RS256 key is exchanged at Google's token endpoint for an
//! access token, which is reused until shortly before it expires.
//!
//! Configured by `FCM_SERVICE_ACCOUNT`: the service account's JSON key file, as
//! downloaded from the Firebase console (Project settings → Service accounts). With it
//! unset nothing is sent to Android phones.
//!
//! The message is a notification message, so Android shows it from the system tray even
//! when Tally isn't running. Its data is flat string keys, which `expo-notifications`
//! hands to the app as is, both for a push arriving with the app open and for a tap on
//! one in the tray. It must not have a `body` key: `expo-notifications` would take that
//! as an Expo push service message and look for JSON in it.

use std::sync::Mutex;
use std::time::Duration;

use anyhow::Context as _;
use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use rsa::PrivateKey;
use rsa::pkcs1v15::SigningKey;
use rsa::pkcs8::DecodePrivateKey as _;
use rsa::signature::{SignatureEncoding as _, Signer as _};
use serde::Deserialize;
use serde_json::{Map, Value, json};
use sha2::Sha256;

use super::{Outcome, PushMessage};
use crate::db::PushDevice;

const SCOPE: &str = "https://www.googleapis.com/auth/firebase.messaging";
const DEFAULT_TOKEN_URI: &str = "https://oauth2.googleapis.com/token";
/// The Android notification channel pushes are shown in. The app creates it
/// (`app/src/push/device.ts`); one it hasn't made yet falls back to Expo's default.
pub const CHANNEL_ID: &str = "notifications";
/// How long FCM keeps trying a phone that is off: a day, as for APNs.
const TTL: &str = "86400s";
/// Make a new access token this long before the old one expires.
const TOKEN_MARGIN_SECS: u64 = 5 * 60;

/// The fields of a service account key file that are used.
#[derive(Deserialize)]
struct ServiceAccount {
    project_id: String,
    client_email: String,
    private_key: String,
    #[serde(default)]
    token_uri: Option<String>,
}

pub struct Fcm {
    project_id: String,
    client_email: String,
    key: SigningKey<Sha256>,
    token_uri: String,
    client: reqwest::Client,
    /// The current access token and when it expires, Unix seconds.
    token: Mutex<Option<(String, u64)>>,
}

impl Fcm {
    /// From `FCM_SERVICE_ACCOUNT`. `Ok(None)` when it is unset or blank; an error when it
    /// is set but isn't a usable key file.
    pub fn from_env() -> anyhow::Result<Option<Self>> {
        let json = std::env::var("FCM_SERVICE_ACCOUNT").unwrap_or_default();
        if json.trim().is_empty() {
            return Ok(None);
        }
        Self::new(&json).map(Some)
    }

    pub fn new(service_account_json: &str) -> anyhow::Result<Self> {
        let account: ServiceAccount = serde_json::from_str(service_account_json)
            .context("FCM_SERVICE_ACCOUNT isn't a service account key file")?;
        let key = PrivateKey::from_pkcs8_pem(&account.private_key)
            .context("FCM_SERVICE_ACCOUNT's private_key isn't a PKCS#8 PEM key")?;
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .build()
            .context("building the FCM HTTP client")?;
        Ok(Self {
            project_id: account.project_id,
            client_email: account.client_email,
            key: SigningKey::new(key),
            token_uri: account
                .token_uri
                .unwrap_or_else(|| DEFAULT_TOKEN_URI.to_string()),
            client,
            token: Mutex::new(None),
        })
    }

    fn cached_token(&self, now: u64) -> Option<String> {
        let cached = self.token.lock().unwrap_or_else(|e| e.into_inner());
        cached
            .as_ref()
            .filter(|(_, expires)| now + TOKEN_MARGIN_SECS < *expires)
            .map(|(token, _)| token.clone())
    }

    fn forget_token(&self) {
        *self.token.lock().unwrap_or_else(|e| e.into_inner()) = None;
    }

    /// An access token for FCM, from the cache or a new one from Google. Several sends
    /// may each fetch one when the cache is empty; that is harmless.
    async fn access_token(&self, now: u64) -> Result<String, String> {
        if let Some(token) = self.cached_token(now) {
            return Ok(token);
        }
        let assertion = assertion(&self.key, &self.client_email, &self.token_uri, now)
            .map_err(|e| format!("signing the FCM token request: {e}"))?;
        let response = self
            .client
            .post(&self.token_uri)
            .form(&[
                ("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer"),
                ("assertion", assertion.as_str()),
            ])
            .send()
            .await
            .map_err(|e| format!("FCM token request failed: {e}"))?;
        let status = response.status();
        let body: Value = response
            .json()
            .await
            .map_err(|e| format!("FCM token response unreadable: {e}"))?;
        let token = body.get("access_token").and_then(Value::as_str);
        let (Some(token), true) = (token, status.is_success()) else {
            return Err(format!("FCM token request refused: {status} {body}"));
        };
        let expires_in = body
            .get("expires_in")
            .and_then(Value::as_u64)
            .unwrap_or(3600);
        *self.token.lock().unwrap_or_else(|e| e.into_inner()) =
            Some((token.to_string(), now + expires_in));
        Ok(token.to_string())
    }

    pub async fn send(&self, device: &PushDevice, message: &PushMessage) -> Outcome {
        let now = crate::clock::now_sec();
        let token = match self.access_token(now).await {
            Ok(t) => t,
            Err(e) => return Outcome::Retry(e),
        };
        let response = self
            .client
            .post(format!(
                "https://fcm.googleapis.com/v1/projects/{}/messages:send",
                self.project_id
            ))
            .bearer_auth(token)
            .json(&payload(&device.token, message))
            .send()
            .await;
        let response = match response {
            Ok(r) => r,
            Err(e) => return Outcome::Retry(format!("FCM request failed: {e}")),
        };
        let status = response.status().as_u16();
        let error_code = if status == 200 {
            None
        } else {
            response
                .json::<Value>()
                .await
                .ok()
                .and_then(|v| error_code(&v))
        };
        if status == 401 {
            self.forget_token();
        }
        classify(status, error_code.as_deref())
    }
}

/// The signed JWT exchanged for an access token: claims `{iss, scope, aud, iat, exp}`.
fn assertion(
    key: &SigningKey<Sha256>,
    client_email: &str,
    token_uri: &str,
    now: u64,
) -> anyhow::Result<String> {
    let header = URL_SAFE_NO_PAD.encode(json!({ "alg": "RS256", "typ": "JWT" }).to_string());
    let claims = URL_SAFE_NO_PAD.encode(
        json!({
            "iss": client_email,
            "scope": SCOPE,
            "aud": token_uri,
            "iat": now,
            "exp": now + 3600,
        })
        .to_string(),
    );
    let signing_input = format!("{header}.{claims}");
    let signature = key.try_sign(signing_input.as_bytes())?.to_vec();
    Ok(format!(
        "{signing_input}.{}",
        URL_SAFE_NO_PAD.encode(signature)
    ))
}

/// The JSON body FCM is sent for `message` to the device `token`.
pub fn payload(token: &str, message: &PushMessage) -> Value {
    // FCM data values must be strings.
    let mut data: Map<String, Value> = message
        .data
        .iter()
        .map(|(k, v)| {
            let s = match v {
                Value::String(s) => s.clone(),
                other => other.to_string(),
            };
            (k.clone(), Value::String(s))
        })
        .collect();
    let mut android_notification = json!({
        "channel_id": CHANNEL_ID,
        "sound": "default",
    });
    let mut android = json!({ "priority": "HIGH", "ttl": TTL });
    if let Some(id) = &message.collapse_id {
        // Replaces an earlier copy in the tray, and is the notification's ID in the app
        // (`expo-notifications` reads `tag` from the data).
        android_notification["tag"] = json!(id);
        android["collapse_key"] = json!(id);
        data.insert("tag".into(), json!(id));
    }
    android["notification"] = android_notification;
    let mut notification = json!({ "title": message.title });
    if let Some(body) = &message.body {
        notification["body"] = json!(body);
    }
    json!({
        "message": {
            "token": token,
            "notification": notification,
            "data": data,
            "android": android,
        }
    })
}

/// The FCM error code (`UNREGISTERED`, `SENDER_ID_MISMATCH`, …) in an error response.
fn error_code(body: &Value) -> Option<String> {
    let error = body.get("error")?;
    error
        .get("details")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .find_map(|d| d.get("errorCode").and_then(Value::as_str))
        .or_else(|| error.get("status").and_then(Value::as_str))
        .map(str::to_string)
}

/// What an FCM response means for the device. See Firebase's "FCM error codes".
pub fn classify(status: u16, error_code: Option<&str>) -> Outcome {
    let why = || format!("FCM {status} {}", error_code.unwrap_or("(no code)"));
    match (status, error_code) {
        (200, _) => Outcome::Delivered,
        // The app was removed or its token expired; or the token is another project's.
        (404, _) | (_, Some("UNREGISTERED" | "SENDER_ID_MISMATCH")) => Outcome::Unregistered,
        (401, _) | (429, _) | (500 | 503, _) => Outcome::Retry(why()),
        // Including 400 INVALID_ARGUMENT, which can mean a bad token but also a bad
        // message: forgetting every device over a payload bug would be worse.
        _ => Outcome::Failed(why()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // A throwaway key in the form Google's key files hold one, and OpenSSL's signature with it
    // for the JWT in `assertion_is_an_rs256_jwt`. RS256 signatures are always the same.
    const KEY: &str = include_str!("testdata/fcm_test_key.pem");
    const OPENSSL_SIGNATURE: &str = "asNKBcnn7IudqmCobjd7YPXHC7eNEivJlOlcoFCNxLKcX8wE9mnU7Lz9zNTROwZyad4NOTaS5aZLkiAWUEvZ5138SMMj5oCk9wuer2O2mVnwWs-3eo7GYlhe74mM7YEhCXMQcM-ONug9fMk3hqY_Rgo2JZuJfGlfjj6cdt73GEA0qUZnVIrpC9YRpesAAiRWZfe62y4qqi_WTjpp2RYNJvCnOUNO2qQzW1Vw-Pa292vejFRrZdf9ixw81llGTGSo_mmd49GxhlBUFMq2-kwVnEbrgn5NHTQQtkyboaJJXi4YQSrMPXm8Xcu15tUPhVZU37c4OPeluQebieDf_AzDbg";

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

    fn key() -> SigningKey<Sha256> {
        SigningKey::new(PrivateKey::from_pkcs8_pem(KEY).unwrap())
    }

    fn service_account() -> String {
        json!({
            "type": "service_account",
            "project_id": "tally-test",
            "private_key_id": "abc",
            "private_key": KEY,
            "client_email": "push@tally-test.iam.gserviceaccount.com",
            "token_uri": "https://oauth2.googleapis.com/token",
        })
        .to_string()
    }

    #[test]
    fn payload_is_a_notification_message_with_flat_string_data() {
        assert_eq!(
            payload("tok", &message()),
            json!({
                "message": {
                    "token": "tok",
                    "notification": { "title": "Task assigned to you", "body": "Check the generator" },
                    "data": { "id": "sk1", "targetType": "task", "tag": "sk1" },
                    "android": {
                        "priority": "HIGH",
                        "ttl": "86400s",
                        "collapse_key": "sk1",
                        "notification": { "channel_id": "notifications", "sound": "default", "tag": "sk1" },
                    },
                }
            })
        );
    }

    #[test]
    fn payload_never_has_a_body_data_key() {
        let mut m = message();
        m.collapse_id = None;
        m.body = None;
        m.data.insert("count".into(), json!(3));
        let p = payload("tok", &m);
        assert!(p["message"]["data"].get("body").is_none());
        assert_eq!(p["message"]["data"]["count"], json!("3"));
        assert_eq!(
            p["message"]["notification"],
            json!({ "title": "Task assigned to you" })
        );
        assert!(p["message"]["android"].get("collapse_key").is_none());
    }

    #[test]
    fn reads_a_service_account_key_file() {
        let fcm = Fcm::new(&service_account()).unwrap();
        assert_eq!(fcm.project_id, "tally-test");
        assert_eq!(fcm.client_email, "push@tally-test.iam.gserviceaccount.com");
        assert!(Fcm::new("{}").is_err());
        assert!(Fcm::new(r#"{"project_id":"p","client_email":"e","private_key":"nope"}"#).is_err());
    }

    #[test]
    fn assertion_is_an_rs256_jwt() {
        let jwt = assertion(
            &key(),
            "push@x.iam.gserviceaccount.com",
            DEFAULT_TOKEN_URI,
            1_700_000_000,
        )
        .unwrap();
        let parts: Vec<&str> = jwt.split('.').collect();
        assert_eq!(parts.len(), 3);
        let json_of = |part: &str| -> Value {
            serde_json::from_slice(&URL_SAFE_NO_PAD.decode(part).unwrap()).unwrap()
        };
        assert_eq!(json_of(parts[0]), json!({ "alg": "RS256", "typ": "JWT" }));
        assert_eq!(
            json_of(parts[1]),
            json!({
                "iss": "push@x.iam.gserviceaccount.com",
                "scope": SCOPE,
                "aud": DEFAULT_TOKEN_URI,
                "iat": 1_700_000_000,
                "exp": 1_700_003_600,
            })
        );
        assert_eq!(parts[2], OPENSSL_SIGNATURE);
    }

    #[test]
    fn access_token_is_cached_until_near_expiry() {
        let fcm = Fcm::new(&service_account()).unwrap();
        *fcm.token.lock().unwrap() = Some(("t1".into(), 10_000));
        assert_eq!(
            fcm.cached_token(10_000 - TOKEN_MARGIN_SECS - 1).as_deref(),
            Some("t1")
        );
        assert_eq!(fcm.cached_token(10_000 - TOKEN_MARGIN_SECS), None);
        fcm.forget_token();
        assert_eq!(fcm.cached_token(0), None);
    }

    #[test]
    fn reads_error_codes() {
        let body = json!({
            "error": {
                "code": 404,
                "status": "NOT_FOUND",
                "details": [{
                    "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
                    "errorCode": "UNREGISTERED",
                }],
            }
        });
        assert_eq!(error_code(&body).as_deref(), Some("UNREGISTERED"));
        let bare = json!({ "error": { "code": 429, "status": "RESOURCE_EXHAUSTED" } });
        assert_eq!(error_code(&bare).as_deref(), Some("RESOURCE_EXHAUSTED"));
        assert_eq!(error_code(&json!({})), None);
    }

    #[test]
    fn classifies_responses() {
        assert_eq!(classify(200, None), Outcome::Delivered);
        assert_eq!(classify(404, Some("UNREGISTERED")), Outcome::Unregistered);
        assert_eq!(
            classify(403, Some("SENDER_ID_MISMATCH")),
            Outcome::Unregistered
        );
        assert!(matches!(
            classify(401, Some("UNAUTHENTICATED")),
            Outcome::Retry(_)
        ));
        assert!(matches!(
            classify(429, Some("QUOTA_EXCEEDED")),
            Outcome::Retry(_)
        ));
        assert!(matches!(
            classify(503, Some("UNAVAILABLE")),
            Outcome::Retry(_)
        ));
        assert!(matches!(
            classify(400, Some("INVALID_ARGUMENT")),
            Outcome::Failed(_)
        ));
    }
}
