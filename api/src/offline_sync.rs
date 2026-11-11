//! `GET /api/v1/sync`: Tally's offline sync, the contacts added by hand that the app keeps
//! on the device. Same shape as SESLogin's feed so the app's sync loop is unchanged: this
//! backend receives no data from NSW SES, so it has no member or unit directory, so `contacts` is always empty and `units` is
//! left out. `sharedContacts` is the whole list, by name, whenever it differs from the
//! one the cursor last delivered; the cursor holds a hash of the list, HMAC-signed so a
//! client can't forge one. `410 cursor_expired` only means the cursor is unusable.
//!
//! No reply is a 403 or 404, which CloudFront would replace with the web app's
//! index.html.

use std::collections::{HashMap, HashSet};
use std::io::Write;

use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use tracing::{error, info};

use crate::app::{App, HasDb};
use crate::auth::{self, AuthError, AuthInfo};
use crate::db::{self, Handler};

pub const SYNC_PATH: &str = "/api/v1/sync";

const CURSOR_VERSION: u32 = 1;
/// A response with a byte body (it may be gzip-compressed).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reply {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

/// A contact added by hand: a location's (`locationId`) or statewide (no `locationId`).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SharedContact<'a> {
    id: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    location_id: Option<&'a str>,
    name: &'a str,
    #[serde(skip_serializing_if = "str::is_empty")]
    description: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    phone: Option<&'a str>,
    phone_can_sms: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    email: Option<&'a str>,
    updated_at: u64,
}

#[derive(Serialize, Deserialize)]
struct Cursor {
    /// Format version.
    v: u32,
    /// The environment, so a cursor can't move between databases.
    e: String,
    /// Hash of the shared contact list last delivered.
    s: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncResponse<'a> {
    /// Always empty; see the module docs.
    contacts: [(); 0],
    #[serde(skip_serializing_if = "Option::is_none")]
    shared_contacts: Option<&'a [SharedContact<'a>]>,
    next_cursor: String,
    has_more: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    total: Option<usize>,
}

/// The sync endpoint. Framework-agnostic: both `server.rs` and the Lambda handler wrap it.
pub async fn sync<A: App + HasDb>(
    app: &A,
    host: Option<&str>,
    authorization: Option<&str>,
    accept_encoding: Option<&str>,
    query: &str,
) -> Reply {
    let Some(token) = authorization.and_then(|h| h.strip_prefix("Bearer ")) else {
        return unauthorized();
    };
    let memberships = match auth::verify_token(app, token, host).await {
        Ok(AuthInfo::Member { memberships, .. }) => memberships,
        Err(e @ AuthError::Permanent(_)) => {
            info!("sync: auth rejected: {e}");
            return unauthorized();
        }
        Err(AuthError::Transient(msg)) => {
            error!("sync: transient auth error: {msg}");
            return error_reply(503, "unavailable");
        }
    };

    let params = parse_query(query);
    let key = app.server_secret().sync_cursor_key();
    let env = db_prefix();
    let delivered = match params.get("cursor").filter(|c| !c.is_empty()) {
        None => None,
        Some(raw) => match decode_cursor(&key, raw) {
            Some(c) if c.v == CURSOR_VERSION && c.e == env => Some(c.s),
            _ => return error_reply(410, "cursor_expired"),
        },
    };
    let full_sync = delivered.is_none();

    let locations: HashSet<&str> = memberships.iter().map(|m| m.location_id.as_str()).collect();
    let instances: HashSet<&str> = memberships.iter().map(|m| m.instance_id.as_str()).collect();
    let mut rows = match app.db().list_all_shared_contacts().await {
        Ok(rows) => rows,
        Err(e) => return db_failure("list shared contacts", e),
    };
    rows.retain(|c| match &c.location_id {
        Some(id) => locations.contains(id.as_str()),
        None => instances.contains(c.instance_id.as_str()),
    });
    rows.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.id.cmp(&b.id)));
    let shared: Vec<SharedContact> = rows.iter().map(shared_contact).collect();
    let version = list_version(&shared);

    let next_cursor = encode_cursor(
        &key,
        &Cursor {
            v: CURSOR_VERSION,
            e: env,
            s: version.clone(),
        },
    );
    let response = SyncResponse {
        contacts: [],
        shared_contacts: (delivered.as_deref() != Some(version.as_str())).then_some(&shared[..]),
        next_cursor,
        has_more: false,
        total: full_sync.then_some(0),
    };
    match serde_json::to_vec(&response) {
        Ok(body) => json_reply(200, body, accept_encoding),
        Err(e) => {
            error!("sync: serializing the response failed: {e}");
            error_reply(503, "unavailable")
        }
    }
}

