//! The DynamoDB implementation of [`crate::db`].
//!
//! This module holds what every domain shares: the [`Handler`], reading attributes out
//! of an [`Item`], building update expressions, and the paging, batching and error
//! mapping around the SDK. Each domain module beside it holds that domain's rows (how
//! they hydrate and how they are written) and implements its `db::*Store` trait.

use crate::db::{self, HasID};
use crate::db::{
    EphemeralState, Error, Location, LoginCode, OAuthGrant, Person, User, WebauthnCredential,
    WebauthnState,
};
use crate::request_metrics::METRICS;
use anyhow::anyhow;
use aws_config::meta::region::RegionProviderChain;
use aws_sdk_dynamodb::error::{ProvideErrorMetadata, SdkError};
use aws_sdk_dynamodb::operation::query::builders::QueryFluentBuilder;
use aws_sdk_dynamodb::operation::scan::builders::ScanFluentBuilder;
use aws_sdk_dynamodb::operation::update_item::UpdateItemError;
use aws_sdk_dynamodb::types::{
    ConsumedCapacity, KeysAndAttributes, PutRequest, ReturnConsumedCapacity, ReturnValue, Select,
    TransactWriteItem, WriteRequest,
};
use aws_sdk_dynamodb::{Client, types::AttributeValue};
use std::collections::{HashMap, HashSet};

mod agendas;
mod assets;
mod audit;
mod auth;
mod calendar;
mod checklists;
mod documents;
mod ephemeral;
mod equipment;
mod instances;
mod joining;
mod locate;
mod locations;
mod map;
mod notes;
mod notifications;
mod on_call;
mod push_devices;
mod readiness;
mod reservations;
mod shared_contacts;
mod stowage;
mod tasks;
mod users;

pub use notifications::notification_from_image;

/// Extract the most useful info from a DynamoDB SdkError.
/// `{}` just prints "service error"; `{:?}` dumps raw HTTP responses.
/// This gives the DynamoDB error code + message for service errors, or the
/// variant name for infrastructure errors (dispatch failure, timeout, etc.).
fn sdk_err_msg<E: ProvideErrorMetadata>(e: SdkError<E>) -> String {
    match (e.code(), e.message()) {
        (Some(code), Some(msg)) => format!("{code}: {msg}"),
        (Some(code), None) => code.to_string(),
        (None, Some(msg)) => msg.to_string(),
        (None, None) => format!("{e}"),
    }
}

fn is_conditional_check_failed(e: &SdkError<UpdateItemError>) -> bool {
    matches!(e, SdkError::ServiceError(se) if se.err().is_conditional_check_failed_exception())
}

fn map_update_err(e: SdkError<UpdateItemError>, not_found_msg: String) -> db::Error {
    if let SdkError::ServiceError(ref se) = e
        && se.err().is_conditional_check_failed_exception()
    {
        return db::Error::NotFound(not_found_msg);
    }
    db::Error::Infrastructure(sdk_err_msg(e))
}

/// Map a failed `TransactWriteItems` to [`db::Error::NotFound`] when one of its
/// conditions failed, as [`map_update_err`] does for a single update.
fn map_transact_err(
    e: SdkError<aws_sdk_dynamodb::operation::transact_write_items::TransactWriteItemsError>,
    not_found_msg: String,
) -> db::Error {
    if let SdkError::ServiceError(ref se) = e
        && let aws_sdk_dynamodb::operation::transact_write_items::TransactWriteItemsError::TransactionCanceledException(tce) = se.err()
        && tce
            .cancellation_reasons()
            .iter()
            .any(|r| r.code() == Some("ConditionalCheckFailed"))
    {
        return db::Error::NotFound(not_found_msg);
    }
    db::Error::Infrastructure(sdk_err_msg(e))
}

