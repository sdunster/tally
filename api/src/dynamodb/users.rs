//! [`db::UserStore`] on DynamoDB.

use super::audit::{RowKey, member_details_event};
use super::*;

/// The `id` of the row that reserves an email for one user. See [`Handler::put_with_guard`].
const EMAIL_GUARD_PREFIX: &str = "email#";

/// The `id` of the row that reserves a user's one person in an instance.
const PERSON_GUARD_PREFIX: &str = "user_instance#";

/// The `id` of the guard row for a user's person in an instance. It holds the person's ID
/// as `person_id` (rows from before that was added don't).
fn person_guard_id(user_id: &str, instance_id: &str) -> String {
    format!("{PERSON_GUARD_PREFIX}{user_id}#{instance_id}")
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
            mobile: self.string_field("mobile")?,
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

impl db::UserStore for Handler {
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
            mobile: None,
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

    async fn update_person(&self, id: &str, change: db::PersonUpdate<'_>) -> db::Result<bool> {
        use db::LocationStore;
        let missing = || format!("Person {id} not found");
        let person = self
            .get_persons(&[id])
            .await?
            .into_iter()
            .next()
            .flatten()
            .ok_or_else(|| db::Error::NotFound(missing()))?;
        // The units to record the change in. The index can lag a membership made a moment
        // ago; that join's own event has the person as they are now.
        let mut locations: Vec<String> = self
            .list_memberships_for_user(&person.user_id)
            .await?
            .into_iter()
            .filter(|m| m.person_id == id)
            .map(|m| m.location_id)
            .collect();
        locations.sort();
        locations.dedup();
        let changed = self
            .audited_update_with_events(
                "person",
                "update_person",
                &RowKey::id(id),
                missing,
                |before, after| {
                    Ok(locations
                        .iter()
                        .map(|location_id| {
                            member_details_event(
                                location_id,
                                id,
                                before,
                                after,
                                &["name", "mobile"],
                            )
                        })
                        .collect())
                },
                |before| {
                    if before.has_field("deleted") {
                        return Err(db::Error::NotFound(missing()));
                    }
                    let mut update = UpdateExpr::default();
                    if let Some(name) = change.name {
                        update.set("name", AttributeValue::S(name.to_string()));
                    }
                    match change.mobile {
                        Some(Some(mobile)) => {
                            update.set("mobile", AttributeValue::S(mobile.to_string()))
                        }
                        Some(None) => update.remove("mobile"),
                        None => {}
                    }
                    update.set(
                        "updated_at",
                        AttributeValue::N(crate::clock::now_sec().to_string()),
                    );
                    Ok(update)
                },
            )
            .await?;
        Ok(changed.is_some())
    }

    async fn erase_person(&self, person: &Person) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let build_err =
            |e: aws_sdk_dynamodb::error::BuildError| Error::Infrastructure(e.to_string());
        let now = crate::clock::now_sec().to_string();
        let mut update = UpdateExpr::default();
        update.set("deleted", AttributeValue::N(now.clone()));
        update.set("updated_at", AttributeValue::N(now));
        update.remove("name");
        update.remove("mobile");
        let update = aws_sdk_dynamodb::types::Update::builder()
            .table_name(self.table_name("person"))
            .key("id", AttributeValue::S(person.id.clone()))
            .update_expression(update.expression(""))
            .set_expression_attribute_names(Some(update.names))
            .set_expression_attribute_values(Some(update.values))
            .condition_expression("attribute_exists(id)")
            .build()
            .map_err(build_err)?;
        let delete_guard = aws_sdk_dynamodb::types::Delete::builder()
            .table_name(self.table_name("person"))
            .key(
                "id",
                AttributeValue::S(person_guard_id(&person.user_id, &person.instance_id)),
            )
            .build()
            .map_err(build_err)?;
        let resp = self
            .client
            .transact_write_items()
            .transact_items(TransactWriteItem::builder().update(update).build())
            .transact_items(TransactWriteItem::builder().delete(delete_guard).build())
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| map_transact_err(e, format!("Person {} not found", person.id)))?;
        for capacity in resp.consumed_capacity() {
            record_capacity("erase_person", Some(capacity), CapKind::Write);
        }
        Ok(())
    }

    async fn delete_user(&self, user: &User) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let build_err =
            |e: aws_sdk_dynamodb::error::BuildError| Error::Infrastructure(e.to_string());
        let delete = |id: String| {
            aws_sdk_dynamodb::types::Delete::builder()
                .table_name(self.table_name("user"))
                .key("id", AttributeValue::S(id))
                .build()
                .map(|d| TransactWriteItem::builder().delete(d).build())
                .map_err(build_err)
        };
        let resp = self
            .client
            .transact_write_items()
            .transact_items(delete(user.id.clone())?)
            .transact_items(delete(format!(
                "{EMAIL_GUARD_PREFIX}{}",
                db::email_key(&user.email)
            ))?)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| map_transact_err(e, format!("User {} not found", user.id)))?;
        for capacity in resp.consumed_capacity() {
            record_capacity("delete_user", Some(capacity), CapKind::Write);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use db::{AuditStore, LocationStore, UserStore};

    /// Against DynamoDB Local: a change to a person's name or mobile is recorded in each
    /// unit they belong to, without the values, and erasing them removes the number.
    #[tokio::test]
    async fn person_details_are_recorded_in_each_unit_in_dynamodb_local() {
        let Some(db) = super::super::audit::local_handler().await else {
            return;
        };
        let user = db
            .create_user(&format!("{}@example.com", new_id()), false)
            .await
            .unwrap();
        let instance = format!("test-{}", new_id());
        let person = db
            .create_person(&user.id, &instance, "Sam Lee")
            .await
            .unwrap();
        let units = [format!("test-{}", new_id()), format!("test-{}", new_id())];
        for unit in &units {
            db.add_location_member(
                &db::LocationMember {
                    location_id: unit.clone(),
                    person_id: person.id.clone(),
                    user_id: user.id.clone(),
                    instance_id: instance.clone(),
                    role: db::LocationRole::Member,
                    created_at: 1,
                    updated_at: 1,
                },
                None,
            )
            .await
            .unwrap();
        }

        let change = db::PersonUpdate {
            name: Some("Sam Li"),
            mobile: Some(Some("0400 000 000")),
        };
        assert!(db.update_person(&person.id, change).await.unwrap());
        assert!(!db.update_person(&person.id, change).await.unwrap());
        let stored = db.get_persons(&[&person.id]).await.unwrap()[0]
            .clone()
            .unwrap();
        assert_eq!(stored.name, "Sam Li");
        assert_eq!(stored.mobile.as_deref(), Some("0400 000 000"));

        // After leaving one unit, only the other hears of the next change.
        db.delete_location_member(&units[0], &person.id)
            .await
            .unwrap();
        let removed = db::PersonUpdate {
            mobile: Some(None),
            ..Default::default()
        };
        assert!(db.update_person(&person.id, removed).await.unwrap());

        let history = db.entity_history(&person.id).await.unwrap();
        let updates: Vec<&db::AuditEvent> =
            history.iter().filter(|e| e.action == "updated").collect();
        let mut first: Vec<&str> = updates[..2]
            .iter()
            .map(|e| e.location_id.as_deref().unwrap())
            .collect();
        first.sort();
        let mut expected: Vec<&str> = units.iter().map(String::as_str).collect();
        expected.sort();
        assert_eq!(first, expected);
        assert_eq!(updates.len(), 3);
        assert_eq!(updates[2].location_id.as_deref(), Some(units[1].as_str()));

        let redacted = Some(serde_json::json!("[redacted]"));
        for e in &updates[..2] {
            assert_eq!(e.entity_type, "member");
            assert_eq!(e.label, "");
            let name = e.change("name").unwrap();
            assert_eq!((&name.before, &name.after), (&redacted, &redacted));
            let mobile = e.change("mobile").unwrap();
            assert_eq!((&mobile.before, &mobile.after), (&None, &redacted));
        }
        let gone = updates[2].change("mobile").unwrap();
        assert_eq!((&gone.before, &gone.after), (&redacted, &None));
        assert!(updates[2].change("name").is_none());
        // Nothing in the history holds the name or number.
        let text = format!("{history:?}");
        assert!(!text.contains("Sam") && !text.contains("0400"), "{text}");

        db.update_person(
            &person.id,
            db::PersonUpdate {
                mobile: Some(Some("0411 111 111")),
                ..Default::default()
            },
        )
        .await
        .unwrap();
        db.erase_person(&stored).await.unwrap();
        let erased = db.get_persons(&[&person.id]).await.unwrap()[0]
            .clone()
            .unwrap();
        assert_eq!(erased.mobile, None);
        assert!(erased.deleted.is_some());
    }

    /// DynamoDB refuses a batch read with an empty or repeated key, and one of more than
    /// 100 is sent in parts.
    #[tokio::test]
    async fn local_batch_reads_take_empty_and_repeated_ids() {
        let Some(db) = super::super::audit::local_handler().await else {
            return;
        };
        let mut users = Vec::new();
        for _ in 0..2 {
            let email = format!("{}@example.com", new_id());
            users.push(db.create_user(&email, false).await.unwrap());
        }
        let (a, b) = (users[0].id.as_str(), users[1].id.as_str());
        let read = async |ids: &[&str]| -> Vec<Option<String>> {
            let found = db.get_users(ids).await.unwrap();
            found.into_iter().map(|u| u.map(|u| u.id)).collect()
        };
        let (some_a, some_b) = (Some(a.to_string()), Some(b.to_string()));

        assert_eq!(
            read(&[a, "", b, "test-missing", a, "", a]).await,
            [
                some_a.clone(),
                None,
                some_b.clone(),
                None,
                some_a.clone(),
                None,
                some_a.clone(),
            ]
        );
        assert_eq!(read(&["", ""]).await, [None, None]);
        assert!(read(&[]).await.is_empty());

        // `a` at both ends, far enough apart to be in different parts.
        let missing: Vec<String> = (0..150).map(|i| format!("test-missing-{i}")).collect();
        let mut ids = vec![a];
        ids.extend(missing.iter().map(String::as_str));
        ids.extend([b, a]);
        let found = read(&ids).await;
        assert_eq!(found.len(), 153);
        assert_eq!(
            (&found[0], &found[151], &found[152]),
            (&some_a, &some_b, &some_a)
        );
        assert!(found[1..151].iter().all(Option::is_none));

        for user in &users {
            db.delete_user(user).await.unwrap();
        }
    }
}
