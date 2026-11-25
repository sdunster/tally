//! [`db::UserStore`] on DynamoDB.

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

    async fn update_person_name(&self, id: &str, name: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .update_item()
            .table_name(self.table_name("person"))
            .key("id", AttributeValue::S(id.to_string()))
            .update_expression("SET #name = :name, updated_at = :updated_at")
            .expression_attribute_names("#name", "name")
            .expression_attribute_values(":name", AttributeValue::S(name.to_string()))
            .expression_attribute_values(
                ":updated_at",
                AttributeValue::N(crate::clock::now_sec().to_string()),
            )
            .condition_expression("attribute_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Person {id} not found")))?;
        record_capacity(
            "update_person_name",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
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
