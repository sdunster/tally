//! [`db::AgendaStore`] on DynamoDB.

use super::audit::{Audited, put_err};
use super::*;

/// Meetings in the change history; starting and finishing one are their own actions.
const MEETING: Audited = Audited {
    entity_type: "meeting",
    table: "meeting",
    label: &["title"],
    skip: &[],
    redact: &[],
    action: Some(meeting_action),
};

fn meeting_action(before: Option<&Item>, after: Option<&Item>) -> Option<&'static str> {
    let (before, after) = (before?, after?);
    let set = |f: &str| !before.has_field(f) && after.has_field(f);
    let reopened = before.has_field("finished_at") && !after.has_field("finished_at");
    if set("finished_at") {
        Some("finished")
    } else if set("started_at") || reopened {
        Some("started")
    } else {
        // Correcting when it started or finished is an ordinary update.
        None
    }
}

const AGENDA_ITEM: Audited = Audited {
    entity_type: "agenda_item",
    table: "agenda_item",
    label: &["text"],
    // The meeting it belongs to never changes.
    skip: &["meeting_id"],
    redact: &[],
    action: None,
};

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

/// How an item with no presenter is stored: versions before presenters were optional can't
/// read one with none of the attributes, but can read this.
const NOBODY: db::Party = db::Party::Text(String::new());

