use anyhow::Result;
use std::sync::Arc;

use tally_api::app;
use tally_api::dynamodb;
use tally_api::graphql;
use tally_api::mockmail;
use tally_api::mockstorage;
use tally_api::server_secret::ServerSecret;

#[tokio::main]
async fn main() -> Result<()> {
    let key = ServerSecret::new("schema-export");
    // Building the schema makes no requests, so the handler never reaches the network.
    let db = dynamodb::Handler::new("schema_export", true).await;
    let app = Arc::new(app::new(
        db,
        key,
        0,
        mockmail::Handler::new(),
        mockstorage::Handler::disabled(),
        None,
    ));
    let webauthn = Arc::new(app::build_webauthn()?);
    let schema = graphql::build_schema(app, webauthn);

    print!("{}", schema.sdl());

    Ok(())
}
