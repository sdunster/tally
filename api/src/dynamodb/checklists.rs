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
}
