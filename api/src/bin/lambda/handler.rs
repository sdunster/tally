use std::fmt::Display;
use std::sync::Arc;
use std::time::Instant;

use async_graphql::{
    Request as GraphQlRequest, Response as GraphQlResponse, ServerError as GraphQlError,
};
use http::{Method, StatusCode};
use lambda_http::request::RequestContext;
use lambda_http::{Body, Error, Request, RequestExt, Response};
use poem::web::headers;
use tally_api::request_metrics::{self, RequestMetrics};
use tally_api::telemetry::{self, RequestTelemetry};

use crate::app;
use crate::auth::{self, AuthInfo};
use crate::db;
use crate::errors::{ClientError, ServerError};
use crate::graphql;
use crate::mail;
use crate::storage;

type GraphQlSchema<H, M, S> = async_graphql::Schema<
    graphql::QueryRoot<app::MyApp<H, M, S>>,
    graphql::MutationRoot<app::MyApp<H, M, S>>,
    async_graphql::EmptySubscription,
>;

pub struct Handler<
    H: db::Handler + Send + Sync,
    M: mail::Handler + Send + Sync,
    S: storage::Handler + Send + Sync,
> {
    app: Arc<app::MyApp<H, M, S>>,
    schema: GraphQlSchema<H, M, S>,
}

impl<
    H: db::Handler + Send + Sync + 'static,
    M: mail::Handler + Send + Sync + 'static,
    S: storage::Handler + Send + Sync + 'static,
