//! The change history ([`db::AuditStore`]) on DynamoDB, and the helpers every audited
//! write goes through.
//!
//! An audited write reads the row (strongly consistent), checks the caller's preconditions
//! against it in Rust, works out the row after the change, and writes the change and its
//! [`db::AuditEvent`] in one transaction conditional on the version it read. Every audited
//! write bumps `v`, so "the version is unchanged" means "the row is unchanged": the
//! preconditions still hold and the diff is exact. When another write gets in first, the
//! helper reads again and retries; when the preconditions no longer hold it fails as the
//! old conditional writes did, with [`db::Error::NotFound`].
//!
//! The event is part of the transaction, so a change is never made without its event, nor
//! recorded without being made. If the `audit_event` table is missing, audited writes fail.
//!
//! Which fields an event lists comes from the row itself: every attribute that differs,
//! less bookkeeping ([`COMMON_SKIP`]) and what the record type's [`Audited`] skips. A new
//! field is recorded without anyone remembering to add it.

use super::*;
use crate::request_context::{Actor, current_actor};
use aws_sdk_dynamodb::types::{Delete, Put, Update};

/// Names a change's action from the row before and after; `None` leaves the default.
pub(super) type NameAction = fn(Option<&Item>, Option<&Item>) -> Option<&'static str>;

/// How one table's rows are recorded in the history.
pub(super) struct Audited {
    /// The record type's name in events, e.g. `task`.
    pub entity_type: &'static str,
    /// The table, without the prefix.
    pub table: &'static str,
    /// The attributes that name the record, tried in order; the first non-empty one is
    /// the event's label.
    pub label: &'static [&'static str],
    /// Attributes left out of events on top of [`COMMON_SKIP`]: derived or bookkeeping
    /// values, such as an index key copied from another attribute.
    pub skip: &'static [&'static str],
    /// Attributes listed as changed with their values hidden.
    pub redact: &'static [&'static str],
    /// A more specific action than `created`/`updated`/`deleted`/`restored`, e.g. a task's
    /// `completed`, worked out from the row before and after.
    pub action: Option<NameAction>,
}

/// Bookkeeping every table has, never listed as a change. `deleted` is the action.
pub(super) const COMMON_SKIP: &[&str] = &[
    "id",
    "v",
    "location_id",
    "created_at",
    "created_us",
    "updated_at",
    "created_by",
    "updated_by",
    "deleted",
];

const REDACTED: &str = "[redacted]";

/// How many times an audited write re-reads and retries when another write got in
/// between its read and its write.
const MAX_ATTEMPTS: usize = 5;

/// A write planned from the row as read: the update, and what else goes in the
/// transaction.
pub(super) struct Planned {
    pub update: UpdateExpr,
    /// Why, for the event (e.g. the comment on an equipment status change).
    pub comment: Option<String>,
    /// The member the caller says is acting (the write's `by`), used when no member is
    /// acting in the request context: an operator command, the demo seeder.
    pub by: Option<String>,
    /// The event's action, when the write knows it better than the row can show (a check
    /// may leave every field as it was). A write with a named action is always made and
    /// recorded, even if it changes nothing else.
    pub action: Option<&'static str>,
    /// Other items the transaction must write or check, e.g. a reference row.
    pub extra: Vec<TransactWriteItem>,
}

impl Planned {
    pub fn new(update: UpdateExpr) -> Self {
        Self {
            update,
            comment: None,
            by: None,
            action: None,
            extra: Vec::new(),
        }
    }
}

