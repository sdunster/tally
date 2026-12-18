//! The change history in GraphQL: a unit's activity (`TallyLocation.activity`, the audit
//! log) and each record's `history`. Every member of a unit may read its history. An
//! event's IP address is never exposed. See `crate::db::AuditEvent`.

use anyhow::{Result, anyhow};
use async_graphql::connection::{Connection, Edge, EmptyFields};
use async_graphql::{Context, ID, Object, SimpleObject};
use std::sync::Arc;

use super::auth::require_member_location;
use super::tally::member_name;
use crate::app::{App, HasDb};
use crate::db::{
    self, AuditStore, CalendarStore, DocumentStore, EquipmentStore, MapStore, NoteStore, TaskStore,
};

/// The most events one `activity` page may ask for.
const MAX_PAGE: usize = 200;
/// How many index pages one `activity` call reads at most while filtering, so a filter
/// that matches little can't read the whole history in one request.
const MAX_READS: usize = 10;

/// Fields that hold people, by person ID: the event lists their names in `people`.
const PERSON_FIELDS: &[&str] = &[
    "assignee_ids",
    "reserved_for_person_ids",
    "secondary_person_ids",
    "primary_person_id",
    "presenter_id",
];

/// Fields that hold another of the unit's records by ID, and what kind: the event lists
/// their names in `references`.
const REFERENCE_FIELDS: &[&str] = &[
    "list_id",
    "folder_id",
    "layer_id",
    "calendar_id",
    "vehicle_id",
    "equipment_id",
];

/// Another record a change names (the list a task is on, a note's folder), with its
/// name.
#[derive(SimpleObject)]
pub struct ChangeReference {
    id: ID,
    /// Null when it has since been deleted.
    name: Option<String>,
}

/// One change to one record.
pub struct ChangeEvent<A: App + HasDb + 'static> {
    _marker: std::marker::PhantomData<A>,
    rec: db::AuditEvent,
}

impl<A: App + HasDb + Send + Sync + 'static> ChangeEvent<A> {
    pub fn new(rec: db::AuditEvent) -> Self {
        Self {
            _marker: Default::default(),
            rec,
        }
    }
}

/// One field's value before and after a change.
#[derive(SimpleObject)]
pub struct FieldChange {
    /// The stored field's name, e.g. `title`, `due_date` or `assignee_ids`.
    field: String,
    /// Its value before, as JSON text; null when it wasn't set (or for a creation).
    before: Option<String>,
    /// Its value after, as JSON text; null when it was cleared (or for a hard delete).
    after: Option<String>,
}

