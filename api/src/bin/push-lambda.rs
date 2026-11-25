//! The push Lambda: sends each new in-app notification to its recipient's phones. It is
//! triggered by the `notification` table's DynamoDB Stream (INSERTs only, filtered by the
//! event source mapping in infra/lambda.tf) and does the work in [`tally_api::push`].
//!
//! There is one, not one per environment: prod and preprod share the tables, so one per
//! environment would push everything twice.
//!
//! It answers with a partial batch failure: the records with a send worth retrying.
//! Lambda then retries from the first of those.

use std::sync::Arc;

use lambda_runtime::{Error, LambdaEvent, run, service_fn, tracing};
use serde_json::{Value, json};
use tally_api::push::{self, Senders};
use tally_api::{clock, dynamodb};

struct State {
    db: dynamodb::Handler,
    senders: Arc<Senders>,
}

async fn handle(state: &State, event: LambdaEvent<Value>) -> Result<Value, Error> {
    let inserts = push::stream::inserts(&event.payload);
    let records: Vec<_> = inserts.iter().map(|i| i.record.clone()).collect();
    let done = match push::deliver(&state.db, &state.senders, &records, clock::now_sec()).await {
        Ok(done) => done,
        Err(e) => {
            tracing::error!("push: batch failed: {e}");
            vec![false; records.len()]
        }
    };
    let failures: Vec<Value> = inserts
        .iter()
        .zip(done)
        .filter(|(_, done)| !done)
        .map(|(i, _)| json!({ "itemIdentifier": i.sequence_number }))
        .collect();
    Ok(json!({ "batchItemFailures": failures }))
}

#[tokio::main]
async fn main() -> Result<(), Error> {
    tracing::init_default_subscriber();
    let db_prefix = std::env::var("DB_PREFIX").expect("DB_PREFIX must be set");
    let senders = Senders::from_env().expect("push configuration");
    if senders.apns.is_none() {
        tracing::warn!("push: APNS_KEY is unset, so nothing will be sent to iPhones");
    }
    if senders.fcm.is_none() {
        tracing::warn!(
            "push: FCM_SERVICE_ACCOUNT is unset, so nothing will be sent to Android phones"
        );
    }
    let state = Arc::new(State {
        db: dynamodb::Handler::new(&db_prefix, false).await,
        senders: Arc::new(senders),
    });
    run(service_fn(|event| {
        let state = state.clone();
        async move { handle(&state, event).await }
    }))
    .await
}
