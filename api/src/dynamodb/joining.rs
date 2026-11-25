//! [`db::JoinStore`] on DynamoDB.

use super::*;

impl TryInto<db::LocationInvite> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::LocationInvite, Self::Error> {
        Ok(db::LocationInvite {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Invite missing location_id"))?,
            instance_id: self
                .string_field("instance_id")?
                .ok_or_else(|| anyhow!("Invite missing instance_id"))?,
            email: self
                .string_field("email")?
                .ok_or_else(|| anyhow!("Invite missing email"))?,
            email_key: self
                .string_field("email_key")?
                .ok_or_else(|| anyhow!("Invite missing email_key"))?,
            role: role_field(&self)?,
            invited_by_person_id: self.string_field("invited_by_person_id")?,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Invite missing created_at"))?
                as u64,
            expires_at: self
                .i64_field("expires_at")?
                .ok_or_else(|| anyhow!("Invite missing expires_at"))?
                as u64,
        })
    }
}

impl TryInto<db::LocationJoinCode> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::LocationJoinCode, Self::Error> {
        Ok(db::LocationJoinCode {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Join code missing location_id"))?,
            instance_id: self
                .string_field("instance_id")?
                .ok_or_else(|| anyhow!("Join code missing instance_id"))?,
            created_by_person_id: self
                .string_field("created_by_person_id")?
                .ok_or_else(|| anyhow!("Join code missing created_by_person_id"))?,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Join code missing created_at"))?
                as u64,
            expires_at: self
                .i64_field("expires_at")?
                .ok_or_else(|| anyhow!("Join code missing expires_at"))?
                as u64,
        })
    }
}

impl TryInto<db::LocationJoinRequest> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::LocationJoinRequest, Self::Error> {
        Ok(db::LocationJoinRequest {
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Join request missing location_id"))?,
            person_id: self
                .string_field("person_id")?
                .ok_or_else(|| anyhow!("Join request missing person_id"))?,
            user_id: self
                .string_field("user_id")?
                .ok_or_else(|| anyhow!("Join request missing user_id"))?,
            instance_id: self
                .string_field("instance_id")?
                .ok_or_else(|| anyhow!("Join request missing instance_id"))?,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Join request missing created_at"))?
                as u64,
        })
    }
}

impl db::JoinStore for Handler {
    async fn put_location_invite(&self, invite: &db::LocationInvite) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let item = HashMap::from([
            ("id".to_string(), AttributeValue::S(invite.id.clone())),
            (
                "location_id".to_string(),
                AttributeValue::S(invite.location_id.clone()),
            ),
            (
                "instance_id".to_string(),
                AttributeValue::S(invite.instance_id.clone()),
            ),
            ("email".to_string(), AttributeValue::S(invite.email.clone())),
            (
                "email_key".to_string(),
                AttributeValue::S(invite.email_key.clone()),
            ),
            (
                "role".to_string(),
                AttributeValue::S(invite.role.as_str().to_string()),
            ),
            (
                "created_at".to_string(),
                AttributeValue::N(invite.created_at.to_string()),
            ),
            (
                "expires_at".to_string(),
                AttributeValue::N(invite.expires_at.to_string()),
            ),
        ]);
        let mut item = item;
        if let Some(by) = &invite.invited_by_person_id {
            item.insert(
                "invited_by_person_id".to_string(),
                AttributeValue::S(by.clone()),
            );
        }
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("location_invite"))
            .set_item(Some(item))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "put_location_invite",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn get_location_invite(&self, id: &str) -> db::Result<Option<db::LocationInvite>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("location_invite"))
            .key("id", AttributeValue::S(id.to_string()))
            .consistent_read(true)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_location_invite",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        Ok(resp.item.map(hydrate_item).transpose()?)
    }

    async fn delete_location_invite(&self, id: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .delete_item()
            .table_name(self.table_name("location_invite"))
            .key("id", AttributeValue::S(id.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "delete_location_invite",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn list_location_invites(
        &self,
        location_id: &str,
    ) -> db::Result<Vec<db::LocationInvite>> {
        query_all("list_location_invites", || {
            self.client
                .query()
                .table_name(self.table_name("location_invite"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn list_location_invites_by_email(
        &self,
        email: &str,
    ) -> db::Result<Vec<db::LocationInvite>> {
        query_all("list_location_invites_by_email", || {
            self.client
                .query()
                .table_name(self.table_name("location_invite"))
                .index_name("email_key-index")
                .key_condition_expression("email_key = :email_key")
                .expression_attribute_values(":email_key", AttributeValue::S(db::email_key(email)))
        })
        .await
    }

    async fn put_location_join_code(&self, code: &db::LocationJoinCode) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("location_join_code"))
            .item("id", AttributeValue::S(code.id.clone()))
            .item("location_id", AttributeValue::S(code.location_id.clone()))
            .item("instance_id", AttributeValue::S(code.instance_id.clone()))
            .item(
                "created_by_person_id",
                AttributeValue::S(code.created_by_person_id.clone()),
            )
            .item("created_at", AttributeValue::N(code.created_at.to_string()))
            .item("expires_at", AttributeValue::N(code.expires_at.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "put_location_join_code",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn get_location_join_code(&self, id: &str) -> db::Result<Option<db::LocationJoinCode>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("location_join_code"))
            .key("id", AttributeValue::S(id.to_string()))
            .consistent_read(true)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_location_join_code",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        Ok(resp.item.map(hydrate_item).transpose()?)
    }

    async fn put_location_join_request(&self, request: &db::LocationJoinRequest) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("location_join_request"))
            .item(
                "location_id",
                AttributeValue::S(request.location_id.clone()),
            )
            .item("person_id", AttributeValue::S(request.person_id.clone()))
            .item("user_id", AttributeValue::S(request.user_id.clone()))
            .item(
                "instance_id",
                AttributeValue::S(request.instance_id.clone()),
            )
            .item(
                "created_at",
                AttributeValue::N(request.created_at.to_string()),
            )
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "put_location_join_request",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn get_location_join_request(
        &self,
        location_id: &str,
        person_id: &str,
    ) -> db::Result<Option<db::LocationJoinRequest>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("location_join_request"))
            .key("location_id", AttributeValue::S(location_id.to_string()))
            .key("person_id", AttributeValue::S(person_id.to_string()))
            .consistent_read(true)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_location_join_request",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        Ok(resp.item.map(hydrate_item).transpose()?)
    }

    async fn delete_location_join_request(
        &self,
        location_id: &str,
        person_id: &str,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .delete_item()
            .table_name(self.table_name("location_join_request"))
            .key("location_id", AttributeValue::S(location_id.to_string()))
            .key("person_id", AttributeValue::S(person_id.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "delete_location_join_request",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn list_location_join_requests(
        &self,
        location_id: &str,
    ) -> db::Result<Vec<db::LocationJoinRequest>> {
        query_all("list_location_join_requests", || {
            self.client
                .query()
                .table_name(self.table_name("location_join_request"))
                .key_condition_expression("location_id = :location_id")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn list_join_requests_for_user(
        &self,
        user_id: &str,
    ) -> db::Result<Vec<db::LocationJoinRequest>> {
        query_all("list_join_requests_for_user", || {
            self.client
                .query()
                .table_name(self.table_name("location_join_request"))
                .index_name("user_id-index")
                .key_condition_expression("user_id = :user_id")
                .expression_attribute_values(":user_id", AttributeValue::S(user_id.to_string()))
        })
        .await
    }
}