/// An `UpdateExpression` built up one attribute at a time, every attribute name aliased
/// (`#name`) so none can collide with a DynamoDB reserved word. `set_or_remove` is the
/// "omit, don't write Null" rule from CLAUDE.md: an absent optional is REMOVEd.
#[derive(Default, Clone)]
struct UpdateExpr {
    sets: Vec<String>,
    removes: Vec<String>,
    names: HashMap<String, String>,
    values: HashMap<String, AttributeValue>,
    /// What `set` assigned and `remove` removed, so [`UpdateExpr::apply`] can work out the
    /// row after the update without asking DynamoDB.
    assigned: Vec<(String, AttributeValue)>,
    removed: Vec<String>,
}

impl UpdateExpr {
    fn set(&mut self, attr: &str, value: AttributeValue) {
        self.names.insert(format!("#{attr}"), attr.to_string());
        self.values.insert(format!(":{attr}"), value.clone());
        self.sets.push(format!("#{attr} = :{attr}"));
        self.assigned.push((attr.to_string(), value));
    }

    fn remove(&mut self, attr: &str) {
        self.names.insert(format!("#{attr}"), attr.to_string());
        self.removes.push(format!("#{attr}"));
        self.removed.push(attr.to_string());
    }

    fn set_or_remove(&mut self, attr: &str, value: Option<AttributeValue>) {
        match value {
            Some(v) => self.set(attr, v),
            None => self.remove(attr),
        }
    }

    /// The expression, with `extra` (e.g. an `ADD` clause) appended.
    fn expression(&self, extra: &str) -> String {
        let mut expr = String::new();
        if !self.sets.is_empty() {
            expr.push_str(&format!("SET {}", self.sets.join(", ")));
        }
        if !self.removes.is_empty() {
            expr.push_str(&format!(" REMOVE {}", self.removes.join(", ")));
        }
        if !extra.is_empty() {
            expr.push(' ');
            expr.push_str(extra);
        }
        expr.trim().to_string()
    }
}

/// Generate a new unique ID for DB entities; see [`db::new_id`].
pub use crate::db::new_id;

#[derive(Clone, Debug, PartialEq)]
pub struct Item(HashMap<String, AttributeValue>);

impl Item {
    /// The item's primary key.
    ///
    /// A row with no `id`, or an `id` that is not a string, is corrupt rather than
    /// merely unexpected — but it is still just one bad row, so this reports a
    /// hydration error and leaves the rest of the table readable. It used to panic,
    /// which took down the whole process (in Lambda, the whole invocation) over a
    /// single item.
    pub fn id(&self) -> HydrationResult<String> {
        let value = self
            .0
            .get("id")
            .ok_or_else(|| anyhow!("Encountered an item with a missing id field"))?;
        let id = value
            .as_s()
            .map_err(|_| anyhow!("Encountered an item with an ID that is not a string"))?;
        Ok(id.to_string())
    }

    /// True if the attribute is present at all, regardless of type. Used for
    /// presence-marker attributes like `active` that encode state by existence.
    pub fn has_field(&self, field: &str) -> bool {
        self.0.contains_key(field)
    }

    pub fn string_field(&self, field: &str) -> anyhow::Result<Option<String>> {
        if let Some(v) = self.0.get(field) {
            match v {
                AttributeValue::S(s) => Ok(Some(s.to_owned())),
                AttributeValue::Null(_) => Ok(None),
                _ => Err(anyhow!("Item had string field of wrong type: {}", field)),
            }
        } else {
            Ok(None)
        }
    }

    pub fn i64_field(&self, field: &str) -> anyhow::Result<Option<i64>> {
        if let Some(v) = self.0.get(field) {
            if let Ok(n) = v.as_n() {
                if let Ok(n) = n.parse::<i64>() {
                    Ok(Some(n))
                } else {
                    Err(anyhow!("Item had unparseable number field: {}", field))
                }
            } else {
                Err(anyhow!("Item had number field of wrong type: {}", field))
            }
        } else {
            Ok(None)
        }
    }