> Handler<H, M, S>
{
    pub fn new(app: Arc<app::MyApp<H, M, S>>, schema: GraphQlSchema<H, M, S>) -> Self {
        Self { app, schema }
    }

    pub async fn handle_request(&self, request: Request) -> Result<Response<Body>, Error> {
        let request_start = Instant::now();
        let headers = request.headers().clone();

        // Client IP, forwarded to Cloudflare as `remoteip` during Turnstile
        // verification. Behind CloudFront the Function URL's source IP is an
        // edge server, so `CloudFront-Viewer-Address` wins when present.
        // CloudFront overwrites that header, but a caller hitting the Function
        // URL directly can still set it — acceptable while the URL is public,
        // since `remoteip` is only a hint to Turnstile. Otherwise the request
        // context's source IP (not spoofable), then the first X-Forwarded-For
        // hop.
        let viewer_ip = graphql::ClientIp::from_cloudfront_viewer_address(
            headers
                .get("cloudfront-viewer-address")
                .and_then(|v| v.to_str().ok()),
        );
        let client_ip = match request.request_context_ref() {
            _ if viewer_ip.0.is_some() => viewer_ip,
            Some(RequestContext::ApiGatewayV2(ctx)) => {
                graphql::ClientIp(ctx.http.source_ip.clone())
            }
            _ => graphql::ClientIp::from_forwarded_for(
                headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()),
            ),
        };

        // OAuth authorization-server routes are handled entirely outside GraphQL —
        // see `oauth_http.rs`. Everything else keeps behaving exactly as before;
        // this dispatch only ever *adds* paths, it never changes how an existing
        // one is handled.
        let host = headers.get("host").and_then(|v| v.to_str().ok());
        match (request.method().clone(), request.uri().path()) {
            (Method::OPTIONS, path) if tally_api::oauth_http::is_cors_preflight_path(path) => {
                return oauth_reply_response(tally_api::oauth_http::cors_preflight());
            }
            (Method::GET, "/.well-known/oauth-authorization-server") => {
                return oauth_reply_response(tally_api::oauth_http::metadata(host));
            }
            (Method::GET, tally_api::universal_links::APPLE_PATH) => {
                return oauth_reply_response(tally_api::universal_links::apple_reply());
            }
            (Method::GET, tally_api::universal_links::ANDROID_PATH) => {
                return oauth_reply_response(tally_api::universal_links::android_reply());
            }
            (
                Method::GET,
                "/.well-known/oauth-protected-resource"
                | "/.well-known/oauth-protected-resource/mcp",
            ) => {
                return oauth_reply_response(tally_api::oauth_http::protected_resource_metadata(
                    host,
                ));
            }
            (Method::POST, "/oauth/register") => {
                let body = body_bytes(request);
                return oauth_reply_response(tally_api::oauth_http::register(&*self.app, &body));
            }
            (Method::GET | Method::DELETE, tally_api::base_url::MCP_RESOURCE_PATH) => {
                return oauth_reply_response(tally_api::mcp::method_not_allowed());
            }
            (Method::POST, tally_api::base_url::MCP_RESOURCE_PATH) => {
                let authorization = headers.get("authorization").and_then(|v| v.to_str().ok());
                let body = body_bytes(request);
                let reply = tally_api::mcp::handle_post(
                    &self.app,
                    &self.schema,
                    host,
                    authorization,
                    client_ip,
                    &body,
                )
                .await;
                return oauth_reply_response(reply);
            }
            (Method::POST, "/oauth/token") => {
                let body = body_bytes(request);
                let reply = tally_api::oauth_http::token(&*self.app, host, &body).await;
                RequestTelemetry {
                    status: reply.status,
                    operation_name: "oauth:token",
                    latency_ms: request_start.elapsed().as_secs_f64() * 1000.0,
                    ..Default::default()
                }
                .emit();
                return oauth_reply_response(reply);
            }
            (Method::POST, "/oauth/revoke") => {
                let body = body_bytes(request);
                let reply = tally_api::oauth_http::revoke(app::HasDb::db(&*self.app), &body).await;
                RequestTelemetry {
                    status: reply.status,
                    operation_name: "oauth:revoke",
                    latency_ms: request_start.elapsed().as_secs_f64() * 1000.0,
                    ..Default::default()
                }
                .emit();
                return oauth_reply_response(reply);
            }
            (Method::GET, tally_api::offline_sync::SYNC_PATH) => {
                let header = |name: &str| headers.get(name).and_then(|v| v.to_str().ok());
                let reply = tally_api::offline_sync::sync(
                    &*self.app,
                    host,
                    header("Authorization"),
                    header("Accept-Encoding"),
                    request.uri().query().unwrap_or(""),
                )
                .await;
                RequestTelemetry {
                    status: reply.status,
                    operation_name: "offline:sync",
                    latency_ms: request_start.elapsed().as_secs_f64() * 1000.0,
                    ..Default::default()
                }
                .emit();
                let mut builder = Response::builder().status(reply.status);
                for (name, value) in &reply.headers {
                    builder = builder.header(name.as_str(), value.as_str());
                }
                return builder
                    .body(Body::Binary(reply.body))
                    .map_err(ServerError::from)
                    .map_err(Error::from);
            }
            _ => {}
        }

        let query = if request.method() == Method::POST {
            self.graphql_request_from_post(request).await
        } else if request.method() == Method::GET {
            return graphiql_for_request(request);
        } else {
            Err(ClientError::MethodNotAllowed)
        };
        let mut query = match query {
            Err(e) => return error_response(StatusCode::BAD_REQUEST, graphql_error(e)),
            Ok(q) => q,
        };

        let auth_opt = match self.try_auth(&headers).await {
            Err(auth::AuthError::Permanent(ref msg)) => {
                emit_auth_failure_telemetry(401, request_start, msg);
                return error_response(
                    StatusCode::UNAUTHORIZED,
                    graphql_error(format!("Authentication error: {}", msg)),
                );
            }
            Err(auth::AuthError::Transient(ref msg)) => {
                tracing::error!("Transient auth error: {}", msg);
                emit_auth_failure_telemetry(503, request_start, msg);
                return error_response(
                    StatusCode::SERVICE_UNAVAILABLE,
                    graphql_error("Service temporarily unavailable"),
                );
            }
            Ok(opt) => opt,
        };
        let (caller_type, caller_id) = auth::caller_info(auth_opt.as_ref());
        // Who this request acts for; see `tally_api::request_context`.
        let request_ctx = tally_api::request_context::RequestContext::for_request(
            auth_opt.as_ref(),
            client_ip.0.as_deref(),
        );
        if let Some(auth) = auth_opt {
            query = query.data(auth);
        }

        query = query
            .data(self.app.clone())
            .data(client_ip)
            .data(graphql::get_dataloader(self.app.clone()));

        let operation_context = telemetry::extract_operation_context(&mut query);
        let metrics = Arc::new(RequestMetrics::default());
        let gql_response = request_metrics::METRICS
            .scope(
                metrics.clone(),
                tally_api::request_context::scope(request_ctx, self.schema.execute(query)),
            )
            .await;
        let gql_error_count = gql_response.errors.len();

        // Serialize first so the emitted telemetry carries the real final HTTP status.
        let result = serde_json::to_string(&gql_response);
        let status: u16 = if result.is_ok() { 200 } else { 500 };

        RequestTelemetry {
            status,
            operation_type: operation_context.operation_type,
            operation_name: operation_context.operation_name(),
            caller_type,
            caller_id: &caller_id,
            latency_ms: request_start.elapsed().as_secs_f64() * 1000.0,
            graphql_error_count: gql_error_count,
            ..Default::default()
        }
        .with_metrics(&metrics)
        .emit();

        match result {
            Ok(response_body) => Response::builder()
                .status(200)
                .body(Body::Text(response_body))
                .map_err(ServerError::from)
                .map_err(Error::from),
            Err(e) => error_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                graphql_error(ServerError::from(e)),
            ),
        }
    }

    /// Parse a POST body into a GraphQL request, also returning the hex SHA-256 of the
    /// raw body bytes so signed-key auth can bind it into the signature.
    async fn graphql_request_from_post(
        &self,
        request: Request,
    ) -> Result<GraphQlRequest, ClientError> {
        match request.into_body() {
            Body::Text(text) => {
                serde_json::from_str::<GraphQlRequest>(&text).map_err(ClientError::from)
            }
            Body::Binary(binary) => {
                serde_json::from_slice::<GraphQlRequest>(&binary).map_err(ClientError::from)
            }
            _ => Err(ClientError::EmptyBody),
        }
    }

    async fn try_auth(
        &self,
        headers: &headers::HeaderMap,
    ) -> Result<Option<AuthInfo>, auth::AuthError> {
        let header = |name: &str| headers.get(name).and_then(|value| value.to_str().ok());
        let auth_header = header("Authorization");
        // Behind CloudFront `Host` isn't forwarded and `API_BASE_URL` decides the
        // expected OAuth resource instead; see `base_url::api_base_url`.
        let host = header("host");
        match auth::verify_authorization_header(&*self.app, auth_header, host).await {
            Some(res) => res.map(Some),
            None => Ok(None),
        }
    }
}

