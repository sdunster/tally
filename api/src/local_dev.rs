//! Guards shared by the local-development binaries (`local-tables`), and `poem-local`'s `/dev` routes.
//!
//! These binaries create tables and write rows unconditionally, which is only ever
//! safe against a DynamoDB running on this machine. The check lives here rather
//! than in each binary so the two cannot drift apart.

use anyhow::{Result, anyhow, bail};
use poem::endpoint::BoxEndpoint;
use poem::http::StatusCode;
use poem::web::{Data, Json, Query};
use poem::{EndpointExt, Request, Route, get, handler, post};
use std::sync::atomic::{AtomicU64, Ordering};

/// The configured DynamoDB endpoint, but only if it is unmistakably a local one.
///
/// This is the whole safety story for the local-dev binaries: with no endpoint
/// override the AWS SDK talks to real DynamoDB using whatever credentials are
/// lying around, and a stray `DB_PREFIX` would then create or overwrite rows in a
/// real account.
pub fn require_local_dynamodb_endpoint() -> Result<String> {
    let endpoint = std::env::var("AWS_ENDPOINT_URL_DYNAMODB")
        .or_else(|_| std::env::var("AWS_ENDPOINT_URL"))
        .map_err(|_| {
            anyhow!(
                "AWS_ENDPOINT_URL_DYNAMODB is not set — refusing to run in case this would \
                 write to a real AWS account. Use the `make local-*` targets, which point it \
                 at the DynamoDB Local started by local/dynamodb.sh."
            )
        })?;
    local_endpoint(endpoint)
}

/// `endpoint`, if its host is this machine. Split from the env read so it tests without mutating env.
fn local_endpoint(endpoint: String) -> Result<String> {
    let url = url::Url::parse(&endpoint)
        .map_err(|e| anyhow!("AWS_ENDPOINT_URL_DYNAMODB is not a URL: {e}"))?;
    match url.host_str() {
        Some(host) if is_local_url_host(host) => Ok(endpoint),
        other => bail!(
            "DynamoDB endpoint {:?} is not local (host {:?}) — refusing to run.",
            endpoint,
            other.unwrap_or("<none>")
        ),
    }
}

/// Extra GraphQL response delay set from the dev bar. Only `/dev/lag` writes it, so it stays 0 without `/dev`.
static EXTRA_LAG_MS: AtomicU64 = AtomicU64::new(0);

pub fn extra_lag_ms() -> u64 {
    EXTRA_LAG_MS.load(Ordering::Relaxed)
}

/// A URL host naming this machine.
fn is_local_url_host(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1" | "::1" | "[::1]")
}

/// A fixture time relative to when seeding runs, so seeded activity never goes stale: `now`, `today` (midnight) or
/// `monday` (this week's, midnight), Sydney time, then any `+`/`-` `<n><s|m|h|d|w>` steps, eg `monday-3w+1d+19h`.
/// `d` and `w` move by calendar days, keeping the Sydney wall time across a DST change; `h m s` are elapsed time.
pub fn resolve_relative_time(expr: &str, now: chrono::DateTime<chrono::Utc>) -> Result<i64> {
    use chrono::{Datelike, Duration, TimeZone, Utc};
    use chrono_tz::Australia::Sydney;

    // A Sydney wall time made absolute: the earlier of a repeated (autumn) hour, an hour on for a skipped one.
    let localize = |t: chrono::NaiveDateTime| {
        Sydney
            .from_local_datetime(&t)
            .earliest()
            .or_else(|| {
                Sydney
                    .from_local_datetime(&(t + Duration::hours(1)))
                    .earliest()
            })
            .expect("an hour past a DST gap exists")
            .with_timezone(&Utc)
    };
    let midnight = |d: chrono::NaiveDate| localize(d.and_hms_opt(0, 0, 0).expect("midnight"));
    let wall = |t: chrono::DateTime<Utc>| t.with_timezone(&Sydney).naive_local();
    let local = now.with_timezone(&Sydney).date_naive();
    let anchor_end = expr.find(['+', '-']).unwrap_or(expr.len());
    let mut t = match &expr[..anchor_end] {
        "now" => now,
        "today" => midnight(local),
        "monday" => midnight(local - Duration::days(local.weekday().num_days_from_monday().into())),
        other => bail!("unknown time anchor {other:?} in {expr:?}"),
    };
    let mut rest = &expr[anchor_end..];
    while let Some(sign) = rest.chars().next() {
        let step = &rest[1..];
        let digits = step
            .find(|c: char| !c.is_ascii_digit())
            .unwrap_or(step.len());
        let n: i64 = step[..digits]
            .parse()
            .map_err(|_| anyhow!("{expr:?}: expected a number after {sign}"))?;
        let n = if sign == '-' { -n } else { n };
        t = match step[digits..].chars().next() {
            // Calendar days, so a 7pm training night before the change is still 7pm, not 6.
            Some('d') => localize(wall(t) + Duration::days(n)),
            Some('w') => localize(wall(t) + Duration::weeks(n)),
            Some('h') => t + Duration::hours(n),
            Some('m') => t + Duration::minutes(n),
            Some('s') => t + Duration::seconds(n),
            _ => bail!("{expr:?}: each step needs a unit, one of s m h d w"),
        };
        rest = &step[digits + 1..];
    }
    Ok(t.timestamp())
}

