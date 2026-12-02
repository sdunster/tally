//! [`db::SharedContactStore`] on DynamoDB.

use super::audit::{Audited, put_err};
use super::*;

const SHARED_CONTACT: Audited = Audited {
    entity_type: "shared_contact",
    table: "shared_contact",
    label: &["name"],
    skip: &["scope", "instance_id"],
    redact: &[],
    action: None,
};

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

impl db::SharedContactStore for Handler {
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
        let id = new_id();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut item: HashMap<String, AttributeValue> = HashMap::new();
        item.insert("id".to_string(), AttributeValue::S(id.clone()));
        item.insert(
            "scope".to_string(),
            AttributeValue::S(shared_contact_scope(contact.scope)),
        );
        item.insert(
            "instance_id".to_string(),
            AttributeValue::S(contact.instance_id.to_string()),
        );
        item.insert(
            "name".to_string(),
            AttributeValue::S(contact.name.to_string()),
        );
        item.insert(
            "phone_can_sms".to_string(),
            AttributeValue::Bool(contact.phone_can_sms),
        );
        item.insert("v".to_string(), AttributeValue::N("1".to_string()));
        item.insert("created_at".to_string(), AttributeValue::N(now.to_string()));
        item.insert("updated_at".to_string(), AttributeValue::N(now.to_string()));
        if let Some(location_id) = contact.scope.location_id() {
            item.insert(
                "location_id".to_string(),
                AttributeValue::S(location_id.to_string()),
            );
        }
        if !contact.description.is_empty() {
            item.insert(
                "description".to_string(),
                AttributeValue::S(contact.description.to_string()),
            );
        }
        if let Some(phone) = contact.phone {
            item.insert("phone".to_string(), AttributeValue::S(phone.to_string()));
        }
        if let Some(email) = contact.email {
            item.insert("email".to_string(), AttributeValue::S(email.to_string()));
        }
        if let Some(by) = contact.created_by {
            item.insert("created_by".to_string(), AttributeValue::S(by.to_string()));
        }
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &SHARED_CONTACT,
            "create_shared_contact",
            item,
            None,
            contact.created_by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("Shared contact {}", id)))?;

        Ok(row)
    }

    async fn update_shared_contact(
        &self,
        id: &str,
        change: db::SharedContactUpdateShape<'_>,
    ) -> db::Result<db::SharedContact> {
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let (expected_version, by) = match change {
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
                (Some(expected_version), by)
            }
            db::SharedContactUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (None, by)
            }
        };

        let after = self
            .audited_edit(
                &SHARED_CONTACT,
                "update_shared_contact",
                id,
                || format!("Shared contact {id} not found, or changed"),
                expected_version,
                by,
                update,
            )
            .await?;
        Ok(hydrate_item(after.0)?)
    }
}