/// A row's primary key: `id` for most tables, or a partition and sort key (a membership,
/// keyed by location and person). The event's `entity_id` is the key's last value, as
/// the location is on the event already.
#[derive(Clone, Debug)]
pub(super) struct RowKey(Vec<(&'static str, String)>);

impl RowKey {
    pub fn id(id: &str) -> Self {
        Self(vec![("id", id.to_string())])
    }

    pub fn pair(pk: &'static str, pk_value: &str, sk: &'static str, sk_value: &str) -> Self {
        Self(vec![(pk, pk_value.to_string()), (sk, sk_value.to_string())])
    }

    fn entity_id(&self) -> &str {
        self.0.last().map(|(_, v)| v.as_str()).unwrap_or_default()
    }

    /// The partition key's attribute, which exists exactly when the row does.
    fn exists_attr(&self) -> &'static str {
        self.0.first().map(|(k, _)| *k).unwrap_or("id")
    }

    fn attributes(&self) -> HashMap<String, AttributeValue> {
        self.0
            .iter()
            .map(|(k, v)| (k.to_string(), AttributeValue::S(v.clone())))
            .collect()
    }

    /// For error messages: the values, joined with `/`.
    fn describe(&self) -> String {
        self.0
            .iter()
            .map(|(_, v)| v.as_str())
            .collect::<Vec<_>>()
            .join("/")
    }
}

/// How a transaction failed.
pub(super) enum TxError {
    /// These items' conditions failed (by position in the transaction).
    ConditionFailed(Vec<usize>),
    Other(db::Error),
}

impl TxError {
    pub fn into_db(self, condition_failed: impl FnOnce(Vec<usize>) -> db::Error) -> db::Error {
        match self {
            TxError::ConditionFailed(at) => condition_failed(at),
            TxError::Other(e) => e,
        }
    }
}

/// A new row of the simple named kind (a task list, note folder, map layer, calendar):
/// `id`, `location_id`, `name`, timestamps, and `created_by` when known.
pub(super) fn named_item(
    id: &str,
    location_id: &str,
    name: &str,
    created_by: Option<&str>,
) -> HashMap<String, AttributeValue> {
    let now = crate::clock::now_sec();
    let mut item = HashMap::from([
        ("id".to_string(), AttributeValue::S(id.to_string())),
        (
            "location_id".to_string(),
            AttributeValue::S(location_id.to_string()),
        ),
        ("name".to_string(), AttributeValue::S(name.to_string())),
        ("created_at".to_string(), AttributeValue::N(now.to_string())),
        ("updated_at".to_string(), AttributeValue::N(now.to_string())),
    ]);
    if let Some(by) = created_by {
        item.insert("created_by".to_string(), AttributeValue::S(by.to_string()));
    }
    item
}

/// The update that renames a simple named row, or (with no name) soft-deletes it.
pub(super) fn rename_or_delete(name: Option<&str>) -> UpdateExpr {
    let now = crate::clock::now_sec();
    let mut update = UpdateExpr::default();
    update.set("updated_at", AttributeValue::N(now.to_string()));
    match name {
        Some(name) => update.set("name", AttributeValue::S(name.to_string())),
        None => update.set("deleted", AttributeValue::N(now.to_string())),
    }
    update
}

/// A row's version, as it hydrates: 1 when it has none yet.
pub(super) fn version(item: &Item) -> u64 {
    version_of(&item.0)
}

/// Fail with [`db::Error::NotFound`] unless `ok`: a precondition of an audited write.
pub(super) fn require(ok: bool, missing: &impl Fn() -> String) -> db::Result<()> {
    if ok {
        Ok(())
    } else {
        Err(db::Error::NotFound(missing()))
    }
}

/// A row that hasn't been soft-deleted.
pub(super) fn is_live(item: &Item) -> bool {
    !item.has_field("deleted")
}

/// Map a failed [`Handler::audited_put`]: the row already existing is a conflict.
pub(super) fn put_err(e: TxError, what: impl FnOnce() -> String) -> db::Error {
    e.into_db(|_| db::Error::Conflict(format!("{} already exists", what())))
}

fn version_of(item: &HashMap<String, AttributeValue>) -> u64 {
    item.get("v")
        .and_then(|v| v.as_n().ok())
        .and_then(|n| n.parse().ok())
        .unwrap_or(1)
}

impl UpdateExpr {
    /// The row after this update is applied to `before`. Only `SET` and `REMOVE` are
    /// supported, which is all an audited write uses.
    pub(super) fn apply(
        &self,
        before: &HashMap<String, AttributeValue>,
    ) -> HashMap<String, AttributeValue> {
        let mut after = before.clone();
        for (attr, value) in &self.assigned {
            after.insert(attr.clone(), value.clone());
        }
        for attr in &self.removed {
            after.remove(attr);
        }
        after
    }
}

impl Handler {
    fn audit_put_item(&self, event: &db::AuditEvent) -> db::Result<TransactWriteItem> {
        Put::builder()
            .table_name(self.table_name("audit_event"))
            .set_item(Some(event_item(event)))
            .condition_expression("attribute_not_exists(id)")
            .build()
            .map(|p| TransactWriteItem::builder().put(p).build())
            .map_err(|e| Error::Infrastructure(e.to_string()))
    }

    /// `TransactWriteItems`, recording the capacity under `op`.
    pub(super) async fn transact(
        &self,
        op: &str,
        items: Vec<TransactWriteItem>,
    ) -> Result<(), TxError> {
        let resp = self
            .client
            .transact_write_items()
            .set_transact_items(Some(items))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await;
        match resp {
            Ok(resp) => {
                for capacity in resp.consumed_capacity() {
                    record_capacity(op, Some(capacity), CapKind::Write);
                }
                Ok(())
            }
            Err(e) => {
                if let SdkError::ServiceError(ref se) = e
                    && let aws_sdk_dynamodb::operation::transact_write_items::TransactWriteItemsError::TransactionCanceledException(tce) = se.err()
                {
                    let failed: Vec<usize> = tce
                        .cancellation_reasons()
                        .iter()
                        .enumerate()
                        .filter(|(_, r)| r.code() == Some("ConditionalCheckFailed"))
                        .map(|(i, _)| i)
                        .collect();
                    if !failed.is_empty() {
                        return Err(TxError::ConditionFailed(failed));
                    }
                }
                Err(TxError::Other(Error::Infrastructure(sdk_err_msg(e))))
            }
        }
    }

    /// A strongly consistent read of one row.
    pub(super) async fn get_item_consistent(
        &self,
        table: &str,
        id: &str,
    ) -> db::Result<Option<HashMap<String, AttributeValue>>> {
        self.get_item_at(table, &RowKey::id(id)).await
    }

    /// A strongly consistent read of one row, by its whole key.
    pub(super) async fn get_item_at(
        &self,
        table: &str,
        key: &RowKey,
    ) -> db::Result<Option<HashMap<String, AttributeValue>>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name(table))
            .set_key(Some(key.attributes()))
            .consistent_read(true)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            &format!("get {table}"),
            resp.consumed_capacity(),
            CapKind::Read,
        );
        Ok(resp.item)
    }

    /// Create a row with its `created` event, plus `extra` items, in one transaction.
    /// The row must not exist. A failed condition is reported as
    /// [`TxError::ConditionFailed`]: position 0 is the row itself, `extra` follows.
    pub(super) async fn audited_put(
        &self,
        spec: &Audited,
        op: &str,
        item: HashMap<String, AttributeValue>,
        comment: Option<&str>,
        by: Option<&str>,
        extra: Vec<TransactWriteItem>,
    ) -> Result<db::AuditEvent, TxError> {
        let id = item
            .get("id")
            .and_then(|v| v.as_s().ok())
            .cloned()
            .unwrap_or_default();
        self.audited_put_at(spec, op, &RowKey::id(&id), item, comment, by, extra)
            .await
    }

    /// [`Handler::audited_put`] for a table keyed by `key` rather than `id`. `item` holds
    /// the key's attributes.
    // Each argument is a distinct part of the write, as in `audited_put`.
    #[allow(clippy::too_many_arguments)]
    pub(super) async fn audited_put_at(
        &self,
        spec: &Audited,
        op: &str,
        key: &RowKey,
        mut item: HashMap<String, AttributeValue>,
        comment: Option<&str>,
        by: Option<&str>,
        extra: Vec<TransactWriteItem>,
    ) -> Result<db::AuditEvent, TxError> {
        if self.read_only {
            return Err(TxError::Other(db::Error::MutationDisabled));
        }
        item.entry("v".to_string())
            .or_insert_with(|| AttributeValue::N("1".to_string()));
        let event = build_event_at(
            spec,
            key,
            None,
            Some(&item),
            comment.map(str::to_string),
            by,
            crate::clock::now_us(),
            new_id(),
        );
        let put = Put::builder()
            .table_name(self.table_name(spec.table))
            .set_item(Some(item))
            .condition_expression("attribute_not_exists(#key)")
            .expression_attribute_names("#key", key.exists_attr())
            .build()
            .map(|p| TransactWriteItem::builder().put(p).build())
            .map_err(|e| TxError::Other(Error::Infrastructure(e.to_string())))?;
        let mut items = vec![put];
        items.extend(extra);
        items.push(self.audit_put_item(&event).map_err(TxError::Other)?);
        self.transact(op, items).await?;
        Ok(event)
    }

    /// Change a row: read it, let `plan` check it and say what to change (or fail, usually
    /// with [`db::Error::NotFound`]), then write the change and its event in one
    /// transaction conditional on the version read. Retries when the row changed in
    /// between. A change that alters nothing recorded is not written at all, and returns
    /// the row as it was with no event. Returns the row after the change, and its event.
    pub(super) async fn audited_update(
        &self,
        spec: &Audited,
        op: &str,
        id: &str,
        missing: impl Fn() -> String,
        plan: impl Fn(&Item) -> db::Result<Planned>,
    ) -> db::Result<(Item, Option<db::AuditEvent>)> {
        self.audited_update_at(spec, op, &RowKey::id(id), missing, plan)
            .await
    }

    /// [`Handler::audited_update`] for a table keyed by `key` rather than `id`.
    pub(super) async fn audited_update_at(
        &self,
        spec: &Audited,
        op: &str,
        key: &RowKey,
        missing: impl Fn() -> String,
        plan: impl Fn(&Item) -> db::Result<Planned>,
    ) -> db::Result<(Item, Option<db::AuditEvent>)> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        for _ in 0..MAX_ATTEMPTS {
            let Some(before) = self.get_item_at(spec.table, key).await? else {
                return Err(db::Error::NotFound(missing()));
            };
            let before = Item(before);
            let Planned {
                mut update,
                comment,
                by,
                action,
                extra,
            } = plan(&before)?;
            let read_version = before.0.get("v").map(|_| version_of(&before.0));
            update.set(
                "v",
                AttributeValue::N((read_version.unwrap_or(1) + 1).to_string()),
            );
            let after = update.apply(&before.0);
            let mut event = build_event_at(
                spec,
                key,
                Some(&before.0),
                Some(&after),
                comment,
                by.as_deref(),
                crate::clock::now_us(),
                new_id(),
            );
            match action {
                Some(action) => event.action = action.to_string(),
                None if unchanged(&before.0, &after) => return Ok((before, None)),
                None => {}
            }

            let write = self.versioned_update(spec.table, key, &update, read_version)?;
            let mut items = vec![write];
            items.extend(extra);
            items.push(self.audit_put_item(&event)?);
            match self.transact(op, items).await {
                Ok(()) => return Ok((Item(after), Some(event))),
                // The row changed since it was read: read it again and re-plan.
                Err(TxError::ConditionFailed(at)) if at.contains(&0) => continue,
                Err(TxError::ConditionFailed(at)) => {
                    // An extra item's condition (or, impossibly, the event's ID).
                    return Err(db::Error::NotFound(format!(
                        "{} (condition failed on item {at:?})",
                        missing()
                    )));
                }
                Err(TxError::Other(e)) => return Err(e),
            }
        }
        Err(db::Error::Infrastructure(format!(
            "{op}: {} kept changing; gave up after {MAX_ATTEMPTS} attempts",
            key.describe()
        )))
    }

    /// The write of `update` to the row at `key`, conditional on the row existing and
    /// still being at `read_version` (`None`: a row from before versions).
    fn versioned_update(
        &self,
        table: &str,
        key: &RowKey,
        update: &UpdateExpr,
        read_version: Option<u64>,
    ) -> db::Result<TransactWriteItem> {
        let mut names = update.names.clone();
        let mut values = update.values.clone();
        names.insert("#cur_v".to_string(), "v".to_string());
        names.insert("#key".to_string(), key.exists_attr().to_string());
        let condition = match read_version {
            Some(v) => {
                values.insert(":read_v".to_string(), AttributeValue::N(v.to_string()));
                "attribute_exists(#key) AND #cur_v = :read_v"
            }
            None => "attribute_exists(#key) AND attribute_not_exists(#cur_v)",
        };
        let write = Update::builder()
            .table_name(self.table_name(table))
            .set_key(Some(key.attributes()))
            .update_expression(update.expression(""))
            .set_expression_attribute_names(Some(names))
            .set_expression_attribute_values(Some(values))
            .condition_expression(condition)
            .build()
            .map_err(|e| Error::Infrastructure(e.to_string()))?;
        Ok(TransactWriteItem::builder().update(write).build())
    }

    /// The usual edit, as an [`Handler::audited_update`]: the row must exist and not be
    /// soft-deleted, and must be at `expected_version` when one is given; then `update`
    /// is applied. `by` is the member the caller says is acting. Returns the row after.
    // Each argument is a distinct part of the edit, and every caller names them all.
    #[allow(clippy::too_many_arguments)]
    pub(super) async fn audited_edit(
        &self,
        spec: &Audited,
        op: &str,
        id: &str,
        missing: impl Fn() -> String,
        expected_version: Option<u64>,
        by: Option<&str>,
        update: UpdateExpr,
    ) -> db::Result<Item> {
        let (after, _) = self
            .audited_update(spec, op, id, &missing, |before| {
                require(
                    is_live(before) && expected_version.is_none_or(|v| version(before) == v),
                    &missing,
                )?;
                Ok(Planned {
                    by: by.map(str::to_string),
                    ..Planned::new(update.clone())
                })
            })
            .await?;
        Ok(after)
    }

    #[allow(dead_code)] // No `id`-keyed audited table hard-deletes yet.
    /// Delete a row outright, recording a `deleted` event with its last values. `check`
    /// may refuse (usually with [`db::Error::NotFound`]). Returns the row as it was.
    pub(super) async fn audited_delete(
        &self,
        spec: &Audited,
        op: &str,
        id: &str,
        missing: impl Fn() -> String,
        by: Option<&str>,
        check: impl Fn(&Item) -> db::Result<()>,
    ) -> db::Result<Item> {
        self.audited_delete_at(spec, op, &RowKey::id(id), missing, by, check)
            .await
    }

    /// [`Handler::audited_delete`] for a table keyed by `key` rather than `id`.
    pub(super) async fn audited_delete_at(
        &self,
        spec: &Audited,
        op: &str,
        key: &RowKey,
        missing: impl Fn() -> String,
        by: Option<&str>,
        check: impl Fn(&Item) -> db::Result<()>,
    ) -> db::Result<Item> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        for _ in 0..MAX_ATTEMPTS {
            let Some(before) = self.get_item_at(spec.table, key).await? else {
                return Err(db::Error::NotFound(missing()));
            };
            let before = Item(before);
            check(&before)?;
            let read_version = before.0.get("v").map(|_| version_of(&before.0));
            let event = build_event_at(
                spec,
                key,
                Some(&before.0),
                None,
                None,
                by,
                crate::clock::now_us(),
                new_id(),
            );
            let mut delete = Delete::builder()
                .table_name(self.table_name(spec.table))
                .set_key(Some(key.attributes()))
                .expression_attribute_names("#cur_v", "v")
                .expression_attribute_names("#key", key.exists_attr());
            delete = match read_version {
                Some(v) => delete
                    .condition_expression("attribute_exists(#key) AND #cur_v = :read_v")
                    .expression_attribute_values(":read_v", AttributeValue::N(v.to_string())),
                None => delete.condition_expression(
                    "attribute_exists(#key) AND attribute_not_exists(#cur_v)",
                ),
            };
            let delete = delete
                .build()
                .map_err(|e| Error::Infrastructure(e.to_string()))?;
            let items = vec![
                TransactWriteItem::builder().delete(delete).build(),
                self.audit_put_item(&event)?,
            ];
            match self.transact(op, items).await {
                Ok(()) => return Ok(before),
                Err(TxError::ConditionFailed(_)) => continue,
                Err(TxError::Other(e)) => return Err(e),
            }
        }
        Err(db::Error::Infrastructure(format!(
            "{op}: {} kept changing; gave up after {MAX_ATTEMPTS} attempts",
            key.describe()
        )))
    }

    /// Change a row that belongs to no location but is shown in several (a person, in
    /// each unit they belong to). Reads it, lets `plan` say what to change and which
    /// events record it (worked out from the row before and after), and writes both in
    /// one transaction conditional on the version read, retrying when the row changed in
    /// between. A change that alters nothing is not written. Returns the row after, or
    /// `None` when nothing changed.
    pub(super) async fn audited_update_with_events(
        &self,
        table: &str,
        op: &str,
        key: &RowKey,
        missing: impl Fn() -> String,
        plan: impl Fn(&Item, &Item) -> db::Result<Vec<db::AuditEvent>>,
        update: impl Fn(&Item) -> db::Result<UpdateExpr>,
    ) -> db::Result<Option<Item>> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        for _ in 0..MAX_ATTEMPTS {
            let Some(before) = self.get_item_at(table, key).await? else {
                return Err(db::Error::NotFound(missing()));
            };
            let before = Item(before);
            let mut change = update(&before)?;
            let read_version = before.0.get("v").map(|_| version_of(&before.0));
            change.set(
                "v",
                AttributeValue::N((read_version.unwrap_or(1) + 1).to_string()),
            );
            let after = Item(change.apply(&before.0));
            if unchanged(&before.0, &after.0) {
                return Ok(None);
            }
            let events = plan(&before, &after)?;
            // DynamoDB allows 100 items in a transaction: the row and 99 events.
            if events.len() > 99 {
                return Err(db::Error::Infrastructure(format!(
                    "{op}: {} would need {} events, more than one transaction holds",
                    key.describe(),
                    events.len()
                )));
            }
            let mut items = vec![self.versioned_update(table, key, &change, read_version)?];
            for event in &events {
                items.push(self.audit_put_item(event)?);
            }
            match self.transact(op, items).await {
                Ok(()) => return Ok(Some(after)),
                Err(TxError::ConditionFailed(at)) if at.contains(&0) => continue,
                Err(TxError::ConditionFailed(at)) => {
                    return Err(db::Error::Infrastructure(format!(
                        "{op}: condition failed on item {at:?}"
                    )));
                }
                Err(TxError::Other(e)) => return Err(e),
            }
        }
        Err(db::Error::Infrastructure(format!(
            "{op}: {} kept changing; gave up after {MAX_ATTEMPTS} attempts",
            key.describe()
        )))
    }
}