/// A DynamoDB client for the given endpoint-and-region environment.
pub async fn dynamodb_client() -> aws_sdk_dynamodb::Client {
    let config = crate::aws_config_loader()
        .region(aws_config::Region::new(
            std::env::var("AWS_REGION").unwrap_or_else(|_| "ap-southeast-2".to_string()),
        ))
        .load()
        .await;
    aws_sdk_dynamodb::Client::new(&config)
}

/// `/dev/*` shortcuts for the web dev bar (web/src/dev/DevBar.tsx), mounted by `poem-local` only.
///
/// The shortcuts are off unless the server is on `seslogin_local` at a local endpoint; every request must come from this machine.
/// Data writes run the `local-seed`, `cli` and `badge-nightly` binaries, so each shortcut is the command it replaces.
///
/// `/dev/storage/upload` is mounted regardless, and is not limited to this machine: the upload form that
/// [`crate::mockstorage`] hands out names it, and a phone on the LAN running Tally has to reach it. What
/// protects it is the form's signed policy, not the caller's address (see [`storage_upload`]).
pub fn dev_routes(
    db_prefix: &str,
    mail: crate::mockmail::Handler,
    storage: crate::mockstorage::Handler,
) -> BoxEndpoint<'static> {
    let mut route = Route::new()
        .at(
            "/storage/upload",
            post(storage_upload).data(storage.clone()),
        )
        .at("/storage/object", get(storage_download).data(storage));
    if dev_routes_allowed(db_prefix, require_local_dynamodb_endpoint()) {
        tracing::warn!("dev routes on at /dev, localhost callers only");
        route = route.nest("/", routes(mail));
    } else {
        tracing::info!("dev routes off: they need DB_PREFIX=seslogin_local on a local DynamoDB");
    }
    route.boxed()
}

#[derive(serde::Deserialize)]
struct DownloadQuery {
    t: String,
}

/// The mock storage download endpoint: what an S3 presigned GET is for the real thing.
/// 400 for a bad or expired link or a missing object, never 403 or 404 (see below).
/// Like S3 it serves part of a file when asked, which iOS needs to play a video.
#[handler]
async fn storage_download(
    request: &poem::Request,
    storage: Data<&crate::mockstorage::Handler>,
    Query(query): Query<DownloadQuery>,
) -> poem::Response {
    match storage
        .serve_download(&query.t, crate::clock::now_sec())
        .await
    {
        Ok(served) => {
            let response = poem::Response::builder()
                .content_type(served.content_type)
                .header("Content-Disposition", served.disposition)
                .header("Cache-Control", "private, no-store")
                .header("Accept-Ranges", "bytes");
            let size = served.bytes.len();
            match request
                .header("Range")
                .and_then(|range| byte_range(range, size))
            {
                Some((first, last)) => response
                    .status(StatusCode::PARTIAL_CONTENT)
                    .header("Content-Range", format!("bytes {first}-{last}/{size}"))
                    .body(served.bytes[first..=last].to_vec()),
                None => response.status(StatusCode::OK).body(served.bytes),
            }
        }
        Err(message) => poem::Response::builder()
            .status(StatusCode::BAD_REQUEST)
            .content_type("text/plain; charset=utf-8")
            .body(message),
    }
}

/// The first and last byte a `Range` header asks for of a file of `size` bytes. `None`, for
/// the whole file, if it asks for anything but one range that is there.
fn byte_range(range: &str, size: usize) -> Option<(usize, usize)> {
    let (first, last) = range.strip_prefix("bytes=")?.split_once('-')?;
    let end = size.checked_sub(1)?;
    let (first, last) = match (first, last) {
        ("", suffix) => (size.saturating_sub(suffix.parse().ok()?), end),
        (first, "") => (first.parse().ok()?, end),
        (first, last) => (first.parse().ok()?, last.parse::<usize>().ok()?.min(end)),
    };
    (first <= last).then_some((first, last))
}

