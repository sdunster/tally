//! [`db::TaskStore`] on DynamoDB.

use super::audit::{Audited, Planned, is_live, put_err, require, version};
use super::*;

/// Tasks in the change history. Completing one is its own action; who and when are the
/// event's.
const TASK: Audited = Audited {
    entity_type: "task",
    table: "task",
    label: &["title"],
    skip: &[
        "open_location_id",
        "completed_at",
        "completed_by",
        "last_completed_at",
        "last_completed_by",
    ],
    redact: &[],
    action: Some(task_action),
};

fn task_action(before: Option<&Item>, after: Option<&Item>) -> Option<&'static str> {
    let (before, after) = (before?, after?);
    let changed = |f: &str| before.0.get(f) != after.0.get(f);
    (!after.has_field("deleted") && (changed("completed_at") || changed("last_completed_at")))
        .then_some("completed")
}

const TASK_LIST: Audited = Audited {
    entity_type: "task_list",
    table: "task_list",
    label: &["name"],
    skip: &[],
    redact: &[],
    action: None,
};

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
            assignee_others: self.others_field("assignee")?,
            photo_asset_ids: self.string_list_field("photo_asset_ids")?,
            note_ids: self.string_list_field("note_ids")?,
            document_ids: self.string_list_field("document_ids")?,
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

impl db::TaskStore for Handler {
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

    async fn list_recent_tasks(
        &self,
        location_id: &str,
        limit: usize,
    ) -> db::Result<Vec<db::Task>> {
        self.newest(
            "list_recent_tasks",
            "task",
            "location_id-created_at-index",
            location_id,
            limit,
        )
        .await
    }

    async fn create_task(&self, task: db::NewTask<'_>) -> db::Result<db::Task> {
        let now = crate::clock::now_sec();
        let s = |v: &str| AttributeValue::S(v.to_string());
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut item = HashMap::from([
            ("id".to_string(), s(task.id)),
            ("location_id".to_string(), s(task.location_id)),
            ("open_location_id".to_string(), s(task.location_id)),
            ("title".to_string(), s(task.title)),
            ("show_date".to_string(), date_value(task.show_date)),
            ("v".to_string(), AttributeValue::N("1".to_string())),
            ("created_at".to_string(), AttributeValue::N(now.to_string())),
            ("updated_at".to_string(), AttributeValue::N(now.to_string())),
        ]);
        let mut opt = |attr: &str, value: Option<AttributeValue>| {
            if let Some(value) = value {
                item.insert(attr.to_string(), value);
            }
        };
        opt("list_id", task.list_id.map(s));
        opt("description", task.description.map(s));
        opt("due_date", task.due_date.map(date_value));
        opt(
            "recurrence_every",
            task.recurrence
                .map(|r| AttributeValue::N(r.every.to_string())),
        );
        opt(
            "recurrence_unit",
            task.recurrence.map(|r| s(r.unit.as_str())),
        );
        opt(
            "assignee_ids",
            (!task.assignee_ids.is_empty()).then(|| AttributeValue::Ss(task.assignee_ids.to_vec())),
        );
        for (attr, value) in others_values("assignee", task.assignee_others) {
            opt(&attr, value);
        }
        opt("photo_asset_ids", string_list_value(task.photo_asset_ids));
        opt("note_ids", string_list_value(task.note_ids));
        opt("document_ids", string_list_value(task.document_ids));
        opt("created_by", task.created_by.map(s));
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &TASK,
            "create_task",
            item,
            None,
            task.created_by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("Task {}", task.id)))?;
        Ok(row)
    }

    async fn update_task(&self, id: &str, change: db::TaskUpdateShape<'_>) -> db::Result<db::Task> {
        let missing = || format!("Task {id} not found, no longer open, or changed");
        let (after, _) = self
            .audited_update(&TASK, "update_task", id, missing, |before| {
                let now = crate::clock::now_sec();
                let mut update = UpdateExpr::default();
                update.set("updated_at", AttributeValue::N(now.to_string()));
                let open_at = |v: u64| {
                    require(
                        before.has_field("open_location_id") && version(before) == v,
                        &missing,
                    )
                };
                let by = match change {
                    db::TaskUpdateShape::Fields {
                        list_id,
                        title,
                        description,
                        due_date,
                        show_date,
                        recurrence,
                        assignee_ids,
                        assignee_others,
                        photo_asset_ids,
                        note_ids,
                        document_ids,
                        by,
                        expected_version,
                    } => {
                        open_at(expected_version)?;
                        update.set("title", AttributeValue::S(title.to_string()));
                        update.set("show_date", date_value(show_date));
                        update.set_or_remove(
                            "list_id",
                            list_id.map(|l| AttributeValue::S(l.to_string())),
                        );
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
                            (!assignee_ids.is_empty())
                                .then(|| AttributeValue::Ss(assignee_ids.to_vec())),
                        );
                        for (attr, value) in others_values("assignee", assignee_others) {
                            update.set_or_remove(&attr, value);
                        }
                        update.set_or_remove("photo_asset_ids", string_list_value(photo_asset_ids));
                        update.set_or_remove("note_ids", string_list_value(note_ids));
                        update.set_or_remove("document_ids", string_list_value(document_ids));
                        update.set_or_remove(
                            "updated_by",
                            by.map(|b| AttributeValue::S(b.to_string())),
                        );
                        by
                    }
                    db::TaskUpdateShape::CompleteOccurrence {
                        next_date,
                        by,
                        expected_version,
                    } => {
                        open_at(expected_version)?;
                        update.set("due_date", date_value(next_date));
                        update.set("show_date", date_value(next_date));
                        update.set("last_completed_at", AttributeValue::N(now.to_string()));
                        update.set_or_remove(
                            "last_completed_by",
                            by.map(|b| AttributeValue::S(b.to_string())),
                        );
                        by
                    }
                    db::TaskUpdateShape::Complete {
                        by,
                        expected_version,
                    } => {
                        open_at(expected_version)?;
                        update.set("completed_at", AttributeValue::N(now.to_string()));
                        update.set_or_remove(
                            "completed_by",
                            by.map(|b| AttributeValue::S(b.to_string())),
                        );
                        update.remove("open_location_id");
                        by
                    }
                    db::TaskUpdateShape::Delete { by } => {
                        require(is_live(before), &missing)?;
                        update.set("deleted", AttributeValue::N(now.to_string()));
                        update.set_or_remove(
                            "updated_by",
                            by.map(|b| AttributeValue::S(b.to_string())),
                        );
                        update.remove("open_location_id");
                        by
                    }
                };
                Ok(Planned {
                    by: by.map(str::to_string),
                    ..Planned::new(update)
                })
            })
            .await?;
        Ok(hydrate_item(after.0)?)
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
        let id = new_id();
        let now = crate::clock::now_sec();
        let mut item = HashMap::from([
            ("id".to_string(), AttributeValue::S(id.clone())),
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
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &TASK_LIST,
            "create_task_list",
            item,
            None,
            created_by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("Task list {id}")))?;
        Ok(row)
    }

    async fn update_task_list(
        &self,
        id: &str,
        change: db::TaskListUpdateShape<'_>,
    ) -> db::Result<db::TaskList> {
        let missing = || format!("Task list {id} not found");
        let (after, _) = self
            .audited_update(&TASK_LIST, "update_task_list", id, missing, |before| {
                require(is_live(before), &missing)?;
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
                Ok(Planned::new(update))
            })
            .await?;
        Ok(hydrate_item(after.0)?)
    }
}