/// Whether an update would change nothing but bookkeeping (when, by whom, the version),
/// in which case it isn't written at all. Compares every attribute, recorded or not, so
/// a change to a field the history skips is still written.
fn unchanged(
    before: &HashMap<String, AttributeValue>,
    after: &HashMap<String, AttributeValue>,
) -> bool {
    const BOOKKEEPING: &[&str] = &["v", "updated_at", "updated_by"];
    let keys = before.keys().chain(after.keys());
    keys.filter(|k| !BOOKKEEPING.contains(&k.as_str()))
        .all(|k| before.get(k).map(to_json) == after.get(k).map(to_json))
}

/// [`build_event_at`] for a row keyed by its `id`.
#[cfg(test)]
fn build_event(
    spec: &Audited,
    before: Option<&HashMap<String, AttributeValue>>,
    after: Option<&HashMap<String, AttributeValue>>,
    comment: Option<String>,
    by: Option<&str>,
    at_us: u64,
    id: String,
) -> db::AuditEvent {
    let latest = after
        .or(before)
        .expect("an event has a row before or after");
    let key = RowKey::id(
        latest
            .get("id")
            .and_then(|v| v.as_s().ok())
            .map_or("", |s| s),
    );
    build_event_at(spec, &key, before, after, comment, by, at_us, id)
}