/// Emits request telemetry for an auth failure that short-circuits before GraphQL execution.
/// `status` is 401 (permanent / unauthenticated) or 503 (transient backend error).
/// `auth_error` is the reason auth failed, recorded in the `api_request` log.
fn emit_auth_failure_telemetry(status: u16, request_start: Instant, auth_error: &str) {
    RequestTelemetry {
        status,
        latency_ms: request_start.elapsed().as_secs_f64() * 1000.0,
        auth_error,
        ..Default::default()
    }
    .emit();
}

fn graphql_error(message: impl Display) -> String {
    let message = message.to_string();
    let response = GraphQlResponse::from_errors(vec![GraphQlError::new(message, None)]);
    serde_json::to_string(&response).expect("Valid response should never fail to serialize")
}

fn error_response(status: StatusCode, body: String) -> Result<Response<Body>, Error> {
    Ok(Response::builder().status(status).body(Body::Text(body))?)
}

/// Extract raw body bytes from a Lambda request, for the two OAuth routes that
/// take their own body format (JSON, form-urlencoded) rather than GraphQL's.
/// An empty/missing body becomes an empty slice — the callers below all treat
/// that as "no parameters", which is the right failure mode for a malformed or
/// absent body.
fn body_bytes(request: Request) -> Vec<u8> {
    match request.into_body() {
        Body::Text(text) => text.into_bytes(),
        Body::Binary(binary) => binary,
        _ => Vec::new(),
    }
}

/// Turn a framework-agnostic [`tally_api::oauth_http::HttpReply`] into a Lambda response.
fn oauth_reply_response(reply: tally_api::oauth_http::HttpReply) -> Result<Response<Body>, Error> {
    let mut builder = Response::builder().status(reply.status);
    for (name, value) in &reply.headers {
        builder = builder.header(name.as_str(), value.as_str());
    }
    builder
        .body(Body::Text(reply.body))
        .map_err(ServerError::from)
        .map_err(Error::from)
}

fn graphiql_for_request(_request: Request) -> Result<Response<Body>, Error> {
    // GraphiQL resolves its endpoint against the page's origin, not its path, so
    // name the path explicitly: behind CloudFront the API lives at `/graphql`,
    // and `/` is the web app. The raw Function URL ignores the path either way.
    let html = async_graphql::http::GraphiQLSource::build()
        .endpoint("/graphql")
        .finish();
    Response::builder()
        .status(200)
        .header("Content-Type", "text/html")
        .body(Body::Text(html))
        .map_err(Error::from)
}
