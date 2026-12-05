//! [`db::OnCallStore`] on DynamoDB.

use super::audit::{Audited, put_err};
use super::*;

const ON_CALL_ROLE: Audited = Audited {
    entity_type: "on_call_role",
    table: "on_call_role",
    label: &["name"],
    skip: &["members_changed_at"],
    redact: &[],
    action: None,
};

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
            primary: self.party_field(PRIMARY_ATTRS)?,
            secondary_person_ids: self.string_set_field("secondary_person_ids")?,
            secondary_others: self.others_field("secondary")?,
            members_changed_at: self.i64_field("members_changed_at")?.map(|i| i as u64),
            note_ids: self.string_list_field("note_ids")?,
            document_ids: self.string_list_field("document_ids")?,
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

impl db::OnCallStore for Handler {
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
        let id = role.id.to_string();
        let now = crate::clock::now_sec();
        let members_changed_at = role.primary.map(|_| now);
        // Optional attributes are omitted when absent rather than stored as Null, and a
        // String Set cannot be stored empty.
        let mut item: HashMap<String, AttributeValue> = HashMap::new();
        item.insert("id".to_string(), AttributeValue::S(id.clone()));
        item.insert(
            "location_id".to_string(),
            AttributeValue::S(role.location_id.to_string()),
        );
        item.insert("name".to_string(), AttributeValue::S(role.name.to_string()));
        item.insert("v".to_string(), AttributeValue::N("1".to_string()));
        item.insert("created_at".to_string(), AttributeValue::N(now.to_string()));
        item.insert("updated_at".to_string(), AttributeValue::N(now.to_string()));
        if !role.description.is_empty() {
            item.insert(
                "description".to_string(),
                AttributeValue::S(role.description.to_string()),
            );
        }
        if let Some(phone) = role.phone {
            item.insert("phone".to_string(), AttributeValue::S(phone.to_string()));
        }
        for (attr, value) in party_values(PRIMARY_ATTRS, role.primary) {
            if let Some(value) = value {
                item.insert(attr.to_string(), value);
            }
        }
        if !role.secondary_person_ids.is_empty() {
            item.insert(
                "secondary_person_ids".to_string(),
                AttributeValue::Ss(role.secondary_person_ids.to_vec()),
            );
        }
        for (attr, value) in others_values("secondary", role.secondary_others) {
            if let Some(value) = value {
                item.insert(attr.to_string(), value);
            }
        }
        if let Some(at) = members_changed_at {
            item.insert(
                "members_changed_at".to_string(),
                AttributeValue::N(at.to_string()),
            );
        }
        if let Some(notes) = string_list_value(role.note_ids) {
            item.insert("note_ids".to_string(), notes);
        }
        if let Some(documents) = string_list_value(role.document_ids) {
            item.insert("document_ids".to_string(), documents);
        }
        if let Some(by) = role.created_by {
            item.insert("created_by".to_string(), AttributeValue::S(by.to_string()));
        }
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &ON_CALL_ROLE,
            "create_on_call_role",
            item,
            None,
            role.created_by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("On call role {}", id)))?;

        Ok(row)
    }

    async fn update_on_call_role(
        &self,
        id: &str,
        change: db::OnCallRoleUpdateShape<'_>,
    ) -> db::Result<db::OnCallRole> {
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let (expected_version, by) = match change {
            db::OnCallRoleUpdateShape::Fields {
                name,
                description,
                phone,
                primary,
                secondary_person_ids,
                secondary_others,
                members_changed_at,
                note_ids,
                document_ids,
                by,
                expected_version,
            } => {
                update.set("name", AttributeValue::S(name.to_string()));
                update.set_or_remove(
                    "description",
                    (!description.is_empty()).then(|| AttributeValue::S(description.to_string())),
                );
                update.set_or_remove("phone", phone.map(|p| AttributeValue::S(p.to_string())));
                for (attr, value) in party_values(PRIMARY_ATTRS, primary) {
                    update.set_or_remove(attr, value);
                }
                update.set_or_remove(
                    "secondary_person_ids",
                    (!secondary_person_ids.is_empty())
                        .then(|| AttributeValue::Ss(secondary_person_ids.to_vec())),
                );
                for (attr, value) in others_values("secondary", secondary_others) {
                    update.set_or_remove(&attr, value);
                }
                update.set_or_remove(
                    "members_changed_at",
                    members_changed_at.map(|t| AttributeValue::N(t.to_string())),
                );
                update.set_or_remove("note_ids", string_list_value(note_ids));
                update.set_or_remove("document_ids", string_list_value(document_ids));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (Some(expected_version), by)
            }
            db::OnCallRoleUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (None, by)
            }
        };

        let after = self
            .audited_edit(
                &ON_CALL_ROLE,
                "update_on_call_role",
                id,
                || format!("On-call role {id} not found, or changed"),
                expected_version,
                by,
                update,
            )
            .await?;
        Ok(hydrate_item(after.0)?)
    }
}