/// The mock storage upload endpoint: what an S3 presigned POST is for the real thing.
///
/// Takes the form [`crate::mockstorage::Handler::presign_post`] described, as multipart, with the file part
/// last. Answers 204 when the key, content type and exact size match the policy it was signed with and it
/// has not expired, else 400 with a short message. Never 403 or 404, which CloudFront would rewrite to the web
/// app's `index.html` in any deployed setup (`/dev` never reaches one, but the convention is kept).
#[handler]
async fn storage_upload(
    storage: Data<&crate::mockstorage::Handler>,
    multipart: Option<poem::web::Multipart>,
) -> poem::Response {
    let bad = |message: String| {
        poem::Response::builder()
            .status(StatusCode::BAD_REQUEST)
            .content_type("text/plain; charset=utf-8")
            .body(message)
    };
    let Some(mut multipart) = multipart else {
        return bad("expected a multipart/form-data body".to_string());
    };
    let mut fields = std::collections::HashMap::new();
    let mut file = None;
    loop {
        let field = match multipart.next_field().await {
            Ok(Some(field)) => field,
            Ok(None) => break,
            Err(e) => return bad(format!("bad form: {e}")),
        };
        let name = field.name().unwrap_or_default().to_string();
        if name == "file" {
            match field.bytes().await {
                Ok(bytes) => file = Some(bytes),
                Err(e) => return bad(format!("bad file part: {e}")),
            }
            // Like S3, ignore anything after the file.
            break;
        }
        match field.text().await {
            Ok(text) => {
                fields.insert(name, text);
            }
            Err(e) => return bad(format!("bad form field {name}: {e}")),
        }
    }
    let Some(file) = file else {
        return bad("missing file part".to_string());
    };
    match storage
        .accept_upload(&fields, file, crate::clock::now_sec())
        .await
    {
        Ok(()) => poem::Response::builder()
            .status(StatusCode::NO_CONTENT)
            .finish(),
        Err(message) => bad(message),
    }
}

/// Every `/dev` route, behind [`local_only`].
fn routes(mail: crate::mockmail::Handler) -> BoxEndpoint<'static> {
    Route::new()
        .at("/lag", post(set_lag))
        .at("/status", get(status))
        .before(local_only)
        .data(mail)
        .boxed()
}

/// Refuse other machines (the API listens on every interface) and other sites' pages, which could post here cross-site.
async fn local_only(req: Request) -> poem::Result<Request> {
    if caller_allowed(req.remote_addr().as_socket_addr(), req.header("origin")) {
        Ok(req)
    } else {
        Err(poem::Error::from_status(StatusCode::FORBIDDEN))
    }
}

/// Mount `/dev` only for the local tables on a local DynamoDB endpoint.
fn dev_routes_allowed(db_prefix: &str, endpoint: Result<String>) -> bool {
    db_prefix == "tally_local" && endpoint.is_ok()
}

/// A loopback caller, with no `Origin` (curl) or a local one (the dev server's pages).
fn caller_allowed(remote: Option<&std::net::SocketAddr>, origin: Option<&str>) -> bool {
    remote.is_some_and(|a| a.ip().is_loopback())
        && origin.is_none_or(|o| {
            url::Url::parse(o)
                .ok()
                .and_then(|u| u.host_str().map(is_local_url_host))
                .unwrap_or(false)
        })
}

#[derive(serde::Deserialize)]
struct LagParams {
    ms: u64,
}

/// `--response-lag-ms`, without the restart.
#[handler]
async fn set_lag(Query(p): Query<LagParams>) -> String {
    EXTRA_LAG_MS.store(p.ms, Ordering::Relaxed);
    format!("Every GraphQL response now waits an extra {}ms", p.ms)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct DevStatus {
    lag_ms: u64,
    /// Newest message the mock mailer "sent", eg a login code.
    last_mail: Option<String>,
}

/// Runtime toggles and the newest mail, polled by the dev bar.
#[handler]
async fn status(mail: Data<&crate::mockmail::Handler>) -> Json<DevStatus> {
    Json(DevStatus {
        lag_ms: extra_lag_ms(),
        last_mail: (mail.sent().last())
            .map(|m| format!("To: {}\nSubject: {}\n\n{}", m.to, m.subject, m.body)),
    })
}

#[cfg(test)]
mod tests {
    use super::byte_range;

    #[test]
    fn ranges_stay_inside_the_file() {
        assert_eq!(byte_range("bytes=0-1", 10), Some((0, 1)));
        assert_eq!(byte_range("bytes=4-", 10), Some((4, 9)));
        assert_eq!(byte_range("bytes=4-99", 10), Some((4, 9)));
        assert_eq!(byte_range("bytes=-3", 10), Some((7, 9)));
        for none in ["bytes=10-", "bytes=5-2", "bytes=0-1,4-5", "items=0-1"] {
            assert_eq!(byte_range(none, 10), None, "{none}");
        }
        assert_eq!(byte_range("bytes=0-", 0), None);
    }
}