    pub fn f64_field(&self, field: &str) -> anyhow::Result<Option<f64>> {
        match self.0.get(field) {
            None | Some(AttributeValue::Null(_)) => Ok(None),
            Some(AttributeValue::N(n)) => n
                .parse::<f64>()
                .map(Some)
                .map_err(|_| anyhow!("Item had unparseable number field: {}", field)),
            Some(_) => Err(anyhow!("Item had number field of wrong type: {}", field)),
        }
    }

    pub fn bool_field(&self, field: &str) -> anyhow::Result<Option<bool>> {
        if let Some(v) = self.0.get(field) {
            if let Ok(b) = v.as_bool() {
                Ok(Some(*b))
            } else {
                Err(anyhow!("Item had bool field of wrong type: {}", field))
            }
        } else {
            Ok(None)
        }
    }

    /// Get a string set field, erroring if it is of the wrong type
    /// if it is missing, returns an empty Vec
    pub fn string_set_field(&self, field: &str) -> anyhow::Result<Vec<String>> {
        if let Some(v) = self.0.get(field) {
            if let Ok(ss) = v.as_ss() {
                Ok(ss.to_owned())
            } else if v.as_null().is_ok() {
                Ok(vec![]) // null means empty set
            } else {
                Err(anyhow!(
                    "Item had string set/null field of wrong type: {}",
                    field
                ))
            }
        } else {
            Ok(vec![]) // missing field means empty set
        }
    }

    /// A record's contacts and free-text names, from `{prefix}_contact_ids` and
    /// `{prefix}_texts` (see [`others_values`]).
    pub fn others_field(&self, prefix: &str) -> anyhow::Result<db::Others> {
        Ok(db::Others {
            contact_ids: self.string_set_field(&format!("{prefix}_contact_ids"))?,
            texts: self.string_list_field(&format!("{prefix}_texts"))?,
        })
    }

    /// A single `db::Party` slot from its three attributes (person ID, contact ID,
    /// text; see [`party_values`]): whichever is set, or `None`.
    pub fn party_field(&self, attrs: [&str; 3]) -> anyhow::Result<Option<db::Party>> {
        if let Some(id) = self.string_field(attrs[0])? {
            return Ok(Some(db::Party::Person(id)));
        }
        if let Some(id) = self.string_field(attrs[1])? {
            return Ok(Some(db::Party::Contact(id)));
        }
        Ok(self.string_field(attrs[2])?.map(db::Party::Text))
    }

    /// Get an ordered list of strings (an `L` of `S`), erroring if it or any element is
    /// of the wrong type. Missing or null is an empty Vec.
    pub fn string_list_field(&self, field: &str) -> anyhow::Result<Vec<String>> {
        match self.0.get(field) {
            None => Ok(vec![]),
            Some(v) if v.as_null().is_ok() => Ok(vec![]),
            Some(v) => v
                .as_l()
                .map_err(|_| anyhow!("Item had list field of wrong type: {}", field))?
                .iter()
                .map(|e| {
                    e.as_s()
                        .cloned()
                        .map_err(|_| anyhow!("Item had list field with a non-string: {}", field))
                })
                .collect(),
        }
    }
}

/// An ordered list of strings, as an `L` of `S`; `None` when empty, so the attribute is
/// omitted (or removed) rather than stored empty.
fn string_list_value(values: &[String]) -> Option<AttributeValue> {
    (!values.is_empty())
        .then(|| AttributeValue::L(values.iter().cloned().map(AttributeValue::S).collect()))
}

/// Where an agenda item keeps its presenter, and an on-call role its primary: see
/// [`party_values`]. The person ID attributes predate the other two.
const PRESENTER_ATTRS: [&str; 3] = ["presenter_id", "presenter_contact_id", "presenter_text"];
const PRIMARY_ATTRS: [&str; 3] = ["primary_person_id", "primary_contact_id", "primary_text"];

