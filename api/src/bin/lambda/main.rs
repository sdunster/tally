mod errors;
mod handler;

use lambda_http::{Error, run, service_fn, tracing};
use std::env;
use std::sync::Arc;
use tally_api::app;
use tally_api::auth;
use tally_api::db;
use tally_api::dynamodb;
use tally_api::graphql;
use tally_api::mail;
use tally_api::s3;
use tally_api::server_secret::ServerSecret;
use tally_api::seslogin_assertion::SesLoginAssertions;
use tally_api::sesmail;
use tally_api::storage;

#[tokio::main]
async fn main() -> Result<(), Error> {
    tracing::init_default_subscriber();

    // load JWT secret from env
    let secret = env::var("JWT_SECRET").expect("JWT_SECRET must be set");

    let key = ServerSecret::new(&secret);

    let mailer = sesmail::Mailer::new().await;

    let read_only = env::var("READ_ONLY")
        .map(|v| v == "true" || v == "1")
        .unwrap_or(false);

    let db_prefix = env::var("DB_PREFIX").expect("DB_PREFIX must be set for dynamodb backend");
    let db = dynamodb::Handler::new(&db_prefix, read_only).await;
    let storage = s3::Handler::from_env().await;
    let seslogin_assertions = SesLoginAssertions::from_env().await;
    let app = Arc::new(app::new(db, key, 0, mailer, storage, seslogin_assertions));
    let webauthn = Arc::new(app::build_webauthn().expect("WebAuthn build failed"));
    let schema = graphql::build_schema(app.clone(), webauthn);
    let handler = handler::Handler::new(app, schema);
    run(service_fn(|req| handler.handle_request(req))).await
}
