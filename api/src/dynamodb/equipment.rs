//! [`db::EquipmentStore`] on DynamoDB.

use super::audit::{Audited, Planned, version};
use super::*;
use crate::db::AuditStore;

/// Equipment in the change history. Its status log is read back from these events:
/// `created` and `status_changed` (with the comment saying why), and `checked`.
const EQUIPMENT: Audited = Audited {
    entity_type: "equipment",
    table: "equipment",
    label: &["name"],
    // Follow from the status change or check the event already is.
    skip: &["status_changed_at", "last_checked_at"],
    redact: &[],
    action: Some(equipment_action),
};

fn equipment_action(before: Option<&Item>, after: Option<&Item>) -> Option<&'static str> {
    let (before, after) = (before?, after?);
    let field = |i: &Item, f: &str| i.0.get(f).cloned();
    if field(before, "status") != field(after, "status") {
        Some("status_changed")
    } else if field(before, "last_checked_at") != field(after, "last_checked_at") {
        Some("checked")
    } else {
        None
    }
}

/// An event as a line of the equipment's status log, if it is one. `status` is the
/// status it was in just before (a check names none of its own); `from` overrides the
/// status a change came from.
fn log_entry(
    event: &db::AuditEvent,
    status: &str,
    from: Option<&str>,
) -> Option<db::EquipmentLogEntry> {
    let value =
        |v: &Option<serde_json::Value>| v.as_ref().and_then(|v| v.as_str()).map(str::to_string);
    let (kind, from_status, to) = match event.action.as_str() {
        "created" => (
            db::EquipmentLogKind::StatusChange,
            None,
            value(&event.change("status")?.after)?,
        ),
        "status_changed" => {
            let change = event.change("status")?;
            (
                db::EquipmentLogKind::StatusChange,
                from.map(str::to_string).or_else(|| value(&change.before)),
                value(&change.after)?,
            )
        }
        "checked" => (db::EquipmentLogKind::Check, None, status.to_string()),
        _ => return None,
    };
    Some(db::EquipmentLogEntry {
        id: event.id.clone(),
        equipment_id: event.entity_id.clone(),
        location_id: event.location_id.clone().unwrap_or_default(),
        kind,
        from_status,
        status: to,
        comment: event.comment.clone().unwrap_or_default(),
        created_by: event.actor_person_id.clone(),
        created_at: event.at_us / 1_000_000,
        created_us: event.at_us,
    })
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
            document_ids: self.string_list_field("document_ids")?,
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

impl db::EquipmentStore for Handler {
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
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut item = HashMap::from([
            (
                "id".to_string(),
                AttributeValue::S(equipment.id.to_string()),
            ),
            (
                "location_id".to_string(),
                AttributeValue::S(equipment.location_id.to_string()),
            ),
            (
                "equipment_type".to_string(),
                AttributeValue::S(equipment.equipment_type.to_string()),
            ),
            (
                "name".to_string(),
                AttributeValue::S(equipment.name.to_string()),
            ),
            (
                "status".to_string(),
                AttributeValue::S(equipment.status.to_string()),
            ),
            (
                "status_changed_at".to_string(),
                AttributeValue::N(now.to_string()),
            ),
            ("v".to_string(), AttributeValue::N("1".to_string())),
            ("created_at".to_string(), AttributeValue::N(now.to_string())),
            ("updated_at".to_string(), AttributeValue::N(now.to_string())),
        ]);
        if !equipment.description.is_empty() {
            item.insert(
                "description".to_string(),
                AttributeValue::S(equipment.description.to_string()),
            );
        }
        if let Some(photos) = string_list_value(equipment.photo_asset_ids) {
            item.insert("photo_asset_ids".to_string(), photos);
        }
        if let Some(notes) = string_list_value(equipment.note_ids) {
            item.insert("note_ids".to_string(), notes);
        }
        if let Some(documents) = string_list_value(equipment.document_ids) {
            item.insert("document_ids".to_string(), documents);
        }
        if let Some(by) = equipment.created_by {
            item.insert("created_by".to_string(), AttributeValue::S(by.to_string()));
        }
        let row: db::Equipment = hydrate_item(item.clone())?;
        let event = self
            .audited_put(
                &EQUIPMENT,
                "create_equipment",
                item,
                Some(equipment.comment),
                equipment.created_by,
                Vec::new(),
            )
            .await
            .map_err(|e| {
                e.into_db(|_| db::Error::Conflict(format!("Equipment {} exists", equipment.id)))
            })?;
        let entry = log_entry(&event, &row.status, None).expect("a creation is a log entry");
        Ok((row, entry))
    }

    async fn update_equipment(
        &self,
        id: &str,
        change: db::EquipmentUpdateShape<'_>,
    ) -> db::Result<db::Equipment> {
        let missing = || format!("Equipment {id} not found, or changed");
        let (after, _) = self
            .audited_update(&EQUIPMENT, "update_equipment", id, missing, |before| {
                if before.has_field("deleted") {
                    return Err(db::Error::NotFound(missing()));
                }
                let now = crate::clock::now_sec();
                let mut update = UpdateExpr::default();
                update.set("updated_at", AttributeValue::N(now.to_string()));
                let by = match change {
                    db::EquipmentUpdateShape::Fields {
                        equipment_type,
                        name,
                        description,
                        photo_asset_ids,
                        note_ids,
                        document_ids,
                        by,
                        expected_version,
                    } => {
                        if version(before) != expected_version {
                            return Err(db::Error::NotFound(missing()));
                        }
                        update.set(
                            "equipment_type",
                            AttributeValue::S(equipment_type.to_string()),
                        );
                        update.set("name", AttributeValue::S(name.to_string()));
                        update.set_or_remove(
                            "description",
                            (!description.is_empty())
                                .then(|| AttributeValue::S(description.to_string())),
                        );
                        update.set_or_remove("photo_asset_ids", string_list_value(photo_asset_ids));
                        update.set_or_remove("note_ids", string_list_value(note_ids));
                        update.set_or_remove("document_ids", string_list_value(document_ids));
                        by
                    }
                    db::EquipmentUpdateShape::Delete { by } => {
                        update.set("deleted", AttributeValue::N(now.to_string()));
                        by
                    }
                };
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                Ok(Planned {
                    by: by.map(str::to_string),
                    ..Planned::new(update)
                })
            })
            .await?;
        Ok(hydrate_item(after.0)?)
    }

    async fn add_equipment_log_entry(
        &self,
        entry: db::NewEquipmentLogEntry<'_>,
    ) -> db::Result<(db::Equipment, db::EquipmentLogEntry)> {
        let id = entry.equipment_id;
        let missing = || format!("Equipment {id} not found, or changed");
        let expected = match entry.change {
            db::EquipmentLogChange::Status { from, .. } => from,
            db::EquipmentLogChange::Check { status } => status,
        };
        // The equipment must still be live and in the status the entry starts from. A
        // check is a change too: it bumps the version, so the history and offline copies
        // see it.
        let (after, event) = self
            .audited_update(
                &EQUIPMENT,
                "add_equipment_log_entry",
                id,
                missing,
                |before| {
                    if before.has_field("deleted")
                        || before.string_field("status").ok().flatten().as_deref() != Some(expected)
                    {
                        return Err(db::Error::NotFound(missing()));
                    }
                    let now = crate::clock::now_sec();
                    let mut update = UpdateExpr::default();
                    match entry.change {
                        db::EquipmentLogChange::Status { to, .. } => {
                            update.set("status", AttributeValue::S(to.to_string()));
                            update.set("status_changed_at", AttributeValue::N(now.to_string()));
                        }
                        db::EquipmentLogChange::Check { .. } => {
                            update.set("last_checked_at", AttributeValue::N(now.to_string()));
                        }
                    }
                    let action = match entry.change {
                        db::EquipmentLogChange::Status { .. } => "status_changed",
                        db::EquipmentLogChange::Check { .. } => "checked",
                    };
                    Ok(Planned {
                        comment: Some(entry.comment.to_string()),
                        by: entry.by.map(str::to_string),
                        action: Some(action),
                        ..Planned::new(update)
                    })
                },
            )
            .await?;
        let equipment: db::Equipment = hydrate_item(after.0)?;
        let event = event.ok_or_else(|| {
            db::Error::Infrastructure(format!("Equipment {id}: log entry recorded nothing"))
        })?;
        let entry = log_entry(&event, &equipment.status, Some(expected))
            .ok_or_else(|| db::Error::Infrastructure(format!("Equipment {id}: not a log entry")))?;
        Ok((equipment, entry))
    }

    async fn list_equipment_log(
        &self,
        equipment_id: &str,
    ) -> db::Result<Vec<db::EquipmentLogEntry>> {
        let mut events = self.entity_history(equipment_id).await?;
        events.sort_by_key(db::AuditEvent::sort_key);
        // A check doesn't change the status, so its event doesn't name it: replay the
        // status changes to know what it was.
        let mut status = String::new();
        let mut log = Vec::new();
        for event in &events {
            if let Some(entry) = log_entry(event, &status, None) {
                status = entry.status.clone();
                log.push(entry);
            }
        }
        Ok(log)
    }
}