/// A record's contacts and free-text names (`db::Others`) as attribute values:
/// `{prefix}_contact_ids` (a string set) and `{prefix}_texts` (a list). `None` for an
/// empty one, so it is omitted (or removed).
fn others_values(prefix: &str, others: &db::Others) -> [(String, Option<AttributeValue>); 2] {
    [
        (
            format!("{prefix}_contact_ids"),
            (!others.contact_ids.is_empty())
                .then(|| AttributeValue::Ss(others.contact_ids.clone())),
        ),
        (format!("{prefix}_texts"), string_list_value(&others.texts)),
    ]
}

/// A single `db::Party` slot as its three attributes, named in `attrs` (person ID,
/// contact ID, text): the one it is set in, the other two `None`.
fn party_values<'a>(
    attrs: [&'a str; 3],
    party: Option<&db::Party>,
) -> [(&'a str, Option<AttributeValue>); 3] {
    let (person, contact, text) = match party {
        Some(db::Party::Person(id)) => (Some(id), None, None),
        Some(db::Party::Contact(id)) => (None, Some(id), None),
        Some(db::Party::Text(t)) => (None, None, Some(t)),
        None => (None, None, None),
    };
    let s = |v: Option<&String>| v.map(|v| AttributeValue::S(v.clone()));
    [
        (attrs[0], s(person)),
        (attrs[1], s(contact)),
        (attrs[2], s(text)),
    ]
}

/// A row that could not be turned into its typed record.
///
/// Carries the offending row's `id` where one could be read, because the whole point of
/// the error is to send someone to look at that row. Without it a failed listing says
/// only which table was being read — which, for a table with tens of thousands of rows,
/// is not an actionable report.
#[derive(Debug)]
pub struct HydrationError {
    source: anyhow::Error,
    record_id: Option<String>,
}

impl HydrationError {
    /// Attach the row's `id`, if it is not already known.
    ///
    /// An inner conversion may already have identified a more specific record, so an
    /// existing id is never overwritten.
    fn with_record_id(mut self, record_id: Option<String>) -> Self {
        if self.record_id.is_none() {
            self.record_id = record_id;
        }
        self
    }

    /// The offending row's `id`, where it was readable. `None` means the row's own `id`
    /// attribute is what is broken.
    pub fn record_id(&self) -> Option<&str> {
        self.record_id.as_deref()
    }
}

impl std::fmt::Display for HydrationError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match &self.record_id {
            Some(id) => write!(f, "record {id}: {}", self.source),
            None => write!(f, "{}", self.source),
        }
    }
}

impl std::error::Error for HydrationError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        Some(self.source.as_ref())
    }
}

/// Lets the `TryInto` impls keep using `?` on `anyhow` errors. The id is filled in
/// afterwards by [`hydrate_item`], which is the only place that still has the raw row.
impl From<anyhow::Error> for HydrationError {
    fn from(source: anyhow::Error) -> Self {
        Self {
            source,
            record_id: None,
        }
    }
}

type HydrationResult<T> = Result<T, HydrationError>;

/// automatically convert errors in TryInto to db::Error::Hydration
impl From<HydrationError> for db::Error {
    fn from(value: HydrationError) -> Self {
        db::Error::Hydration(value.to_string())
    }
}

fn role_field(item: &Item) -> Result<db::LocationRole, HydrationError> {
    let role = item
        .string_field("role")?
        .ok_or_else(|| anyhow!("Row missing role"))?;
    Ok(db::LocationRole::parse(&role).ok_or_else(|| anyhow!("Unknown role {role}"))?)
}

fn date_field(item: &Item, field: &str) -> anyhow::Result<Option<chrono::NaiveDate>> {
    item.string_field(field)?
        .map(|s| {
            chrono::NaiveDate::parse_from_str(&s, "%Y-%m-%d")
                .map_err(|e| anyhow!("Invalid {field} {s:?}: {e}"))
        })
        .transpose()
}