fn presenter_values(presenter: Option<&db::Party>) -> [(&'static str, Option<AttributeValue>); 3] {
    party_values(PRESENTER_ATTRS, Some(presenter.unwrap_or(&NOBODY)))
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
            presenter: self.party_field(PRESENTER_ATTRS)?.filter(|p| *p != NOBODY),
            position: self
                .i64_field("position")?
                .ok_or_else(|| anyhow!("AgendaItem missing position"))?
                as u64,
            task_ids: self.string_list_field("task_ids")?,
            equipment_ids: self.string_list_field("equipment_ids")?,
            on_call_role_ids: self.string_list_field("on_call_role_ids")?,
            calendar_event_ids: self.string_list_field("calendar_event_ids")?,
            reservation_ids: self.string_list_field("reservation_ids")?,
            photo_asset_ids: self.string_list_field("photo_asset_ids")?,
            note_ids: self.string_list_field("note_ids")?,
            document_ids: self.string_list_field("document_ids")?,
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

impl db::AgendaStore for Handler {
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
        let id = new_id();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut item: HashMap<String, AttributeValue> = HashMap::new();
        item.insert("id".to_string(), AttributeValue::S(id.clone()));
        item.insert(
            "location_id".to_string(),
            AttributeValue::S(m.location_id.to_string()),
        );
        item.insert("title".to_string(), AttributeValue::S(m.title.to_string()));
        item.insert(
            "starts_at".to_string(),
            AttributeValue::N(m.starts_at.to_string()),
        );
        item.insert("v".to_string(), AttributeValue::N("1".to_string()));
        item.insert("created_at".to_string(), AttributeValue::N(now.to_string()));
        item.insert("updated_at".to_string(), AttributeValue::N(now.to_string()));
        if !m.description.is_empty() {
            item.insert(
                "description".to_string(),
                AttributeValue::S(m.description.to_string()),
            );
        }
        if let Some(by) = m.created_by {
            item.insert("created_by".to_string(), AttributeValue::S(by.to_string()));
        }
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &MEETING,
            "create_meeting",
            item,
            None,
            m.created_by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("Meeting {}", id)))?;
        Ok(row)
    }

    async fn update_meeting(
        &self,
        id: &str,
        change: db::MeetingUpdateShape<'_>,
    ) -> db::Result<db::Meeting> {
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let (expected_version, by) = match change {
            db::MeetingUpdateShape::Fields {
                title,
                description,
                starts_at,
                started_at,
                finished_at,
                by,
                expected_version,
            } => {
                for (attr, at) in [("started_at", started_at), ("finished_at", finished_at)] {
                    if let Some(at) = at {
                        update.set(attr, AttributeValue::N(at.to_string()));
                    }
                }
                update.set("title", AttributeValue::S(title.to_string()));
                update.set("starts_at", AttributeValue::N(starts_at.to_string()));
                update.set_or_remove(
                    "description",
                    (!description.is_empty()).then(|| AttributeValue::S(description.to_string())),
                );
                (Some(expected_version), by)
            }
            db::MeetingUpdateShape::Start {
                at,
                by,
                expected_version,
            } => {
                update.set("started_at", AttributeValue::N(at.to_string()));
                // Starting a finished meeting reopens it.
                update.remove("finished_at");
                (Some(expected_version), by)
            }
            db::MeetingUpdateShape::Finish {
                at,
                by,
                expected_version,
            } => {
                update.set("finished_at", AttributeValue::N(at.to_string()));
                (Some(expected_version), by)
            }
            db::MeetingUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                (None, by)
            }
        };
        update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));

        let after = self
            .audited_edit(
                &MEETING,
                "update_meeting",
                id,
                || format!("Meeting {id} not found, or changed"),
                expected_version,
                by,
                update,
            )
            .await?;
        Ok(hydrate_item(after.0)?)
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

    async fn list_recent_agenda_items(
        &self,
        location_id: &str,
        limit: usize,
    ) -> db::Result<Vec<db::AgendaItem>> {
        self.newest(
            "list_recent_agenda_items",
            "agenda_item",
            "location_id-created_at-index",
            location_id,
            limit,
        )
        .await
    }

    async fn create_agenda_item(&self, i: db::NewAgendaItem<'_>) -> db::Result<db::AgendaItem> {
        let id = i.id.to_string();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut item: HashMap<String, AttributeValue> = HashMap::new();
        item.insert("id".to_string(), AttributeValue::S(id.clone()));
        item.insert(
            "meeting_id".to_string(),
            AttributeValue::S(i.meeting_id.to_string()),
        );
        item.insert(
            "location_id".to_string(),
            AttributeValue::S(i.location_id.to_string()),
        );
        item.insert(
            "position".to_string(),
            AttributeValue::N(i.position.to_string()),
        );
        item.insert("v".to_string(), AttributeValue::N("1".to_string()));
        item.insert("created_at".to_string(), AttributeValue::N(now.to_string()));
        item.insert("updated_at".to_string(), AttributeValue::N(now.to_string()));
        if !i.text.is_empty() {
            item.insert("text".to_string(), AttributeValue::S(i.text.to_string()));
        }
        for (attr, value) in presenter_values(i.presenter) {
            if let Some(value) = value {
                item.insert(attr.to_string(), value);
            }
        }
        for (attr, ids) in [
            ("task_ids", i.task_ids),
            ("equipment_ids", i.equipment_ids),
            ("on_call_role_ids", i.on_call_role_ids),
            ("calendar_event_ids", i.calendar_event_ids),
            ("reservation_ids", i.reservation_ids),
            ("photo_asset_ids", i.photo_asset_ids),
            ("note_ids", i.note_ids),
            ("document_ids", i.document_ids),
        ] {
            if let Some(list) = string_list_value(ids) {
                item.insert(attr.to_string(), list);
            }
        }
        if let Some(by) = i.created_by {
            item.insert("created_by".to_string(), AttributeValue::S(by.to_string()));
        }
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &AGENDA_ITEM,
            "create_agenda_item",
            item,
            None,
            i.created_by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("Agenda item {}", id)))?;
        Ok(row)
    }

    async fn update_agenda_item(
        &self,
        id: &str,
        change: db::AgendaItemUpdateShape<'_>,
    ) -> db::Result<db::AgendaItem> {
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let (expected_version, by) = match change {
            db::AgendaItemUpdateShape::Fields {
                text,
                presenter,
                task_ids,
                equipment_ids,
                on_call_role_ids,
                calendar_event_ids,
                reservation_ids,
                photo_asset_ids,
                note_ids,
                document_ids,
                by,
                expected_version,
            } => {
                for (attr, value) in presenter_values(presenter) {
                    update.set_or_remove(attr, value);
                }
                update.set_or_remove(
                    "text",
                    (!text.is_empty()).then(|| AttributeValue::S(text.to_string())),
                );
                update.set_or_remove("task_ids", string_list_value(task_ids));
                update.set_or_remove("equipment_ids", string_list_value(equipment_ids));
                update.set_or_remove("on_call_role_ids", string_list_value(on_call_role_ids));
                update.set_or_remove("calendar_event_ids", string_list_value(calendar_event_ids));
                update.set_or_remove("reservation_ids", string_list_value(reservation_ids));
                update.set_or_remove("photo_asset_ids", string_list_value(photo_asset_ids));
                update.set_or_remove("note_ids", string_list_value(note_ids));
                update.set_or_remove("document_ids", string_list_value(document_ids));
                (Some(expected_version), by)
            }
            db::AgendaItemUpdateShape::Position {
                position,
                by,
                expected_version,
            } => {
                update.set("position", AttributeValue::N(position.to_string()));
                (Some(expected_version), by)
            }
            db::AgendaItemUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                (None, by)
            }
        };
        update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));

        let after = self
            .audited_edit(
                &AGENDA_ITEM,
                "update_agenda_item",
                id,
                || format!("Agenda item {id} not found, or changed"),
                expected_version,
                by,
                update,
            )
            .await?;
        Ok(hydrate_item(after.0)?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stored(presenter: Option<&db::Party>) -> HashMap<String, AttributeValue> {
        let s = |v: &str| AttributeValue::S(v.to_string());
        let n = || AttributeValue::N("1".to_string());
        let mut item: HashMap<String, AttributeValue> = [
            ("id", s("i")),
            ("meeting_id", s("m")),
            ("location_id", s("l")),
            ("position", n()),
            ("created_at", n()),
            ("updated_at", n()),
        ]
        .map(|(k, v)| (k.to_string(), v))
        .into();
        for (attr, value) in presenter_values(presenter) {
            if let Some(value) = value {
                item.insert(attr.to_string(), value);
            }
        }
        item
    }

    fn read(item: HashMap<String, AttributeValue>) -> Option<db::Party> {
        let item: db::AgendaItem = hydrate_item(item).unwrap();
        item.presenter
    }

    #[test]
    fn a_presenter_or_nobody_reads_back() {
        let bob = db::Party::Person("bob".into());
        assert_eq!(read(stored(Some(&bob))), Some(bob));
        assert_eq!(read(stored(None)), None);
    }

    #[test]
    fn nobody_is_stored_as_empty_text_which_older_versions_can_read() {
        let mut item = stored(None);
        assert_eq!(
            item.remove("presenter_text"),
            Some(AttributeValue::S(String::new()))
        );
        assert!(!item.contains_key("presenter_id"));
        // With no attribute at all it is nobody too.
        assert_eq!(read(item), None);
    }

    #[test]
    fn correcting_a_time_is_not_starting_or_finishing() {
        let meeting = |started: Option<u64>, finished: Option<u64>| {
            let mut m = HashMap::new();
            for (attr, at) in [("started_at", started), ("finished_at", finished)] {
                if let Some(at) = at {
                    m.insert(attr.to_string(), AttributeValue::N(at.to_string()));
                }
            }
            Item(m)
        };
        let action = |before, after| meeting_action(Some(&before), Some(&after));
        let planned = || meeting(None, None);
        let running = || meeting(Some(10), None);
        let finished = || meeting(Some(10), Some(20));
        assert_eq!(action(planned(), running()), Some("started"));
        assert_eq!(action(running(), finished()), Some("finished"));
        assert_eq!(action(finished(), running()), Some("started"));
        assert_eq!(action(running(), meeting(Some(9), None)), None);
        assert_eq!(action(finished(), meeting(Some(9), Some(21))), None);
    }

    /// Against DynamoDB itself: see `local_handler`.
    #[tokio::test]
    async fn local_a_presenter_can_be_nobody_and_changed() {
        use db::AgendaStore;
        let Some(db) = super::super::audit::local_handler().await else {
            return;
        };
        let id = db::new_id();
        let made = db
            .create_agenda_item(db::NewAgendaItem {
                id: &id,
                meeting_id: "m-nobody",
                location_id: "l-nobody",
                text: "Roster",
                presenter: None,
                position: 1,
                task_ids: &[],
                equipment_ids: &[],
                on_call_role_ids: &[],
                calendar_event_ids: &[],
                reservation_ids: &[],
                photo_asset_ids: &[],
                note_ids: &[],
                document_ids: &[],
                created_by: None,
            })
            .await
            .unwrap();
        assert_eq!(made.presenter, None);
        let bob = db::Party::Person("bob".into());
        for (version, presenter) in [(1, Some(&bob)), (2, None)] {
            let item = db
                .update_agenda_item(
                    &id,
                    db::AgendaItemUpdateShape::Fields {
                        text: "Roster",
                        presenter,
                        task_ids: &[],
                        equipment_ids: &[],
                        on_call_role_ids: &[],
                        calendar_event_ids: &[],
                        reservation_ids: &[],
                        photo_asset_ids: &[],
                        note_ids: &[],
                        document_ids: &[],
                        by: None,
                        expected_version: version,
                    },
                )
                .await
                .unwrap();
            assert_eq!(item.presenter.as_ref(), presenter);
        }
        let stored = db.get_agenda_items(&[&id]).await.unwrap();
        assert_eq!(stored[0].as_ref().unwrap().presenter, None);
    }
}
