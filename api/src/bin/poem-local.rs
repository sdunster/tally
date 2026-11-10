//! The GraphQL API server with the AWS services other than DynamoDB mocked out:
//! queue messages are recorded and logged, email is logged rather than sent,
//! and realtime kiosk events are recorded and logged rather than published to
//! Ably. Started by `make dev-local`; see DEVELOPMENT.md, "Running without AWS".
//!
//! Deliberately a separate binary from `poem.rs`, not a flag or a cargo feature
//! on it. A feature would be switched on by `--all-features`, which `make check`
//! passes to clippy — the real SQS and SES paths would then stop being linted,
//! and any `--all-features` build would quietly produce a mocked server.
//!
//! DynamoDB is *not* mocked: `DB_PREFIX` and `AWS_ENDPOINT_URL_DYNAMODB` still
//! decide which database this talks to, so it can be pointed at DynamoDB Local or
//! at a real table. That combination — a real database that provably cannot send
//! email — is the point.

use std::error::Error;

use tally_api::dynamodb;
use tally_api::local_dev;
use tally_api::mockmail;
use tally_api::mockstorage;
use tally_api::server;

fn main() -> Result<(), Box<dyn Error>> {
    server::runtime()?.block_on(run())
}

async fn run() -> Result<(), Box<dyn Error>> {
    let startup = server::init()?;
    tracing::warn!(
        "poem-local: SES and S3 are mocked. Email is logged instead of sent, and uploaded \
         files go to a local directory."
    );
    let db = dynamodb::Handler::new(&startup.db_prefix, !startup.cli.enable_mutations).await;
    let mail = mockmail::Handler::from_env();
    let storage = mockstorage::Handler::from_env();
    let dev_routes = local_dev::dev_routes(&startup.db_prefix, mail.clone(), storage.clone());
    server::run(
        startup,
        db,
        mail,
        storage,
        Some(dev_routes),
    )
    .await
}
