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
use std::collections::HashMap;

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

/// The item for a new equipment log entry. An absent `from_status`, `created_by` or
/// empty comment is omitted rather than stored as Null.
fn equipment_log_item(entry: &db::EquipmentLogEntry) -> HashMap<String, AttributeValue> {
    let mut item = HashMap::from([
        ("id".to_string(), AttributeValue::S(entry.id.clone())),
        (
            "equipment_id".to_string(),
            AttributeValue::S(entry.equipment_id.clone()),
        ),
        (
            "location_id".to_string(),
            AttributeValue::S(entry.location_id.clone()),
        ),
        (
            "kind".to_string(),
            AttributeValue::S(entry.kind.as_str().to_string()),
        ),
        (
            "status".to_string(),
            AttributeValue::S(entry.status.clone()),
        ),
        (
            "created_at".to_string(),
            AttributeValue::N(entry.created_at.to_string()),
        ),
        (
            "created_us".to_string(),
            AttributeValue::N(entry.created_us.to_string()),
        ),
    ]);
    if let Some(from) = &entry.from_status {
        item.insert("from_status".to_string(), AttributeValue::S(from.clone()));
    }
    if !entry.comment.is_empty() {
        item.insert(
            "comment".to_string(),
            AttributeValue::S(entry.comment.clone()),
        );
    }
    if let Some(by) = &entry.created_by {
        item.insert("created_by".to_string(), AttributeValue::S(by.clone()));
    }
    item
}

/// An `UpdateExpression` built up one attribute at a time, every attribute name aliased
/// (`#name`) so none can collide with a DynamoDB reserved word. `set_or_remove` is the
/// "omit, don't write Null" rule from CLAUDE.md: an absent optional is REMOVEd.
#[derive(Default)]
struct UpdateExpr {
    sets: Vec<String>,
    removes: Vec<String>,
    names: HashMap<String, String>,
    values: HashMap<String, AttributeValue>,
}

impl UpdateExpr {
    fn set(&mut self, attr: &str, value: AttributeValue) {
        self.names.insert(format!("#{attr}"), attr.to_string());
        self.values.insert(format!(":{attr}"), value);
        self.sets.push(format!("#{attr} = :{attr}"));
    }

    fn remove(&mut self, attr: &str) {
        self.names.insert(format!("#{attr}"), attr.to_string());
        self.removes.push(format!("#{attr}"));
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

/// The `id` of the row that reserves an email for one user. See [`Handler::put_with_guard`].
const EMAIL_GUARD_PREFIX: &str = "email#";
/// The `id` of the row that reserves a user's one person in an instance.
const PERSON_GUARD_PREFIX: &str = "user_instance#";

/// The `id` of the guard row for a user's person in an instance. It holds the person's ID
/// as `person_id` (rows from before that was added don't).
fn person_guard_id(user_id: &str, instance_id: &str) -> String {
    format!("{PERSON_GUARD_PREFIX}{user_id}#{instance_id}")
}

fn location_member_item(member: &db::LocationMember) -> HashMap<String, AttributeValue> {
    HashMap::from([
        (
            "location_id".to_string(),
            AttributeValue::S(member.location_id.clone()),
        ),
        (
            "person_id".to_string(),
            AttributeValue::S(member.person_id.clone()),
        ),
        (
            "user_id".to_string(),
            AttributeValue::S(member.user_id.clone()),
        ),
        (
            "instance_id".to_string(),
            AttributeValue::S(member.instance_id.clone()),
        ),
        (
            "role".to_string(),
            AttributeValue::S(member.role.as_str().to_string()),
        ),
        (
            "created_at".to_string(),
            AttributeValue::N(member.created_at.to_string()),
        ),
        (
            "updated_at".to_string(),
            AttributeValue::N(member.updated_at.to_string()),
        ),
    ])
}

impl TryInto<db::Instance> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Instance, Self::Error> {
        Ok(db::Instance {
            id: self.id()?,
            name: self
                .string_field("name")?
                .ok_or_else(|| anyhow!("Instance missing name"))?,
            // Unknown names are skipped rather than failing the row, so rolling the API
            // back past a new feature doesn't break every request that reads instances.
            features: self
                .string_list_field("features")?
                .iter()
                .filter_map(|f| db::InstanceFeature::parse(f))
                .collect(),
            signup_email_domains: self
                .string_list_field("signup_email_domains")?
                .into_iter()
                .map(|d| d.to_lowercase())
                .collect(),
            join_instructions: self.string_field("join_instructions")?,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Instance missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Instance missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<User> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<User, Self::Error> {
        Ok(User {
            id: self.id()?,
            email: self
                .string_field("email")?
                .ok_or_else(|| anyhow!("User missing email"))?,
            enabled: self.bool_field("enabled")?.unwrap_or(true),
            is_super: self.bool_field("super")?.unwrap_or(false),
            is_dev: self.bool_field("is_dev")?.unwrap_or(false),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("User missing created_at"))? as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("User missing updated_at"))? as u64,
        })
    }
}

impl TryInto<Person> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<Person, Self::Error> {
        Ok(Person {
            id: self.id()?,
            user_id: self
                .string_field("user_id")?
                .ok_or_else(|| anyhow!("Person missing user_id"))?,
            instance_id: self
                .string_field("instance_id")?
                .ok_or_else(|| anyhow!("Person missing instance_id"))?,
            name: self.string_field("name")?.unwrap_or_default(),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Person missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Person missing updated_at"))?
                as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
        })
    }
}

impl TryInto<Location> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<Location, Self::Error> {
        Ok(Location {
            id: self.id()?,
            instance_id: self
                .string_field("instance_id")?
                .ok_or_else(|| anyhow!("Location missing instance_id"))?,
            name: self
                .string_field("name")?
                .unwrap_or(format!("Unnamed location {}", self.id()?)),
            enabled: self.bool_field("enabled")?.unwrap_or(true),
            sop_notes: {
                let mut notes = std::collections::BTreeMap::new();
                for place in db::SopPlace::ALL {
                    if let Some(id) = self.string_field(place.attribute())? {
                        notes.insert(place, id);
                    }
                }
                notes
            },
            created_by_person_id: self.string_field("created_by_person_id")?,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Location missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Location missing updated_at"))?
                as u64,
        })
    }
}

fn role_field(item: &Item) -> Result<db::LocationRole, HydrationError> {
    let role = item
        .string_field("role")?
        .ok_or_else(|| anyhow!("Row missing role"))?;
    Ok(db::LocationRole::parse(&role).ok_or_else(|| anyhow!("Unknown role {role}"))?)
}

impl TryInto<db::LocationMember> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::LocationMember, Self::Error> {
        Ok(db::LocationMember {
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Member missing location_id"))?,
            person_id: self
                .string_field("person_id")?
                .ok_or_else(|| anyhow!("Member missing person_id"))?,
            user_id: self
                .string_field("user_id")?
                .ok_or_else(|| anyhow!("Member missing user_id"))?,
            instance_id: self
                .string_field("instance_id")?
                .ok_or_else(|| anyhow!("Member missing instance_id"))?,
            role: role_field(&self)?,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Member missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Member missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::LocationInvite> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::LocationInvite, Self::Error> {
        Ok(db::LocationInvite {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Invite missing location_id"))?,
            instance_id: self
                .string_field("instance_id")?
                .ok_or_else(|| anyhow!("Invite missing instance_id"))?,
            email: self
                .string_field("email")?
                .ok_or_else(|| anyhow!("Invite missing email"))?,
            email_key: self
                .string_field("email_key")?
                .ok_or_else(|| anyhow!("Invite missing email_key"))?,
            role: role_field(&self)?,
            invited_by_person_id: self.string_field("invited_by_person_id")?,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Invite missing created_at"))?
                as u64,
            expires_at: self
                .i64_field("expires_at")?
                .ok_or_else(|| anyhow!("Invite missing expires_at"))?
                as u64,
        })
    }
}

impl TryInto<db::LocationJoinCode> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::LocationJoinCode, Self::Error> {
        Ok(db::LocationJoinCode {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Join code missing location_id"))?,
            instance_id: self
                .string_field("instance_id")?
                .ok_or_else(|| anyhow!("Join code missing instance_id"))?,
            created_by_person_id: self
                .string_field("created_by_person_id")?
                .ok_or_else(|| anyhow!("Join code missing created_by_person_id"))?,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Join code missing created_at"))?
                as u64,
            expires_at: self
                .i64_field("expires_at")?
                .ok_or_else(|| anyhow!("Join code missing expires_at"))?
                as u64,
        })
    }
}

impl TryInto<db::LocationJoinRequest> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::LocationJoinRequest, Self::Error> {
        Ok(db::LocationJoinRequest {
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Join request missing location_id"))?,
            person_id: self
                .string_field("person_id")?
                .ok_or_else(|| anyhow!("Join request missing person_id"))?,
            user_id: self
                .string_field("user_id")?
                .ok_or_else(|| anyhow!("Join request missing user_id"))?,
            instance_id: self
                .string_field("instance_id")?
                .ok_or_else(|| anyhow!("Join request missing instance_id"))?,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Join request missing created_at"))?
                as u64,
        })
    }
}

impl TryInto<LoginCode> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<LoginCode, Self::Error> {
        Ok(LoginCode {
            email: self
                .string_field("email")?
                .ok_or_else(|| anyhow!("LoginCode missing email"))?,
            code_hash: self
                .string_field("code_hash")?
                .ok_or_else(|| anyhow!("LoginCode missing code_hash"))?,
            expires_at: self
                .i64_field("expires_at")?
                .ok_or_else(|| anyhow!("LoginCode missing expires_at"))?
                as u64,
            attempts: self.i64_field("attempts")?.unwrap_or(0) as u64,
            last_sent_at: self
                .i64_field("last_sent_at")?
                .ok_or_else(|| anyhow!("LoginCode missing last_sent_at"))?
                as u64,
        })
    }
}

impl TryInto<OAuthGrant> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<OAuthGrant, Self::Error> {
        Ok(OAuthGrant {
            id: self.id()?,
            user_id: self
                .string_field("user_id")?
                .ok_or_else(|| anyhow!("OAuthGrant missing user_id"))?,
            client_id: self
                .string_field("client_id")?
                .ok_or_else(|| anyhow!("OAuthGrant missing client_id"))?,
            client_name: self.string_field("client_name")?.unwrap_or_default(),
            redirect_uri: self
                .string_field("redirect_uri")?
                .ok_or_else(|| anyhow!("OAuthGrant missing redirect_uri"))?,
            resource: self
                .string_field("resource")?
                .ok_or_else(|| anyhow!("OAuthGrant missing resource"))?,
            scope: self
                .string_field("scope")?
                .ok_or_else(|| anyhow!("OAuthGrant missing scope"))?,
            access_token_hash: self
                .string_field("access_token_hash")?
                .ok_or_else(|| anyhow!("OAuthGrant missing access_token_hash"))?,
            access_expires_at: self
                .i64_field("access_expires_at")?
                .ok_or_else(|| anyhow!("OAuthGrant missing access_expires_at"))?
                as u64,
            refresh_token_hash: self
                .string_field("refresh_token_hash")?
                .ok_or_else(|| anyhow!("OAuthGrant missing refresh_token_hash"))?,
            refresh_expires_at: self
                .i64_field("refresh_expires_at")?
                .ok_or_else(|| anyhow!("OAuthGrant missing refresh_expires_at"))?
                as u64,
            expires_at: self
                .i64_field("expires_at")?
                .ok_or_else(|| anyhow!("OAuthGrant missing expires_at"))?
                as u64,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("OAuthGrant missing created_at"))?
                as u64,
            last_used_at: self.i64_field("last_used_at")?.map(|i| i as u64),
        })
    }
}

/// The attribute a passkey's owner is stored under (its GSI is `<attribute>-index`),
/// and the owner's ID.
fn passkey_owner_key(owner: &db::PasskeyOwner) -> (&'static str, &str) {
    match owner {
        db::PasskeyOwner::User(id) => ("user_id", id),
    }
}

impl TryInto<WebauthnCredential> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<WebauthnCredential, Self::Error> {
        Ok(WebauthnCredential {
            owner: match (
                self.string_field("user_id")?,
                self.string_field("person_id")?,
            ) {
                (Some(user_id), _) => db::PasskeyOwner::User(user_id),
                (None, _) => {
                    return Err(
                        anyhow!("WebauthnCredential has neither user_id nor person_id").into(),
                    );
                }
            },
            id: self.id()?,
            name: self
                .string_field("name")?
                .ok_or_else(|| anyhow!("WebauthnCredential missing name"))?,
            passkey_json: self
                .string_field("passkey_json")?
                .ok_or_else(|| anyhow!("WebauthnCredential missing passkey_json"))?,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("WebauthnCredential missing created_at"))?
                as u64,
            last_used_at: self.i64_field("last_used_at")?.map(|i| i as u64),
        })
    }
}

impl TryInto<EphemeralState> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<EphemeralState, Self::Error> {
        Ok(EphemeralState {
            id: self.id()?,
            kind: self
                .string_field("kind")?
                .ok_or_else(|| anyhow!("EphemeralState missing kind"))?,
            payload: self
                .string_field("payload")?
                .ok_or_else(|| anyhow!("EphemeralState missing payload"))?,
            expires_at: self
                .i64_field("expires_at")?
                .ok_or_else(|| anyhow!("EphemeralState missing expires_at"))?
                as u64,
        })
    }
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

impl TryInto<db::Task> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Task, Self::Error> {
        let recurrence = match (
            self.i64_field("recurrence_every")?,
            self.string_field("recurrence_unit")?,
        ) {
            (Some(every), Some(unit)) => Some(db::TaskRecurrence {
                every: u32::try_from(every)
                    .map_err(|_| anyhow!("Invalid recurrence_every {every}"))?,
                unit: db::TaskRecurrenceUnit::parse(&unit)
                    .ok_or_else(|| anyhow!("Invalid recurrence_unit {unit:?}"))?,
            }),
            (None, None) => None,
            _ => return Err(anyhow!("Task has only half a recurrence").into()),
        };
        Ok(db::Task {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Task missing location_id"))?,
            list_id: self.string_field("list_id")?,
            title: self.string_field("title")?.unwrap_or_default(),
            description: self.string_field("description")?,
            due_date: date_field(&self, "due_date")?,
            show_date: date_field(&self, "show_date")?
                .ok_or_else(|| anyhow!("Task missing show_date"))?,
            recurrence,
            assignee_ids: self.string_set_field("assignee_ids")?,
            photo_asset_ids: self.string_list_field("photo_asset_ids")?,
            note_ids: self.string_list_field("note_ids")?,
            open: self.has_field("open_location_id"),
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            completed_at: self.i64_field("completed_at")?.map(|i| i as u64),
            completed_by: self.string_field("completed_by")?,
            last_completed_at: self.i64_field("last_completed_at")?.map(|i| i as u64),
            last_completed_by: self.string_field("last_completed_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Task missing created_at"))? as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Task missing updated_at"))? as u64,
        })
    }
}

impl TryInto<db::TaskList> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::TaskList, Self::Error> {
        Ok(db::TaskList {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("TaskList missing location_id"))?,
            name: self.string_field("name")?.unwrap_or_default(),
            created_by: self.string_field("created_by")?,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("TaskList missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("TaskList missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::Note> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Note, Self::Error> {
        Ok(db::Note {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Note missing location_id"))?,
            folder_id: self.string_field("folder_id")?,
            title: self.string_field("title")?.unwrap_or_default(),
            content: self.string_field("content")?.unwrap_or_default(),
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Note missing created_at"))? as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Note missing updated_at"))? as u64,
        })
    }
}