/// The event for a change to the row at `key` from `before` to `after` (either absent: a
/// creation or a hard delete), acted by whoever is in the request context.
// Each argument is a distinct part of the event.
#[allow(clippy::too_many_arguments)]
fn build_event_at(
    spec: &Audited,
    key: &RowKey,
    before: Option<&HashMap<String, AttributeValue>>,
    after: Option<&HashMap<String, AttributeValue>>,
    comment: Option<String>,
    by: Option<&str>,
    at_us: u64,
    id: String,
) -> db::AuditEvent {
    let latest = after
        .or(before)
        .expect("an event has a row before or after");
    let location_id = latest
        .get("location_id")
        .and_then(|v| v.as_s().ok())
        .cloned();
    // A row with a `scope` of its own (shared contacts, documents) names it; any other
    // belongs to its location.
    let scope = latest
        .get("scope")
        .and_then(|v| v.as_s().ok())
        .cloned()
        .or_else(|| location_id.clone());
    let entity_id = key.entity_id().to_string();
    let label = spec
        .label
        .iter()
        .find_map(|attr| {
            latest
                .get(*attr)
                .and_then(|v| v.as_s().ok())
                .filter(|s| !s.trim().is_empty())
                .cloned()
        })
        .unwrap_or_default();
    let Actor {
        person_id,
        user_id,
        via,
        ip,
    } = current_actor(location_id.as_deref());
    db::AuditEvent {
        id,
        location_id,
        scope,
        at_us,
        entity_type: spec.entity_type.to_string(),
        entity_id,
        entity_version: version_of(latest),
        action: action_for(spec, before, after).to_string(),
        label,
        changes: diff(spec, before, after),
        comment: comment.filter(|c| !c.trim().is_empty()),
        actor_person_id: person_id.or_else(|| by.map(str::to_string)),
        actor_user_id: user_id,
        via,
        ip,
    }
}

/// A `member` event saying that a person's own details changed, in one unit they belong
/// to. Each of `fields` that differs is listed with its values hidden: the history is
/// kept forever, and a person's name and number go when their account does.
pub(super) fn member_details_event(
    location_id: &str,
    person_id: &str,
    before: &Item,
    after: &Item,
    fields: &[&str],
) -> db::AuditEvent {
    let hidden = |item: &Item, field: &str| {
        item.has_field(field)
            .then(|| serde_json::Value::String(REDACTED.to_string()))
    };
    let changes = fields
        .iter()
        .filter(|f| before.0.get(**f).map(to_json) != after.0.get(**f).map(to_json))
        .map(|f| db::FieldChange {
            field: f.to_string(),
            before: hidden(before, f),
            after: hidden(after, f),
        })
        .collect();
    let Actor {
        person_id: actor,
        user_id,
        via,
        ip,
    } = current_actor(Some(location_id));
    db::AuditEvent {
        id: new_id(),
        location_id: Some(location_id.to_string()),
        scope: Some(location_id.to_string()),
        at_us: crate::clock::now_us(),
        entity_type: "member".to_string(),
        entity_id: person_id.to_string(),
        entity_version: version(after),
        action: "updated".to_string(),
        label: String::new(),
        changes,
        comment: None,
        actor_person_id: actor,
        actor_user_id: user_id,
        via,
        ip,
    }
}

