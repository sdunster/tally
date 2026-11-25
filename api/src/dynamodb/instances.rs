//! [`db::InstanceStore`] on DynamoDB.

use super::*;

impl TryInto<db::Instance> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Instance, Self::Error> {
        Ok(db::Instance {
            id: self.id()?,
            name: self
                .string_field("name")?
                .ok_or_else(|| anyhow!("Instance missing name"))?,
            // Unknown names are skipped rather than failing the row, so rolling the API
            // back past a new feature doesn't break every request that reads instances.
            features: self
                .string_list_field("features")?
                .iter()
                .filter_map(|f| db::InstanceFeature::parse(f))
                .collect(),
            signup_email_domains: self
                .string_list_field("signup_email_domains")?
                .into_iter()
                .map(|d| d.to_lowercase())
                .collect(),
            join_instructions: self.string_field("join_instructions")?,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Instance missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Instance missing updated_at"))?
                as u64,
        })
    }
}

impl db::InstanceStore for Handler {
    async fn create_instance(&self, id: Option<&str>, name: &str) -> db::Result<db::Instance> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let row = db::Instance {
            id: id.map_or_else(new_id, str::to_string),
            name: name.to_string(),
            features: Default::default(),
            signup_email_domains: Default::default(),
            join_instructions: None,
            created_at: now,
            updated_at: now,
        };
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("instance"))
            .item("id", AttributeValue::S(row.id.clone()))
            .item("name", AttributeValue::S(row.name.clone()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .item("updated_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(id)")
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("create_instance", resp.consumed_capacity(), CapKind::Write);
        Ok(row)
    }

    async fn get_instances<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::Instance>>> {
        self.get_records("instance", ids).await
    }

    async fn list_instances(&self) -> db::Result<Vec<db::Instance>> {
        // WARNING: using scan - fine while the table remains small
        scan_all("list_instances", || {
            self.client.scan().table_name(self.table_name("instance"))
        })
        .await
    }

    async fn set_instance_features(
        &self,
        id: &str,
        features: &std::collections::BTreeSet<db::InstanceFeature>,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let names: Vec<String> = features.iter().map(|f| f.as_str().to_string()).collect();
        let now = AttributeValue::N(crate::clock::now_sec().to_string());
        let base = self
            .client
            .update_item()
            .table_name(self.table_name("instance"))
            .key("id", AttributeValue::S(id.to_string()))
            .condition_expression("attribute_exists(id)")
            .expression_attribute_values(":updated_at", now)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        let req = match string_list_value(&names) {
            Some(list) => base
                .update_expression("SET features = :features, updated_at = :updated_at")
                .expression_attribute_values(":features", list),
            None => base.update_expression("SET updated_at = :updated_at REMOVE features"),
        };
        let resp = req
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Instance {id} not found")))?;
        record_capacity(
            "set_instance_features",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn set_instance_signup_domains(
        &self,
        id: &str,
        domains: &std::collections::BTreeSet<String>,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let names: Vec<String> = domains.iter().map(|d| d.to_lowercase()).collect();
        let now = AttributeValue::N(crate::clock::now_sec().to_string());
        let base = self
            .client
            .update_item()
            .table_name(self.table_name("instance"))
            .key("id", AttributeValue::S(id.to_string()))
            .condition_expression("attribute_exists(id)")
            .expression_attribute_values(":updated_at", now)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        let req = match string_list_value(&names) {
            Some(list) => base
                .update_expression("SET signup_email_domains = :domains, updated_at = :updated_at")
                .expression_attribute_values(":domains", list),
            None => {
                base.update_expression("SET updated_at = :updated_at REMOVE signup_email_domains")
            }
        };
        let resp = req
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Instance {id} not found")))?;
        record_capacity(
            "set_instance_signup_domains",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn set_instance_join_instructions(
        &self,
        id: &str,
        instructions: Option<&str>,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = AttributeValue::N(crate::clock::now_sec().to_string());
        let base = self
            .client
            .update_item()
            .table_name(self.table_name("instance"))
            .key("id", AttributeValue::S(id.to_string()))
            .condition_expression("attribute_exists(id)")
            .expression_attribute_values(":updated_at", now)
            .return_consumed_capacity(ReturnConsumedCapacity::Total);
        let req = match instructions {
            Some(text) => base
                .update_expression("SET join_instructions = :text, updated_at = :updated_at")
                .expression_attribute_values(":text", AttributeValue::S(text.to_string())),
            None => base.update_expression("SET updated_at = :updated_at REMOVE join_instructions"),
        };
        let resp = req
            .send()
            .await
            .map_err(|e| map_update_err(e, format!("Instance {id} not found")))?;
        record_capacity(
            "set_instance_join_instructions",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }
}
