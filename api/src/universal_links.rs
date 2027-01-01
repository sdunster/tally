//! The files that let a join link (`https://tally.sdunster.com/join#...`) or a vehicle's
//! readiness QR code (`.../readiness/<class>?id=...`) open the app instead of the browser:
//! Apple's `apple-app-site-association` and Android's `assetlinks.json`, both under
//! `/.well-known/`.
//!
//! The API serves them rather than the web app's bucket: CloudFront turns a 403 or 404
//! from the bucket into the SPA's `index.html`, and S3 would give the extensionless Apple
//! file the wrong content type. What goes in them is the app's identity, so it comes from
//! the environment ([`APPLE_APP_IDS_VAR`], [`ANDROID_APP_CERT_VAR`]). With a variable
//! unset the file is a 404, and the link simply opens in the browser.

use serde_json::json;

use crate::oauth_http::HttpReply;

/// Apple app IDs (`<Team ID>.com.sdunster.tally`), comma-separated.
pub const APPLE_APP_IDS_VAR: &str = "APPLE_APP_IDS";
/// SHA-256 fingerprints of the Android app's signing certificates, comma-separated.
pub const ANDROID_APP_CERT_VAR: &str = "ANDROID_APP_CERT_SHA256";
/// The Android application ID.
pub const ANDROID_PACKAGE: &str = "com.sdunster.tally";
pub const APPLE_PATH: &str = "/.well-known/apple-app-site-association";
pub const ANDROID_PATH: &str = "/.well-known/assetlinks.json";
/// The paths the app opens. Android's are in the app itself (`app/app.json`).
const APP_PATHS: [&str; 2] = ["/join*", "/readiness/*"];

/// The non-blank, trimmed items of a comma-separated list.
fn split_list(value: &str) -> Vec<String> {
    value
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .collect()
}

/// The body of `apple-app-site-association` for `app_ids` (a [`APPLE_APP_IDS_VAR`] value),
/// or `None` when there are none.
pub fn apple_app_site_association(app_ids: &str) -> Option<String> {
    let ids = split_list(app_ids);
    if ids.is_empty() {
        return None;
    }
    let components = APP_PATHS.map(|path| json!({ "/": path }));
    Some(
        json!({
            "applinks": {
                "details": [{
                    "appIDs": ids,
                    "components": components,
                }],
            },
        })
        .to_string(),
    )
}

/// The body of `assetlinks.json` for `fingerprints` (a [`ANDROID_APP_CERT_VAR`] value), or
/// `None` when there are none.
pub fn asset_links(fingerprints: &str) -> Option<String> {
    let fingerprints = split_list(fingerprints);
    if fingerprints.is_empty() {
        return None;
    }
    Some(
        json!([{
            "relation": ["delegate_permission/common.handle_all_urls"],
            "target": {
                "namespace": "android_app",
                "package_name": ANDROID_PACKAGE,
                "sha256_cert_fingerprints": fingerprints,
            },
        }])
        .to_string(),
    )
}

fn reply(body: Option<String>) -> HttpReply {
    match body {
        Some(body) => HttpReply {
            status: 200,
            headers: vec![("Content-Type".to_string(), "application/json".to_string())],
            body,
        },
        None => HttpReply {
            status: 404,
            headers: vec![],
            body: String::new(),
        },
    }
}

/// The answer to `GET /.well-known/apple-app-site-association`.
pub fn apple_reply() -> HttpReply {
    reply(apple_app_site_association(
        &std::env::var(APPLE_APP_IDS_VAR).unwrap_or_default(),
    ))
}

/// The answer to `GET /.well-known/assetlinks.json`.
pub fn android_reply() -> HttpReply {
    reply(asset_links(
        &std::env::var(ANDROID_APP_CERT_VAR).unwrap_or_default(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn apple_file_lists_every_app_id() {
        let body =
            apple_app_site_association(" ABCDE.com.sdunster.tally, FGHIJ.com.sdunster.tally,,")
                .unwrap();
        let value: serde_json::Value = serde_json::from_str(&body).unwrap();
        assert_eq!(
            value,
            json!({"applinks": {"details": [{
                "appIDs": ["ABCDE.com.sdunster.tally", "FGHIJ.com.sdunster.tally"],
                "components": [{"/": "/join*"}, {"/": "/readiness/*"}],
            }]}})
        );
    }

    #[test]
    fn android_file_lists_every_fingerprint() {
        let body = asset_links("AA:BB, CC:DD").unwrap();
        let value: serde_json::Value = serde_json::from_str(&body).unwrap();
        assert_eq!(
            value[0]["target"],
            json!({
                "namespace": "android_app",
                "package_name": "com.sdunster.tally",
                "sha256_cert_fingerprints": ["AA:BB", "CC:DD"],
            })
        );
        assert_eq!(
            value[0]["relation"],
            json!(["delegate_permission/common.handle_all_urls"])
        );
    }

    #[test]
    fn unset_or_blank_gives_nothing() {
        assert_eq!(apple_app_site_association(""), None);
        assert_eq!(apple_app_site_association(" , "), None);
        assert_eq!(asset_links(""), None);
    }

    #[test]
    fn replies_are_json_or_not_found() {
        let ok = reply(asset_links("AA"));
        assert_eq!(ok.status, 200);
        assert_eq!(
            ok.headers,
            vec![("Content-Type".to_string(), "application/json".to_string())]
        );
        assert_eq!(reply(None).status, 404);
    }
}