fn action_for(
    spec: &Audited,
    before: Option<&HashMap<String, AttributeValue>>,
    after: Option<&HashMap<String, AttributeValue>>,
) -> &'static str {
    let wrap = |m: Option<&HashMap<String, AttributeValue>>| m.map(|m| Item(m.clone()));
    if let Some(action) = spec.action
        && let Some(named) = action(wrap(before).as_ref(), wrap(after).as_ref())
    {
        return named;
    }
    let deleted =
        |m: Option<&HashMap<String, AttributeValue>>| m.is_some_and(|m| m.contains_key("deleted"));
    match (before, after) {
        (None, _) => "created",
        (Some(_), None) => "deleted",
        _ if !deleted(before) && deleted(after) => "deleted",
        _ if deleted(before) && !deleted(after) => "restored",
        _ => "updated",
    }
}

/// The recorded fields that differ between `before` and `after`, by name.
fn diff(
    spec: &Audited,
    before: Option<&HashMap<String, AttributeValue>>,
    after: Option<&HashMap<String, AttributeValue>>,
) -> Vec<db::FieldChange> {
    let empty = HashMap::new();
    let (b, a) = (before.unwrap_or(&empty), after.unwrap_or(&empty));
    let mut fields: Vec<&String> = b.keys().chain(a.keys()).collect();
    fields.sort();
    fields.dedup();
    fields
        .into_iter()
        .filter(|f| !COMMON_SKIP.contains(&f.as_str()) && !spec.skip.contains(&f.as_str()))
        .filter_map(|field| {
            let (old, new) = (b.get(field).map(to_json), a.get(field).map(to_json));
            if old == new {
                return None;
            }
            let hide = |v: Option<serde_json::Value>| {
                v.map(|v| {
                    if spec.redact.contains(&field.as_str()) {
                        serde_json::Value::String(REDACTED.to_string())
                    } else {
                        v
                    }
                })
            };
            Some(db::FieldChange {
                field: field.clone(),
                before: hide(old),
                after: hide(new),
            })
        })
        .collect()
}

/// An attribute value as JSON. Sets come out sorted, so the same set compares equal
/// however DynamoDB ordered it.
fn to_json(value: &AttributeValue) -> serde_json::Value {
    use serde_json::Value;
    match value {
        AttributeValue::S(s) => Value::String(s.clone()),
        AttributeValue::N(n) => n
            .parse::<i64>()
            .map(Value::from)
            .or_else(|_| n.parse::<f64>().map(Value::from))
            .unwrap_or_else(|_| Value::String(n.clone())),
        AttributeValue::Bool(b) => Value::Bool(*b),
        AttributeValue::Null(_) => Value::Null,
        AttributeValue::Ss(ss) => {
            let mut ss = ss.clone();
            ss.sort();
            Value::from(ss)
        }
        AttributeValue::Ns(ns) => {
            let mut ns: Vec<Value> = ns
                .iter()
                .map(|n| to_json(&AttributeValue::N(n.clone())))
                .collect();
            ns.sort_by_key(|v| v.to_string());
            Value::Array(ns)
        }
        AttributeValue::L(l) => Value::Array(l.iter().map(to_json).collect()),
        AttributeValue::M(m) => {
            Value::Object(m.iter().map(|(k, v)| (k.clone(), to_json(v))).collect())
        }
        _ => Value::String("[binary]".to_string()),
    }
}

// ── Storage ──────────────────────────────────────────────────────────────────────

#[derive(serde::Serialize, serde::Deserialize)]
struct StoredChange {
    f: String,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    b: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    a: Option<serde_json::Value>,
}

fn event_item(e: &db::AuditEvent) -> HashMap<String, AttributeValue> {
    let s = |v: &str| AttributeValue::S(v.to_string());
    let n = |v: u64| AttributeValue::N(v.to_string());
    let mut item = HashMap::from([
        ("id".to_string(), s(&e.id)),
        ("sk".to_string(), s(&e.sort_key())),
        ("at".to_string(), n(e.at_us / 1_000_000)),
        ("at_us".to_string(), n(e.at_us)),
        ("entity_type".to_string(), s(&e.entity_type)),
        ("entity_id".to_string(), s(&e.entity_id)),
        ("entity_version".to_string(), n(e.entity_version)),
        ("action".to_string(), s(&e.action)),
    ]);
    let mut opt = |k: &str, v: Option<&String>| {
        if let Some(v) = v.filter(|v| !v.is_empty()) {
            item.insert(k.to_string(), s(v));
        }
    };
    opt("location_id", e.location_id.as_ref());
    opt("scope", e.scope.as_ref());
    opt("label", Some(&e.label));
    opt("comment", e.comment.as_ref());
    opt("actor_id", e.actor_person_id.as_ref());
    opt("actor_user_id", e.actor_user_id.as_ref());
    opt("via", e.via.as_ref());
    opt("ip", e.ip.as_ref());
    if !e.changes.is_empty() {
        let stored: Vec<StoredChange> = e
            .changes
            .iter()
            .map(|c| StoredChange {
                f: c.field.clone(),
                b: c.before.clone(),
                a: c.after.clone(),
            })
            .collect();
        item.insert(
            "changes".to_string(),
            AttributeValue::S(serde_json::to_string(&stored).unwrap_or_default()),
        );
    }
    item
}

impl TryInto<db::AuditEvent> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::AuditEvent, Self::Error> {
        let need = |f: &str| -> HydrationResult<String> {
            Ok(self
                .string_field(f)?
                .ok_or_else(|| anyhow!("AuditEvent missing {f}"))?)
        };
        let changes = match self.string_field("changes")? {
            Some(json) => serde_json::from_str::<Vec<StoredChange>>(&json)
                .map_err(|e| anyhow!("AuditEvent has unreadable changes: {e}"))?
                .into_iter()
                .map(|c| db::FieldChange {
                    field: c.f,
                    before: c.b,
                    after: c.a,
                })
                .collect(),
            None => Vec::new(),
        };
        Ok(db::AuditEvent {
            id: self.id()?,
            location_id: self.string_field("location_id")?,
            scope: self.string_field("scope")?,
            at_us: self
                .i64_field("at_us")?
                .ok_or_else(|| anyhow!("AuditEvent missing at_us"))? as u64,
            entity_type: need("entity_type")?,
            entity_id: need("entity_id")?,
            entity_version: self.i64_field("entity_version")?.unwrap_or(1) as u64,
            action: need("action")?,
            label: self.string_field("label")?.unwrap_or_default(),
            changes,
            comment: self.string_field("comment")?,
            actor_person_id: self.string_field("actor_id")?,
            actor_user_id: self.string_field("actor_user_id")?,
            via: self.string_field("via")?,
            ip: self.string_field("ip")?,
        })
    }
}