/// Someone a change names, by person ID.
#[derive(SimpleObject)]
pub struct ChangePerson {
    id: ID,
    /// Null for someone who has since left or deleted their account.
    name: Option<String>,
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> ChangeEvent<A> {
    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    /// When, in Unix seconds.
    async fn at(&self) -> i64 {
        (self.rec.at_us / 1_000_000) as i64
    }

    /// The unit it happened at; null for something outside any unit.
    async fn location_id(&self) -> Option<ID> {
        self.rec.location_id.clone().map(ID)
    }

    /// What kind of record: `task`, `task_list`, `note`, `note_folder`, `map_pin`,
    /// `map_layer`, `calendar`, `calendar_event`, `meeting`, `agenda_item`, `checklist`,
    /// `equipment`, `equipment_reservation`, `on_call_role`, `shared_contact`, `photo`,
    /// `document`, `document_folder`, `stowed_item` or `member` (someone's membership of the unit, and
    /// their own details; `entityId` is their person ID).
    async fn entity_type(&self) -> &str {
        &self.rec.entity_type
    }

    async fn entity_id(&self) -> ID {
        ID(self.rec.entity_id.clone())
    }

    /// The record's version after the change.
    async fn entity_version(&self) -> i64 {
        self.rec.entity_version as i64
    }

    /// `created`, `updated`, `deleted`, `restored`, or one the record type names: a
    /// task's `completed`, a meeting's `started` and `finished`, equipment's
    /// `status_changed` and `checked`, a photo's `hidden`, a member's `joined`,
    /// `removed` (removed by an Admin, or left) and `role_changed`. A member's `updated`
    /// is a change to their name or mobile, listed with the values as `"[redacted]"`.
    async fn action(&self) -> &str {
        &self.rec.action
    }

    /// The record's name or title as of the change; empty for a record with none. A
    /// `member` event stores no name, as the history outlives an account: its label is
    /// the member's name now, or empty once they've deleted their account.
    async fn label(&self, ctx: &Context<'_>) -> Result<String> {
        if self.rec.entity_type == "member" && self.rec.label.is_empty() {
            return Ok(member_name::<A>(ctx, Some(&self.rec.entity_id))
                .await?
                .unwrap_or_default());
        }
        Ok(self.rec.label.clone())
    }

    /// The fields that changed, by name. A creation lists what it was created with.
    async fn changes(&self) -> Vec<FieldChange> {
        let text = |v: &Option<serde_json::Value>| v.as_ref().map(|v| v.to_string());
        self.rec
            .changes
            .iter()
            .map(|c| FieldChange {
                field: c.field.clone(),
                before: text(&c.before),
                after: text(&c.after),
            })
            .collect()
    }

    /// Why, in the member's words, for a change that asks for one.
    async fn comment(&self) -> Option<&str> {
        self.rec.comment.as_deref()
    }

    /// The member who made the change, by person ID.
    async fn actor_id(&self) -> Option<ID> {
        self.rec.actor_person_id.clone().map(ID)
    }

    /// Their name; null for the system, or someone who has since left.
    async fn actor_name(&self, ctx: &Context<'_>) -> Result<Option<String>> {
        member_name::<A>(ctx, self.rec.actor_person_id.as_deref()).await
    }

    /// Made by Tally itself (an operator, a background job, an import) rather than a
    /// signed-in person.
    async fn is_system(&self) -> bool {
        self.rec.actor_person_id.is_none() && self.rec.actor_user_id.is_none()
    }

    /// How they were connected: `tally-app`, `tally-web`, `mcp` (a connected app) or
    /// `dev`; null when unknown.
    async fn via(&self) -> Option<&str> {
        self.rec.via.as_deref()
    }

    /// The other records the changed fields name (a task's list, a note's folder, a pin's
    /// layer, an event's calendar), with their names.
    async fn references(&self, ctx: &Context<'_>) -> Result<Vec<ChangeReference>> {
        let app = ctx.data_unchecked::<Arc<A>>();
        let mut refs: Vec<(String, String)> = Vec::new();
        for change in &self.rec.changes {
            if !REFERENCE_FIELDS.contains(&change.field.as_str()) {
                continue;
            }
            for value in [&change.before, &change.after].into_iter().flatten() {
                if let Some(id) = value.as_str() {
                    refs.push((change.field.clone(), id.to_string()));
                }
            }
        }
        refs.sort();
        refs.dedup();
        let mut out = Vec::with_capacity(refs.len());
        for (field, id) in refs {
            let name =
                reference_name(app.as_ref(), &field, &id, self.rec.location_id.as_deref()).await?;
            out.push(ChangeReference { id: ID(id), name });
        }
        Ok(out)
    }

    /// The people the changed fields name (assignees, presenters, who a reservation is
    /// for), with their names, so their IDs in `changes` can be shown as names.
    async fn people(&self, ctx: &Context<'_>) -> Result<Vec<ChangePerson>> {
        let mut ids: Vec<String> = Vec::new();
        for change in &self.rec.changes {
            if !PERSON_FIELDS.contains(&change.field.as_str()) {
                continue;
            }
            for value in [&change.before, &change.after].into_iter().flatten() {
                match value {
                    serde_json::Value::String(id) => ids.push(id.clone()),
                    serde_json::Value::Array(list) => {
                        ids.extend(list.iter().filter_map(|v| v.as_str().map(str::to_string)))
                    }
                    _ => {}
                }
            }
        }
        ids.sort();
        ids.dedup();
        let mut people = Vec::with_capacity(ids.len());
        for id in ids {
            let name = member_name::<A>(ctx, Some(&id)).await?;
            people.push(ChangePerson { id: ID(id), name });
        }
        Ok(people)
    }
}

/// The name of the record `field` names by `id`, if it still exists and is at `location_id`.
async fn reference_name<A: App + HasDb + Send + Sync + 'static>(
    app: &A,
    field: &str,
    id: &str,
    location_id: Option<&str>,
) -> Result<Option<String>> {
    let db = app.db();
    let found = match field {
        "list_id" => db
            .get_task_lists(&[id])
            .await?
            .pop()
            .flatten()
            .map(|r| (r.location_id, r.name, r.deleted)),
        // A note's folder or a document's: IDs are unique across tables.
        "folder_id" => match db.get_note_folders(&[id]).await?.pop().flatten() {
            Some(r) => Some((r.location_id, r.name, r.deleted)),
            None => db
                .get_document_folders(&[id])
                .await?
                .pop()
                .flatten()
                .and_then(|r| Some((r.location_id?, r.name, r.deleted))),
        },
        "layer_id" => db
            .get_map_layers(&[id])
            .await?
            .pop()
            .flatten()
            .map(|r| (r.location_id, r.name, r.deleted)),
        "calendar_id" => db
            .get_calendars(&[id])
            .await?
            .pop()
            .flatten()
            .map(|r| (r.location_id, r.name, r.deleted)),
        // A stowed item's vehicle, and its own entry in the register.
        "vehicle_id" | "equipment_id" => db
            .get_equipment(&[id])
            .await?
            .pop()
            .flatten()
            .map(|r| (r.location_id, r.name, r.deleted)),
        _ => None,
    };
    Ok(found
        .filter(|(loc, _, deleted)| Some(loc.as_str()) == location_id && deleted.is_none())
        .map(|(_, name, _)| name))
}