fn date_value(date: chrono::NaiveDate) -> AttributeValue {
    AttributeValue::S(date.format("%Y-%m-%d").to_string())
}

impl Item {
    /// [`Item::i64_field`], except that a `Null` attribute reads as absent, like a
    /// missing one.
    fn opt_i64_field(&self, field: &str) -> anyhow::Result<Option<i64>> {
        match self.0.get(field) {
            Some(AttributeValue::Null(_)) => Ok(None),
            _ => self.i64_field(field),
        }
    }
}

#[derive(Debug)]
pub struct Handler {
    table_prefix: String,
    client: Client,
    read_only: bool,
}

impl Handler {
    /// Write a new row together with a guard row in the same table, so a value that isn't
    /// the row's key can still be unique: the row's `id` is generated, and the guard's
    /// `id` is derived from the value. A guard row has an `id` and whatever `guard_extra`
    /// adds, so it appears in no index; only a reader that knows the `id` finds it (see
    /// [`Handler::get_person_for_user_in_instance`]). Fails with [`db::Error::Conflict`] if the guard
    /// exists.
    async fn put_with_guard(
        &self,
        table: &str,
        item: HashMap<String, AttributeValue>,
        guard_id: String,
        guard_extra: HashMap<String, AttributeValue>,
        conflict: impl FnOnce() -> String,
    ) -> db::Result<()> {
        let put = |item: HashMap<String, AttributeValue>| {
            aws_sdk_dynamodb::types::Put::builder()
                .table_name(self.table_name(table))
                .set_item(Some(item))
                .condition_expression("attribute_not_exists(id)")
                .build()
                .map(|p| TransactWriteItem::builder().put(p).build())
                .map_err(|e| Error::Infrastructure(e.to_string()))
        };
        let mut guard = guard_extra;
        guard.insert("id".to_string(), AttributeValue::S(guard_id));
        let resp = self
            .client
            .transact_write_items()
            .transact_items(put(item)?)
            .transact_items(put(guard)?)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| match map_transact_err(e, String::new()) {
                db::Error::NotFound(_) => db::Error::Conflict(conflict()),
                other => other,
            })?;
        for capacity in resp.consumed_capacity() {
            record_capacity("put_with_guard", Some(capacity), CapKind::Write);
        }
        Ok(())
    }

    fn table_name(&self, name: &str) -> String {
        format!("{}_{}", self.table_prefix, name)
    }

    /// Up to `limit` of a location's live rows from `index`, which is keyed on
    /// `location_id`, in descending order of its sort key: the newest first.
    async fn newest<T>(
        &self,
        op: &'static str,
        table: &str,
        index: &str,
        location_id: &str,
        limit: usize,
    ) -> db::Result<Vec<T>>
    where
        Item: TryInto<T, Error = HydrationError>,
    {
        let mut rows: Vec<T> = Vec::new();
        let mut exclusive_start_key = None;
        while rows.len() < limit {
            // `Limit` counts rows read before the filter drops the deleted ones, so a
            // page can come back short with more to read.
            let page_size = limit.saturating_sub(rows.len()).clamp(25, 1000);
            let resp = self
                .client
                .query()
                .table_name(self.table_name(table))
                .index_name(index)
                .key_condition_expression("location_id = :location_id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
                .scan_index_forward(false)
                .limit(i32::try_from(page_size).unwrap_or(i32::MAX))
                .set_exclusive_start_key(exclusive_start_key.take())
                .return_consumed_capacity(ReturnConsumedCapacity::Total)
                .send()
                .await
                .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
            record_capacity(op, resp.consumed_capacity(), CapKind::Read);
            rows.extend(hydrate_items::<T>(resp.items)?);
            exclusive_start_key = resp.last_evaluated_key;
            if exclusive_start_key.is_none() {
                break;
            }
        }
        rows.truncate(limit);
        Ok(rows)
    }

    /// The `ConditionCheck` that an asset is `ready` and at `location_id`, for a
    /// transaction that makes something refer to it.
    fn asset_ready_check(
        &self,
        asset_id: &str,
        location_id: &str,
        kind: db::AssetKind,
    ) -> db::Result<aws_sdk_dynamodb::types::ConditionCheck> {
        aws_sdk_dynamodb::types::ConditionCheck::builder()
            .table_name(self.table_name("asset"))
            .key("id", AttributeValue::S(asset_id.to_string()))
            .condition_expression(
                "#status = :ready AND location_id = :location_id AND #kind = :kind",
            )
            .expression_attribute_names("#status", "status")
            .expression_attribute_names("#kind", "kind")
            .expression_attribute_values(":kind", AttributeValue::S(kind.as_str().to_string()))
            .expression_attribute_values(
                ":ready",
                AttributeValue::S(db::AssetStatus::Ready.as_str().to_string()),
            )
            .expression_attribute_values(":location_id", AttributeValue::S(location_id.to_string()))
            .build()
            .map_err(|e| Error::Infrastructure(e.to_string()))
    }

    pub async fn new(table_prefix: &str, read_only: bool) -> Self {
        let region_provider = RegionProviderChain::default_provider().or_else("ap-southeast-2");
        let config = crate::aws_config_loader()
            .region(region_provider)
            .load()
            .await;
        let client = Client::new(&config);
        Self {
            client,
            table_prefix: table_prefix.to_string(),
            read_only,
        }
    }

    /// The rows of one table with these IDs, each in its ID's place, or `None` where there
    /// is no row. DynamoDB refuses a whole request that has an empty key or the same one
    /// twice, so neither is sent: an empty ID is answered `None`, and a repeated one with
    /// the same row each time.
    async fn get_records<R, T>(&self, name: &str, ids: &[T]) -> db::Result<Vec<Option<R>>>
    where
        T: AsRef<str> + Sync,
        R: HasID + Clone + 'static,
        Item: TryInto<R, Error = HydrationError>,
    {
        let mut seen = HashSet::new();
        let wanted: Vec<&str> = ids
            .iter()
            .map(AsRef::as_ref)
            .filter(|id| !id.is_empty() && seen.insert(*id))
            .collect();
        let mut results: HashMap<String, R> = HashMap::new();

        for chunk in wanted.chunks(100) {
            let keys = chunk
                .iter()
                .map(|id| HashMap::from([("id".to_string(), AttributeValue::S(id.to_string()))]))
                .collect();
            for item in self.batch_get_items(name, keys).await? {
                let rec: R = hydrate_item(item)?;
                results.insert(rec.id().to_string(), rec);
            }
        }

        Ok(ids
            .iter()
            .map(|id| results.get(id.as_ref()).cloned())
            .collect())
    }

    /// `BatchGetItem` for up to 100 primary keys of one table, in no particular order;
    /// a key with no row simply yields nothing.
    ///
    /// DynamoDB is allowed to return fewer items than requested — under throttling or
    /// when a response would exceed 16MB it defers the rest into `UnprocessedKeys`.
    /// Those keys must be re-requested, or the caller sees a row that exists as if it
    /// were missing.
    async fn batch_get_items(
        &self,
        name: &str,
        keys: Vec<HashMap<String, AttributeValue>>,
    ) -> db::Result<Vec<HashMap<String, AttributeValue>>> {
        let table_name = self.table_name(name);
        let mut pending = keys;
        let mut items = Vec::new();

        for attempt in 1..=BATCH_GET_MAX_ATTEMPTS {
            if attempt > 1 {
                tokio::time::sleep(batch_get_backoff(attempt - 1)).await;
            }

            let resp = self
                .client
                .batch_get_item()
                .request_items(
                    table_name.clone(),
                    KeysAndAttributes::builder()
                        .set_keys(Some(pending.clone()))
                        .build()
                        .map_err(|e| Error::Infrastructure(e.to_string()))?,
                )
                .return_consumed_capacity(ReturnConsumedCapacity::Total)
                .send()
                .await
                .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;

            batch_record_capacity(
                &format!("batch_get {name}"),
                resp.consumed_capacity(),
                CapKind::Read,
            );
            if let Some(mut responses) = resp.responses
                && let Some(found) = responses.remove(&table_name)
            {
                items.extend(found);
            }

            pending = unprocessed_keys_for(&table_name, resp.unprocessed_keys);
            if pending.is_empty() {
                return Ok(items);
            }
            tracing::warn!(
                table = %table_name,
                unprocessed = pending.len(),
                attempt,
                "batch_get returned unprocessed keys; retrying"
            );
        }

        // Returning nothing for these would be indistinguishable from the rows not
        // existing, so fail loudly instead.
        Err(Error::Infrastructure(format!(
            "batch_get {table_name}: {} key(s) still unprocessed after {BATCH_GET_MAX_ATTEMPTS} attempts",
            pending.len(),
        )))
    }
}