impl db::AuditStore for Handler {
    async fn list_audit_events(
        &self,
        scope: db::AuditScope,
        before: Option<&str>,
        limit: usize,
    ) -> db::Result<db::AuditPage> {
        let (index, attr, value) = match scope {
            db::AuditScope::Location(id) => ("location_id-sk-index", "location_id", id),
            db::AuditScope::Entity(id) => ("entity_id-sk-index", "entity_id", id),
            db::AuditScope::Person(id) => ("actor_id-sk-index", "actor_id", id),
        };
        let mut query = self
            .client
            .query()
            .table_name(self.table_name("audit_event"))
            .index_name(index)
            .expression_attribute_names("#pk", attr)
            .expression_attribute_values(":pk", AttributeValue::S(value))
            .scan_index_forward(false)
            .limit(limit.clamp(1, 500) as i32)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        query = match before {
            Some(cursor) => query
                .key_condition_expression("#pk = :pk AND sk < :before")
                .expression_attribute_values(":before", AttributeValue::S(cursor.to_string())),
            None => query.key_condition_expression("#pk = :pk"),
        };
        let resp = query
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("list_audit_events", resp.consumed_capacity(), CapKind::Read);
        let more = resp.last_evaluated_key.is_some();
        let events: Vec<db::AuditEvent> = hydrate_items(resp.items)?;
        let next = if more {
            events.last().map(db::AuditEvent::sort_key)
        } else {
            None
        };
        Ok(db::AuditPage { events, next })
    }

    async fn audit_feed(
        &self,
        scope: &str,
        after: &str,
        limit: usize,
    ) -> db::Result<db::AuditPage> {
        let resp = self
            .client
            .query()
            .table_name(self.table_name("audit_event"))
            .index_name("scope-sk-index")
            .key_condition_expression("#scope = :scope AND sk > :after")
            .expression_attribute_names("#scope", "scope")
            .expression_attribute_values(":scope", AttributeValue::S(scope.to_string()))
            .expression_attribute_values(":after", AttributeValue::S(after.to_string()))
            .scan_index_forward(true)
            .limit(limit.clamp(1, 1000) as i32)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("audit_feed", resp.consumed_capacity(), CapKind::Read);
        let more = resp.last_evaluated_key.is_some();
        let events: Vec<db::AuditEvent> = hydrate_items(resp.items)?;
        let next = if more {
            events.last().map(db::AuditEvent::sort_key)
        } else {
            None
        };
        Ok(db::AuditPage { events, next })
    }

    async fn entity_history(&self, entity_id: &str) -> db::Result<Vec<db::AuditEvent>> {
        query_all("entity_history", || {
            self.client
                .query()
                .table_name(self.table_name("audit_event"))
                .index_name("entity_id-sk-index")
                .key_condition_expression("entity_id = :id")
                .expression_attribute_values(":id", AttributeValue::S(entity_id.to_string()))
        })
        .await
    }

    async fn import_audit_events(&self, events: &[db::AuditEvent]) -> db::Result<usize> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let mut written = 0;
        for event in events {
            let resp = self
                .client
                .put_item()
                .table_name(self.table_name("audit_event"))
                .set_item(Some(event_item(event)))
                .condition_expression("attribute_not_exists(id)")
                .return_consumed_capacity(ReturnConsumedCapacity::Total)
                .send()
                .await;
            match resp {
                Ok(resp) => {
                    record_capacity(
                        "import_audit_events",
                        resp.consumed_capacity(),
                        CapKind::Write,
                    );
                    written += 1;
                }
                Err(SdkError::ServiceError(se))
                    if se.err().is_conditional_check_failed_exception() => {}
                Err(e) => return Err(Error::Infrastructure(sdk_err_msg(e))),
            }
        }
        Ok(written)
    }
}

impl Handler {
    /// Gives every change record written before scopes a `scope`: its location, or for a
    /// statewide shared contact, the contact's own scope. Safe to run again: records that
    /// have one are left alone. Returns how many were read and how many were given one.
    pub async fn backfill_audit_scope(&self) -> db::Result<(usize, usize)> {
        let rows = scan_all_items("scan_audit_scope", || {
            self.client
                .scan()
                .table_name(self.table_name("audit_event"))
                .filter_expression("attribute_not_exists(#scope)")
                .expression_attribute_names("#scope", "scope")
        })
        .await?;
        let mut contact_scopes: HashMap<String, Option<String>> = HashMap::new();
        let mut updated = 0;
        for row in &rows {
            let field = |k: &str| row.get(k).and_then(|v| v.as_s().ok()).cloned();
            let (Some(id), entity_type) = (field("id"), field("entity_type")) else {
                continue;
            };
            let scope = match (field("location_id"), entity_type.as_deref()) {
                (Some(location_id), _) => Some(location_id),
                (None, Some("shared_contact")) => {
                    let entity_id = field("entity_id").unwrap_or_default();
                    if !contact_scopes.contains_key(&entity_id) {
                        let scope = self
                            .get_item_consistent("shared_contact", &entity_id)
                            .await?
                            .and_then(|c| c.get("scope").and_then(|v| v.as_s().ok()).cloned());
                        contact_scopes.insert(entity_id.clone(), scope);
                    }
                    contact_scopes[&entity_id].clone()
                }
                _ => None,
            };
            let Some(scope) = scope else { continue };
            self.client
                .update_item()
                .table_name(self.table_name("audit_event"))
                .key("id", AttributeValue::S(id))
                .update_expression("SET #scope = :scope")
                .condition_expression("attribute_exists(id)")
                .expression_attribute_names("#scope", "scope")
                .expression_attribute_values(":scope", AttributeValue::S(scope))
                .send()
                .await
                .map_err(|e| {
                    db::Error::Infrastructure(format!("backfill_audit_scope: {}", sdk_err_msg(e)))
                })?;
            updated += 1;
        }
        Ok((rows.len(), updated))
    }
}