impl TryInto<db::NoteFolder> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::NoteFolder, Self::Error> {
        Ok(db::NoteFolder {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("NoteFolder missing location_id"))?,
            name: self.string_field("name")?.unwrap_or_default(),
            created_by: self.string_field("created_by")?,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("NoteFolder missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("NoteFolder missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::EquipmentReservation> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::EquipmentReservation, Self::Error> {
        Ok(db::EquipmentReservation {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("EquipmentReservation missing location_id"))?,
            equipment_ids: self.string_set_field("equipment_ids")?,
            start_time: self
                .i64_field("start_time")?
                .ok_or_else(|| anyhow!("EquipmentReservation missing start_time"))?
                as u64,
            end_time: self
                .i64_field("end_time")?
                .ok_or_else(|| anyhow!("EquipmentReservation missing end_time"))?
                as u64,
            // Reservations made before they could be for several members hold one
            // person ID in `reserved_for_person_id`; the next edit moves it to the set.
            reserved_for_person_ids: {
                let ids = self.string_set_field("reserved_for_person_ids")?;
                if ids.is_empty() {
                    self.string_field("reserved_for_person_id")?
                        .into_iter()
                        .collect()
                } else {
                    ids
                }
            },
            reserved_for_text: self.string_field("reserved_for_text")?,
            description: self.string_field("description")?.unwrap_or_default(),
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("EquipmentReservation missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("EquipmentReservation missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::MapPin> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::MapPin, Self::Error> {
        Ok(db::MapPin {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("MapPin missing location_id"))?,
            layer_id: self.string_field("layer_id")?,
            pin_type: self.string_field("pin_type")?,
            title: self.string_field("title")?.unwrap_or_default(),
            latitude: self
                .f64_field("latitude")?
                .ok_or_else(|| anyhow!("MapPin missing latitude"))?,
            longitude: self
                .f64_field("longitude")?
                .ok_or_else(|| anyhow!("MapPin missing longitude"))?,
            address: self.string_field("address")?.unwrap_or_default(),
            note: self.string_field("note")?.unwrap_or_default(),
            photo_asset_ids: self.string_list_field("photo_asset_ids")?,
            note_ids: self.string_list_field("note_ids")?,
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("MapPin missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("MapPin missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::MapLayer> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::MapLayer, Self::Error> {
        Ok(db::MapLayer {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("MapLayer missing location_id"))?,
            name: self.string_field("name")?.unwrap_or_default(),
            created_by: self.string_field("created_by")?,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("MapLayer missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("MapLayer missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::Calendar> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Calendar, Self::Error> {
        Ok(db::Calendar {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Calendar missing location_id"))?,
            name: self.string_field("name")?.unwrap_or_default(),
            color: self
                .string_field("color")?
                .ok_or_else(|| anyhow!("Calendar missing color"))?,
            created_by: self.string_field("created_by")?,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Calendar missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Calendar missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::CalendarEvent> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::CalendarEvent, Self::Error> {
        use crate::calendar::{Recurrence, Repeat, Timing};
        // An all-day event has dates; a timed one has instants.
        let timing = match date_field(&self, "start_date")? {
            Some(start) => Timing::AllDay {
                start,
                end: date_field(&self, "end_date")?.unwrap_or(start),
            },
            None => Timing::Timed {
                start: self
                    .i64_field("start_time")?
                    .ok_or_else(|| anyhow!("CalendarEvent missing start_time"))?
                    as u64,
                end: self
                    .i64_field("end_time")?
                    .ok_or_else(|| anyhow!("CalendarEvent missing end_time"))?
                    as u64,
            },
        };
        let recurrence = match self.string_field("repeat")? {
            Some(r) => Some(Recurrence {
                repeat: Repeat::parse(&r)
                    .ok_or_else(|| anyhow!("CalendarEvent has unknown repeat {r:?}"))?,
                until: date_field(&self, "repeat_until")?,
            }),
            None => None,
        };
        Ok(db::CalendarEvent {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("CalendarEvent missing location_id"))?,
            calendar_id: self.string_field("calendar_id")?,
            title: self.string_field("title")?.unwrap_or_default(),
            description: self.string_field("description")?.unwrap_or_default(),
            timing,
            recurrence,
            last_end: self
                .i64_field("last_end")?
                .ok_or_else(|| anyhow!("CalendarEvent missing last_end"))?
                as u64,
            note_ids: self.string_list_field("note_ids")?,
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("CalendarEvent missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("CalendarEvent missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::Meeting> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Meeting, Self::Error> {
        Ok(db::Meeting {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Meeting missing location_id"))?,
            title: self.string_field("title")?.unwrap_or_default(),
            description: self.string_field("description")?.unwrap_or_default(),
            starts_at: self
                .i64_field("starts_at")?
                .ok_or_else(|| anyhow!("Meeting missing starts_at"))? as u64,
            started_at: self.i64_field("started_at")?.map(|i| i as u64),
            finished_at: self.i64_field("finished_at")?.map(|i| i as u64),
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Meeting missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Meeting missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::AgendaItem> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::AgendaItem, Self::Error> {
        Ok(db::AgendaItem {
            id: self.id()?,
            meeting_id: self
                .string_field("meeting_id")?
                .ok_or_else(|| anyhow!("AgendaItem missing meeting_id"))?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("AgendaItem missing location_id"))?,
            text: self.string_field("text")?.unwrap_or_default(),
            presenter_id: self
                .string_field("presenter_id")?
                .ok_or_else(|| anyhow!("AgendaItem missing presenter_id"))?,
            position: self
                .i64_field("position")?
                .ok_or_else(|| anyhow!("AgendaItem missing position"))?
                as u64,
            task_ids: self.string_list_field("task_ids")?,
            equipment_ids: self.string_list_field("equipment_ids")?,
            on_call_role_ids: self.string_list_field("on_call_role_ids")?,
            photo_asset_ids: self.string_list_field("photo_asset_ids")?,
            note_ids: self.string_list_field("note_ids")?,
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("AgendaItem missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("AgendaItem missing updated_at"))?
                as u64,
        })
    }
}

/// The timing and recurrence attributes of an event: each `Some` is set, each `None`
/// removed (or, on a put, left off), so changing between timed and all day leaves no
/// stale pair behind.
fn calendar_event_schedule(
    timing: crate::calendar::Timing,
    recurrence: Option<crate::calendar::Recurrence>,
) -> [(&'static str, Option<AttributeValue>); 7] {
    use crate::calendar::Timing;
    let (start_time, end_time, start_date, end_date) = match timing {
        Timing::Timed { start, end } => (
            Some(AttributeValue::N(start.to_string())),
            Some(AttributeValue::N(end.to_string())),
            None,
            None,
        ),
        Timing::AllDay { start, end } => {
            (None, None, Some(date_value(start)), Some(date_value(end)))
        }
    };
    let last_end = crate::calendar::last_end(timing, recurrence);
    [
        ("start_time", start_time),
        ("end_time", end_time),
        ("start_date", start_date),
        ("end_date", end_date),
        (
            "repeat",
            recurrence.map(|r| AttributeValue::S(r.repeat.as_str().to_string())),
        ),
        (
            "repeat_until",
            recurrence.and_then(|r| r.until).map(date_value),
        ),
        ("last_end", Some(AttributeValue::N(last_end.to_string()))),
    ]
}

impl TryInto<db::LocationShare> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::LocationShare, Self::Error> {
        let number = |field: &str| -> Result<u64, HydrationError> {
            Ok(self
                .i64_field(field)?
                .ok_or_else(|| anyhow!("LocationShare missing {field}"))? as u64)
        };
        Ok(db::LocationShare {
            person_id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("LocationShare missing location_id"))?,
            position: db::SharedPosition {
                latitude: self
                    .f64_field("latitude")?
                    .ok_or_else(|| anyhow!("LocationShare missing latitude"))?,
                longitude: self
                    .f64_field("longitude")?
                    .ok_or_else(|| anyhow!("LocationShare missing longitude"))?,
                accuracy: self.f64_field("accuracy")?,
                altitude: self.f64_field("altitude")?,
                altitude_accuracy: self.f64_field("altitude_accuracy")?,
                heading: self.f64_field("heading")?,
                speed: self.f64_field("speed")?,
                recorded_at: number("recorded_at")?,
            },
            interval_secs: number("interval_secs")?,
            started_at: number("started_at")?,
            ends_at: number("ends_at")?,
            updated_at: number("updated_at")?,
            expires_at: number("expires_at")?,
        })
    }
}

impl TryInto<db::Availability> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Availability, Self::Error> {
        let required = |field: &str| -> Result<String, HydrationError> {
            Ok(self
                .string_field(field)?
                .ok_or_else(|| anyhow!("Availability missing {field}"))?)
        };
        // A status this build doesn't know reads as no answer.
        let status = |field: &str| -> Result<Option<db::AvailabilityStatus>, HydrationError> {
            Ok(self
                .string_field(field)?
                .and_then(|s| db::AvailabilityStatus::parse(&s)))
        };
        let date = required("date")?;
        Ok(db::Availability {
            location_id: required("location_id")?,
            person_id: required("person_id")?,
            date: crate::availability::parse_date(&date)
                .map_err(|e| anyhow!("Availability has a bad date: {e}"))?,
            day: status("day")?,
            night: status("night")?,
            note: self.string_field("note")?.unwrap_or_default(),
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Availability missing updated_at"))?
                as u64,
            expires_at: self
                .i64_field("expires_at")?
                .ok_or_else(|| anyhow!("Availability missing expires_at"))?
                as u64,
        })
    }
}

/// The `sk` of an availability row: its date, then whose it is, so a location's rows
/// sort by date.
fn availability_sk(date: chrono::NaiveDate, person_id: &str) -> String {
    format!("{}#{person_id}", crate::availability::format_date(date))
}

impl TryInto<db::NotificationRecord> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::NotificationRecord, Self::Error> {
        let required = |field: &str| -> Result<String, HydrationError> {
            Ok(self
                .string_field(field)?
                .ok_or_else(|| anyhow!("Notification missing {field}"))?)
        };
        let number = |field: &str| -> Result<u64, HydrationError> {
            Ok(self
                .i64_field(field)?
                .ok_or_else(|| anyhow!("Notification missing {field}"))? as u64)
        };
        Ok(db::NotificationRecord {
            person_id: required("person_id")?,
            sk: required("sk")?,
            notification_id: required("notification_id")?,
            source: required("source")?,
            kind: required("kind")?,
            location_id: self.string_field("location_id")?,
            actor_person_id: self.string_field("actor_person_id")?,
            title: required("title")?,
            body: self.string_field("body")?,
            target_type: self.string_field("target_type")?,
            target_id: self.string_field("target_id")?,
            created_at: number("created_at")?,
            read_at: self.i64_field("read_at")?.map(|n| n as u64),
            expires_at: number("expires_at")?,
        })
    }
}

/// Read a required field of an `asset`, `asset_ref` or `photo` row, naming the row kind
/// if it is missing.
fn asset_field<T>(kind: &str, field: &str, value: Option<T>) -> Result<T, HydrationError> {
    Ok(value.ok_or_else(|| anyhow!("{kind} row missing {field}"))?)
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

impl TryInto<db::Asset> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Asset, Self::Error> {
        let s = |field: &str| -> Result<String, HydrationError> {
            asset_field("Asset", field, self.string_field(field)?)
        };
        let n = |field: &str| -> Result<u64, HydrationError> {
            Ok(asset_field("Asset", field, self.opt_i64_field(field)?)? as u64)
        };
        let opt_n = |field: &str| -> Result<Option<u64>, HydrationError> {
            Ok(self.opt_i64_field(field)?.map(|i| i as u64))
        };
        let opt_dim = |field: &str| -> Result<Option<u32>, HydrationError> {
            Ok(opt_n(field)?.and_then(|i| u32::try_from(i).ok()))
        };
        let kind = s("kind")?;
        let status = s("status")?;
        Ok(db::Asset {
            id: self.id()?,
            location_id: s("location_id")?,
            kind: db::AssetKind::parse(&kind)
                .ok_or_else(|| anyhow!("Asset has unknown kind {kind}"))?,
            status: db::AssetStatus::parse(&status)
                .ok_or_else(|| anyhow!("Asset has unknown status {status}"))?,
            content_type: s("content_type")?,
            byte_size: n("byte_size")?,
            original_filename: self.string_field("original_filename")?,
            width: opt_dim("width")?,
            height: opt_dim("height")?,
            taken_at: opt_n("taken_at")?,
            camera_make: self.string_field("camera_make")?,
            camera_model: self.string_field("camera_model")?,
            created_by: s("created_by")?,
            created_at: n("created_at")?,
            completed_at: opt_n("completed_at")?,
            expires_at: opt_n("expires_at")?,
        })
    }
}

impl TryInto<db::AssetRef> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::AssetRef, Self::Error> {
        let s = |field: &str| -> Result<String, HydrationError> {
            asset_field("AssetRef", field, self.string_field(field)?)
        };
        Ok(db::AssetRef {
            asset_id: s("asset_id")?,
            owner: s("owner")?,
            location_id: s("location_id")?,
            created_at: asset_field("AssetRef", "created_at", self.opt_i64_field("created_at")?)?
                as u64,
        })
    }
}

impl TryInto<db::NoteRef> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::NoteRef, Self::Error> {
        let s = |field: &str| -> Result<String, HydrationError> {
            asset_field("NoteRef", field, self.string_field(field)?)
        };
        Ok(db::NoteRef {
            note_id: s("note_id")?,
            owner: s("owner")?,
            location_id: s("location_id")?,
            created_at: asset_field("NoteRef", "created_at", self.opt_i64_field("created_at")?)?
                as u64,
        })
    }
}

impl TryInto<db::Photo> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Photo, Self::Error> {
        let s = |field: &str| -> Result<String, HydrationError> {
            asset_field("Photo", field, self.string_field(field)?)
        };
        let n = |field: &str| -> Result<u64, HydrationError> {
            Ok(asset_field("Photo", field, self.opt_i64_field(field)?)? as u64)
        };
        let opt_n = |field: &str| -> Result<Option<u64>, HydrationError> {
            Ok(self.opt_i64_field(field)?.map(|i| i as u64))
        };
        Ok(db::Photo {
            id: self.id()?,
            location_id: s("location_id")?,
            asset_id: s("asset_id")?,
            created_by: s("created_by")?,
            created_at: n("created_at")?,
            taken_at: opt_n("taken_at")?,
            expires_at: n("expires_at")?,
            visible_location_id: self.string_field("visible_location_id")?,
            hidden_at: opt_n("hidden_at")?,
            hidden_by: self.string_field("hidden_by")?,
            deleted: opt_n("deleted")?,
            version: opt_n("v")?.unwrap_or(1),
        })
    }
}

/// The item for an asset. Absent optionals are omitted, never Null; `expires_at` (the
/// TTL) is present only while the asset is pending.
fn asset_item(asset: &db::Asset) -> HashMap<String, AttributeValue> {
    let s = |v: &str| AttributeValue::S(v.to_string());
    let n = |v: u64| AttributeValue::N(v.to_string());
    let mut item = HashMap::from([
        ("id".to_string(), s(&asset.id)),
        ("location_id".to_string(), s(&asset.location_id)),
        ("kind".to_string(), s(asset.kind.as_str())),
        ("status".to_string(), s(asset.status.as_str())),
        ("content_type".to_string(), s(&asset.content_type)),
        ("byte_size".to_string(), n(asset.byte_size)),
        ("created_by".to_string(), s(&asset.created_by)),
        ("created_at".to_string(), n(asset.created_at)),
    ]);
    let optional_text = [
        ("original_filename", &asset.original_filename),
        ("camera_make", &asset.camera_make),
        ("camera_model", &asset.camera_model),
    ];
    for (name, value) in optional_text {
        if let Some(value) = value {
            item.insert(name.to_string(), s(value));
        }
    }
    let optional_number = [
        ("width", asset.width.map(u64::from)),
        ("height", asset.height.map(u64::from)),
        ("taken_at", asset.taken_at),
        ("completed_at", asset.completed_at),
        ("expires_at", asset.expires_at),
    ];
    for (name, value) in optional_number {
        if let Some(value) = value {
            item.insert(name.to_string(), n(value));
        }
    }
    item
}

fn asset_ref_item(asset_ref: &db::AssetRef) -> HashMap<String, AttributeValue> {
    HashMap::from([
        (
            "asset_id".to_string(),
            AttributeValue::S(asset_ref.asset_id.clone()),
        ),
        (
            "owner".to_string(),
            AttributeValue::S(asset_ref.owner.clone()),
        ),
        (
            "location_id".to_string(),
            AttributeValue::S(asset_ref.location_id.clone()),
        ),
        (
            "created_at".to_string(),
            AttributeValue::N(asset_ref.created_at.to_string()),
        ),
    ])
}

fn note_ref_item(note_ref: &db::NoteRef) -> HashMap<String, AttributeValue> {
    HashMap::from([
        (
            "note_id".to_string(),
            AttributeValue::S(note_ref.note_id.clone()),
        ),
        (
            "owner".to_string(),
            AttributeValue::S(note_ref.owner.clone()),
        ),
        (
            "location_id".to_string(),
            AttributeValue::S(note_ref.location_id.clone()),
        ),
        (
            "created_at".to_string(),
            AttributeValue::N(note_ref.created_at.to_string()),
        ),
    ])
}

/// The item for a photo. `visible_location_id` is present only while it is visible and
/// `sweep` only until it is swept, which is what keeps those two indexes sparse; other
/// absent optionals are omitted, never Null.
fn photo_item(photo: &db::Photo) -> HashMap<String, AttributeValue> {
    let s = |v: &str| AttributeValue::S(v.to_string());
    let n = |v: u64| AttributeValue::N(v.to_string());
    let mut item = HashMap::from([
        ("id".to_string(), s(&photo.id)),
        ("location_id".to_string(), s(&photo.location_id)),
        ("asset_id".to_string(), s(&photo.asset_id)),
        ("created_by".to_string(), s(&photo.created_by)),
        ("created_at".to_string(), n(photo.created_at)),
        ("sort_key".to_string(), s(&photo.sort_key())),
        ("expires_at".to_string(), n(photo.expires_at)),
        ("v".to_string(), n(photo.version)),
    ]);
    if photo.deleted.is_none() {
        item.insert("sweep".to_string(), s("1"));
    }
    if let Some(visible) = &photo.visible_location_id {
        item.insert("visible_location_id".to_string(), s(visible));
    }
    for (name, value) in [
        ("taken_at", photo.taken_at),
        ("hidden_at", photo.hidden_at),
        ("deleted", photo.deleted),
    ] {
        if let Some(value) = value {
            item.insert(name.to_string(), n(value));
        }
    }
    if let Some(by) = &photo.hidden_by {
        item.insert("hidden_by".to_string(), s(by));
    }
    item
}

/// The `count` of a daily counter item (see SCHEMA.md), or `None` if it has none.
fn counter_count(item: HashMap<String, AttributeValue>) -> Option<u64> {
    item.get("count")?.as_n().ok()?.parse().ok()
}

/// The `ExclusiveStartKey` for continuing a `visible_location_id-sort_key-index` query
/// after the photo with this `sort_key`: a global secondary index needs the table's key
/// as well as its own.
fn visible_photo_start_key(
    location_id: &str,
    sort_key: &str,
) -> db::Result<HashMap<String, AttributeValue>> {
    let id = db::photo_id_from_sort_key(sort_key)
        .ok_or_else(|| Error::TypeConversion(format!("Invalid photo cursor {sort_key:?}")))?;
    Ok(HashMap::from([
        ("id".to_string(), AttributeValue::S(id.to_string())),
        (
            "visible_location_id".to_string(),
            AttributeValue::S(location_id.to_string()),
        ),
        (
            "sort_key".to_string(),
            AttributeValue::S(sort_key.to_string()),
        ),
    ]))
}

/// The item for a notification. `unread_person_id` is present only while unread, which is
/// what keeps `unread-index` sparse; other absent optionals are omitted, never Null.
fn notification_item(n: &db::NotificationRecord) -> HashMap<String, AttributeValue> {
    let s = |v: &str| AttributeValue::S(v.to_string());
    let num = |v: u64| AttributeValue::N(v.to_string());
    let mut item = HashMap::from([
        ("person_id".to_string(), s(&n.person_id)),
        ("sk".to_string(), s(&n.sk)),
        ("notification_id".to_string(), s(&n.notification_id)),
        ("source".to_string(), s(&n.source)),
        ("kind".to_string(), s(&n.kind)),
        ("title".to_string(), s(&n.title)),
        ("created_at".to_string(), num(n.created_at)),
        ("expires_at".to_string(), num(n.expires_at)),
    ]);
    let optional = [
        ("location_id", &n.location_id),
        ("actor_person_id", &n.actor_person_id),
        ("body", &n.body),
        ("target_type", &n.target_type),
        ("target_id", &n.target_id),
    ];
    for (attr, value) in optional {
        if let Some(value) = value {
            item.insert(attr.to_string(), s(value));
        }
    }
    match n.read_at {
        Some(at) => {
            item.insert("read_at".to_string(), num(at));
        }
        None => {
            item.insert("unread_person_id".to_string(), s(&n.person_id));
        }
    }
    item
}

impl TryInto<db::OnCallRole> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::OnCallRole, Self::Error> {
        Ok(db::OnCallRole {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("OnCallRole missing location_id"))?,
            name: self.string_field("name")?.unwrap_or_default(),
            description: self.string_field("description")?.unwrap_or_default(),
            phone: self.string_field("phone")?,
            primary_person_id: self.string_field("primary_person_id")?,
            secondary_person_ids: self.string_set_field("secondary_person_ids")?,
            members_changed_at: self.i64_field("members_changed_at")?.map(|i| i as u64),
            note_ids: self.string_list_field("note_ids")?,
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("OnCallRole missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("OnCallRole missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::SharedContact> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::SharedContact, Self::Error> {
        Ok(db::SharedContact {
            id: self.id()?,
            location_id: self.string_field("location_id")?,
            instance_id: self
                .string_field("instance_id")?
                .ok_or_else(|| anyhow!("SharedContact missing instance_id"))?,
            name: self.string_field("name")?.unwrap_or_default(),
            description: self.string_field("description")?.unwrap_or_default(),
            phone: self.string_field("phone")?,
            phone_can_sms: self.bool_field("phone_can_sms")?.unwrap_or(false),
            email: self.string_field("email")?,
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("SharedContact missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("SharedContact missing updated_at"))?
                as u64,
        })
    }
}

/// The `scope` attribute (the `scope-index` key) of a shared contact: its location's ID,
/// or `state` for a statewide one. Location IDs are never `state`.
fn shared_contact_scope(scope: db::SharedContactScope<'_>) -> String {
    match scope {
        db::SharedContactScope::Location(id) => id.to_string(),
        db::SharedContactScope::Instance(id) => format!("instance#{id}"),
    }
}

impl TryInto<db::Equipment> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Equipment, Self::Error> {
        let created_at =
            self.i64_field("created_at")?
                .ok_or_else(|| anyhow!("Equipment missing created_at"))? as u64;
        Ok(db::Equipment {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Equipment missing location_id"))?,
            equipment_type: self
                .string_field("equipment_type")?
                .ok_or_else(|| anyhow!("Equipment missing equipment_type"))?,
            name: self.string_field("name")?.unwrap_or_default(),
            description: self.string_field("description")?.unwrap_or_default(),
            status: self
                .string_field("status")?
                .ok_or_else(|| anyhow!("Equipment missing status"))?,
            status_changed_at: self
                .i64_field("status_changed_at")?
                .map(|i| i as u64)
                .unwrap_or(created_at),
            last_checked_at: self.i64_field("last_checked_at")?.map(|i| i as u64),
            photo_asset_ids: self.string_list_field("photo_asset_ids")?,
            note_ids: self.string_list_field("note_ids")?,
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Equipment missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::EquipmentLogEntry> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::EquipmentLogEntry, Self::Error> {
        let kind = self
            .string_field("kind")?
            .ok_or_else(|| anyhow!("EquipmentLogEntry missing kind"))?;
        let created_at =
            self.i64_field("created_at")?
                .ok_or_else(|| anyhow!("EquipmentLogEntry missing created_at"))? as u64;
        Ok(db::EquipmentLogEntry {
            id: self.id()?,
            equipment_id: self
                .string_field("equipment_id")?
                .ok_or_else(|| anyhow!("EquipmentLogEntry missing equipment_id"))?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("EquipmentLogEntry missing location_id"))?,
            kind: db::EquipmentLogKind::parse(&kind)
                .ok_or_else(|| anyhow!("EquipmentLogEntry has unknown kind {kind}"))?,
            from_status: self.string_field("from_status")?,
            status: self
                .string_field("status")?
                .ok_or_else(|| anyhow!("EquipmentLogEntry missing status"))?,
            comment: self.string_field("comment")?.unwrap_or_default(),
            created_by: self.string_field("created_by")?,
            created_at,
            created_us: self
                .i64_field("created_us")?
                .map(|i| i as u64)
                .unwrap_or(created_at * 1_000_000),
        })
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

    /// The `ConditionCheck` that an asset is `ready` and at `location_id`, for a
    /// transaction that makes something refer to it.
    fn asset_ready_check(
        &self,
        asset_id: &str,
        location_id: &str,
    ) -> db::Result<aws_sdk_dynamodb::types::ConditionCheck> {
        aws_sdk_dynamodb::types::ConditionCheck::builder()
            .table_name(self.table_name("asset"))
            .key("id", AttributeValue::S(asset_id.to_string()))
            .condition_expression("#status = :ready AND location_id = :location_id")
            .expression_attribute_names("#status", "status")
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

    async fn get_records<R, T>(&self, name: &str, ids: &[T]) -> db::Result<Vec<Option<R>>>
    where
        T: AsRef<str> + Sync,
        R: HasID + 'static,
        Item: TryInto<R, Error = HydrationError>,
    {
        let ids = ids.iter().map(|id| id.as_ref()).collect::<Vec<&str>>();
        let mut results: HashMap<String, R> = HashMap::new();

        for chunk in ids.chunks(100) {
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
            .clone()
            .into_iter()
            .map(|id| results.remove(id))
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

/// Hydrate a batch of raw DynamoDB attribute maps into typed records.
/// Hydrate one raw row, tagging any failure with that row's `id`.
///
/// The id is read before the conversion consumes the item, so a row that fails on some
/// *other* attribute can still be named. A row whose `id` is itself unreadable reports no
/// id — the error message then describes the `id` problem directly.
/// A shared position's attributes, `None` for those the phone didn't report.
fn position_attributes(p: &db::SharedPosition) -> [(&'static str, Option<AttributeValue>); 8] {
    let n = |v: f64| AttributeValue::N(v.to_string());
    [
        ("latitude", Some(n(p.latitude))),
        ("longitude", Some(n(p.longitude))),
        ("accuracy", p.accuracy.map(n)),
        ("altitude", p.altitude.map(n)),
        ("altitude_accuracy", p.altitude_accuracy.map(n)),
        ("heading", p.heading.map(n)),
        ("speed", p.speed.map(n)),
        (
            "recorded_at",
            Some(AttributeValue::N(p.recorded_at.to_string())),
        ),
    ]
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

impl db::Handler for Handler {
    // ── Instances ─────────────────────────────────────────────────────────────

    async fn create_instance(&self, id: Option<&str>, name: &str) -> db::Result<db::Instance> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let row = db::Instance {
            id: id.map_or_else(new_id, str::to_string),
            name: name.to_string(),
            features: Default::default(),
            signup_email_domains: Default::default(),
            join_instructions: None,
            created_at: now,
            updated_at: now,
        };
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("instance"))
            .item("id", AttributeValue::S(row.id.clone()))
            .item("name", AttributeValue::S(row.name.clone()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("create_instance", resp.consumed_capacity(), CapKind::Write);
        Ok(row)
    }

    async fn get_instances<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::Instance>>> {
        self.get_records("instance", ids).await
    }

    async fn list_instances(&self) -> db::Result<Vec<db::Instance>> {
        // WARNING: using scan - fine while the table remains small
        scan_all("list_instances", || {
            self.client.scan().table_name(self.table_name("instance"))
        })
        .await
    }

    async fn set_instance_features(
        &self,
        id: &str,
        features: &std::collections::BTreeSet<db::InstanceFeature>,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let names: Vec<String> = features.iter().map(|f| f.as_str().to_string()).collect();
        let now = AttributeValue::N(crate::clock::now_sec().to_string());
        let base = self
            .client
            .update_item()
            .table_name(self.table_name("instance"))
            .key("id", AttributeValue::S(id.to_string()))
            .condition_expression("attribute_exists(id)")
            .expression_attribute_values(":updated_at", now)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        let req = match string_list_value(&names) {
            Some(list) => base
                .update_expression("SET features = :features, updated_at = :updated_at")
                .expression_attribute_values(":features", list),
            None => base.update_expression("SET updated_at = :updated_at REMOVE features"),
        };
        let resp = req
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Instance {id} not found")))?;
        record_capacity(
            "set_instance_features",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn set_instance_signup_domains(
        &self,
        id: &str,
        domains: &std::collections::BTreeSet<String>,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let names: Vec<String> = domains.iter().map(|d| d.to_lowercase()).collect();
        let now = AttributeValue::N(crate::clock::now_sec().to_string());
        let base = self
            .client
            .update_item()
            .table_name(self.table_name("instance"))
            .key("id", AttributeValue::S(id.to_string()))
            .condition_expression("attribute_exists(id)")
            .expression_attribute_values(":updated_at", now)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        let req = match string_list_value(&names) {
            Some(list) => base
                .update_expression("SET signup_email_domains = :domains, updated_at = :updated_at")
                .expression_attribute_values(":domains", list),
            None => {
                base.update_expression("SET updated_at = :updated_at REMOVE signup_email_domains")
            }
        };
        let resp = req
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Instance {id} not found")))?;
        record_capacity(
            "set_instance_signup_domains",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn set_instance_join_instructions(
        &self,
        id: &str,
        instructions: Option<&str>,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = AttributeValue::N(crate::clock::now_sec().to_string());
        let base = self
            .client
            .update_item()
            .table_name(self.table_name("instance"))
            .key("id", AttributeValue::S(id.to_string()))
            .condition_expression("attribute_exists(id)")
            .expression_attribute_values(":updated_at", now)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        let req = match instructions {
            Some(text) => base
                .update_expression("SET join_instructions = :text, updated_at = :updated_at")
                .expression_attribute_values(":text", AttributeValue::S(text.to_string())),
            None => base.update_expression("SET updated_at = :updated_at REMOVE join_instructions"),
        };
        let resp = req
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Instance {id} not found")))?;
        record_capacity(
            "set_instance_join_instructions",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    // ── Users and people ──────────────────────────────────────────────────────

    async fn get_users<T: AsRef<str> + Sync>(&self, ids: &[T]) -> db::Result<Vec<Option<User>>> {
        self.get_records("user", ids).await
    }

    async fn get_user_id_by_email(&self, email: &str) -> db::Result<Option<String>> {
        let resp = self
            .client
            .query()
            .table_name(self.table_name("user"))
            .index_name("email_key-index")
            .key_condition_expression("email_key = :email_key")
            .expression_attribute_values(":email_key", AttributeValue::S(db::email_key(email)))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_user_id_by_email",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        let ids = resp
            .items
            .unwrap_or_default()
            .into_iter()
            .map(|item| Item(item).id())
            .collect::<HydrationResult<Vec<String>>>()?;
        db::at_most_one(ids, || format!("Several users share the email {email}"))
    }

    async fn create_user(&self, email: &str, is_super: bool) -> db::Result<User> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let key = db::email_key(email);
        let user = User {
            id: new_id(),
            email: email.trim().to_string(),
            enabled: true,
            is_super,
            is_dev: false,
            created_at: now,
            updated_at: now,
        };
        let item = HashMap::from([
            ("id".to_string(), AttributeValue::S(user.id.clone())),
            ("email".to_string(), AttributeValue::S(user.email.clone())),
            ("email_key".to_string(), AttributeValue::S(key.clone())),
            ("enabled".to_string(), AttributeValue::Bool(true)),
            ("super".to_string(), AttributeValue::Bool(is_super)),
            ("is_dev".to_string(), AttributeValue::Bool(false)),
            ("created_at".to_string(), AttributeValue::N(now.to_string())),
            ("updated_at".to_string(), AttributeValue::N(now.to_string())),
        ]);
        self.put_with_guard(
            "user",
            item,
            format!("{EMAIL_GUARD_PREFIX}{key}"),
            HashMap::new(),
            || format!("A user already has the email {email}"),
        )
        .await?;
        Ok(user)
    }

    async fn update_user(&self, id: &str, change: db::UserUpdate) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let mut update = UpdateExpr::default();
        update.set(
            "updated_at",
            AttributeValue::N(crate::clock::now_sec().to_string()),
        );
        if let Some(enabled) = change.enabled {
            update.set("enabled", AttributeValue::Bool(enabled));
        }
        if let Some(is_super) = change.is_super {
            update.set("super", AttributeValue::Bool(is_super));
        }
        if let Some(is_dev) = change.is_dev {
            update.set("is_dev", AttributeValue::Bool(is_dev));
        }
        let resp = self
            .client
            .update_item()
            .table_name(self.table_name("user"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression(""))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .condition_expression("attribute_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("User {id} not found")))?;
        record_capacity("update_user", resp.consumed_capacity(), CapKind::Write);
        Ok(())
    }

    async fn get_persons<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<Person>>> {
        self.get_records("person", ids).await
    }

    async fn create_person(
        &self,
        user_id: &str,
        instance_id: &str,
        name: &str,
    ) -> db::Result<Person> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let person = Person {
            id: new_id(),
            user_id: user_id.to_string(),
            instance_id: instance_id.to_string(),
            name: name.to_string(),
            created_at: now,
            updated_at: now,
            deleted: None,
        };
        let item = HashMap::from([
            ("id".to_string(), AttributeValue::S(person.id.clone())),
            (
                "user_id".to_string(),
                AttributeValue::S(user_id.to_string()),
            ),
            (
                "instance_id".to_string(),
                AttributeValue::S(instance_id.to_string()),
            ),
            ("name".to_string(), AttributeValue::S(person.name.clone())),
            ("created_at".to_string(), AttributeValue::N(now.to_string())),
            ("updated_at".to_string(), AttributeValue::N(now.to_string())),
        ]);
        self.put_with_guard(
            "person",
            item,
            person_guard_id(user_id, instance_id),
            HashMap::from([(
                "person_id".to_string(),
                AttributeValue::S(person.id.clone()),
            )]),
            || format!("User {user_id} already has a person in instance {instance_id}"),
        )
        .await?;
        Ok(person)
    }

    async fn get_person_for_user_in_instance(
        &self,
        user_id: &str,
        instance_id: &str,
    ) -> db::Result<Option<Person>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("person"))
            .key(
                "id",
                AttributeValue::S(person_guard_id(user_id, instance_id)),
            )
            .consistent_read(true)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_person_for_user_in_instance",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        let person_id = match resp.item {
            Some(item) => Item(item)
                .string_field("person_id")
                .map_err(|e| db::Error::Hydration(e.to_string()))?,
            None => None,
        };
        match person_id {
            Some(id) => {
                // A guard row with a `person_id` has the person written in the same
                // transaction, so this read is consistent with it.
                let person = self.get_persons(&[id]).await?.into_iter().next().flatten();
                Ok(person.filter(|p| p.deleted.is_none()))
            }
            // No guard row, or one from before it held the person: the index is the only
            // way to find them, and may lag a person made a moment ago.
            None => Ok(self
                .list_persons_for_user(user_id)
                .await?
                .into_iter()
                .find(|p| p.instance_id == instance_id)),
        }
    }

    async fn list_persons_for_user(&self, user_id: &str) -> db::Result<Vec<Person>> {
        let persons: Vec<Person> = query_all("list_persons_for_user", || {
            self.client
                .query()
                .table_name(self.table_name("person"))
                .index_name("user_id-index")
                .key_condition_expression("user_id = :user_id")
                .expression_attribute_values(":user_id", AttributeValue::S(user_id.to_string()))
        })
        .await?;
        Ok(persons
            .into_iter()
            .filter(|p| p.deleted.is_none())
            .collect())
    }

    async fn update_person_name(&self, id: &str, name: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .update_item()
            .table_name(self.table_name("person"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression("SET #name = :name, updated_at = :updated_at")
            .expression_attribute_names("#name", "name")
            .expression_attribute_values(":name", AttributeValue::S(name.to_string()))
            .expression_attribute_values(
                ":updated_at",
                AttributeValue::N(crate::clock::now_sec().to_string()),
            )
            .condition_expression("attribute_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Person {id} not found")))?;
        record_capacity(
            "update_person_name",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    // ── Locations and membership ──────────────────────────────────────────────

    async fn create_location(
        &self,
        instance_id: &str,
        name: &str,
        created_by_person_id: Option<&str>,
    ) -> db::Result<Location> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let location = Location {
            id: new_id(),
            instance_id: instance_id.to_string(),
            name: name.to_string(),
            enabled: true,
            sop_notes: Default::default(),
            created_by_person_id: created_by_person_id.map(str::to_string),
            created_at: now,
            updated_at: now,
        };
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("location"))
            .item("id", AttributeValue::S(location.id.clone()))
            .item("instance_id", AttributeValue::S(instance_id.to_string()))
            .item("name", AttributeValue::S(location.name.clone()))
            .item("enabled", AttributeValue::Bool(true))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()));
        if let Some(by) = created_by_person_id {
            put = put.item("created_by_person_id", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("create_location", resp.consumed_capacity(), CapKind::Write);
        Ok(location)
    }

    async fn get_locations<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<Location>>> {
        self.get_records("location", ids).await
    }

    async fn list_locations_for_instance(&self, instance_id: &str) -> db::Result<Vec<Location>> {
        query_all("list_locations_for_instance", || {
            self.client
                .query()
                .table_name(self.table_name("location"))
                .index_name("instance_id-index")
                .key_condition_expression("instance_id = :instance_id")
                .expression_attribute_values(
                    ":instance_id",
                    AttributeValue::S(instance_id.to_string()),
                )
        })
        .await
    }

    async fn update_location(
        &self,
        id: &str,
        change: db::LocationUpdateShape<'_>,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let base = self
            .client
            .update_item()
            .table_name(self.table_name("location"))
            .key("id", AttributeValue::S(id.to_string()))
            .condition_expression("attribute_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        let req = match change {
            db::LocationUpdateShape::Name { name } => base
                .update_expression("SET #name = :name, updated_at = :updated_at")
                .expression_attribute_names("#name", "name")
                .expression_attribute_values(":name", AttributeValue::S(name.to_string()))
                .expression_attribute_values(
                    ":updated_at",
                    AttributeValue::N(crate::clock::now_sec().to_string()),
                ),
            db::LocationUpdateShape::SopNote { place, note_id } => {
                let base = base.expression_attribute_names("#sop", place.attribute());
                match note_id {
                    Some(id) => base
                        .update_expression("SET #sop = :sop")
                        .expression_attribute_values(":sop", AttributeValue::S(id.to_string())),
                    None => base.update_expression("REMOVE #sop"),
                }
            }
        };
        let resp = req
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Location {id} not found")))?;
        record_capacity("update_location", resp.consumed_capacity(), CapKind::Write);
        Ok(())
    }

    async fn put_location_member(&self, member: &db::LocationMember) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("location_member"))
            .set_item(Some(location_member_item(member)))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "put_location_member",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn get_location_member(
        &self,
        location_id: &str,
        person_id: &str,
    ) -> db::Result<Option<db::LocationMember>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("location_member"))
            .key("location_id", AttributeValue::S(location_id.to_string()))
            .key("person_id", AttributeValue::S(person_id.to_string()))
            .consistent_read(true)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_location_member",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        Ok(resp.item.map(hydrate_item).transpose()?)
    }

    async fn delete_location_member(&self, location_id: &str, person_id: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .delete_item()
            .table_name(self.table_name("location_member"))
            .key("location_id", AttributeValue::S(location_id.to_string()))
            .key("person_id", AttributeValue::S(person_id.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "delete_location_member",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn list_location_members(
        &self,
        location_id: &str,
    ) -> db::Result<Vec<db::LocationMember>> {
        query_all("list_location_members", || {
            self.client
                .query()
                .table_name(self.table_name("location_member"))
                .key_condition_expression("location_id = :location_id")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn list_memberships_for_user(
        &self,
        user_id: &str,
    ) -> db::Result<Vec<db::LocationMember>> {
        query_all("list_memberships_for_user", || {
            self.client
                .query()
                .table_name(self.table_name("location_member"))
                .index_name("user_id-index")
                .key_condition_expression("user_id = :user_id")
                .expression_attribute_values(":user_id", AttributeValue::S(user_id.to_string()))
        })
        .await
    }

    // ── Invites ───────────────────────────────────────────────────────────────

    async fn put_location_invite(&self, invite: &db::LocationInvite) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let item = HashMap::from([
            ("id".to_string(), AttributeValue::S(invite.id.clone())),
            (
                "location_id".to_string(),
                AttributeValue::S(invite.location_id.clone()),
            ),
            (
                "instance_id".to_string(),
                AttributeValue::S(invite.instance_id.clone()),
            ),
            ("email".to_string(), AttributeValue::S(invite.email.clone())),
            (
                "email_key".to_string(),
                AttributeValue::S(invite.email_key.clone()),
            ),
            (
                "role".to_string(),
                AttributeValue::S(invite.role.as_str().to_string()),
            ),
            (
                "created_at".to_string(),
                AttributeValue::N(invite.created_at.to_string()),
            ),
            (
                "expires_at".to_string(),
                AttributeValue::N(invite.expires_at.to_string()),
            ),
        ]);
        let mut item = item;
        if let Some(by) = &invite.invited_by_person_id {
            item.insert(
                "invited_by_person_id".to_string(),
                AttributeValue::S(by.clone()),
            );
        }
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("location_invite"))
            .set_item(Some(item))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "put_location_invite",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn get_location_invite(&self, id: &str) -> db::Result<Option<db::LocationInvite>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("location_invite"))
            .key("id", AttributeValue::S(id.to_string()))
            .consistent_read(true)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_location_invite",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        Ok(resp.item.map(hydrate_item).transpose()?)
    }

    async fn delete_location_invite(&self, id: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .delete_item()
            .table_name(self.table_name("location_invite"))
            .key("id", AttributeValue::S(id.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "delete_location_invite",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn list_location_invites(
        &self,
        location_id: &str,
    ) -> db::Result<Vec<db::LocationInvite>> {
        query_all("list_location_invites", || {
            self.client
                .query()
                .table_name(self.table_name("location_invite"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn list_location_invites_by_email(
        &self,
        email: &str,
    ) -> db::Result<Vec<db::LocationInvite>> {
        query_all("list_location_invites_by_email", || {
            self.client
                .query()
                .table_name(self.table_name("location_invite"))
                .index_name("email_key-index")
                .key_condition_expression("email_key = :email_key")
                .expression_attribute_values(":email_key", AttributeValue::S(db::email_key(email)))
        })
        .await
    }
    // ── Join codes and requests ───────────────────────────────────────────────

    async fn put_location_join_code(&self, code: &db::LocationJoinCode) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("location_join_code"))
            .item("id", AttributeValue::S(code.id.clone()))
            .item("location_id", AttributeValue::S(code.location_id.clone()))
            .item("instance_id", AttributeValue::S(code.instance_id.clone()))
            .item(
                "created_by_person_id",
                AttributeValue::S(code.created_by_person_id.clone()),
            )
            .item("created_at", AttributeValue::N(code.created_at.to_string()))
            .item("expires_at", AttributeValue::N(code.expires_at.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "put_location_join_code",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn get_location_join_code(&self, id: &str) -> db::Result<Option<db::LocationJoinCode>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("location_join_code"))
            .key("id", AttributeValue::S(id.to_string()))
            .consistent_read(true)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_location_join_code",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        Ok(resp.item.map(hydrate_item).transpose()?)
    }

    async fn put_location_join_request(&self, request: &db::LocationJoinRequest) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("location_join_request"))
            .item(
                "location_id",
                AttributeValue::S(request.location_id.clone()),
            )
            .item("person_id", AttributeValue::S(request.person_id.clone()))
            .item("user_id", AttributeValue::S(request.user_id.clone()))
            .item(
                "instance_id",
                AttributeValue::S(request.instance_id.clone()),
            )
            .item(
                "created_at",
                AttributeValue::N(request.created_at.to_string()),
            )
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "put_location_join_request",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn get_location_join_request(
        &self,
        location_id: &str,
        person_id: &str,
    ) -> db::Result<Option<db::LocationJoinRequest>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("location_join_request"))
            .key("location_id", AttributeValue::S(location_id.to_string()))
            .key("person_id", AttributeValue::S(person_id.to_string()))
            .consistent_read(true)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_location_join_request",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        Ok(resp.item.map(hydrate_item).transpose()?)
    }

    async fn delete_location_join_request(
        &self,
        location_id: &str,
        person_id: &str,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .delete_item()
            .table_name(self.table_name("location_join_request"))
            .key("location_id", AttributeValue::S(location_id.to_string()))
            .key("person_id", AttributeValue::S(person_id.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "delete_location_join_request",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn list_location_join_requests(
        &self,
        location_id: &str,
    ) -> db::Result<Vec<db::LocationJoinRequest>> {
        query_all("list_location_join_requests", || {
            self.client
                .query()
                .table_name(self.table_name("location_join_request"))
                .key_condition_expression("location_id = :location_id")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn list_join_requests_for_user(
        &self,
        user_id: &str,
    ) -> db::Result<Vec<db::LocationJoinRequest>> {
        query_all("list_join_requests_for_user", || {
            self.client
                .query()
                .table_name(self.table_name("location_join_request"))
                .index_name("user_id-index")
                .key_condition_expression("user_id = :user_id")
                .expression_attribute_values(":user_id", AttributeValue::S(user_id.to_string()))
        })
        .await
    }

    async fn put_login_code(
        &self,
        email: &str,
        code_hash: &str,
        expires_at: u64,
        last_sent_at: u64,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        self.client
            .put_item()
            .table_name(self.table_name("login_code"))
            .item("email", AttributeValue::S(email.to_string()))
            .item("code_hash", AttributeValue::S(code_hash.to_string()))
            .item("expires_at", AttributeValue::N(expires_at.to_string()))
            .item("attempts", AttributeValue::N("0".to_string()))
            .item("last_sent_at", AttributeValue::N(last_sent_at.to_string()))
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(())
    }

    async fn get_login_code(&self, email: &str) -> db::Result<Option<LoginCode>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("login_code"))
            .key("email", AttributeValue::S(email.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("get_login_code", resp.consumed_capacity(), CapKind::Read);
        match resp.item {
            Some(item) => Ok(Some(Item(item).try_into()?)),
            None => Ok(None),
        }
    }

    async fn delete_login_code(&self, email: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        self.client
            .delete_item()
            .table_name(self.table_name("login_code"))
            .key("email", AttributeValue::S(email.to_string()))
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(())
    }

    async fn increment_login_code_attempts(&self, email: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        self.client
            .update_item()
            .table_name(self.table_name("login_code"))
            .key("email", AttributeValue::S(email.to_string()))
            .update_expression("ADD attempts :one")
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(())
    }

    async fn create_oauth_grant(&self, grant: &OAuthGrant) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let mut req = self
            .client
            .put_item()
            .table_name(self.table_name("oauth_grant"))
            .item("id", AttributeValue::S(grant.id.clone()))
            .item("client_id", AttributeValue::S(grant.client_id.clone()))
            .item("client_name", AttributeValue::S(grant.client_name.clone()))
            .item(
                "redirect_uri",
                AttributeValue::S(grant.redirect_uri.clone()),
            )
            .item("resource", AttributeValue::S(grant.resource.clone()))
            .item("scope", AttributeValue::S(grant.scope.clone()))
            .item(
                "access_token_hash",
                AttributeValue::S(grant.access_token_hash.clone()),
            )
            .item(
                "access_expires_at",
                AttributeValue::N(grant.access_expires_at.to_string()),
            )
            .item(
                "refresh_token_hash",
                AttributeValue::S(grant.refresh_token_hash.clone()),
            )
            .item(
                "refresh_expires_at",
                AttributeValue::N(grant.refresh_expires_at.to_string()),
            )
            .item(
                "expires_at",
                AttributeValue::N(grant.expires_at.to_string()),
            )
            .item(
                "created_at",
                AttributeValue::N(grant.created_at.to_string()),
            );
        req = req.item("user_id", AttributeValue::S(grant.user_id.clone()));
        if let Some(last_used_at) = grant.last_used_at {
            req = req.item("last_used_at", AttributeValue::N(last_used_at.to_string()));
        }
        req.send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(())
    }

    async fn get_oauth_grant(&self, id: &str) -> db::Result<Option<OAuthGrant>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("oauth_grant"))
            .key("id", AttributeValue::S(id.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("get_oauth_grant", resp.consumed_capacity(), CapKind::Read);
        match resp.item {
            Some(item) => Ok(Some(Item(item).try_into()?)),
            None => Ok(None),
        }
    }

    async fn update_oauth_grant(
        &self,
        id: &str,
        change: db::OAuthGrantUpdateShape,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        match change {
            db::OAuthGrantUpdateShape::Rotate {
                expected_refresh_token_hash,
                access_token_hash,
                access_expires_at,
                refresh_token_hash,
                refresh_expires_at,
            } => {
                self.client
                    .update_item()
                    .table_name(self.table_name("oauth_grant"))
                    .key("id", AttributeValue::S(id.to_string()))
                    .condition_expression(
                        "attribute_exists(id) AND refresh_token_hash = :expected_refresh_token_hash",
                    )
                    .update_expression(
                        "SET access_token_hash = :access_token_hash, \
                         access_expires_at = :access_expires_at, \
                         refresh_token_hash = :refresh_token_hash, \
                         refresh_expires_at = :refresh_expires_at",
                    )
                    .expression_attribute_values(
                        ":expected_refresh_token_hash",
                        AttributeValue::S(expected_refresh_token_hash),
                    )
                    .expression_attribute_values(
                        ":access_token_hash",
                        AttributeValue::S(access_token_hash),
                    )
                    .expression_attribute_values(
                        ":access_expires_at",
                        AttributeValue::N(access_expires_at.to_string()),
                    )
                    .expression_attribute_values(
                        ":refresh_token_hash",
                        AttributeValue::S(refresh_token_hash),
                    )
                    .expression_attribute_values(
                        ":refresh_expires_at",
                        AttributeValue::N(refresh_expires_at.to_string()),
                    )
                    .send()
                    .await
                    .map_err(|e| map_update_err(e, format!("OAuthGrant {} not found", id)))?;
            }
            db::OAuthGrantUpdateShape::TouchLastUsed => {
                let now = crate::clock::now_sec();
                self.client
                    .update_item()
                    .table_name(self.table_name("oauth_grant"))
                    .key("id", AttributeValue::S(id.to_string()))
                    .condition_expression("attribute_exists(id)")
                    .update_expression("SET last_used_at = :last_used_at")
                    .expression_attribute_values(
                        ":last_used_at",
                        AttributeValue::N(now.to_string()),
                    )
                    .send()
                    .await
                    .map_err(|e| map_update_err(e, format!("OAuthGrant {} not found", id)))?;
            }
        }
        Ok(())
    }

    async fn delete_oauth_grant(&self, id: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        self.client
            .delete_item()
            .table_name(self.table_name("oauth_grant"))
            .key("id", AttributeValue::S(id.to_string()))
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(())
    }

    async fn list_oauth_grants_by_user(&self, user_id: &str) -> db::Result<Vec<OAuthGrant>> {
        query_all("list_oauth_grants_by_user", || {
            self.client
                .query()
                .table_name(self.table_name("oauth_grant"))
                .index_name("user_id-index")
                .key_condition_expression("user_id = :user_id")
                .expression_attribute_values(":user_id", AttributeValue::S(user_id.to_string()))
        })
        .await
    }

    async fn create_webauthn_credential(
        &self,
        id: &str,
        owner: &db::PasskeyOwner,
        name: &str,
        passkey_json: &str,
    ) -> db::Result<WebauthnCredential> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let (owner_attr, owner_id) = passkey_owner_key(owner);
        self.client
            .put_item()
            .table_name(self.table_name("webauthn_credential"))
            .item("id", AttributeValue::S(id.to_string()))
            .item(owner_attr, AttributeValue::S(owner_id.to_string()))
            .item("name", AttributeValue::S(name.to_string()))
            .item("passkey_json", AttributeValue::S(passkey_json.to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(WebauthnCredential {
            id: id.to_string(),
            owner: owner.clone(),
            name: name.to_string(),
            passkey_json: passkey_json.to_string(),
            created_at: now,
            last_used_at: None,
        })
    }

    async fn get_webauthn_credential(&self, id: &str) -> db::Result<Option<WebauthnCredential>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("webauthn_credential"))
            .key("id", AttributeValue::S(id.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_webauthn_credential",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        match resp.item {
            Some(item) => Ok(Some(Item(item).try_into()?)),
            None => Ok(None),
        }
    }

    async fn list_webauthn_credentials_by_owner(
        &self,
        owner: &db::PasskeyOwner,
    ) -> db::Result<Vec<WebauthnCredential>> {
        let (attr, owner_id) = passkey_owner_key(owner);
        query_all("list_webauthn_credentials_by_owner", || {
            self.client
                .query()
                .table_name(self.table_name("webauthn_credential"))
                .index_name(format!("{attr}-index"))
                .key_condition_expression(format!("{attr} = :owner"))
                .expression_attribute_values(":owner", AttributeValue::S(owner_id.to_string()))
        })
        .await
    }

    async fn count_webauthn_credentials_by_owner(
        &self,
        owner: &db::PasskeyOwner,
    ) -> db::Result<usize> {
        let (attr, owner_id) = passkey_owner_key(owner);
        // `Select::Count` still reports a per-page count alongside a continuation key, so
        // sum across pages rather than trusting the first response.
        let mut total: usize = 0;
        let mut exclusive_start_key: Option<HashMap<String, AttributeValue>> = None;

        loop {
            let mut builder = self
                .client
                .query()
                .table_name(self.table_name("webauthn_credential"))
                .index_name(format!("{attr}-index"))
                .key_condition_expression(format!("{attr} = :owner"))
                .expression_attribute_values(":owner", AttributeValue::S(owner_id.to_string()))
                .select(aws_sdk_dynamodb::types::Select::Count)
                .return_consumed_capacity(ReturnConsumedCapacity::Total);
            if let Some(esk) = exclusive_start_key.take() {
                builder = builder.set_exclusive_start_key(Some(esk));
            }

            let resp = builder
                .send()
                .await
                .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
            record_capacity(
                "count_webauthn_credentials_by_owner",
                resp.consumed_capacity(),
                CapKind::Read,
            );

            total += resp.count.max(0) as usize;
            exclusive_start_key = resp.last_evaluated_key;
            if exclusive_start_key.is_none() {
                return Ok(total);
            }
        }
    }

    async fn update_webauthn_credential(
        &self,
        id: &str,
        change: db::WebauthnCredentialUpdate,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        match change {
            db::WebauthnCredentialUpdate::Rename(name) => {
                self.client
                    .update_item()
                    .table_name(self.table_name("webauthn_credential"))
                    .key("id", AttributeValue::S(id.to_string()))
                    .condition_expression("attribute_exists(id)")
                    .update_expression("SET #n = :name")
                    .expression_attribute_names("#n", "name")
                    .expression_attribute_values(":name", AttributeValue::S(name))
                    .send()
                    .await
                    .map_err(|e| {
                        map_update_err(e, format!("WebauthnCredential {} not found", id))
                    })?;
            }
            db::WebauthnCredentialUpdate::TouchLastUsed { passkey_json } => {
                let now = crate::clock::now_sec();
                self.client
                    .update_item()
                    .table_name(self.table_name("webauthn_credential"))
                    .key("id", AttributeValue::S(id.to_string()))
                    .condition_expression("attribute_exists(id)")
                    .update_expression(
                        "SET last_used_at = :last_used_at, passkey_json = :passkey_json",
                    )
                    .expression_attribute_values(
                        ":last_used_at",
                        AttributeValue::N(now.to_string()),
                    )
                    .expression_attribute_values(":passkey_json", AttributeValue::S(passkey_json))
                    .send()
                    .await
                    .map_err(|e| {
                        map_update_err(e, format!("WebauthnCredential {} not found", id))
                    })?;
            }
        }
        Ok(())
    }

    async fn delete_webauthn_credential(&self, id: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        self.client
            .delete_item()
            .table_name(self.table_name("webauthn_credential"))
            .key("id", AttributeValue::S(id.to_string()))
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(())
    }

    // WebAuthn challenge state is stored in the generic `ephemeral_state` table: `kind`
    // ("reg"/"auth") passes through, and `user_id` + `state_json` are folded into the
    // JSON `payload`. These methods are a thin view over put/get/delete_ephemeral_state.
    async fn put_webauthn_state(
        &self,
        id: &str,
        kind: &str,
        user_id: Option<&str>,
        state_json: &str,
        expires_at: u64,
    ) -> db::Result<()> {
        let payload = serde_json::json!({
            "user_id": user_id,
            "state_json": state_json,
        })
        .to_string();
        self.put_ephemeral_state(id, kind, &payload, expires_at)
            .await
    }

    async fn get_webauthn_state(&self, id: &str) -> db::Result<Option<WebauthnState>> {
        let Some(state) = self.get_ephemeral_state(id).await? else {
            return Ok(None);
        };
        let payload: serde_json::Value = serde_json::from_str(&state.payload)
            .map_err(|e| Error::Hydration(format!("WebauthnState payload: {e}")))?;
        let state_json = payload
            .get("state_json")
            .and_then(|v| v.as_str())
            .ok_or_else(|| Error::Hydration("WebauthnState payload missing state_json".into()))?
            .to_string();
        let user_id = payload
            .get("user_id")
            .and_then(|v| v.as_str())
            .map(str::to_string);
        Ok(Some(WebauthnState {
            id: state.id,
            kind: state.kind,
            user_id,
            state_json,
            expires_at: state.expires_at,
        }))
    }

    async fn delete_webauthn_state(&self, id: &str) -> db::Result<()> {
        self.delete_ephemeral_state(id).await
    }

    async fn put_ephemeral_state(
        &self,
        id: &str,
        kind: &str,
        payload: &str,
        expires_at: u64,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        self.client
            .put_item()
            .table_name(self.table_name("ephemeral_state"))
            .item("id", AttributeValue::S(id.to_string()))
            .item("kind", AttributeValue::S(kind.to_string()))
            .item("payload", AttributeValue::S(payload.to_string()))
            .item("expires_at", AttributeValue::N(expires_at.to_string()))
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(())
    }

    async fn get_ephemeral_state(&self, id: &str) -> db::Result<Option<EphemeralState>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("ephemeral_state"))
            .key("id", AttributeValue::S(id.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_ephemeral_state",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        let Some(item) = resp.item.map(Item) else {
            return Ok(None);
        };
        // A daily counter shares the table but has no payload; it is not a record.
        if matches!(item.0.get("kind"), Some(AttributeValue::S(kind)) if kind == db::COUNTER_KIND) {
            return Ok(None);
        }
        Ok(Some(item.try_into()?))
    }

    async fn delete_ephemeral_state(&self, id: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        self.client
            .delete_item()
            .table_name(self.table_name("ephemeral_state"))
            .key("id", AttributeValue::S(id.to_string()))
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(())
    }

    async fn get_tasks<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::Task>>> {
        self.get_records("task", ids).await
    }

    async fn list_tasks(&self, query: db::ListTasksQuery) -> db::Result<Vec<db::Task>> {
        let db::ListTasksQuery::Open {
            location_id,
            show_dates,
        } = query;
        let (condition, date) = match show_dates {
            db::TaskShowDates::OnOrBefore(d) => {
                ("open_location_id = :location_id AND show_date <= :date", d)
            }
            db::TaskShowDates::After(d) => {
                ("open_location_id = :location_id AND show_date > :date", d)
            }
        };
        query_all("list_tasks", || {
            self.client
                .query()
                .table_name(self.table_name("task"))
                .index_name("open_location_id-show_date-index")
                .key_condition_expression(condition)
                .expression_attribute_values(":location_id", AttributeValue::S(location_id.clone()))
                .expression_attribute_values(":date", date_value(date))
        })
        .await
    }

    async fn create_task(&self, task: db::NewTask<'_>) -> db::Result<db::Task> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = task.id.to_string();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("task"))
            .item("id", AttributeValue::S(id.clone()))
            .item(
                "location_id",
                AttributeValue::S(task.location_id.to_string()),
            )
            .item(
                "open_location_id",
                AttributeValue::S(task.location_id.to_string()),
            )
            .item("title", AttributeValue::S(task.title.to_string()))
            .item("show_date", date_value(task.show_date))
            .item("v", AttributeValue::N("1".to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(list_id) = task.list_id {
            put = put.item("list_id", AttributeValue::S(list_id.to_string()));
        }
        if let Some(description) = task.description {
            put = put.item("description", AttributeValue::S(description.to_string()));
        }
        if let Some(due_date) = task.due_date {
            put = put.item("due_date", date_value(due_date));
        }
        if let Some(r) = task.recurrence {
            put = put
                .item("recurrence_every", AttributeValue::N(r.every.to_string()))
                .item(
                    "recurrence_unit",
                    AttributeValue::S(r.unit.as_str().to_string()),
                );
        }
        if !task.assignee_ids.is_empty() {
            put = put.item(
                "assignee_ids",
                AttributeValue::Ss(task.assignee_ids.to_vec()),
            );
        }
        if let Some(photos) = string_list_value(task.photo_asset_ids) {
            put = put.item("photo_asset_ids", photos);
        }
        if let Some(notes) = string_list_value(task.note_ids) {
            put = put.item("note_ids", notes);
        }
        if let Some(by) = task.created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("create_task", resp.consumed_capacity(), CapKind::Write);

        Ok(db::Task {
            id,
            location_id: task.location_id.to_string(),
            list_id: task.list_id.map(str::to_string),
            title: task.title.to_string(),
            description: task.description.map(str::to_string),
            due_date: task.due_date,
            show_date: task.show_date,
            recurrence: task.recurrence,
            assignee_ids: task.assignee_ids.to_vec(),
            photo_asset_ids: task.photo_asset_ids.to_vec(),
            note_ids: task.note_ids.to_vec(),
            open: true,
            created_by: task.created_by.map(str::to_string),
            updated_by: None,
            completed_at: None,
            completed_by: None,
            last_completed_at: None,
            last_completed_by: None,
            version: 1,
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_task(&self, id: &str, change: db::TaskUpdateShape<'_>) -> db::Result<db::Task> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let mut condition = "attribute_exists(open_location_id) AND v = :expected_version";
        let expected_version = match change {
            db::TaskUpdateShape::Fields {
                list_id,
                title,
                description,
                due_date,
                show_date,
                recurrence,
                assignee_ids,
                photo_asset_ids,
                note_ids,
                by,
                expected_version,
            } => {
                update.set("title", AttributeValue::S(title.to_string()));
                update.set("show_date", date_value(show_date));
                update.set_or_remove("list_id", list_id.map(|l| AttributeValue::S(l.to_string())));
                update.set_or_remove(
                    "description",
                    description.map(|d| AttributeValue::S(d.to_string())),
                );
                update.set_or_remove("due_date", due_date.map(date_value));
                update.set_or_remove(
                    "recurrence_every",
                    recurrence.map(|r| AttributeValue::N(r.every.to_string())),
                );
                update.set_or_remove(
                    "recurrence_unit",
                    recurrence.map(|r| AttributeValue::S(r.unit.as_str().to_string())),
                );
                update.set_or_remove(
                    "assignee_ids",
                    (!assignee_ids.is_empty()).then(|| AttributeValue::Ss(assignee_ids.to_vec())),
                );
                update.set_or_remove("photo_asset_ids", string_list_value(photo_asset_ids));
                update.set_or_remove("note_ids", string_list_value(note_ids));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                Some(expected_version)
            }
            db::TaskUpdateShape::CompleteOccurrence {
                next_date,
                by,
                expected_version,
            } => {
                update.set("due_date", date_value(next_date));
                update.set("show_date", date_value(next_date));
                update.set("last_completed_at", AttributeValue::N(now.to_string()));
                update.set_or_remove(
                    "last_completed_by",
                    by.map(|b| AttributeValue::S(b.to_string())),
                );
                Some(expected_version)
            }
            db::TaskUpdateShape::Complete {
                by,
                expected_version,
            } => {
                update.set("completed_at", AttributeValue::N(now.to_string()));
                update.set_or_remove("completed_by", by.map(|b| AttributeValue::S(b.to_string())));
                update.remove("open_location_id");
                Some(expected_version)
            }
            db::TaskUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                update.remove("open_location_id");
                condition = "attribute_exists(id) AND attribute_not_exists(deleted)";
                None
            }
        };

        let mut builder = self
            .client
            .update_item()
            .table_name(self.table_name("task"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression("ADD v :one"))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .condition_expression(condition)
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(v) = expected_version {
            builder = builder
                .expression_attribute_values(":expected_version", AttributeValue::N(v.to_string()));
        }
        let resp = builder.send().await.map_err(|e| {
            map_update_err(
                e,
                format!("Task {id} not found, no longer open, or changed"),
            )
        })?;
        record_capacity("update_task", resp.consumed_capacity(), CapKind::Write);
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_task_lists<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::TaskList>>> {
        self.get_records("task_list", ids).await
    }

    async fn list_task_lists(&self, location_id: &str) -> db::Result<Vec<db::TaskList>> {
        query_all("list_task_lists", || {
            self.client
                .query()
                .table_name(self.table_name("task_list"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn create_task_list(
        &self,
        location_id: &str,
        name: &str,
        created_by: Option<&str>,
    ) -> db::Result<db::TaskList> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = new_id();
        let now = crate::clock::now_sec();
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("task_list"))
            .item("id", AttributeValue::S(id.clone()))
            .item("location_id", AttributeValue::S(location_id.to_string()))
            .item("name", AttributeValue::S(name.to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(by) = created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("create_task_list", resp.consumed_capacity(), CapKind::Write);
        Ok(db::TaskList {
            id,
            location_id: location_id.to_string(),
            name: name.to_string(),
            created_by: created_by.map(str::to_string),
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_task_list(
        &self,
        id: &str,
        change: db::TaskListUpdateShape<'_>,
    ) -> db::Result<db::TaskList> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        match change {
            db::TaskListUpdateShape::Name { name } => {
                update.set("name", AttributeValue::S(name.to_string()))
            }
            db::TaskListUpdateShape::Delete => {
                update.set("deleted", AttributeValue::N(now.to_string()))
            }
        }
        let resp = self
            .client
            .update_item()
            .table_name(self.table_name("task_list"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression(""))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .condition_expression("attribute_exists(id) AND attribute_not_exists(deleted)")
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Task list {id} not found")))?;
        record_capacity("update_task_list", resp.consumed_capacity(), CapKind::Write);
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_notes<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::Note>>> {
        self.get_records("note", ids).await
    }

    async fn list_notes(&self, location_id: &str) -> db::Result<Vec<db::Note>> {
        query_all("list_notes", || {
            self.client
                .query()
                .table_name(self.table_name("note"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn create_note(&self, note: db::NewNote<'_>) -> db::Result<db::Note> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = new_id();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("note"))
            .item("id", AttributeValue::S(id.clone()))
            .item(
                "location_id",
                AttributeValue::S(note.location_id.to_string()),
            )
            .item("title", AttributeValue::S(note.title.to_string()))
            .item("v", AttributeValue::N("1".to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(folder_id) = note.folder_id {
            put = put.item("folder_id", AttributeValue::S(folder_id.to_string()));
        }
        if !note.content.is_empty() {
            put = put.item("content", AttributeValue::S(note.content.to_string()));
        }
        if let Some(by) = note.created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("create_note", resp.consumed_capacity(), CapKind::Write);

        Ok(db::Note {
            id,
            location_id: note.location_id.to_string(),
            folder_id: note.folder_id.map(str::to_string),
            title: note.title.to_string(),
            content: note.content.to_string(),
            created_by: note.created_by.map(str::to_string),
            updated_by: None,
            version: 1,
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_note(&self, id: &str, change: db::NoteUpdateShape<'_>) -> db::Result<db::Note> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let live = "attribute_exists(id) AND attribute_not_exists(deleted)";
        let (condition, expected_version) = match change {
            db::NoteUpdateShape::Fields {
                folder_id,
                title,
                content,
                by,
                expected_version,
            } => {
                update.set("title", AttributeValue::S(title.to_string()));
                update.set_or_remove(
                    "folder_id",
                    folder_id.map(|f| AttributeValue::S(f.to_string())),
                );
                update.set_or_remove(
                    "content",
                    (!content.is_empty()).then(|| AttributeValue::S(content.to_string())),
                );
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (
                    format!("{live} AND v = :expected_version"),
                    Some(expected_version),
                )
            }
            db::NoteUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (live.to_string(), None)
            }
        };

        let mut builder = self
            .client
            .update_item()
            .table_name(self.table_name("note"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression("ADD v :one"))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .condition_expression(condition)
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(v) = expected_version {
            builder = builder
                .expression_attribute_values(":expected_version", AttributeValue::N(v.to_string()));
        }
        let resp = builder
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Note {id} not found, or changed")))?;
        record_capacity("update_note", resp.consumed_capacity(), CapKind::Write);
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_note_folders<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::NoteFolder>>> {
        self.get_records("note_folder", ids).await
    }

    async fn list_note_folders(&self, location_id: &str) -> db::Result<Vec<db::NoteFolder>> {
        query_all("list_note_folders", || {
            self.client
                .query()
                .table_name(self.table_name("note_folder"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn create_note_folder(
        &self,
        location_id: &str,
        name: &str,
        created_by: Option<&str>,
    ) -> db::Result<db::NoteFolder> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = new_id();
        let now = crate::clock::now_sec();
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("note_folder"))
            .item("id", AttributeValue::S(id.clone()))
            .item("location_id", AttributeValue::S(location_id.to_string()))
            .item("name", AttributeValue::S(name.to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(by) = created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "create_note_folder",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(db::NoteFolder {
            id,
            location_id: location_id.to_string(),
            name: name.to_string(),
            created_by: created_by.map(str::to_string),
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_note_folder(
        &self,
        id: &str,
        change: db::NoteFolderUpdateShape<'_>,
    ) -> db::Result<db::NoteFolder> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        match change {
            db::NoteFolderUpdateShape::Name { name } => {
                update.set("name", AttributeValue::S(name.to_string()))
            }
            db::NoteFolderUpdateShape::Delete => {
                update.set("deleted", AttributeValue::N(now.to_string()))
            }
        }
        let resp = self
            .client
            .update_item()
            .table_name(self.table_name("note_folder"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression(""))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .condition_expression("attribute_exists(id) AND attribute_not_exists(deleted)")
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Note folder {id} not found")))?;
        record_capacity(
            "update_note_folder",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_map_pins<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::MapPin>>> {
        self.get_records("map_pin", ids).await
    }

    async fn list_map_pins(&self, location_id: &str) -> db::Result<Vec<db::MapPin>> {
        query_all("list_map_pins", || {
            self.client
                .query()
                .table_name(self.table_name("map_pin"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn create_map_pin(&self, pin: db::NewMapPin<'_>) -> db::Result<db::MapPin> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = pin.id.to_string();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("map_pin"))
            .item("id", AttributeValue::S(id.clone()))
            .item(
                "location_id",
                AttributeValue::S(pin.location_id.to_string()),
            )
            .item("title", AttributeValue::S(pin.title.to_string()))
            .item("latitude", AttributeValue::N(pin.latitude.to_string()))
            .item("longitude", AttributeValue::N(pin.longitude.to_string()))
            .item("v", AttributeValue::N("1".to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(layer_id) = pin.layer_id {
            put = put.item("layer_id", AttributeValue::S(layer_id.to_string()));
        }
        if let Some(pin_type) = pin.pin_type {
            put = put.item("pin_type", AttributeValue::S(pin_type.to_string()));
        }
        if !pin.address.is_empty() {
            put = put.item("address", AttributeValue::S(pin.address.to_string()));
        }
        if !pin.note.is_empty() {
            put = put.item("note", AttributeValue::S(pin.note.to_string()));
        }
        if let Some(photos) = string_list_value(pin.photo_asset_ids) {
            put = put.item("photo_asset_ids", photos);
        }
        if let Some(notes) = string_list_value(pin.note_ids) {
            put = put.item("note_ids", notes);
        }
        if let Some(by) = pin.created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("create_map_pin", resp.consumed_capacity(), CapKind::Write);

        Ok(db::MapPin {
            id,
            location_id: pin.location_id.to_string(),
            layer_id: pin.layer_id.map(str::to_string),
            pin_type: pin.pin_type.map(str::to_string),
            title: pin.title.to_string(),
            latitude: pin.latitude,
            longitude: pin.longitude,
            address: pin.address.to_string(),
            note: pin.note.to_string(),
            photo_asset_ids: pin.photo_asset_ids.to_vec(),
            note_ids: pin.note_ids.to_vec(),
            created_by: pin.created_by.map(str::to_string),
            updated_by: None,
            version: 1,
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_map_pin(
        &self,
        id: &str,
        change: db::MapPinUpdateShape<'_>,
    ) -> db::Result<db::MapPin> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let live = "attribute_exists(id) AND attribute_not_exists(deleted)";
        let (condition, expected_version) = match change {
            db::MapPinUpdateShape::Fields {
                layer_id,
                pin_type,
                title,
                latitude,
                longitude,
                address,
                note,
                photo_asset_ids,
                note_ids,
                by,
                expected_version,
            } => {
                update.set("title", AttributeValue::S(title.to_string()));
                update.set("latitude", AttributeValue::N(latitude.to_string()));
                update.set("longitude", AttributeValue::N(longitude.to_string()));
                update.set_or_remove(
                    "layer_id",
                    layer_id.map(|l| AttributeValue::S(l.to_string())),
                );
                update.set_or_remove(
                    "pin_type",
                    pin_type.map(|t| AttributeValue::S(t.to_string())),
                );
                update.set_or_remove(
                    "address",
                    (!address.is_empty()).then(|| AttributeValue::S(address.to_string())),
                );
                update.set_or_remove(
                    "note",
                    (!note.is_empty()).then(|| AttributeValue::S(note.to_string())),
                );
                update.set_or_remove("photo_asset_ids", string_list_value(photo_asset_ids));
                update.set_or_remove("note_ids", string_list_value(note_ids));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (
                    format!("{live} AND v = :expected_version"),
                    Some(expected_version),
                )
            }
            db::MapPinUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (live.to_string(), None)
            }
        };

        let mut builder = self
            .client
            .update_item()
            .table_name(self.table_name("map_pin"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression("ADD v :one"))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .condition_expression(condition)
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(v) = expected_version {
            builder = builder
                .expression_attribute_values(":expected_version", AttributeValue::N(v.to_string()));
        }
        let resp = builder
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Map pin {id} not found, or changed")))?;
        record_capacity("update_map_pin", resp.consumed_capacity(), CapKind::Write);
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_map_layers<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::MapLayer>>> {
        self.get_records("map_layer", ids).await
    }

    async fn list_map_layers(&self, location_id: &str) -> db::Result<Vec<db::MapLayer>> {
        query_all("list_map_layers", || {
            self.client
                .query()
                .table_name(self.table_name("map_layer"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn create_map_layer(
        &self,
        location_id: &str,
        name: &str,
        created_by: Option<&str>,
    ) -> db::Result<db::MapLayer> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = new_id();
        let now = crate::clock::now_sec();
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("map_layer"))
            .item("id", AttributeValue::S(id.clone()))
            .item("location_id", AttributeValue::S(location_id.to_string()))
            .item("name", AttributeValue::S(name.to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(by) = created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("create_map_layer", resp.consumed_capacity(), CapKind::Write);
        Ok(db::MapLayer {
            id,
            location_id: location_id.to_string(),
            name: name.to_string(),
            created_by: created_by.map(str::to_string),
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_map_layer(
        &self,
        id: &str,
        change: db::MapLayerUpdateShape<'_>,
    ) -> db::Result<db::MapLayer> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        match change {
            db::MapLayerUpdateShape::Name { name } => {
                update.set("name", AttributeValue::S(name.to_string()))
            }
            db::MapLayerUpdateShape::Delete => {
                update.set("deleted", AttributeValue::N(now.to_string()))
            }
        }
        let resp = self
            .client
            .update_item()
            .table_name(self.table_name("map_layer"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression(""))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .condition_expression("attribute_exists(id) AND attribute_not_exists(deleted)")
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Map layer {id} not found")))?;
        record_capacity("update_map_layer", resp.consumed_capacity(), CapKind::Write);
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_calendars<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::Calendar>>> {
        self.get_records("calendar", ids).await
    }

    async fn list_calendars(&self, location_id: &str) -> db::Result<Vec<db::Calendar>> {
        query_all("list_calendars", || {
            self.client
                .query()
                .table_name(self.table_name("calendar"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn create_calendar(
        &self,
        location_id: &str,
        name: &str,
        color: &str,
        created_by: Option<&str>,
    ) -> db::Result<db::Calendar> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = new_id();
        let now = crate::clock::now_sec();
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("calendar"))
            .item("id", AttributeValue::S(id.clone()))
            .item("location_id", AttributeValue::S(location_id.to_string()))
            .item("name", AttributeValue::S(name.to_string()))
            .item("color", AttributeValue::S(color.to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(by) = created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("create_calendar", resp.consumed_capacity(), CapKind::Write);
        Ok(db::Calendar {
            id,
            location_id: location_id.to_string(),
            name: name.to_string(),
            color: color.to_string(),
            created_by: created_by.map(str::to_string),
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_calendar(
        &self,
        id: &str,
        change: db::CalendarUpdateShape<'_>,
    ) -> db::Result<db::Calendar> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        match change {
            db::CalendarUpdateShape::Fields { name, color } => {
                update.set("name", AttributeValue::S(name.to_string()));
                update.set("color", AttributeValue::S(color.to_string()));
            }
            db::CalendarUpdateShape::Delete => {
                update.set("deleted", AttributeValue::N(now.to_string()))
            }
        }
        let resp = self
            .client
            .update_item()
            .table_name(self.table_name("calendar"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression(""))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .condition_expression("attribute_exists(id) AND attribute_not_exists(deleted)")
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Calendar {id} not found")))?;
        record_capacity("update_calendar", resp.consumed_capacity(), CapKind::Write);
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_calendar_events<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::CalendarEvent>>> {
        self.get_records("calendar_event", ids).await
    }

    async fn list_calendar_events(
        &self,
        location_id: &str,
        ending_after: u64,
    ) -> db::Result<Vec<db::CalendarEvent>> {
        query_all("list_calendar_events", || {
            self.client
                .query()
                .table_name(self.table_name("calendar_event"))
                .index_name("location_id-last_end-index")
                .key_condition_expression("location_id = :location_id AND last_end > :after")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
                .expression_attribute_values(":after", AttributeValue::N(ending_after.to_string()))
        })
        .await
    }

    async fn create_calendar_event(
        &self,
        e: db::NewCalendarEvent<'_>,
    ) -> db::Result<db::CalendarEvent> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = e.id.to_string();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("calendar_event"))
            .item("id", AttributeValue::S(id.clone()))
            .item("location_id", AttributeValue::S(e.location_id.to_string()))
            .item("title", AttributeValue::S(e.title.to_string()))
            .item("v", AttributeValue::N("1".to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        for (attr, value) in calendar_event_schedule(e.timing, e.recurrence) {
            if let Some(value) = value {
                put = put.item(attr, value);
            }
        }
        if let Some(calendar_id) = e.calendar_id {
            put = put.item("calendar_id", AttributeValue::S(calendar_id.to_string()));
        }
        if !e.description.is_empty() {
            put = put.item("description", AttributeValue::S(e.description.to_string()));
        }
        if let Some(notes) = string_list_value(e.note_ids) {
            put = put.item("note_ids", notes);
        }
        if let Some(by) = e.created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "create_calendar_event",
            resp.consumed_capacity(),
            CapKind::Write,
        );

        Ok(db::CalendarEvent {
            id,
            location_id: e.location_id.to_string(),
            calendar_id: e.calendar_id.map(str::to_string),
            title: e.title.to_string(),
            description: e.description.to_string(),
            timing: e.timing,
            recurrence: e.recurrence,
            last_end: crate::calendar::last_end(e.timing, e.recurrence),
            note_ids: e.note_ids.to_vec(),
            created_by: e.created_by.map(str::to_string),
            updated_by: None,
            version: 1,
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_calendar_event(
        &self,
        id: &str,
        change: db::CalendarEventUpdateShape<'_>,
    ) -> db::Result<db::CalendarEvent> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let live = "attribute_exists(id) AND attribute_not_exists(deleted)";
        let (condition, expected_version) = match change {
            db::CalendarEventUpdateShape::Fields {
                calendar_id,
                title,
                description,
                timing,
                recurrence,
                note_ids,
                by,
                expected_version,
            } => {
                update.set("title", AttributeValue::S(title.to_string()));
                for (attr, value) in calendar_event_schedule(timing, recurrence) {
                    update.set_or_remove(attr, value);
                }
                update.set_or_remove(
                    "calendar_id",
                    calendar_id.map(|c| AttributeValue::S(c.to_string())),
                );
                update.set_or_remove(
                    "description",
                    (!description.is_empty()).then(|| AttributeValue::S(description.to_string())),
                );
                update.set_or_remove("note_ids", string_list_value(note_ids));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (
                    format!("{live} AND v = :expected_version"),
                    Some(expected_version),
                )
            }
            db::CalendarEventUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (live.to_string(), None)
            }
        };

        let mut builder = self
            .client
            .update_item()
            .table_name(self.table_name("calendar_event"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression("ADD v :one"))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .condition_expression(condition)
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(v) = expected_version {
            builder = builder
                .expression_attribute_values(":expected_version", AttributeValue::N(v.to_string()));
        }
        let resp = builder
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Calendar event {id} not found, or changed")))?;
        record_capacity(
            "update_calendar_event",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_meetings<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::Meeting>>> {
        self.get_records("meeting", ids).await
    }

    async fn list_meetings(
        &self,
        location_id: &str,
        starts_after: Option<u64>,
        starts_before: Option<u64>,
        newest_first: bool,
        limit: usize,
    ) -> db::Result<Vec<db::Meeting>> {
        // `starts_after` is inclusive and `starts_before` exclusive; a key condition
        // takes one comparison on the sort key, so a window is a BETWEEN.
        let mut condition = "location_id = :location_id".to_string();
        let mut values = vec![(":location_id", AttributeValue::S(location_id.to_string()))];
        match (starts_after, starts_before) {
            (_, Some(0)) => return Ok(Vec::new()),
            (Some(after), Some(before)) => {
                condition.push_str(" AND starts_at BETWEEN :after AND :before");
                values.push((":after", AttributeValue::N(after.to_string())));
                values.push((":before", AttributeValue::N((before - 1).to_string())));
            }
            (Some(after), None) => {
                condition.push_str(" AND starts_at >= :after");
                values.push((":after", AttributeValue::N(after.to_string())));
            }
            (None, Some(before)) => {
                condition.push_str(" AND starts_at < :before");
                values.push((":before", AttributeValue::N(before.to_string())));
            }
            (None, None) => {}
        }
        let mut meetings: Vec<db::Meeting> = Vec::new();
        let mut exclusive_start_key = None;
        while meetings.len() < limit {
            // `Limit` counts rows read before the filter drops the deleted ones, so a
            // page can come back short with more to read: keep going until there are
            // enough or the index runs out.
            let page_size = limit.saturating_sub(meetings.len()).max(25);
            let mut query = self
                .client
                .query()
                .table_name(self.table_name("meeting"))
                .index_name("location_id-starts_at-index")
                .key_condition_expression(&condition)
                .filter_expression("attribute_not_exists(deleted)")
                .scan_index_forward(!newest_first)
                .limit(i32::try_from(page_size).unwrap_or(i32::MAX))
                .set_exclusive_start_key(exclusive_start_key.take())
                .return_consumed_capacity(ReturnConsumedCapacity::Total);
            for (name, value) in &values {
                query = query.expression_attribute_values(*name, value.clone());
            }
            let resp = query
                .send()
                .await
                .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
            record_capacity("list_meetings", resp.consumed_capacity(), CapKind::Read);
            meetings.extend(hydrate_items::<db::Meeting>(resp.items)?);
            exclusive_start_key = resp.last_evaluated_key;
            if exclusive_start_key.is_none() {
                break;
            }
        }
        meetings.truncate(limit);
        Ok(meetings)
    }

    async fn create_meeting(&self, m: db::NewMeeting<'_>) -> db::Result<db::Meeting> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = new_id();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("meeting"))
            .item("id", AttributeValue::S(id.clone()))
            .item("location_id", AttributeValue::S(m.location_id.to_string()))
            .item("title", AttributeValue::S(m.title.to_string()))
            .item("starts_at", AttributeValue::N(m.starts_at.to_string()))
            .item("v", AttributeValue::N("1".to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if !m.description.is_empty() {
            put = put.item("description", AttributeValue::S(m.description.to_string()));
        }
        if let Some(by) = m.created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("create_meeting", resp.consumed_capacity(), CapKind::Write);
        Ok(db::Meeting {
            id,
            location_id: m.location_id.to_string(),
            title: m.title.to_string(),
            description: m.description.to_string(),
            starts_at: m.starts_at,
            started_at: None,
            finished_at: None,
            created_by: m.created_by.map(str::to_string),
            updated_by: None,
            version: 1,
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_meeting(
        &self,
        id: &str,
        change: db::MeetingUpdateShape<'_>,
    ) -> db::Result<db::Meeting> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let (by, expected_version) = match change {
            db::MeetingUpdateShape::Fields {
                title,
                description,
                starts_at,
                by,
                expected_version,
            } => {
                update.set("title", AttributeValue::S(title.to_string()));
                update.set("starts_at", AttributeValue::N(starts_at.to_string()));
                update.set_or_remove(
                    "description",
                    (!description.is_empty()).then(|| AttributeValue::S(description.to_string())),
                );
                (by, Some(expected_version))
            }
            db::MeetingUpdateShape::Start {
                at,
                by,
                expected_version,
            } => {
                update.set("started_at", AttributeValue::N(at.to_string()));
                // Starting a finished meeting reopens it.
                update.remove("finished_at");
                (by, Some(expected_version))
            }
            db::MeetingUpdateShape::Finish {
                at,
                by,
                expected_version,
            } => {
                update.set("finished_at", AttributeValue::N(at.to_string()));
                (by, Some(expected_version))
            }
            db::MeetingUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                (by, None)
            }
        };
        update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
        let live = "attribute_exists(id) AND attribute_not_exists(deleted)";
        let condition = match expected_version {
            Some(_) => format!("{live} AND v = :expected_version"),
            None => live.to_string(),
        };

        let mut builder = self
            .client
            .update_item()
            .table_name(self.table_name("meeting"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression("ADD v :one"))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .condition_expression(condition)
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(v) = expected_version {
            builder = builder
                .expression_attribute_values(":expected_version", AttributeValue::N(v.to_string()));
        }
        let resp = builder
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Meeting {id} not found, or changed")))?;
        record_capacity("update_meeting", resp.consumed_capacity(), CapKind::Write);
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_agenda_items<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::AgendaItem>>> {
        self.get_records("agenda_item", ids).await
    }

    async fn list_agenda_items(&self, meeting_id: &str) -> db::Result<Vec<db::AgendaItem>> {
        query_all("list_agenda_items", || {
            self.client
                .query()
                .table_name(self.table_name("agenda_item"))
                .index_name("meeting_id-index")
                .key_condition_expression("meeting_id = :meeting_id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":meeting_id",
                    AttributeValue::S(meeting_id.to_string()),
                )
        })
        .await
    }

    async fn create_agenda_item(&self, i: db::NewAgendaItem<'_>) -> db::Result<db::AgendaItem> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = i.id.to_string();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("agenda_item"))
            .item("id", AttributeValue::S(id.clone()))
            .item("meeting_id", AttributeValue::S(i.meeting_id.to_string()))
            .item("location_id", AttributeValue::S(i.location_id.to_string()))
            .item(
                "presenter_id",
                AttributeValue::S(i.presenter_id.to_string()),
            )
            .item("position", AttributeValue::N(i.position.to_string()))
            .item("v", AttributeValue::N("1".to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if !i.text.is_empty() {
            put = put.item("text", AttributeValue::S(i.text.to_string()));
        }
        for (attr, ids) in [
            ("task_ids", i.task_ids),
            ("equipment_ids", i.equipment_ids),
            ("on_call_role_ids", i.on_call_role_ids),
            ("photo_asset_ids", i.photo_asset_ids),
            ("note_ids", i.note_ids),
        ] {
            if let Some(list) = string_list_value(ids) {
                put = put.item(attr, list);
            }
        }
        if let Some(by) = i.created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "create_agenda_item",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(db::AgendaItem {
            id,
            meeting_id: i.meeting_id.to_string(),
            location_id: i.location_id.to_string(),
            text: i.text.to_string(),
            presenter_id: i.presenter_id.to_string(),
            position: i.position,
            task_ids: i.task_ids.to_vec(),
            equipment_ids: i.equipment_ids.to_vec(),
            on_call_role_ids: i.on_call_role_ids.to_vec(),
            photo_asset_ids: i.photo_asset_ids.to_vec(),
            note_ids: i.note_ids.to_vec(),
            created_by: i.created_by.map(str::to_string),
            updated_by: None,
            version: 1,
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_agenda_item(
        &self,
        id: &str,
        change: db::AgendaItemUpdateShape<'_>,
    ) -> db::Result<db::AgendaItem> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let (by, expected_version) = match change {
            db::AgendaItemUpdateShape::Fields {
                text,
                presenter_id,
                task_ids,
                equipment_ids,
                on_call_role_ids,
                photo_asset_ids,
                note_ids,
                by,
                expected_version,
            } => {
                update.set("presenter_id", AttributeValue::S(presenter_id.to_string()));
                update.set_or_remove(
                    "text",
                    (!text.is_empty()).then(|| AttributeValue::S(text.to_string())),
                );
                update.set_or_remove("task_ids", string_list_value(task_ids));
                update.set_or_remove("equipment_ids", string_list_value(equipment_ids));
                update.set_or_remove("on_call_role_ids", string_list_value(on_call_role_ids));
                update.set_or_remove("photo_asset_ids", string_list_value(photo_asset_ids));
                update.set_or_remove("note_ids", string_list_value(note_ids));
                (by, Some(expected_version))
            }
            db::AgendaItemUpdateShape::Position {
                position,
                by,
                expected_version,
            } => {
                update.set("position", AttributeValue::N(position.to_string()));
                (by, Some(expected_version))
            }
            db::AgendaItemUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                (by, None)
            }
        };
        update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
        let live = "attribute_exists(id) AND attribute_not_exists(deleted)";
        let condition = match expected_version {
            Some(_) => format!("{live} AND v = :expected_version"),
            None => live.to_string(),
        };

        let mut builder = self
            .client
            .update_item()
            .table_name(self.table_name("agenda_item"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression("ADD v :one"))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .condition_expression(condition)
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(v) = expected_version {
            builder = builder
                .expression_attribute_values(":expected_version", AttributeValue::N(v.to_string()));
        }
        let resp = builder
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Agenda item {id} not found, or changed")))?;
        record_capacity(
            "update_agenda_item",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_on_call_roles<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::OnCallRole>>> {
        self.get_records("on_call_role", ids).await
    }

    async fn list_on_call_roles(&self, location_id: &str) -> db::Result<Vec<db::OnCallRole>> {
        query_all("list_on_call_roles", || {
            self.client
                .query()
                .table_name(self.table_name("on_call_role"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn create_on_call_role(&self, role: db::NewOnCallRole<'_>) -> db::Result<db::OnCallRole> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = role.id.to_string();
        let now = crate::clock::now_sec();
        let members_changed_at = role.primary_person_id.map(|_| now);
        // Optional attributes are omitted when absent rather than stored as Null, and a
        // String Set cannot be stored empty.
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("on_call_role"))
            .item("id", AttributeValue::S(id.clone()))
            .item(
                "location_id",
                AttributeValue::S(role.location_id.to_string()),
            )
            .item("name", AttributeValue::S(role.name.to_string()))
            .item("v", AttributeValue::N("1".to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if !role.description.is_empty() {
            put = put.item(
                "description",
                AttributeValue::S(role.description.to_string()),
            );
        }
        if let Some(phone) = role.phone {
            put = put.item("phone", AttributeValue::S(phone.to_string()));
        }
        if let Some(primary) = role.primary_person_id {
            put = put.item("primary_person_id", AttributeValue::S(primary.to_string()));
        }
        if !role.secondary_person_ids.is_empty() {
            put = put.item(
                "secondary_person_ids",
                AttributeValue::Ss(role.secondary_person_ids.to_vec()),
            );
        }
        if let Some(at) = members_changed_at {
            put = put.item("members_changed_at", AttributeValue::N(at.to_string()));
        }
        if let Some(notes) = string_list_value(role.note_ids) {
            put = put.item("note_ids", notes);
        }
        if let Some(by) = role.created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "create_on_call_role",
            resp.consumed_capacity(),
            CapKind::Write,
        );

        Ok(db::OnCallRole {
            id,
            location_id: role.location_id.to_string(),
            name: role.name.to_string(),
            description: role.description.to_string(),
            phone: role.phone.map(str::to_string),
            primary_person_id: role.primary_person_id.map(str::to_string),
            secondary_person_ids: role.secondary_person_ids.to_vec(),
            members_changed_at,
            note_ids: role.note_ids.to_vec(),
            created_by: role.created_by.map(str::to_string),
            updated_by: None,
            version: 1,
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_on_call_role(
        &self,
        id: &str,
        change: db::OnCallRoleUpdateShape<'_>,
    ) -> db::Result<db::OnCallRole> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let live = "attribute_exists(id) AND attribute_not_exists(deleted)";
        let (condition, expected_version) = match change {
            db::OnCallRoleUpdateShape::Fields {
                name,
                description,
                phone,
                primary_person_id,
                secondary_person_ids,
                members_changed_at,
                note_ids,
                by,
                expected_version,
            } => {
                update.set("name", AttributeValue::S(name.to_string()));
                update.set_or_remove(
                    "description",
                    (!description.is_empty()).then(|| AttributeValue::S(description.to_string())),
                );
                update.set_or_remove("phone", phone.map(|p| AttributeValue::S(p.to_string())));
                update.set_or_remove(
                    "primary_person_id",
                    primary_person_id.map(|p| AttributeValue::S(p.to_string())),
                );
                update.set_or_remove(
                    "secondary_person_ids",
                    (!secondary_person_ids.is_empty())
                        .then(|| AttributeValue::Ss(secondary_person_ids.to_vec())),
                );
                update.set_or_remove(
                    "members_changed_at",
                    members_changed_at.map(|t| AttributeValue::N(t.to_string())),
                );
                update.set_or_remove("note_ids", string_list_value(note_ids));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (
                    format!("{live} AND v = :expected_version"),
                    Some(expected_version),
                )
            }
            db::OnCallRoleUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (live.to_string(), None)
            }
        };

        let mut builder = self
            .client
            .update_item()
            .table_name(self.table_name("on_call_role"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression("ADD v :one"))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .condition_expression(condition)
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(v) = expected_version {
            builder = builder
                .expression_attribute_values(":expected_version", AttributeValue::N(v.to_string()));
        }
        let resp = builder
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("On-call role {id} not found, or changed")))?;
        record_capacity(
            "update_on_call_role",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_shared_contacts<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::SharedContact>>> {
        self.get_records("shared_contact", ids).await
    }

    async fn list_shared_contacts(
        &self,
        scope: db::SharedContactScope<'_>,
    ) -> db::Result<Vec<db::SharedContact>> {
        query_all("list_shared_contacts", || {
            self.client
                .query()
                .table_name(self.table_name("shared_contact"))
                .index_name("scope-index")
                .key_condition_expression("#scope = :scope")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_names("#scope", "scope")
                .expression_attribute_values(
                    ":scope",
                    AttributeValue::S(shared_contact_scope(scope)),
                )
        })
        .await
    }

    async fn list_all_shared_contacts(&self) -> db::Result<Vec<db::SharedContact>> {
        // Strongly consistent, so a sync Tally runs straight after a save sees the save.
        // The table is small, so the doubled read cost is too.
        scan_all("list_all_shared_contacts", || {
            self.client
                .scan()
                .table_name(self.table_name("shared_contact"))
                .filter_expression("attribute_not_exists(deleted)")
                .consistent_read(true)
        })
        .await
    }

    async fn create_shared_contact(
        &self,
        contact: db::NewSharedContact<'_>,
    ) -> db::Result<db::SharedContact> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = new_id();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("shared_contact"))
            .item("id", AttributeValue::S(id.clone()))
            .item(
                "scope",
                AttributeValue::S(shared_contact_scope(contact.scope)),
            )
            .item(
                "instance_id",
                AttributeValue::S(contact.instance_id.to_string()),
            )
            .item("name", AttributeValue::S(contact.name.to_string()))
            .item("phone_can_sms", AttributeValue::Bool(contact.phone_can_sms))
            .item("v", AttributeValue::N("1".to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(location_id) = contact.scope.location_id() {
            put = put.item("location_id", AttributeValue::S(location_id.to_string()));
        }
        if !contact.description.is_empty() {
            put = put.item(
                "description",
                AttributeValue::S(contact.description.to_string()),
            );
        }
        if let Some(phone) = contact.phone {
            put = put.item("phone", AttributeValue::S(phone.to_string()));
        }
        if let Some(email) = contact.email {
            put = put.item("email", AttributeValue::S(email.to_string()));
        }
        if let Some(by) = contact.created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "create_shared_contact",
            resp.consumed_capacity(),
            CapKind::Write,
        );

        Ok(db::SharedContact {
            id,
            location_id: contact.scope.location_id().map(str::to_string),
            instance_id: contact.instance_id.to_string(),
            name: contact.name.to_string(),
            description: contact.description.to_string(),
            phone: contact.phone.map(str::to_string),
            phone_can_sms: contact.phone_can_sms,
            email: contact.email.map(str::to_string),
            created_by: contact.created_by.map(str::to_string),
            updated_by: None,
            version: 1,
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_shared_contact(
        &self,
        id: &str,
        change: db::SharedContactUpdateShape<'_>,
    ) -> db::Result<db::SharedContact> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let live = "attribute_exists(id) AND attribute_not_exists(deleted)";
        let (condition, expected_version) = match change {
            db::SharedContactUpdateShape::Fields {
                name,
                description,
                phone,
                phone_can_sms,
                email,
                by,
                expected_version,
            } => {
                update.set("name", AttributeValue::S(name.to_string()));
                update.set_or_remove(
                    "description",
                    (!description.is_empty()).then(|| AttributeValue::S(description.to_string())),
                );
                update.set_or_remove("phone", phone.map(|p| AttributeValue::S(p.to_string())));
                update.set("phone_can_sms", AttributeValue::Bool(phone_can_sms));
                update.set_or_remove("email", email.map(|e| AttributeValue::S(e.to_string())));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (
                    format!("{live} AND v = :expected_version"),
                    Some(expected_version),
                )
            }
            db::SharedContactUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (live.to_string(), None)
            }
        };

        let mut builder = self
            .client
            .update_item()
            .table_name(self.table_name("shared_contact"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression("ADD v :one"))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .condition_expression(condition)
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(v) = expected_version {
            builder = builder
                .expression_attribute_values(":expected_version", AttributeValue::N(v.to_string()));
        }
        let resp = builder
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Shared contact {id} not found, or changed")))?;
        record_capacity(
            "update_shared_contact",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_equipment<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::Equipment>>> {
        self.get_records("equipment", ids).await
    }

    async fn list_equipment(&self, location_id: &str) -> db::Result<Vec<db::Equipment>> {
        query_all("list_equipment", || {
            self.client
                .query()
                .table_name(self.table_name("equipment"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn create_equipment(
        &self,
        equipment: db::NewEquipment<'_>,
    ) -> db::Result<(db::Equipment, db::EquipmentLogEntry)> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now_us = crate::clock::now_us();
        let now = now_us / 1_000_000;
        let row = db::Equipment {
            id: equipment.id.to_string(),
            location_id: equipment.location_id.to_string(),
            equipment_type: equipment.equipment_type.to_string(),
            name: equipment.name.to_string(),
            description: equipment.description.to_string(),
            status: equipment.status.to_string(),
            status_changed_at: now,
            last_checked_at: None,
            photo_asset_ids: equipment.photo_asset_ids.to_vec(),
            note_ids: equipment.note_ids.to_vec(),
            created_by: equipment.created_by.map(str::to_string),
            updated_by: None,
            version: 1,
            deleted: None,
            created_at: now,
            updated_at: now,
        };
        let entry = db::EquipmentLogEntry {
            id: new_id(),
            equipment_id: row.id.clone(),
            location_id: row.location_id.clone(),
            kind: db::EquipmentLogKind::StatusChange,
            from_status: None,
            status: row.status.clone(),
            comment: equipment.comment.to_string(),
            created_by: row.created_by.clone(),
            created_at: now,
            created_us: now_us,
        };
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut item = HashMap::from([
            ("id".to_string(), AttributeValue::S(row.id.clone())),
            (
                "location_id".to_string(),
                AttributeValue::S(row.location_id.clone()),
            ),
            (
                "equipment_type".to_string(),
                AttributeValue::S(row.equipment_type.clone()),
            ),
            ("name".to_string(), AttributeValue::S(row.name.clone())),
            ("status".to_string(), AttributeValue::S(row.status.clone())),
            (
                "status_changed_at".to_string(),
                AttributeValue::N(now.to_string()),
            ),
            ("v".to_string(), AttributeValue::N("1".to_string())),
            ("created_at".to_string(), AttributeValue::N(now.to_string())),
            ("updated_at".to_string(), AttributeValue::N(now.to_string())),
        ]);
        if !row.description.is_empty() {
            item.insert(
                "description".to_string(),
                AttributeValue::S(row.description.clone()),
            );
        }
        if let Some(photos) = string_list_value(&row.photo_asset_ids) {
            item.insert("photo_asset_ids".to_string(), photos);
        }
        if let Some(notes) = string_list_value(&row.note_ids) {
            item.insert("note_ids".to_string(), notes);
        }
        if let Some(by) = &row.created_by {
            item.insert("created_by".to_string(), AttributeValue::S(by.clone()));
        }
        let put = |table: &str, item: HashMap<String, AttributeValue>| {
            aws_sdk_dynamodb::types::Put::builder()
                .table_name(self.table_name(table))
                .set_item(Some(item))
                .condition_expression("attribute_not_exists(id)")
                .build()
                .map(|p| TransactWriteItem::builder().put(p).build())
                .map_err(|e| Error::Infrastructure(e.to_string()))
        };
        let resp = self
            .client
            .transact_write_items()
            .transact_items(put("equipment", item)?)
            .transact_items(put("equipment_log", equipment_log_item(&entry))?)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        for capacity in resp.consumed_capacity() {
            record_capacity("create_equipment", Some(capacity), CapKind::Write);
        }
        Ok((row, entry))
    }

    async fn update_equipment(
        &self,
        id: &str,
        change: db::EquipmentUpdateShape<'_>,
    ) -> db::Result<db::Equipment> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let live = "attribute_exists(id) AND attribute_not_exists(deleted)";
        let (condition, expected_version) = match change {
            db::EquipmentUpdateShape::Fields {
                equipment_type,
                name,
                description,
                photo_asset_ids,
                note_ids,
                by,
                expected_version,
            } => {
                update.set(
                    "equipment_type",
                    AttributeValue::S(equipment_type.to_string()),
                );
                update.set("name", AttributeValue::S(name.to_string()));
                update.set_or_remove(
                    "description",
                    (!description.is_empty()).then(|| AttributeValue::S(description.to_string())),
                );
                update.set_or_remove("photo_asset_ids", string_list_value(photo_asset_ids));
                update.set_or_remove("note_ids", string_list_value(note_ids));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (
                    format!("{live} AND v = :expected_version"),
                    Some(expected_version),
                )
            }
            db::EquipmentUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (live.to_string(), None)
            }
        };

        let mut builder = self
            .client
            .update_item()
            .table_name(self.table_name("equipment"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression("ADD v :one"))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .condition_expression(condition)
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(v) = expected_version {
            builder = builder
                .expression_attribute_values(":expected_version", AttributeValue::N(v.to_string()));
        }
        let resp = builder
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Equipment {id} not found, or changed")))?;
        record_capacity("update_equipment", resp.consumed_capacity(), CapKind::Write);
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn add_equipment_log_entry(
        &self,
        entry: db::NewEquipmentLogEntry<'_>,
    ) -> db::Result<(db::Equipment, db::EquipmentLogEntry)> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now_us = crate::clock::now_us();
        let now = now_us / 1_000_000;
        let (kind, from_status, status) = match entry.change {
            db::EquipmentLogChange::Status { from, to } => {
                (db::EquipmentLogKind::StatusChange, Some(from), to)
            }
            db::EquipmentLogChange::Check { status } => (db::EquipmentLogKind::Check, None, status),
        };
        let row = db::EquipmentLogEntry {
            id: new_id(),
            equipment_id: entry.equipment_id.to_string(),
            location_id: entry.location_id.to_string(),
            kind,
            from_status: from_status.map(str::to_string),
            status: status.to_string(),
            comment: entry.comment.to_string(),
            created_by: entry.by.map(str::to_string),
            created_at: now,
            created_us: now_us,
        };

        // The equipment must still be live and in the status the entry starts from. A
        // log entry is not an edit, so it leaves `v` and `updated_at` alone.
        let mut update = UpdateExpr::default();
        let expected = match entry.change {
            db::EquipmentLogChange::Status { from, to } => {
                update.set("status", AttributeValue::S(to.to_string()));
                update.set("status_changed_at", AttributeValue::N(now.to_string()));
                from
            }
            db::EquipmentLogChange::Check { status } => {
                update.set("last_checked_at", AttributeValue::N(now.to_string()));
                status
            }
        };
        update
            .names
            .insert("#cur_status".to_string(), "status".to_string());
        update.values.insert(
            ":expected_status".to_string(),
            AttributeValue::S(expected.to_string()),
        );
        let equipment_update = aws_sdk_dynamodb::types::Update::builder()
            .table_name(self.table_name("equipment"))
            .key("id", AttributeValue::S(entry.equipment_id.to_string()))
            .update_expression(update.expression(""))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .condition_expression(
                "attribute_exists(id) AND attribute_not_exists(deleted) \
                 AND #cur_status = :expected_status",
            )
            .build()
            .map_err(|e| Error::Infrastructure(e.to_string()))?;
        let log_put = aws_sdk_dynamodb::types::Put::builder()
            .table_name(self.table_name("equipment_log"))
            .set_item(Some(equipment_log_item(&row)))
            .condition_expression("attribute_not_exists(id)")
            .build()
            .map_err(|e| Error::Infrastructure(e.to_string()))?;
        let resp = self
            .client
            .transact_write_items()
            .transact_items(
                TransactWriteItem::builder()
                    .update(equipment_update)
                    .build(),
            )
            .transact_items(TransactWriteItem::builder().put(log_put).build())
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| {
                map_transact_err(
                    e,
                    format!("Equipment {} not found, or changed", entry.equipment_id),
                )
            })?;
        for capacity in resp.consumed_capacity() {
            record_capacity("add_equipment_log_entry", Some(capacity), CapKind::Write);
        }

        // A transaction returns no attributes, so read the equipment back — strongly
        // consistent, so it shows this write.
        let got = self
            .client
            .get_item()
            .table_name(self.table_name("equipment"))
            .key("id", AttributeValue::S(entry.equipment_id.to_string()))
            .consistent_read(true)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("get_equipment", got.consumed_capacity(), CapKind::Read);
        let equipment = got
            .item
            .ok_or_else(|| db::Error::NotFound(format!("Equipment {}", entry.equipment_id)))?;
        Ok((hydrate_item(equipment)?, row))
    }

    async fn list_equipment_log(
        &self,
        equipment_id: &str,
    ) -> db::Result<Vec<db::EquipmentLogEntry>> {
        query_all("list_equipment_log", || {
            self.client
                .query()
                .table_name(self.table_name("equipment_log"))
                .index_name("equipment_id-index")
                .key_condition_expression("equipment_id = :equipment_id")
                .expression_attribute_values(
                    ":equipment_id",
                    AttributeValue::S(equipment_id.to_string()),
                )
        })
        .await
    }

    async fn get_equipment_reservations<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::EquipmentReservation>>> {
        self.get_records("equipment_reservation", ids).await
    }

    async fn list_equipment_reservations(
        &self,
        location_id: &str,
        ending_after: u64,
    ) -> db::Result<Vec<db::EquipmentReservation>> {
        query_all("list_equipment_reservations", || {
            self.client
                .query()
                .table_name(self.table_name("equipment_reservation"))
                .index_name("location_id-end_time-index")
                .key_condition_expression("location_id = :location_id AND end_time > :after")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
                .expression_attribute_values(":after", AttributeValue::N(ending_after.to_string()))
        })
        .await
    }

    async fn create_equipment_reservation(
        &self,
        r: db::NewEquipmentReservation<'_>,
    ) -> db::Result<db::EquipmentReservation> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        if r.equipment_ids.is_empty() {
            return Err(Error::Infrastructure(
                "A reservation needs at least one piece of equipment".to_string(),
            ));
        }
        let id = new_id();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("equipment_reservation"))
            .item("id", AttributeValue::S(id.clone()))
            .item("location_id", AttributeValue::S(r.location_id.to_string()))
            .item(
                "equipment_ids",
                AttributeValue::Ss(r.equipment_ids.to_vec()),
            )
            .item("start_time", AttributeValue::N(r.start_time.to_string()))
            .item("end_time", AttributeValue::N(r.end_time.to_string()))
            .item("v", AttributeValue::N("1".to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if !r.reserved_for_person_ids.is_empty() {
            put = put.item(
                "reserved_for_person_ids",
                AttributeValue::Ss(r.reserved_for_person_ids.to_vec()),
            );
        }
        if let Some(text) = r.reserved_for_text {
            put = put.item("reserved_for_text", AttributeValue::S(text.to_string()));
        }
        if !r.description.is_empty() {
            put = put.item("description", AttributeValue::S(r.description.to_string()));
        }
        if let Some(by) = r.created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "create_equipment_reservation",
            resp.consumed_capacity(),
            CapKind::Write,
        );

        Ok(db::EquipmentReservation {
            id,
            location_id: r.location_id.to_string(),
            equipment_ids: r.equipment_ids.to_vec(),
            start_time: r.start_time,
            end_time: r.end_time,
            reserved_for_person_ids: r.reserved_for_person_ids.to_vec(),
            reserved_for_text: r.reserved_for_text.map(str::to_string),
            description: r.description.to_string(),
            created_by: r.created_by.map(str::to_string),
            updated_by: None,
            version: 1,
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_equipment_reservation(
        &self,
        id: &str,
        change: db::EquipmentReservationUpdateShape<'_>,
    ) -> db::Result<db::EquipmentReservation> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let live = "attribute_exists(id) AND attribute_not_exists(deleted)";
        let (condition, expected_version) = match change {
            db::EquipmentReservationUpdateShape::Fields {
                equipment_ids,
                start_time,
                end_time,
                reserved_for_person_ids,
                reserved_for_text,
                description,
                by,
                expected_version,
            } => {
                if equipment_ids.is_empty() {
                    return Err(Error::Infrastructure(
                        "A reservation needs at least one piece of equipment".to_string(),
                    ));
                }
                update.set("equipment_ids", AttributeValue::Ss(equipment_ids.to_vec()));
                update.set("start_time", AttributeValue::N(start_time.to_string()));
                update.set("end_time", AttributeValue::N(end_time.to_string()));
                update.set_or_remove(
                    "reserved_for_person_ids",
                    (!reserved_for_person_ids.is_empty())
                        .then(|| AttributeValue::Ss(reserved_for_person_ids.to_vec())),
                );
                // The single-member attribute older reservations have; see hydration.
                update.remove("reserved_for_person_id");
                update.set_or_remove(
                    "reserved_for_text",
                    reserved_for_text.map(|t| AttributeValue::S(t.to_string())),
                );
                update.set_or_remove(
                    "description",
                    (!description.is_empty()).then(|| AttributeValue::S(description.to_string())),
                );
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (
                    format!("{live} AND v = :expected_version"),
                    Some(expected_version),
                )
            }
            db::EquipmentReservationUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (live.to_string(), None)
            }
        };

        let mut builder = self
            .client
            .update_item()
            .table_name(self.table_name("equipment_reservation"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression("ADD v :one"))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .condition_expression(condition)
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(v) = expected_version {
            builder = builder
                .expression_attribute_values(":expected_version", AttributeValue::N(v.to_string()));
        }
        let resp = builder.send().await.map_err(|e| {
            map_update_err(
                e,
                format!("Equipment reservation {id} not found, or changed"),
            )
        })?;
        record_capacity(
            "update_equipment_reservation",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_location_shares<T: AsRef<str> + Sync>(
        &self,
        person_ids: &[T],
    ) -> db::Result<Vec<Option<db::LocationShare>>> {
        self.get_records("location_share", person_ids).await
    }

    async fn list_location_shares(&self, location_id: &str) -> db::Result<Vec<db::LocationShare>> {
        query_all("list_location_shares", || {
            self.client
                .query()
                .table_name(self.table_name("location_share"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn put_location_share(&self, share: &db::LocationShare) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let n = |v: u64| AttributeValue::N(v.to_string());
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("location_share"))
            .item("id", AttributeValue::S(share.person_id.clone()))
            .item("location_id", AttributeValue::S(share.location_id.clone()))
            .item("interval_secs", n(share.interval_secs))
            .item("started_at", n(share.started_at))
            .item("ends_at", n(share.ends_at))
            .item("updated_at", n(share.updated_at))
            .item("expires_at", n(share.expires_at))
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        // Optional attributes are omitted when absent rather than stored as Null.
        for (attr, value) in position_attributes(&share.position) {
            if let Some(value) = value {
                put = put.item(attr, value);
            }
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "put_location_share",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn update_location_share_position(
        &self,
        person_id: &str,
        position: &db::SharedPosition,
        updated_at: u64,
        expires_at: u64,
    ) -> db::Result<db::LocationShare> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let mut update = UpdateExpr::default();
        for (attr, value) in position_attributes(position) {
            update.set_or_remove(attr, value);
        }
        update.set("updated_at", AttributeValue::N(updated_at.to_string()));
        update.set("expires_at", AttributeValue::N(expires_at.to_string()));
        let resp = self
            .client
            .update_item()
            .table_name(self.table_name("location_share"))
            .key("id", AttributeValue::S(person_id.to_string()))
            .update_expression(update.expression(""))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .condition_expression("attribute_exists(id) AND ends_at > :updated_at")
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| {
                map_update_err(e, format!("No location share for {person_id}, or it ended"))
            })?;
        record_capacity(
            "update_location_share_position",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn delete_location_share(
        &self,
        person_id: &str,
    ) -> db::Result<Option<db::LocationShare>> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .delete_item()
            .table_name(self.table_name("location_share"))
            .key("id", AttributeValue::S(person_id.to_string()))
            .return_values(ReturnValue::AllOld)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "delete_location_share",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        match resp.attributes {
            Some(item) if !item.is_empty() => Ok(Some(hydrate_item(item)?)),
            _ => Ok(None),
        }
    }

    async fn list_availability(
        &self,
        location_id: &str,
        from: chrono::NaiveDate,
        to: chrono::NaiveDate,
    ) -> db::Result<Vec<db::Availability>> {
        // `$` sorts straight after `#`, so the upper bound takes in all of `to`.
        let first = format!("{}#", crate::availability::format_date(from));
        let last = format!("{}$", crate::availability::format_date(to));
        query_all("list_availability", || {
            self.client
                .query()
                .table_name(self.table_name("availability"))
                .key_condition_expression(
                    "location_id = :location_id AND sk BETWEEN :first AND :last",
                )
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
                .expression_attribute_values(":first", AttributeValue::S(first.clone()))
                .expression_attribute_values(":last", AttributeValue::S(last.clone()))
        })
        .await
    }

    async fn put_availability(&self, availability: &db::Availability) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let a = availability;
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("availability"))
            .item("location_id", AttributeValue::S(a.location_id.clone()))
            .item(
                "sk",
                AttributeValue::S(availability_sk(a.date, &a.person_id)),
            )
            .item("person_id", AttributeValue::S(a.person_id.clone()))
            .item(
                "date",
                AttributeValue::S(crate::availability::format_date(a.date)),
            )
            .item("updated_at", AttributeValue::N(a.updated_at.to_string()))
            .item("expires_at", AttributeValue::N(a.expires_at.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        // Optional attributes are omitted when absent rather than stored as Null.
        if let Some(day) = a.day {
            put = put.item("day", AttributeValue::S(day.as_str().to_string()));
        }
        if let Some(night) = a.night {
            put = put.item("night", AttributeValue::S(night.as_str().to_string()));
        }
        if !a.note.is_empty() {
            put = put.item("note", AttributeValue::S(a.note.clone()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("put_availability", resp.consumed_capacity(), CapKind::Write);
        Ok(())
    }

    async fn delete_availability(
        &self,
        location_id: &str,
        date: chrono::NaiveDate,
        person_id: &str,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .delete_item()
            .table_name(self.table_name("availability"))
            .key("location_id", AttributeValue::S(location_id.to_string()))
            .key("sk", AttributeValue::S(availability_sk(date, person_id)))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "delete_availability",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn put_notifications(&self, records: Vec<db::NotificationRecord>) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let table_name = self.table_name("notification");
        // BatchWriteItem takes at most 25 puts.
        for chunk in records.chunks(25) {
            let mut pending = chunk
                .iter()
                .map(|n| {
                    Ok(WriteRequest::builder()
                        .put_request(
                            PutRequest::builder()
                                .set_item(Some(notification_item(n)))
                                .build()
                                .map_err(|e| Error::Infrastructure(e.to_string()))?,
                        )
                        .build())
                })
                .collect::<db::Result<Vec<_>>>()?;

            // As with BatchGetItem, DynamoDB may defer part of a batch.
            for attempt in 1..=BATCH_GET_MAX_ATTEMPTS {
                if attempt > 1 {
                    tokio::time::sleep(batch_get_backoff(attempt - 1)).await;
                }
                let resp = self
                    .client
                    .batch_write_item()
                    .request_items(table_name.clone(), pending)
                    .return_consumed_capacity(ReturnConsumedCapacity::Total)
                    .send()
                    .await
                    .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
                batch_record_capacity(
                    "put_notifications",
                    resp.consumed_capacity(),
                    CapKind::Write,
                );
                pending = resp
                    .unprocessed_items
                    .and_then(|mut tables| tables.remove(&table_name))
                    .unwrap_or_default();
                if pending.is_empty() {
                    break;
                }
                tracing::warn!(
                    table = %table_name,
                    unprocessed = pending.len(),
                    attempt,
                    "batch_write returned unprocessed items; retrying"
                );
            }
            if !pending.is_empty() {
                return Err(Error::Infrastructure(format!(
                    "batch_write {table_name}: {} item(s) still unprocessed after {BATCH_GET_MAX_ATTEMPTS} attempts",
                    pending.len(),
                )));
            }
        }
        Ok(())
    }

    async fn list_notifications(
        &self,
        person_id: &str,
        after_sk: Option<&str>,
        limit: usize,
        unread_only: bool,
    ) -> db::Result<Vec<db::NotificationRecord>> {
        if limit == 0 {
            return Ok(Vec::new());
        }
        let (index, hash_attr) = if unread_only {
            (Some("unread-index"), "unread_person_id")
        } else {
            (None, "person_id")
        };
        // The base table is read newest first a page at a time. The sparse unread index
        // yields only keys, so each page of those is then fetched in full; a key whose
        // row has gone (TTL) leaves the page short, so keep going until it is full.
        let mut cursor = after_sk.map(str::to_string);
        let mut rows: Vec<db::NotificationRecord> = Vec::new();
        loop {
            let want = limit - rows.len();
            let mut query = self
                .client
                .query()
                .table_name(self.table_name("notification"))
                .key_condition_expression(if cursor.is_some() {
                    "#h = :h AND sk < :after"
                } else {
                    "#h = :h"
                })
                .expression_attribute_names("#h", hash_attr)
                .expression_attribute_values(":h", AttributeValue::S(person_id.to_string()))
                .scan_index_forward(false)
                .limit(i32::try_from(want).unwrap_or(i32::MAX))
                .return_consumed_capacity(ReturnConsumedCapacity::Total);
            if let Some(index) = index {
                query = query.index_name(index);
            }
            if let Some(after) = &cursor {
                query =
                    query.expression_attribute_values(":after", AttributeValue::S(after.clone()));
            }
            let resp = query
                .send()
                .await
                .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
            record_capacity(
                "list_notifications",
                resp.consumed_capacity(),
                CapKind::Read,
            );
            let items = resp.items.unwrap_or_default();
            let fetched = items.len();
            cursor = items
                .last()
                .and_then(|i| i.get("sk"))
                .and_then(|v| v.as_s().ok())
                .cloned();

            if unread_only {
                let keys: Vec<_> = items
                    .into_iter()
                    .filter_map(|mut i| {
                        let sk = i.remove("sk")?;
                        Some(HashMap::from([
                            (
                                "person_id".to_string(),
                                AttributeValue::S(person_id.to_string()),
                            ),
                            ("sk".to_string(), sk),
                        ]))
                    })
                    .collect();
                let mut found: Vec<db::NotificationRecord> = Vec::new();
                // A page can be up to 200 rows; BatchGetItem takes at most 100 keys.
                for chunk in keys.chunks(100) {
                    for item in self.batch_get_items("notification", chunk.to_vec()).await? {
                        found.push(hydrate_item(item)?);
                    }
                }
                // BatchGetItem returns rows in no particular order.
                found.sort_by(|a, b| b.sk.cmp(&a.sk));
                rows.extend(found);
            } else {
                for item in items {
                    rows.push(hydrate_item(item)?);
                }
            }

            if rows.len() >= limit || fetched < want || resp.last_evaluated_key.is_none() {
                return Ok(rows);
            }
        }
    }

    async fn count_unread_notifications(&self, person_id: &str, cap: usize) -> db::Result<usize> {
        let mut count = 0usize;
        let mut exclusive_start_key = None;
        while count < cap {
            let resp = self
                .client
                .query()
                .table_name(self.table_name("notification"))
                .index_name("unread-index")
                .key_condition_expression("unread_person_id = :u")
                .expression_attribute_values(":u", AttributeValue::S(person_id.to_string()))
                .select(Select::Count)
                .limit(i32::try_from(cap - count).unwrap_or(i32::MAX))
                .set_exclusive_start_key(exclusive_start_key.take())
                .return_consumed_capacity(ReturnConsumedCapacity::Total)
                .send()
                .await
                .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
            record_capacity(
                "count_unread_notifications",
                resp.consumed_capacity(),
                CapKind::Read,
            );
            count += usize::try_from(resp.count()).unwrap_or(0);
            exclusive_start_key = resp.last_evaluated_key;
            if exclusive_start_key.is_none() {
                break;
            }
        }
        Ok(count.min(cap))
    }

    async fn mark_notifications_read(
        &self,
        person_id: &str,
        sks: &[String],
        read_at: u64,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        for sk in sks {
            let result = self
                .client
                .update_item()
                .table_name(self.table_name("notification"))
                .key("person_id", AttributeValue::S(person_id.to_string()))
                .key("sk", AttributeValue::S(sk.clone()))
                .update_expression("SET read_at = :read_at REMOVE unread_person_id")
                .expression_attribute_values(":read_at", AttributeValue::N(read_at.to_string()))
                // `unread_person_id` exists only on an unread row, so this skips both a
                // row that is already read (keeping its original `read_at`) and one that
                // does not exist, which an update would otherwise create.
                .condition_expression(
                    "attribute_exists(person_id) AND attribute_exists(unread_person_id)",
                )
                .return_consumed_capacity(ReturnConsumedCapacity::Total)
                .send()
                .await;
            match result {
                Ok(resp) => record_capacity(
                    "mark_notifications_read",
                    resp.consumed_capacity(),
                    CapKind::Write,
                ),
                Err(e) if is_conditional_check_failed(&e) => {}
                Err(e) => return Err(Error::Infrastructure(sdk_err_msg(e))),
            }
        }
        Ok(())
    }

    async fn create_asset(&self, asset: db::NewAsset<'_>) -> db::Result<db::Asset> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let row = db::Asset {
            id: new_id(),
            location_id: asset.location_id.to_string(),
            kind: asset.kind,
            status: db::AssetStatus::Pending,
            content_type: asset.content_type.to_string(),
            byte_size: asset.byte_size,
            original_filename: asset.original_filename.map(str::to_string),
            width: asset.width,
            height: asset.height,
            taken_at: asset.taken_at,
            camera_make: asset.camera_make.map(str::to_string),
            camera_model: asset.camera_model.map(str::to_string),
            created_by: asset.created_by.to_string(),
            created_at: now,
            completed_at: None,
            expires_at: Some(now + db::PENDING_ASSET_TTL_SECS),
        };
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("asset"))
            .set_item(Some(asset_item(&row)))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("create_asset", resp.consumed_capacity(), CapKind::Write);
        Ok(row)
    }

    async fn get_assets<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::Asset>>> {
        self.get_records("asset", ids).await
    }

    async fn complete_asset(&self, id: &str, content_type: &str) -> db::Result<db::Asset> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set(
            "status",
            AttributeValue::S(db::AssetStatus::Ready.as_str().to_string()),
        );
        update.set("completed_at", AttributeValue::N(now.to_string()));
        update.set("content_type", AttributeValue::S(content_type.to_string()));
        // No longer pending, so no longer due for the TTL.
        update.remove("expires_at");
        let resp = self
            .client
            .update_item()
            .table_name(self.table_name("asset"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression(""))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(
                ":pending",
                AttributeValue::S(db::AssetStatus::Pending.as_str().to_string()),
            )
            .condition_expression("attribute_exists(id) AND #status = :pending")
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Asset {id} not found, or not pending")))?;
        record_capacity("complete_asset", resp.consumed_capacity(), CapKind::Write);
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn list_asset_refs(&self, asset_id: &str) -> db::Result<Vec<db::AssetRef>> {
        query_all("list_asset_refs", || {
            self.client
                .query()
                .table_name(self.table_name("asset_ref"))
                .consistent_read(true)
                .key_condition_expression("asset_id = :asset_id")
                .expression_attribute_values(":asset_id", AttributeValue::S(asset_id.to_string()))
        })
        .await
    }

    async fn put_asset_ref(
        &self,
        asset_id: &str,
        owner: &str,
        location_id: &str,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let build_err =
            |e: aws_sdk_dynamodb::error::BuildError| Error::Infrastructure(e.to_string());
        let check = self.asset_ready_check(asset_id, location_id)?;
        let put = aws_sdk_dynamodb::types::Put::builder()
            .table_name(self.table_name("asset_ref"))
            .set_item(Some(asset_ref_item(&db::AssetRef {
                asset_id: asset_id.to_string(),
                owner: owner.to_string(),
                location_id: location_id.to_string(),
                created_at: crate::clock::now_sec(),
            })))
            .build()
            .map_err(build_err)?;
        let resp = self
            .client
            .transact_write_items()
            .transact_items(TransactWriteItem::builder().condition_check(check).build())
            .transact_items(TransactWriteItem::builder().put(put).build())
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| {
                map_transact_err(
                    e,
                    format!("Asset {asset_id} is not ready at location {location_id}"),
                )
            })?;
        for capacity in resp.consumed_capacity() {
            record_capacity("put_asset_ref", Some(capacity), CapKind::Write);
        }
        Ok(())
    }

    async fn delete_asset_ref(&self, asset_id: &str, owner: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .delete_item()
            .table_name(self.table_name("asset_ref"))
            .key("asset_id", AttributeValue::S(asset_id.to_string()))
            .key("owner", AttributeValue::S(owner.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("delete_asset_ref", resp.consumed_capacity(), CapKind::Write);
        Ok(())
    }

    async fn list_note_refs(&self, note_id: &str) -> db::Result<Vec<db::NoteRef>> {
        query_all("list_note_refs", || {
            self.client
                .query()
                .table_name(self.table_name("note_ref"))
                .consistent_read(true)
                .key_condition_expression("note_id = :note_id")
                .expression_attribute_values(":note_id", AttributeValue::S(note_id.to_string()))
        })
        .await
    }

    async fn put_note_ref(&self, note_id: &str, owner: &str, location_id: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("note_ref"))
            .set_item(Some(note_ref_item(&db::NoteRef {
                note_id: note_id.to_string(),
                owner: owner.to_string(),
                location_id: location_id.to_string(),
                created_at: crate::clock::now_sec(),
            })))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("put_note_ref", resp.consumed_capacity(), CapKind::Write);
        Ok(())
    }

    async fn delete_note_ref(&self, note_id: &str, owner: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .delete_item()
            .table_name(self.table_name("note_ref"))
            .key("note_id", AttributeValue::S(note_id.to_string()))
            .key("owner", AttributeValue::S(owner.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("delete_note_ref", resp.consumed_capacity(), CapKind::Write);
        Ok(())
    }

    async fn create_photo(&self, photo: db::NewPhoto<'_>) -> db::Result<db::Photo> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let build_err =
            |e: aws_sdk_dynamodb::error::BuildError| Error::Infrastructure(e.to_string());
        let now = crate::clock::now_sec();
        let row = db::Photo {
            id: new_id(),
            location_id: photo.location_id.to_string(),
            asset_id: photo.asset_id.to_string(),
            created_by: photo.created_by.to_string(),
            created_at: now,
            taken_at: photo.taken_at,
            expires_at: now + db::PHOTO_LIFETIME_SECS,
            visible_location_id: Some(photo.location_id.to_string()),
            hidden_at: None,
            hidden_by: None,
            deleted: None,
            version: 1,
        };
        // The asset must be ready and the unit's, and the reference goes in with the
        // photo, so a photo never exists without one.
        let check = self.asset_ready_check(photo.asset_id, photo.location_id)?;
        let put_photo = aws_sdk_dynamodb::types::Put::builder()
            .table_name(self.table_name("photo"))
            .set_item(Some(photo_item(&row)))
            .condition_expression("attribute_not_exists(id)")
            .build()
            .map_err(build_err)?;
        let put_ref = aws_sdk_dynamodb::types::Put::builder()
            .table_name(self.table_name("asset_ref"))
            .set_item(Some(asset_ref_item(&db::AssetRef {
                asset_id: row.asset_id.clone(),
                owner: db::asset_owner("photo", &row.id),
                location_id: row.location_id.clone(),
                created_at: now,
            })))
            .build()
            .map_err(build_err)?;
        let resp = self
            .client
            .transact_write_items()
            .transact_items(TransactWriteItem::builder().condition_check(check).build())
            .transact_items(TransactWriteItem::builder().put(put_photo).build())
            .transact_items(TransactWriteItem::builder().put(put_ref).build())
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| {
                map_transact_err(
                    e,
                    format!(
                        "Asset {} is not ready at location {}",
                        photo.asset_id, photo.location_id
                    ),
                )
            })?;
        for capacity in resp.consumed_capacity() {
            record_capacity("create_photo", Some(capacity), CapKind::Write);
        }
        Ok(row)
    }

    async fn get_photos<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::Photo>>> {
        self.get_records("photo", ids).await
    }

    async fn list_visible_photos(
        &self,
        location_id: &str,
        after_sort_key: Option<&str>,
        limit: usize,
        now: u64,
    ) -> db::Result<(Vec<db::Photo>, bool)> {
        // One more than asked for, to know whether another page follows.
        let wanted = limit.saturating_add(1);
        let mut exclusive_start_key = after_sort_key
            .map(|key| visible_photo_start_key(location_id, key))
            .transpose()?;
        let mut photos: Vec<db::Photo> = Vec::new();
        loop {
            // `Limit` counts rows read before the filter drops the expired ones, so a
            // page can come back short with more to read: keep going until there are
            // enough or the index runs out.
            let page_size = wanted.saturating_sub(photos.len()).max(25);
            let resp = self
                .client
                .query()
                .table_name(self.table_name("photo"))
                .index_name("visible_location_id-sort_key-index")
                .key_condition_expression("visible_location_id = :location_id")
                .filter_expression("#expires_at > :now")
                .expression_attribute_names("#expires_at", "expires_at")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
                .expression_attribute_values(":now", AttributeValue::N(now.to_string()))
                .scan_index_forward(false)
                .limit(i32::try_from(page_size).unwrap_or(i32::MAX))
                .set_exclusive_start_key(exclusive_start_key.take())
                .return_consumed_capacity(ReturnConsumedCapacity::Total)
                .send()
                .await
                .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
            record_capacity(
                "list_visible_photos",
                resp.consumed_capacity(),
                CapKind::Read,
            );
            photos.extend(hydrate_items::<db::Photo>(resp.items)?);
            exclusive_start_key = resp.last_evaluated_key;
            if exclusive_start_key.is_none() || photos.len() >= wanted {
                break;
            }
        }
        let has_more = photos.len() > limit;
        photos.truncate(limit);
        Ok((photos, has_more))
    }

    async fn hide_photo(&self, id: &str, hidden_by: &str, now: u64) -> db::Result<db::Photo> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        // DynamoDB can't take the earlier of two values in an update, so read the expiry
        // and make the write conditional on the row not having changed since.
        let current = self
            .get_photos(&[id])
            .await?
            .into_iter()
            .next()
            .flatten()
            .ok_or_else(|| Error::NotFound(format!("Photo {id} not found")))?;
        let mut update = UpdateExpr::default();
        update.set("hidden_at", AttributeValue::N(now.to_string()));
        update.set("hidden_by", AttributeValue::S(hidden_by.to_string()));
        update.set(
            "expires_at",
            AttributeValue::N(db::hidden_photo_expires_at(current.expires_at, now).to_string()),
        );
        // Out of the stream.
        update.remove("visible_location_id");
        let resp = self
            .client
            .update_item()
            .table_name(self.table_name("photo"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression("ADD v :one"))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .expression_attribute_values(
                ":expected_version",
                AttributeValue::N(current.version.to_string()),
            )
            .condition_expression(
                "attribute_exists(visible_location_id) AND attribute_not_exists(deleted) \
                 AND v = :expected_version",
            )
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| {
                map_update_err(e, format!("Photo {id} not found, or no longer visible"))
            })?;
        record_capacity("hide_photo", resp.consumed_capacity(), CapKind::Write);
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn list_photos_due_for_sweep(
        &self,
        now: u64,
        limit: usize,
    ) -> db::Result<Vec<db::Photo>> {
        let mut photos: Vec<db::Photo> = Vec::new();
        let mut exclusive_start_key = None;
        while photos.len() < limit {
            let resp = self
                .client
                .query()
                .table_name(self.table_name("photo"))
                .index_name("sweep-expires_at-index")
                .key_condition_expression("#sweep = :one AND #expires_at <= :now")
                .expression_attribute_names("#sweep", "sweep")
                .expression_attribute_names("#expires_at", "expires_at")
                .expression_attribute_values(":one", AttributeValue::S("1".to_string()))
                .expression_attribute_values(":now", AttributeValue::N(now.to_string()))
                .limit(i32::try_from(limit - photos.len()).unwrap_or(i32::MAX))
                .set_exclusive_start_key(exclusive_start_key.take())
                .return_consumed_capacity(ReturnConsumedCapacity::Total)
                .send()
                .await
                .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
            record_capacity(
                "list_photos_due_for_sweep",
                resp.consumed_capacity(),
                CapKind::Read,
            );
            photos.extend(hydrate_items::<db::Photo>(resp.items)?);
            exclusive_start_key = resp.last_evaluated_key;
            if exclusive_start_key.is_none() {
                break;
            }
        }
        photos.truncate(limit);
        Ok(photos)
    }

    async fn sweep_photo(&self, id: &str, now: u64) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let build_err =
            |e: aws_sdk_dynamodb::error::BuildError| Error::Infrastructure(e.to_string());
        let not_found = || Error::NotFound(format!("Photo {id} not found, or already swept"));
        // The reference to remove is named by the photo's asset.
        let photo = self
            .get_photos(&[id])
            .await?
            .into_iter()
            .next()
            .flatten()
            .filter(|p| p.deleted.is_none())
            .ok_or_else(not_found)?;
        let mut update = UpdateExpr::default();
        update.set("deleted", AttributeValue::N(now.to_string()));
        update.remove("sweep");
        update.remove("visible_location_id");
        let update = aws_sdk_dynamodb::types::Update::builder()
            .table_name(self.table_name("photo"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression("ADD v :one"))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .condition_expression("attribute_exists(id) AND attribute_not_exists(deleted)")
            .build()
            .map_err(build_err)?;
        let delete_ref = aws_sdk_dynamodb::types::Delete::builder()
            .table_name(self.table_name("asset_ref"))
            .key("asset_id", AttributeValue::S(photo.asset_id.clone()))
            .key(
                "owner",
                AttributeValue::S(db::asset_owner("photo", &photo.id)),
            )
            .build()
            .map_err(build_err)?;
        let resp = self
            .client
            .transact_write_items()
            .transact_items(TransactWriteItem::builder().update(update).build())
            .transact_items(TransactWriteItem::builder().delete(delete_ref).build())
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| map_transact_err(e, not_found().to_string()))?;
        for capacity in resp.consumed_capacity() {
            record_capacity("sweep_photo", Some(capacity), CapKind::Write);
        }
        Ok(())
    }

    async fn increment_daily_counter(
        &self,
        id: &str,
        limit: u64,
        expires_at: u64,
    ) -> db::Result<Option<u64>> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let result = self
            .client
            .update_item()
            .table_name(self.table_name("ephemeral_state"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression("ADD #count :one SET #kind = :kind, #expires_at = :expires_at")
            .expression_attribute_names("#count", "count")
            .expression_attribute_names("#kind", "kind")
            .expression_attribute_names("#expires_at", "expires_at")
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .expression_attribute_values(":kind", AttributeValue::S(db::COUNTER_KIND.to_string()))
            .expression_attribute_values(":expires_at", AttributeValue::N(expires_at.to_string()))
            .expression_attribute_values(":limit", AttributeValue::N(limit.to_string()))
            .condition_expression("attribute_not_exists(#count) OR #count < :limit")
            .return_values(ReturnValue::UpdatedNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await;
        let resp = match result {
            Ok(resp) => resp,
            // At the limit.
            Err(ref e) if is_conditional_check_failed(e) => return Ok(None),
            Err(e) => return Err(Error::Infrastructure(sdk_err_msg(e))),
        };
        record_capacity(
            "increment_daily_counter",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        counter_count(resp.attributes.unwrap_or_default())
            .ok_or_else(|| Error::Integrity(format!("Counter {id} has no count")))
            .map(Some)
    }

    async fn get_daily_counter(&self, id: &str) -> db::Result<u64> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("ephemeral_state"))
            .key("id", AttributeValue::S(id.to_string()))
            .consistent_read(true)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("get_daily_counter", resp.consumed_capacity(), CapKind::Read);
        match resp.item {
            Some(item) => counter_count(item)
                .ok_or_else(|| Error::Integrity(format!("Counter {id} has no count"))),
            None => Ok(0),
        }
    }
}