/// How many times a single `BatchGetItem` chunk is sent before giving up. Four retries
/// after the first attempt, which at the backoff below spans roughly 750ms — long enough
/// to ride out an ordinary throttle, short enough not to stall a request.
const BATCH_GET_MAX_ATTEMPTS: usize = 5;

/// Delay before retry number `retry` (1-based): 50ms doubling to a 1s ceiling.
fn batch_get_backoff(retry: usize) -> std::time::Duration {
    let ms = 50u64
        .saturating_mul(1u64 << retry.min(8).saturating_sub(1))
        .min(1000);
    std::time::Duration::from_millis(ms)
}

/// The keys DynamoDB deferred for our table, if any.
///
/// `UnprocessedKeys` is keyed by table name and is absent — not empty — when everything
/// was processed, so both shapes have to mean "nothing left to do".
fn unprocessed_keys_for(
    table_name: &str,
    unprocessed: Option<HashMap<String, KeysAndAttributes>>,
) -> Vec<HashMap<String, AttributeValue>> {
    unprocessed
        .and_then(|mut tables| tables.remove(table_name))
        .map(|ka| ka.keys)
        .unwrap_or_default()
}

enum CapKind {
    Read,
    Write,
}

fn record_capacity(desc: &str, cap: Option<&ConsumedCapacity>, kind: CapKind) {
    let rcu = cap.and_then(|c| c.read_capacity_units());
    let wcu = cap.and_then(|c| c.write_capacity_units());
    let (rcu, wcu) = if rcu.is_some() || wcu.is_some() {
        (rcu.unwrap_or(0.0), wcu.unwrap_or(0.0))
    } else {
        let total = cap.and_then(|c| c.capacity_units()).unwrap_or(0.0);
        match kind {
            CapKind::Read => (total, 0.0),
            CapKind::Write => (0.0, total),
        }
    };
    let _ = METRICS.try_with(|m| m.record(desc, rcu, wcu));
}