/// Writes that don't record history, and why. Every other function in `src/dynamodb/`
/// that writes must go through an `audited_*` helper: see
/// [`every_write_is_recorded_or_excused`].
#[cfg_attr(not(test), allow(dead_code))]
const NOT_RECORDED: &[(&str, &str, &str)] = &[
    // Sign-in and account security: not a location's data, and members can read a unit's
    // history.
    ("auth.rs", "create_oauth_grant", "sign-in"),
    ("auth.rs", "update_oauth_grant", "sign-in"),
    ("auth.rs", "delete_oauth_grant", "sign-in"),
    ("auth.rs", "put_login_code", "sign-in"),
    ("auth.rs", "count_login_code_attempt", "sign-in"),
    ("auth.rs", "take_login_code", "sign-in"),
    ("auth.rs", "put_attempts_only_row", "a test's row"),
    ("auth.rs", "create_webauthn_credential", "passkeys"),
    ("auth.rs", "update_webauthn_credential", "passkeys"),
    ("auth.rs", "delete_webauthn_credential", "passkeys"),
    (
        "ephemeral.rs",
        "put_ephemeral_state",
        "short-lived sign-in state",
    ),
    (
        "ephemeral.rs",
        "delete_ephemeral_state",
        "short-lived sign-in state",
    ),
    (
        "push_devices.rs",
        "put_push_device",
        "a device's push token",
    ),
    (
        "push_devices.rs",
        "delete_push_device",
        "a device's push token",
    ),
    ("users.rs", "update_user", "account settings"),
    ("users.rs", "delete_user", "account deletion"),
    (
        "users.rs",
        "erase_person",
        "account deletion: erases the person's data",
    ),
    (
        "mod.rs",
        "put_with_guard",
        "creates users and people, with their uniqueness guard",
    ),
    // Housekeeping: rows that only mirror or support other records.
    (
        "assets.rs",
        "create_asset",
        "an upload in progress; the record it is attached to records the attachment",
    ),
    ("assets.rs", "complete_asset", "an upload finishing"),
    ("assets.rs", "put_asset_ref", "internal reference count"),
    ("assets.rs", "delete_asset_ref", "internal reference count"),
    ("assets.rs", "put_note_ref", "internal reference count"),
    (
        "documents.rs",
        "put_document_ref",
        "internal reference count",
    ),
    (
        "documents.rs",
        "delete_document_ref",
        "internal reference count",
    ),
    // Items for a document's own audited transaction, not writes by themselves.
    (
        "documents.rs",
        "usage_change",
        "part of an audited document write",
    ),
    (
        "documents.rs",
        "file_ref_items",
        "part of an audited document write",
    ),
    (
        "documents.rs",
        "drop_file_ref_item",
        "part of an audited document write",
    ),
    ("assets.rs", "delete_note_ref", "internal reference count"),
    ("assets.rs", "increment_daily_counter", "upload rate limit"),
    (
        "assets.rs",
        "sweep_photo",
        "background cleanup of unused uploads",
    ),
    (
        "notifications.rs",
        "put_notifications",
        "an inbox, derived from other changes",
    ),
    (
        "notifications.rs",
        "mark_notifications_read",
        "a member's own read state",
    ),
    (
        "locate.rs",
        "put_location_share",
        "live position sharing: private and high-volume",
    ),
    (
        "locate.rs",
        "update_location_share_position",
        "live position sharing: private and high-volume",
    ),
    (
        "locate.rs",
        "delete_location_share",
        "live position sharing: private and high-volume",
    ),
    // Checklist runs are their own record of who did what.
    (
        "checklists.rs",
        "create_checklist_run",
        "a run is its own record",
    ),
    (
        "checklists.rs",
        "update_checklist_run",
        "a run is its own record",
    ),
    // Readiness: a submission is its own record, and the rest support other writes.
    (
        "readiness.rs",
        "create_readiness_submission",
        "a submission is its own record, and never changes",
    ),
    (
        "readiness.rs",
        "readiness_version_put",
        "part of an audited check write",
    ),
    (
        "readiness.rs",
        "put_readiness_media",
        "lists an upload; the check that uses it records that",
    ),
    // Operator-level configuration, outside any one location.
    ("instances.rs", "create_instance", "operator configuration"),
    (
        "instances.rs",
        "set_instance_features",
        "operator configuration",
    ),
    (
        "instances.rs",
        "set_instance_join_instructions",
        "operator configuration",
    ),
    (
        "instances.rs",
        "set_instance_signup_domains",
        "operator configuration",
    ),
    ("locations.rs", "create_location", "operator configuration"),
    // Joining: the membership it leads to is what matters.
    ("joining.rs", "put_location_invite", "joining"),
    ("joining.rs", "delete_location_invite", "joining"),
    ("joining.rs", "put_location_join_code", "joining"),
    ("joining.rs", "put_location_join_request", "joining"),
    ("joining.rs", "delete_location_join_request", "joining"),
    // A unit's own name and SOP links: not yet recorded.
    ("locations.rs", "update_location", "not yet recorded"),
];

#[cfg(test)]
mod coverage {
    use super::NOT_RECORDED;

    const WRITES: &[&str] = &[
        ".put_item()",
        ".update_item()",
        ".delete_item()",
        ".transact_write_items()",
        ".batch_write_item()",
        "Put::builder()",
        "Update::builder()",
        "Delete::builder()",
    ];

    /// The functions in `source` that write to DynamoDB directly, and whether each also
    /// goes through an audited helper (so its raw writes are extra transaction items).
    fn writers(source: &str) -> Vec<(String, bool)> {
        let starts: Vec<(usize, &str)> = source
            .match_indices("fn ")
            .filter_map(|(at, _)| {
                let name: &str = source[at + 3..]
                    .split(|c: char| !(c.is_alphanumeric() || c == '_'))
                    .next()?;
                (!name.is_empty()).then_some((at, name))
            })
            .collect();
        let mut found: Vec<(String, bool)> = Vec::new();
        for (i, (start, name)) in starts.iter().enumerate() {
            let end = starts.get(i + 1).map_or(source.len(), |(e, _)| *e);
            let body = &source[*start..end];
            if WRITES.iter().any(|w| body.contains(w)) {
                let audited = body.contains(".audited_");
                match found.iter_mut().find(|(n, _)| n == name) {
                    Some(f) => f.1 |= audited,
                    None => found.push((name.to_string(), audited)),
                }
            }
        }
        found
    }

    /// A write that bypasses the history must be listed in `NOT_RECORDED` with a reason,
    /// so adding one is a decision, not an accident.
    #[test]
    fn every_write_is_recorded_or_excused() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src/dynamodb");
        let mut unlisted = Vec::new();
        let mut seen = Vec::new();
        for entry in std::fs::read_dir(&dir).unwrap() {
            let path = entry.unwrap().path();
            let file = path.file_name().unwrap().to_str().unwrap().to_string();
            if file == "audit.rs" || !file.ends_with(".rs") {
                continue;
            }
            let source = std::fs::read_to_string(&path).unwrap();
            for (name, audited) in writers(&source) {
                if audited {
                    continue;
                }
                seen.push((file.clone(), name.clone()));
                if !NOT_RECORDED
                    .iter()
                    .any(|(f, n, _)| *f == file && *n == name)
                {
                    unlisted.push(format!("{file}: {name}"));
                }
            }
        }
        assert!(
            unlisted.is_empty(),
            "These write without recording history. Use an audited helper, or list them in NOT_RECORDED with a reason:\n{}",
            unlisted.join("\n")
        );
        let stale: Vec<_> = NOT_RECORDED
            .iter()
            .filter(|(f, n, _)| !seen.iter().any(|(sf, sn)| sf == f && sn == n))
            .map(|(f, n, _)| format!("{f}: {n}"))
            .collect();
        assert!(
            stale.is_empty(),
            "Listed in NOT_RECORDED but no longer writing directly (remove them):\n{}",
            stale.join("\n")
        );
    }
}

