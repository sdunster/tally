//! The GraphQL API server, against real AWS (DynamoDB, SES, S3).
//!
//! For an AWS-free local run, see `poem-local.rs` — a separate binary rather than
//! a flag on this one, so this server has no code path that can be talked into
//! mocking anything.

use std::error::Error;

use tally_api::dynamodb;
use tally_api::s3;
use tally_api::server;
use tally_api::seslogin_assertion::SesLoginAssertions;
use tally_api::sesmail;

fn main() -> Result<(), Box<dyn Error>> {
    server::runtime()?.block_on(run())
}

async fn run() -> Result<(), Box<dyn Error>> {
    let startup = server::init()?;
    let db = dynamodb::Handler::new(&startup.db_prefix, !startup.cli.enable_mutations).await;
    let mailer = sesmail::Mailer::new().await;
    let storage = s3::Handler::from_env().await;
    let seslogin_assertions = SesLoginAssertions::from_env().await;
    server::run(startup, db, mailer, storage, seslogin_assertions, None).await
}