fn shared_contact(c: &db::SharedContact) -> SharedContact<'_> {
    SharedContact {
        id: &c.id,
        location_id: c.location_id.as_deref(),
        name: &c.name,
        description: &c.description,
        phone: c.phone.as_deref(),
        phone_can_sms: c.phone_can_sms,
        email: c.email.as_deref(),
        updated_at: c.updated_at,
    }
}

/// A short hash of a list as it is serialized: equal exactly when the list is.
fn list_version<T: Serialize>(items: &[T]) -> String {
    use sha2::Digest;
    let json = serde_json::to_vec(items).expect("sync lists are plain serde structs");
    BASE64_URL_SAFE_NO_PAD.encode(&Sha256::digest(&json)[..12])
}

fn db_prefix() -> String {
    std::env::var("DB_PREFIX").unwrap_or_default()
}

fn parse_query(query: &str) -> HashMap<String, String> {
    url::form_urlencoded::parse(query.as_bytes())
        .into_owned()
        .collect()
}

fn encode_cursor(key: &[u8], cursor: &Cursor) -> String {
    let payload = serde_json::to_vec(cursor).expect("Cursor always serializes");
    let payload_b64 = BASE64_URL_SAFE_NO_PAD.encode(payload);
    let sig_b64 = BASE64_URL_SAFE_NO_PAD.encode(hmac_sha256(key, payload_b64.as_bytes()));
    format!("{payload_b64}.{sig_b64}")
}

/// `None` for anything malformed or not signed with `key`.
fn decode_cursor(key: &[u8], raw: &str) -> Option<Cursor> {
    let (payload_b64, sig_b64) = raw.split_once('.')?;
    let given = BASE64_URL_SAFE_NO_PAD.decode(sig_b64).ok()?;
    let expected = hmac_sha256(key, payload_b64.as_bytes());
    if !crate::oauth::constant_time_eq(&expected, &given) {
        return None;
    }
    serde_json::from_slice(&BASE64_URL_SAFE_NO_PAD.decode(payload_b64).ok()?).ok()
}

fn hmac_sha256(key: &[u8], msg: &[u8]) -> [u8; 32] {
    let mut mac =
        <Hmac<Sha256> as Mac>::new_from_slice(key).expect("HMAC accepts a key of any length");
    mac.update(msg);
    mac.finalize().into_bytes().into()
}

fn db_failure(what: &str, e: db::Error) -> Reply {
    error!("sync: {what}: {e}");
    error_reply(500, "server_error")
}

fn unauthorized() -> Reply {
    let mut reply = error_reply(401, "unauthorized");
    reply
        .headers
        .push(("WWW-Authenticate".to_string(), "Bearer".to_string()));
    reply
}

fn error_reply(status: u16, error: &str) -> Reply {
    json_reply(
        status,
        serde_json::to_vec(&serde_json::json!({ "error": error }))
            .expect("error body always serializes"),
        None,
    )
}

/// gzip the body when the client accepts it. A full sync of ~12k members, with their
/// phones, tags and units, is several MB of JSON, which compresses roughly tenfold.
fn json_reply(status: u16, body: Vec<u8>, accept_encoding: Option<&str>) -> Reply {
    let mut headers = vec![
        ("Content-Type".to_string(), "application/json".to_string()),
        ("Cache-Control".to_string(), "no-store".to_string()),
    ];
    let accepts_gzip = accept_encoding.is_some_and(|h| {
        h.split(',')
            .any(|enc| enc.split(';').next().unwrap_or("").trim() == "gzip")
    });
    let body = if accepts_gzip {
        let mut encoder = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
        match encoder.write_all(&body).and_then(|_| encoder.finish()) {
            Ok(gz) => {
                headers.push(("Content-Encoding".to_string(), "gzip".to_string()));
                gz
            }
            // Writing to a Vec can't fail; if it somehow did, send it uncompressed.
            Err(_) => body,
        }
    } else {
        body
    };
    headers.push(("Vary".to_string(), "Accept-Encoding".to_string()));
    Reply {
        status,
        headers,
        body,
    }
}