/// A [`Handler`] on the local stack's DynamoDB (`make local-up`), for tests that need
/// real transactions; `None` (and the test does nothing) unless `TALLY_LOCAL_DDB=1`, with
/// `local/local.env` exported.
#[cfg(test)]
pub(super) async fn local_handler() -> Option<Handler> {
    if std::env::var("TALLY_LOCAL_DDB").as_deref() != Ok("1") {
        return None;
    }
    let endpoint = std::env::var("AWS_ENDPOINT_URL_DYNAMODB").unwrap_or_default();
    assert!(
        endpoint.contains("localhost") || endpoint.contains("127.0.0.1"),
        "TALLY_LOCAL_DDB needs local/local.env exported"
    );
    Some(Handler::new("tally_local", false).await)
}

#[cfg(test)]
mod tests {
    use super::*;

    const TASK: Audited = Audited {
        entity_type: "task",
        table: "task",
        label: &["title"],
        skip: &["open_location_id"],
        redact: &["secret"],
        action: None,
    };

    fn row(pairs: &[(&str, AttributeValue)]) -> HashMap<String, AttributeValue> {
        pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.clone()))
            .collect()
    }
    fn s(v: &str) -> AttributeValue {
        AttributeValue::S(v.to_string())
    }
    fn n(v: u64) -> AttributeValue {
        AttributeValue::N(v.to_string())
    }

    #[test]
    fn creation_lists_every_recorded_field() {
        let after = row(&[
            ("id", s("t1")),
            ("location_id", s("L")),
            ("open_location_id", s("L")),
            ("title", s("Check generator")),
            ("v", n(1)),
            ("created_at", n(5)),
        ]);
        let e = build_event(&TASK, None, Some(&after), None, None, 7, "e1".into());
        assert_eq!(e.action, "created");
        assert_eq!(e.label, "Check generator");
        assert_eq!(e.location_id.as_deref(), Some("L"));
        assert_eq!(e.entity_version, 1);
        assert_eq!(e.changes.len(), 1);
        assert_eq!(e.changes[0].field, "title");
        assert_eq!(e.changes[0].before, None);
        assert!(e.actor_person_id.is_none() && e.actor_user_id.is_none());
    }

    #[test]
    fn scope_is_the_rows_own_else_its_location() {
        let task = row(&[("id", s("t1")), ("location_id", s("L")), ("title", s("A"))]);
        let e = build_event(&TASK, None, Some(&task), None, None, 7, "e1".into());
        assert_eq!(e.scope.as_deref(), Some("L"));

        let statewide = row(&[
            ("id", s("c1")),
            ("scope", s("instance#I")),
            ("title", s("A")),
        ]);
        let e = build_event(&TASK, None, Some(&statewide), None, None, 7, "e2".into());
        assert_eq!(e.scope.as_deref(), Some("instance#I"));
        assert_eq!(e.location_id, None);
    }

    #[test]
    fn update_lists_only_what_changed_and_sets_compare_unordered() {
        let before = row(&[
            ("id", s("t1")),
            ("title", s("A")),
            (
                "assignee_ids",
                AttributeValue::Ss(vec!["p1".into(), "p2".into()]),
            ),
            ("due_date", s("2026-01-01")),
            ("v", n(3)),
            ("updated_at", n(1)),
        ]);
        let mut update = UpdateExpr::default();
        update.set("title", s("B"));
        update.set(
            "assignee_ids",
            AttributeValue::Ss(vec!["p2".into(), "p1".into()]),
        );
        update.remove("due_date");
        update.set("updated_at", n(2));
        update.set("v", n(4));
        let after = update.apply(&before);
        let e = build_event(
            &TASK,
            Some(&before),
            Some(&after),
            None,
            None,
            7,
            "e1".into(),
        );
        assert_eq!(e.action, "updated");
        assert_eq!(e.entity_version, 4);
        let fields: Vec<_> = e.changes.iter().map(|c| c.field.as_str()).collect();
        assert_eq!(fields, ["due_date", "title"]);
        assert_eq!(e.change("due_date").unwrap().after, None);
        assert_eq!(
            e.change("title").unwrap().after,
            Some(serde_json::json!("B"))
        );
    }

    #[test]
    fn soft_delete_and_restore_are_actions_and_secrets_are_hidden() {
        let live = row(&[("id", s("t1")), ("title", s("A")), ("secret", s("x"))]);
        let mut gone = live.clone();
        gone.insert("deleted".into(), n(9));
        gone.insert("secret".into(), s("y"));
        let e = build_event(&TASK, Some(&live), Some(&gone), None, None, 7, "e1".into());
        assert_eq!(e.action, "deleted");
        assert_eq!(
            e.change("secret").unwrap().after,
            Some(serde_json::json!(REDACTED))
        );
        let e = build_event(&TASK, Some(&gone), Some(&live), None, None, 7, "e2".into());
        assert_eq!(e.action, "restored");
        let e = build_event(&TASK, Some(&live), None, None, None, 7, "e3".into());
        assert_eq!(e.action, "deleted");
        assert_eq!(
            e.change("title").unwrap().before,
            Some(serde_json::json!("A"))
        );
    }

    #[test]
    fn events_round_trip_through_their_item() {
        let after = row(&[("id", s("t1")), ("location_id", s("L")), ("title", s("A"))]);
        let mut e = build_event(
            &TASK,
            None,
            Some(&after),
            Some("why".into()),
            None,
            1_234_567,
            "e1".into(),
        );
        e.actor_person_id = Some("p1".into());
        e.ip = Some("10.0.0.1".into());
        let back: db::AuditEvent = hydrate_item(event_item(&e)).unwrap();
        assert_eq!(back, e);
        assert_eq!(e.sort_key(), "00000000001234567#e1");
    }

    #[test]
    fn only_bookkeeping_counts_as_unchanged() {
        let before = row(&[
            ("id", s("t1")),
            ("title", s("A")),
            ("v", n(1)),
            ("updated_at", n(1)),
        ]);
        let mut after = before.clone();
        after.insert("v".into(), n(2));
        after.insert("updated_at".into(), n(2));
        assert!(unchanged(&before, &after));
        // A skipped field still changes the row.
        after.insert("open_location_id".into(), s("L"));
        assert!(!unchanged(&before, &after));
    }

    #[test]
    fn a_named_action_wins() {
        fn completed(b: Option<&Item>, a: Option<&Item>) -> Option<&'static str> {
            (b.is_some_and(|b| !b.has_field("completed_at"))
                && a.is_some_and(|a| a.has_field("completed_at")))
            .then_some("completed")
        }
        let spec = Audited {
            action: Some(completed),
            ..TASK
        };
        let before = row(&[("id", s("t1")), ("title", s("A"))]);
        let mut after = before.clone();
        after.insert("completed_at".into(), n(3));
        let e = build_event(
            &spec,
            Some(&before),
            Some(&after),
            None,
            None,
            7,
            "e1".into(),
        );
        assert_eq!(e.action, "completed");
    }
}