/// `TallyLocation.activity`: the unit's changes, newest first, `first` at a time (50 by
/// default, at most 200) after the `after` cursor. `entityTypes` keeps only those kinds
/// of record; `personId` only what that member did; `entityId` only one record's.
#[allow(clippy::too_many_arguments)]
pub(super) async fn location_activity<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
    first: Option<i32>,
    after: Option<String>,
    entity_types: Option<Vec<String>>,
    person_id: Option<ID>,
    entity_id: Option<ID>,
) -> Result<Connection<String, ChangeEvent<A>, EmptyFields, EmptyFields>> {
    require_member_location(ctx, location_id, "History is only available in Tally")?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let first = usize::try_from(first.unwrap_or(50))
        .map_err(|_| anyhow!("first must be non-negative"))?
        .min(MAX_PAGE);
    if let Some(cursor) = &after
        && !is_cursor(cursor)
    {
        return Err(anyhow!("Invalid cursor"));
    }
    let scope = match (&entity_id, &person_id) {
        (Some(entity), _) => db::AuditScope::Entity(entity.to_string()),
        (None, Some(person)) => db::AuditScope::Person(person.to_string()),
        (None, None) => db::AuditScope::Location(location_id.to_string()),
    };
    let keep = |e: &db::AuditEvent| {
        e.location_id.as_deref() == Some(location_id)
            && person_id
                .as_ref()
                .is_none_or(|p| e.actor_person_id.as_deref() == Some(p.as_str()))
            && entity_types
                .as_ref()
                .is_none_or(|types| types.contains(&e.entity_type))
    };

    // Read one more than asked for, to know whether there is a next page.
    let mut events: Vec<db::AuditEvent> = Vec::new();
    let mut cursor = after.clone();
    let mut exhausted = false;
    for _ in 0..MAX_READS {
        let page = app
            .db()
            .list_audit_events(scope.clone(), cursor.as_deref(), first + 1)
            .await?;
        events.extend(page.events.into_iter().filter(keep));
        cursor = page.next;
        if events.len() > first {
            break;
        }
        if cursor.is_none() {
            exhausted = true;
            break;
        }
    }
    let has_next = events.len() > first || !exhausted;
    events.truncate(first);
    let mut connection = Connection::new(after.is_some(), has_next && !events.is_empty());
    connection.edges.extend(
        events
            .into_iter()
            .map(|e| Edge::new(e.sort_key(), ChangeEvent::new(e))),
    );
    Ok(connection)
}

/// A record's `history`: every change to it, oldest first. The caller must be able to
/// use the unit it belongs to, which the record's own resolver has already checked;
/// this checks again so the history can't be read some other way.
pub(super) async fn record_history<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
    entity_id: &str,
) -> Result<Vec<ChangeEvent<A>>> {
    require_member_location(ctx, location_id, "History is only available in Tally")?;
    scoped_history(ctx, Some(location_id), entity_id).await
}

/// A record's changes made where it lives now (`location_id`, or none for a record outside
/// any unit), oldest first. The caller has checked the viewer may see it.
pub(super) async fn scoped_history<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: Option<&str>,
    entity_id: &str,
) -> Result<Vec<ChangeEvent<A>>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let mut events = app.db().entity_history(entity_id).await?;
    events.retain(|e| e.location_id.as_deref() == location_id);
    events.sort_by_key(db::AuditEvent::sort_key);
    Ok(events.into_iter().map(ChangeEvent::new).collect())
}

/// A cursor this API handed out: an event's sort key.
fn is_cursor(cursor: &str) -> bool {
    cursor.split_once('#').is_some_and(|(at, id)| {
        at.len() == 17 && at.bytes().all(|b| b.is_ascii_digit()) && !id.is_empty()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cursors_are_sort_keys() {
        assert!(is_cursor(&db::sort_key(1_700_000_000_000_000, "abc")));
        assert!(!is_cursor("1700#abc"));
        assert!(!is_cursor("00000000000000001#"));
        assert!(!is_cursor("garbage"));
    }
}
