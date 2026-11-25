//! [`db::ChecklistStore`] on DynamoDB.

use super::*;

impl TryInto<db::Checklist> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Checklist, Self::Error> {
        Ok(db::Checklist {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Checklist missing location_id"))?,
            name: self.string_field("name")?.unwrap_or_default(),
            description: self.string_field("description")?,
            items: self.string_list_field("items")?,
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Checklist missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Checklist missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::ChecklistRun> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::ChecklistRun, Self::Error> {
        let items = self.string_list_field("items")?;
        // `checks` maps an item's index, as a string, to when it was checked and by whom.
        let checked = match self.0.get("checks") {
            None => None,
            Some(v) => Some(
                v.as_m()
                    .map_err(|_| anyhow!("ChecklistRun checks is not a map"))?,
            ),
        };
        let checks = (0..items.len())
            .map(|i| {
                let Some(check) = checked.and_then(|m| m.get(&i.to_string())) else {
                    return Ok(None);
                };
                let check = Item(
                    check
                        .as_m()
                        .map_err(|_| anyhow!("ChecklistRun check {i} is not a map"))?
                        .clone(),
                );
                Ok(Some(db::ChecklistCheck {
                    at: check
                        .i64_field("at")?
                        .ok_or_else(|| anyhow!("ChecklistRun check {i} missing at"))?
                        as u64,
                    by: check.string_field("by")?,
                }))
            })
            .collect::<anyhow::Result<Vec<_>>>()?;
        Ok(db::ChecklistRun {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("ChecklistRun missing location_id"))?,
            checklist_id: self
                .string_field("checklist_id")?
                .ok_or_else(|| anyhow!("ChecklistRun missing checklist_id"))?,
            name: self.string_field("name")?.unwrap_or_default(),
            items,
            checks,
            created_by: self.string_field("created_by")?,
            finished_at: self.i64_field("finished_at")?.map(|i| i as u64),
            finished_by: self.string_field("finished_by")?,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("ChecklistRun missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("ChecklistRun missing updated_at"))?
                as u64,
        })
    }
}

impl db::ChecklistStore for Handler {
    async fn get_checklists<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::Checklist>>> {
        self.get_records("checklist", ids).await
    }

    async fn list_checklists(&self, location_id: &str) -> db::Result<Vec<db::Checklist>> {
        query_all("list_checklists", || {
            self.client
                .query()
                .table_name(self.table_name("checklist"))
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

    async fn create_checklist(&self, c: db::NewChecklist<'_>) -> db::Result<db::Checklist> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = new_id();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("checklist"))
            .item("id", AttributeValue::S(id.clone()))
            .item("location_id", AttributeValue::S(c.location_id.to_string()))
            .item("name", AttributeValue::S(c.name.to_string()))
            .item("v", AttributeValue::N("1".to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(description) = c.description {
            put = put.item("description", AttributeValue::S(description.to_string()));
        }
        if let Some(items) = string_list_value(c.items) {
            put = put.item("items", items);
        }
        if let Some(by) = c.created_by {
            put = put
                .item("created_by", AttributeValue::S(by.to_string()))
                .item("updated_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("create_checklist", resp.consumed_capacity(), CapKind::Write);
        Ok(db::Checklist {
            id,
            location_id: c.location_id.to_string(),
            name: c.name.to_string(),
            description: c.description.map(str::to_string),
            items: c.items.to_vec(),
            created_by: c.created_by.map(str::to_string),
            updated_by: c.created_by.map(str::to_string),
            version: 1,
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_checklist(
        &self,
        id: &str,
        change: db::ChecklistUpdateShape<'_>,
    ) -> db::Result<db::Checklist> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let (by, expected_version) = match change {
            db::ChecklistUpdateShape::Fields {
                name,
                description,
                items,
                by,
                expected_version,
            } => {
                update.set("name", AttributeValue::S(name.to_string()));
                update.set_or_remove(
                    "description",
                    description.map(|d| AttributeValue::S(d.to_string())),
                );
                update.set_or_remove("items", string_list_value(items));
                (by, Some(expected_version))
            }
            db::ChecklistUpdateShape::Delete { by } => {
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
            .table_name(self.table_name("checklist"))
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
            .map_err(|e| map_update_err(e, format!("Checklist {id} not found, or changed")))?;
        record_capacity("update_checklist", resp.consumed_capacity(), CapKind::Write);
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }

    async fn get_checklist_runs<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::ChecklistRun>>> {
        self.get_records("checklist_run", ids).await
    }

    async fn list_open_checklist_runs(
        &self,
        location_id: &str,
    ) -> db::Result<Vec<db::ChecklistRun>> {
        // Only a run in progress carries `open_location_id`, so the index holds nothing else.
        query_all("list_open_checklist_runs", || {
            self.client
                .query()
                .table_name(self.table_name("checklist_run"))
                .index_name("open_location_id-index")
                .key_condition_expression("open_location_id = :location_id")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn list_finished_checklist_runs(
        &self,
        location_id: &str,
        checklist_id: Option<&str>,
        started_before: Option<u64>,
        limit: usize,
    ) -> db::Result<Vec<db::ChecklistRun>> {
        let mut condition = "location_id = :location_id".to_string();
        let mut filter =
            "attribute_not_exists(deleted) AND attribute_exists(finished_at)".to_string();
        let mut values = vec![(":location_id", AttributeValue::S(location_id.to_string()))];
        match started_before {
            Some(0) => return Ok(Vec::new()),
            Some(before) => {
                condition.push_str(" AND created_at < :before");
                values.push((":before", AttributeValue::N(before.to_string())));
            }
            None => {}
        }
        // A unit has hundreds of runs, not millions: one checklist's are filtered out of
        // them here rather than kept in a third index.
        if let Some(checklist_id) = checklist_id {
            filter.push_str(" AND checklist_id = :checklist_id");
            values.push((":checklist_id", AttributeValue::S(checklist_id.to_string())));
        }
        let mut runs: Vec<db::ChecklistRun> = Vec::new();
        let mut exclusive_start_key = None;
        while runs.len() < limit {
            // `Limit` counts rows read before the filter drops any, so a page can come
            // back short with more to read: keep going until there are enough or the
            // index runs out.
            let page_size = limit.saturating_sub(runs.len()).max(25);
            let mut query = self
                .client
                .query()
                .table_name(self.table_name("checklist_run"))
                .index_name("location_id-created_at-index")
                .key_condition_expression(&condition)
                .filter_expression(&filter)
                .scan_index_forward(false)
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
            record_capacity(
                "list_finished_checklist_runs",
                resp.consumed_capacity(),
                CapKind::Read,
            );
            runs.extend(hydrate_items::<db::ChecklistRun>(resp.items)?);
            exclusive_start_key = resp.last_evaluated_key;
            if exclusive_start_key.is_none() {
                break;
            }
        }
        runs.truncate(limit);
        Ok(runs)
    }

    async fn create_checklist_run(
        &self,
        run: db::NewChecklistRun<'_>,
    ) -> db::Result<db::ChecklistRun> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = new_id();
        let now = crate::clock::now_sec();
        let mut put = self
            .client
            .put_item()
            .table_name(self.table_name("checklist_run"))
            .item("id", AttributeValue::S(id.clone()))
            .item(
                "location_id",
                AttributeValue::S(run.location_id.to_string()),
            )
            .item(
                "open_location_id",
                AttributeValue::S(run.location_id.to_string()),
            )
            .item(
                "checklist_id",
                AttributeValue::S(run.checklist_id.to_string()),
            )
            .item("name", AttributeValue::S(run.name.to_string()))
            // Empty rather than absent, so checking an item can set a key inside it.
            .item("checks", AttributeValue::M(HashMap::new()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        if let Some(items) = string_list_value(run.items) {
            put = put.item("items", items);
        }
        if let Some(by) = run.created_by {
            put = put.item("created_by", AttributeValue::S(by.to_string()));
        }
        let resp = put
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "create_checklist_run",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(db::ChecklistRun {
            id,
            location_id: run.location_id.to_string(),
            checklist_id: run.checklist_id.to_string(),
            name: run.name.to_string(),
            items: run.items.to_vec(),
            checks: vec![None; run.items.len()],
            created_by: run.created_by.map(str::to_string),
            finished_at: None,
            finished_by: None,
            deleted: None,
            created_at: now,
            updated_at: now,
        })
    }

    async fn update_checklist_run(
        &self,
        id: &str,
        change: db::ChecklistRunUpdateShape<'_>,
    ) -> db::Result<db::ChecklistRun> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        // One item's entry in the `checks` map, keyed by its index.
        let check_path = |update: &mut UpdateExpr, index: usize| {
            update
                .names
                .insert("#checks".to_string(), "checks".to_string());
            update.names.insert("#index".to_string(), index.to_string());
            "#checks.#index"
        };
        let live = "attribute_exists(id) AND attribute_not_exists(deleted)";
        let in_progress = format!("{live} AND attribute_not_exists(finished_at)");
        let condition = match change {
            db::ChecklistRunUpdateShape::Check { index, by } => {
                let mut check =
                    HashMap::from([("at".to_string(), AttributeValue::N(now.to_string()))]);
                if let Some(by) = by {
                    check.insert("by".to_string(), AttributeValue::S(by.to_string()));
                }
                let path = check_path(&mut update, index);
                update
                    .values
                    .insert(":check".to_string(), AttributeValue::M(check));
                update.sets.push(format!("{path} = :check"));
                in_progress
            }
            db::ChecklistRunUpdateShape::Uncheck { index } => {
                let path = check_path(&mut update, index);
                update.removes.push(path.to_string());
                in_progress
            }
            db::ChecklistRunUpdateShape::Finish { by } => {
                update.set("finished_at", AttributeValue::N(now.to_string()));
                update.set_or_remove("finished_by", by.map(|b| AttributeValue::S(b.to_string())));
                update.remove("open_location_id");
                in_progress
            }
            db::ChecklistRunUpdateShape::Delete => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.remove("open_location_id");
                live.to_string()
            }
        };
        let resp = self
            .client
            .update_item()
            .table_name(self.table_name("checklist_run"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression(update.expression(""))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .condition_expression(condition)
            .return_values(ReturnValue::AllNew)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Checklist run {id} not found, or finished")))?;
        record_capacity(
            "update_checklist_run",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(hydrate_item(resp.attributes.unwrap_or_default())?)
    }
}