fn batch_record_capacity(desc: &str, caps: &[ConsumedCapacity], kind: CapKind) {
    let rcu_sum: f64 = caps.iter().filter_map(|c| c.read_capacity_units()).sum();
    let wcu_sum: f64 = caps.iter().filter_map(|c| c.write_capacity_units()).sum();
    let (rcu, wcu) = if rcu_sum > 0.0 || wcu_sum > 0.0 {
        (rcu_sum, wcu_sum)
    } else {
        let total: f64 = caps.iter().filter_map(|c| c.capacity_units()).sum();
        match kind {
            CapKind::Read => (total, 0.0),
            CapKind::Write => (0.0, total),
        }
    };
    let _ = METRICS.try_with(|m| m.record(desc, rcu, wcu));
}

fn hydrate_item<T>(raw: HashMap<String, AttributeValue>) -> HydrationResult<T>
where
    Item: TryInto<T, Error = HydrationError>,
{
    let item = Item(raw);
    let record_id = item.id().ok();
    item.try_into().map_err(|e| e.with_record_id(record_id))
}

/// Hydrate a page of rows, stopping at the first bad one.
///
/// This is the default because production read paths should fail loudly rather than
/// quietly serve a short list. Tools that need to survey every bad row in one pass want
/// [`hydrate_items_lenient`] instead.
fn hydrate_items<T>(items: Option<Vec<HashMap<String, AttributeValue>>>) -> HydrationResult<Vec<T>>
where
    Item: TryInto<T, Error = HydrationError>,
{
    items
        .unwrap_or_default()
        .into_iter()
        .map(hydrate_item)
        .collect()
}

