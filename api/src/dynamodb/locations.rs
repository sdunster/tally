//! [`db::LocationStore`] on DynamoDB.

use super::audit::{Audited, Planned, RowKey, TxError};
use super::*;

/// Memberships in the change history, as `member` events: joining, being removed or
/// leaving, and role changes. A member's own details (name, mobile) are recorded under the
/// same type by `users.rs`, so one type says "this member changed; read them again".
const MEMBER: Audited = Audited {
    entity_type: "member",
    table: "location_member",
    label: &[],
    skip: &["person_id", "user_id", "instance_id"],
    redact: &[],
    action: Some(member_action),
};

fn member_action(before: Option<&Item>, after: Option<&Item>) -> Option<&'static str> {
    let role = |i: &Item| i.0.get("role").and_then(|v| v.as_s().ok()).cloned();
    match (before, after) {
        (None, Some(_)) => Some("joined"),
        (Some(_), None) => Some("removed"),
        (Some(b), Some(a)) if role(b) != role(a) => Some("role_changed"),
        _ => None,
    }
}

fn member_key(location_id: &str, person_id: &str) -> RowKey {
    RowKey::pair("location_id", location_id, "person_id", person_id)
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

impl db::LocationStore for Handler {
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

    async fn add_location_member(
        &self,
        member: &db::LocationMember,
        by: Option<&str>,
    ) -> db::Result<bool> {
        let key = member_key(&member.location_id, &member.person_id);
        match self
            .audited_put_at(
                &MEMBER,
                "add_location_member",
                &key,
                location_member_item(member),
                None,
                by,
                Vec::new(),
            )
            .await
        {
            Ok(_) => Ok(true),
            // Already a member: nothing to add.
            Err(TxError::ConditionFailed(at)) if at.contains(&0) => Ok(false),
            Err(e) => Err(e.into_db(|at| {
                db::Error::Infrastructure(format!(
                    "add_location_member: condition failed on item {at:?}"
                ))
            })),
        }
    }

    async fn set_location_member_role(
        &self,
        location_id: &str,
        person_id: &str,
        role: db::LocationRole,
    ) -> db::Result<db::LocationMember> {
        let missing = || format!("Member {person_id} not found");
        let (after, _) = self
            .audited_update_at(
                &MEMBER,
                "set_location_member_role",
                &member_key(location_id, person_id),
                missing,
                |_| {
                    let mut update = UpdateExpr::default();
                    update.set("role", AttributeValue::S(role.as_str().to_string()));
                    update.set(
                        "updated_at",
                        AttributeValue::N(crate::clock::now_sec().to_string()),
                    );
                    Ok(Planned::new(update))
                },
            )
            .await?;
        Ok(after.try_into()?)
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
        let missing = || format!("Member {person_id} not found");
        match self
            .audited_delete_at(
                &MEMBER,
                "delete_location_member",
                &member_key(location_id, person_id),
                missing,
                None,
                |_| Ok(()),
            )
            .await
        {
            // Not a member (any more): nothing to remove.
            Ok(_) | Err(db::Error::NotFound(_)) => Ok(()),
            Err(e) => Err(e),
        }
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
}

#[cfg(test)]
mod tests {
    use super::*;
    use db::{AuditStore, LocationStore};

    fn member(location_id: &str, person_id: &str, role: db::LocationRole) -> db::LocationMember {
        db::LocationMember {
            location_id: location_id.to_string(),
            person_id: person_id.to_string(),
            user_id: format!("user-{person_id}"),
            instance_id: "test".to_string(),
            role,
            created_at: 1,
            updated_at: 1,
        }
    }

    /// Against DynamoDB Local: joining, a role change and removal each land with a
    /// `member` event, and doing one twice changes nothing.
    #[tokio::test]
    async fn membership_changes_are_recorded_in_dynamodb_local() {
        let Some(db) = super::super::audit::local_handler().await else {
            return;
        };
        let location = format!("test-{}", new_id());
        let person = format!("p-{}", new_id());
        let joining = member(&location, &person, db::LocationRole::Member);

        assert!(
            db.add_location_member(&joining, Some(&person))
                .await
                .unwrap()
        );
        assert!(
            !db.add_location_member(&joining, Some(&person))
                .await
                .unwrap()
        );
        let admin = db
            .set_location_member_role(&location, &person, db::LocationRole::Admin)
            .await
            .unwrap();
        assert_eq!(admin.role, db::LocationRole::Admin);
        // The same role again records nothing.
        db.set_location_member_role(&location, &person, db::LocationRole::Admin)
            .await
            .unwrap();
        db.delete_location_member(&location, &person).await.unwrap();
        db.delete_location_member(&location, &person).await.unwrap();
        assert!(matches!(
            db.set_location_member_role(&location, &person, db::LocationRole::Member)
                .await,
            Err(db::Error::NotFound(_))
        ));
        assert!(
            db.get_location_member(&location, &person)
                .await
                .unwrap()
                .is_none()
        );

        let history = db.entity_history(&person).await.unwrap();
        let actions: Vec<_> = history.iter().map(|e| e.action.as_str()).collect();
        assert_eq!(actions, ["joined", "role_changed", "removed"]);
        for e in &history {
            assert_eq!(e.entity_type, "member");
            assert_eq!(e.location_id.as_deref(), Some(location.as_str()));
            assert_eq!(e.scope.as_deref(), Some(location.as_str()));
            assert_eq!(e.label, "");
        }
        // Joining names who joined, as the request context can't.
        assert_eq!(history[0].actor_person_id.as_deref(), Some(person.as_str()));
        let fields = |e: &db::AuditEvent| -> Vec<String> {
            e.changes.iter().map(|c| c.field.clone()).collect()
        };
        assert_eq!(fields(&history[0]), ["role"]);
        let role = history[1].change("role").unwrap();
        assert_eq!(role.before, Some(serde_json::json!("MEMBER")));
        assert_eq!(role.after, Some(serde_json::json!("ADMIN")));
        assert_eq!(history[1].entity_version, 2);
    }
}
