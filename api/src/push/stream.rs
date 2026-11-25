//! Reading the `notification` table's DynamoDB Stream event, as Lambda delivers it:
//! `{"Records": [{"eventName": "INSERT", "dynamodb": {"SequenceNumber": …, "NewImage": …}}]}`
//! with each image in DynamoDB's JSON form (`{"title": {"S": "…"}, "created_at": {"N": "…"}}`).
//!
//! Only the attribute types a `notification` row uses (S and N) are read; anything else is
//! left out, which [`crate::dynamodb::notification_from_image`] then treats as absent.

use std::collections::HashMap;

use aws_sdk_dynamodb::types::AttributeValue;
use serde_json::Value;
use tracing::warn;

use crate::db::NotificationRecord;

/// One new `notification` row from the stream.
#[derive(Clone, Debug, PartialEq)]
pub struct Insert {
    /// Names the record in a partial batch failure (`batchItemFailures[].itemIdentifier`).
    pub sequence_number: String,
    pub record: NotificationRecord,
}

/// The new rows in `event`. Anything that isn't an INSERT (the mapping's filter should
/// already have dropped those) is skipped, as is a row that can't be read, which is logged:
/// a retry wouldn't read it either.
pub fn inserts(event: &Value) -> Vec<Insert> {
    let Some(records) = event.get("Records").and_then(Value::as_array) else {
        warn!("push: stream event has no Records");
        return Vec::new();
    };
    records
        .iter()
        .filter(|r| r.get("eventName").and_then(Value::as_str) == Some("INSERT"))
        .filter_map(|r| {
            let change = r.get("dynamodb")?;
            let sequence_number = change.get("SequenceNumber")?.as_str()?.to_string();
            let image = change.get("NewImage").and_then(image)?;
            match crate::dynamodb::notification_from_image(image) {
                Ok(record) => Some(Insert {
                    sequence_number,
                    record,
                }),
                Err(e) => {
                    warn!(
                        sequence_number,
                        "push: unreadable notification in stream: {e}"
                    );
                    None
                }
            }
        })
        .collect()
}

fn image(v: &Value) -> Option<HashMap<String, AttributeValue>> {
    let attrs = v.as_object()?;
    Some(
        attrs
            .iter()
            .filter_map(|(name, typed)| {
                let typed = typed.as_object()?;
                let s = typed.get("S").and_then(Value::as_str);
                let n = typed.get("N").and_then(Value::as_str);
                let value = match (s, n) {
                    (Some(s), _) => AttributeValue::S(s.to_string()),
                    (None, Some(n)) => AttributeValue::N(n.to_string()),
                    (None, None) => return None,
                };
                Some((name.clone(), value))
            })
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn new_image() -> Value {
        json!({
            "person_id": { "S": "p1" },
            "sk": { "S": "0001700000000000#abc" },
            "notification_id": { "S": "abc" },
            "source": { "S": "tasks" },
            "kind": { "S": "task.assigned" },
            "location_id": { "S": "loc1" },
            "title": { "S": "Task assigned to you" },
            "body": { "S": "Check the generator" },
            "target_type": { "S": "task" },
            "target_id": { "S": "t1" },
            "created_at": { "N": "1700000000" },
            "expires_at": { "N": "1707776000" },
            "unread_person_id": { "S": "p1" },
        })
    }

    #[test]
    fn reads_inserts_and_skips_the_rest() {
        let event = json!({
            "Records": [
                {
                    "eventID": "1",
                    "eventName": "INSERT",
                    "dynamodb": { "SequenceNumber": "100", "NewImage": new_image() },
                },
                {
                    "eventID": "2",
                    "eventName": "MODIFY",
                    "dynamodb": { "SequenceNumber": "101", "NewImage": new_image() },
                },
                {
                    "eventID": "3",
                    "eventName": "INSERT",
                    "dynamodb": { "SequenceNumber": "102", "NewImage": { "person_id": { "S": "p1" } } },
                },
            ]
        });
        let got = inserts(&event);
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].sequence_number, "100");
        let r = &got[0].record;
        assert_eq!(r.person_id, "p1");
        assert_eq!(r.sk, "0001700000000000#abc");
        assert_eq!(r.kind, "task.assigned");
        assert_eq!(r.location_id.as_deref(), Some("loc1"));
        assert_eq!(r.target_id.as_deref(), Some("t1"));
        assert_eq!(r.created_at, 1_700_000_000);
        assert_eq!(r.read_at, None);
    }

    #[test]
    fn an_event_without_records_is_empty() {
        assert!(inserts(&json!({})).is_empty());
    }
}