/// Run a query to exhaustion, following DynamoDB's 1MB-per-page continuation key.
///
/// `build` is invoked once per page because the SDK's fluent builders are not `Clone`;
/// it must produce an identically-configured request every time. `ExclusiveStartKey` and
/// `ReturnConsumedCapacity` are applied by this helper, and capacity is recorded per page
/// so the metrics reflect the real cost of the full walk.
///
/// The loop breaks only when DynamoDB reports no continuation key. With a
/// `FilterExpression` a page can come back with zero items and still have more to read,
/// so breaking on an empty item list would silently truncate.
async fn query_all_items(
    op: &'static str,
    build: impl Fn() -> QueryFluentBuilder,
) -> db::Result<Vec<HashMap<String, AttributeValue>>> {
    let mut items: Vec<HashMap<String, AttributeValue>> = Vec::new();
    let mut exclusive_start_key: Option<HashMap<String, AttributeValue>> = None;

    loop {
        let mut builder = build().return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(esk) = exclusive_start_key.take() {
            builder = builder.set_exclusive_start_key(Some(esk));
        }

        let resp = builder
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(op, resp.consumed_capacity(), CapKind::Read);

        items.extend(resp.items.unwrap_or_default());
        exclusive_start_key = resp.last_evaluated_key;
        if exclusive_start_key.is_none() {
            return Ok(items);
        }
    }
}

/// `query_all_items`, hydrated into typed records.
async fn query_all<T>(
    op: &'static str,
    build: impl Fn() -> QueryFluentBuilder,
) -> db::Result<Vec<T>>
where
    Item: TryInto<T, Error = HydrationError>,
{
    Ok(hydrate_items(Some(query_all_items(op, build).await?))?)
}

/// Scan equivalent of [`query_all_items`]. Same 1MB paging rules apply.
async fn scan_all_items(
    op: &'static str,
    build: impl Fn() -> ScanFluentBuilder,
) -> db::Result<Vec<HashMap<String, AttributeValue>>> {
    let mut items: Vec<HashMap<String, AttributeValue>> = Vec::new();
    let mut exclusive_start_key: Option<HashMap<String, AttributeValue>> = None;

    loop {
        let mut builder = build().return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(esk) = exclusive_start_key.take() {
            builder = builder.set_exclusive_start_key(Some(esk));
        }

        let resp = builder
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(op, resp.consumed_capacity(), CapKind::Read);

        items.extend(resp.items.unwrap_or_default());
        exclusive_start_key = resp.last_evaluated_key;
        if exclusive_start_key.is_none() {
            return Ok(items);
        }
    }
}

/// `scan_all_items`, hydrated into typed records.
async fn scan_all<T>(op: &'static str, build: impl Fn() -> ScanFluentBuilder) -> db::Result<Vec<T>>
where
    Item: TryInto<T, Error = HydrationError>,
{
    Ok(hydrate_items(Some(scan_all_items(op, build).await?))?)
}

#[cfg(test)]
mod record_sync_tests;
#[cfg(test)]
mod search_tests;