impl Handler {
    /// Copy the old `equipment_log` table into the change history, as the events the log
    /// is now read from. Safe to run again: an entry already copied (same ID) is skipped.
    /// Returns how many entries were read and how many were newly written.
    pub async fn import_equipment_log(&self) -> db::Result<(usize, usize)> {
        let entries: Vec<db::EquipmentLogEntry> = scan_all("scan_equipment_log", || {
            self.client
                .scan()
                .table_name(self.table_name("equipment_log"))
        })
        .await?;
        let mut ids: Vec<&str> = entries.iter().map(|e| e.equipment_id.as_str()).collect();
        ids.sort_unstable();
        ids.dedup();
        let names: HashMap<String, String> = self
            .get_records::<db::Equipment, _>("equipment", &ids)
            .await?
            .into_iter()
            .flatten()
            .map(|e| (e.id, e.name))
            .collect();
        let events: Vec<db::AuditEvent> =
            entries.iter().map(|e| imported_event(e, &names)).collect();
        let written = self.import_audit_events(&events).await?;
        Ok((entries.len(), written))
    }
}

/// An old log entry as the event that would have recorded it.
fn imported_event(e: &db::EquipmentLogEntry, names: &HashMap<String, String>) -> db::AuditEvent {
    let status = |s: &Option<String>| s.clone().map(serde_json::Value::String);
    let (action, changes) = match (e.kind, &e.from_status) {
        (db::EquipmentLogKind::Check, _) => ("checked", Vec::new()),
        (db::EquipmentLogKind::StatusChange, None) => (
            "created",
            vec![db::FieldChange {
                field: "status".to_string(),
                before: None,
                after: status(&Some(e.status.clone())),
            }],
        ),
        (db::EquipmentLogKind::StatusChange, from) => (
            "status_changed",
            vec![db::FieldChange {
                field: "status".to_string(),
                before: status(from),
                after: status(&Some(e.status.clone())),
            }],
        ),
    };
    db::AuditEvent {
        id: e.id.clone(),
        location_id: Some(e.location_id.clone()),
        scope: Some(e.location_id.clone()),
        at_us: e.created_us,
        entity_type: EQUIPMENT.entity_type.to_string(),
        entity_id: e.equipment_id.clone(),
        // Unknown: these predate versions being tied to the history.
        entity_version: 0,
        action: action.to_string(),
        label: names.get(&e.equipment_id).cloned().unwrap_or_default(),
        changes,
        comment: (!e.comment.is_empty()).then(|| e.comment.clone()),
        actor_person_id: e.created_by.clone(),
        actor_user_id: None,
        via: None,
        ip: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(
        kind: db::EquipmentLogKind,
        from: Option<&str>,
        status: &str,
        us: u64,
    ) -> db::EquipmentLogEntry {
        db::EquipmentLogEntry {
            id: format!("l{us}"),
            equipment_id: "e1".into(),
            location_id: "L".into(),
            kind,
            from_status: from.map(str::to_string),
            status: status.into(),
            comment: format!("c{us}"),
            created_by: Some("p1".into()),
            created_at: us / 1_000_000,
            created_us: us,
        }
    }

    /// Against DynamoDB Local: every kind of change lands with its event, the log reads
    /// back from the events, and a stale edit is refused.
    #[tokio::test]
    async fn equipment_changes_are_recorded_in_dynamodb_local() {
        use db::{EquipmentStore, EquipmentUpdateShape};
        let Some(db) = super::super::audit::local_handler().await else {
            return;
        };
        let id = new_id();
        let location = format!("test-{}", new_id());
        let (created, first) = db
            .create_equipment(db::NewEquipment {
                id: &id,
                location_id: &location,
                equipment_type: "generator",
                name: "Gen 1",
                description: "",
                status: "in_service",
                comment: "new",
                photo_asset_ids: &[],
                note_ids: &[],
                document_ids: &[],
                created_by: Some("p1"),
            })
            .await
            .unwrap();
        assert_eq!(created.version, 1);
        assert_eq!(first.created_by.as_deref(), Some("p1"));

        let change = |from: &'static str, to: &'static str| db::NewEquipmentLogEntry {
            equipment_id: &id,
            location_id: &location,
            change: db::EquipmentLogChange::Status { from, to },
            comment: "broken",
            by: Some("p2"),
        };
        let (changed, entry) = db
            .add_equipment_log_entry(change("in_service", "has_issue"))
            .await
            .unwrap();
        assert_eq!(changed.status, "has_issue");
        assert_eq!(changed.version, 2);
        assert_eq!(entry.from_status.as_deref(), Some("in_service"));
        // It is no longer in the status this starts from.
        assert!(matches!(
            db.add_equipment_log_entry(change("in_service", "missing"))
                .await,
            Err(db::Error::NotFound(_))
        ));
        let (checked, _) = db
            .add_equipment_log_entry(db::NewEquipmentLogEntry {
                equipment_id: &id,
                location_id: &location,
                change: db::EquipmentLogChange::Check {
                    status: "has_issue",
                },
                comment: "",
                by: Some("p3"),
            })
            .await
            .unwrap();
        assert!(checked.last_checked_at.is_some());
        assert_eq!(checked.version, 3);

        let edit = |v: u64| EquipmentUpdateShape::Fields {
            equipment_type: "generator",
            name: "Gen One",
            description: "Shed",
            photo_asset_ids: &[],
            note_ids: &[],
            document_ids: &[],
            by: Some("p1"),
            expected_version: v,
        };
        assert!(matches!(
            db.update_equipment(&id, edit(2)).await,
            Err(db::Error::NotFound(_))
        ));
        let edited = db.update_equipment(&id, edit(3)).await.unwrap();
        assert_eq!((edited.name.as_str(), edited.version), ("Gen One", 4));
        // Saving the same values again changes and records nothing.
        let again = db.update_equipment(&id, edit(4)).await.unwrap();
        assert_eq!(again.version, 4);
        db.update_equipment(&id, EquipmentUpdateShape::Delete { by: Some("p1") })
            .await
            .unwrap();

        let log = db.list_equipment_log(&id).await.unwrap();
        let summary: Vec<_> = log
            .iter()
            .map(|e| {
                (
                    e.kind,
                    e.status.as_str(),
                    e.created_by.as_deref().unwrap_or(""),
                )
            })
            .collect();
        use db::EquipmentLogKind::{Check, StatusChange};
        assert_eq!(
            summary,
            [
                (StatusChange, "in_service", "p1"),
                (StatusChange, "has_issue", "p2"),
                (Check, "has_issue", "p3"),
            ]
        );
        let history = db.entity_history(&id).await.unwrap();
        let actions: Vec<_> = history.iter().map(|e| e.action.as_str()).collect();
        assert_eq!(
            actions,
            ["created", "status_changed", "checked", "updated", "deleted"]
        );
        let edit_event = &history[3];
        let fields: Vec<_> = edit_event
            .changes
            .iter()
            .map(|c| c.field.as_str())
            .collect();
        assert_eq!(fields, ["description", "name"]);
        assert_eq!(edit_event.label, "Gen One");
        assert_eq!(edit_event.entity_version, 4);
        assert_eq!(edit_event.location_id.as_deref(), Some(location.as_str()));
    }

    /// Against DynamoDB Local: writes that race re-read and retry, so none is lost and
    /// each gets its own version and event.
    #[tokio::test]
    async fn concurrent_local_writes_all_land_once() {
        use db::EquipmentStore;
        let Some(db) = super::super::audit::local_handler().await else {
            return;
        };
        let id = new_id();
        let location = format!("test-{}", new_id());
        db.create_equipment(db::NewEquipment {
            id: &id,
            location_id: &location,
            equipment_type: "generator",
            name: "Gen",
            description: "",
            status: "in_service",
            comment: "",
            photo_asset_ids: &[],
            note_ids: &[],
            document_ids: &[],
            created_by: None,
        })
        .await
        .unwrap();
        let check = || {
            db.add_equipment_log_entry(db::NewEquipmentLogEntry {
                equipment_id: &id,
                location_id: &location,
                change: db::EquipmentLogChange::Check {
                    status: "in_service",
                },
                comment: "",
                by: None,
            })
        };
        let (a, b, c, d) = tokio::join!(check(), check(), check(), check());
        let mut versions: Vec<u64> = [a, b, c, d]
            .into_iter()
            .map(|r| r.unwrap().0.version)
            .collect();
        versions.sort();
        assert_eq!(versions, [2, 3, 4, 5]);
        let history = db.entity_history(&id).await.unwrap();
        let mut event_versions: Vec<u64> = history.iter().map(|e| e.entity_version).collect();
        event_versions.sort();
        assert_eq!(event_versions, [1, 2, 3, 4, 5]);
    }

    /// An imported log reads back exactly as it was written, checks included.
    #[test]
    fn imported_entries_read_back_as_the_same_log() {
        use db::EquipmentLogKind::{Check, StatusChange};
        let old = vec![
            entry(StatusChange, None, "in_service", 1),
            entry(Check, None, "in_service", 2),
            entry(StatusChange, Some("in_service"), "has_issue", 3),
            entry(Check, None, "has_issue", 4),
        ];
        let names = HashMap::from([("e1".to_string(), "Generator".to_string())]);
        let mut status = String::new();
        let back: Vec<_> = old
            .iter()
            .map(|e| imported_event(e, &names))
            .filter_map(|ev| {
                assert_eq!(ev.label, "Generator");
                let entry = log_entry(&ev, &status, None)?;
                status = entry.status.clone();
                Some(entry)
            })
            .collect();
        assert_eq!(back, old);
    }
}
