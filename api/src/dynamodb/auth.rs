//! [`db::AuthStore`] on DynamoDB.

use super::*;
use crate::db::{EphemeralStore as _, LoginCodeAttempt};
use aws_sdk_dynamodb::types::ReturnValuesOnConditionCheckFailure;

impl TryInto<LoginCode> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<LoginCode, Self::Error> {
        Ok(LoginCode {
            email: self
                .string_field("email")?
                .ok_or_else(|| anyhow!("LoginCode missing email"))?,
            code_hash: self
                .string_field("code_hash")?
                .ok_or_else(|| anyhow!("LoginCode missing code_hash"))?,
            expires_at: self
                .i64_field("expires_at")?
                .ok_or_else(|| anyhow!("LoginCode missing expires_at"))?
                as u64,
            attempts: self.i64_field("attempts")?.unwrap_or(0) as u64,
            last_sent_at: self
                .i64_field("last_sent_at")?
                .ok_or_else(|| anyhow!("LoginCode missing last_sent_at"))?
                as u64,
        })
    }
}

impl TryInto<OAuthGrant> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<OAuthGrant, Self::Error> {
        Ok(OAuthGrant {
            id: self.id()?,
            user_id: self
                .string_field("user_id")?
                .ok_or_else(|| anyhow!("OAuthGrant missing user_id"))?,
            client_id: self
                .string_field("client_id")?
                .ok_or_else(|| anyhow!("OAuthGrant missing client_id"))?,
            client_name: self.string_field("client_name")?.unwrap_or_default(),
            redirect_uri: self
                .string_field("redirect_uri")?
                .ok_or_else(|| anyhow!("OAuthGrant missing redirect_uri"))?,
            resource: self
                .string_field("resource")?
                .ok_or_else(|| anyhow!("OAuthGrant missing resource"))?,
            scope: self
                .string_field("scope")?
                .ok_or_else(|| anyhow!("OAuthGrant missing scope"))?,
            access_token_hash: self
                .string_field("access_token_hash")?
                .ok_or_else(|| anyhow!("OAuthGrant missing access_token_hash"))?,
            access_expires_at: self
                .i64_field("access_expires_at")?
                .ok_or_else(|| anyhow!("OAuthGrant missing access_expires_at"))?
                as u64,
            refresh_token_hash: self
                .string_field("refresh_token_hash")?
                .ok_or_else(|| anyhow!("OAuthGrant missing refresh_token_hash"))?,
            refresh_expires_at: self
                .i64_field("refresh_expires_at")?
                .ok_or_else(|| anyhow!("OAuthGrant missing refresh_expires_at"))?
                as u64,
            expires_at: self
                .i64_field("expires_at")?
                .ok_or_else(|| anyhow!("OAuthGrant missing expires_at"))?
                as u64,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("OAuthGrant missing created_at"))?
                as u64,
            last_used_at: self.i64_field("last_used_at")?.map(|i| i as u64),
        })
    }
}

/// The attribute a passkey's owner is stored under (its GSI is `<attribute>-index`),
/// and the owner's ID.
fn passkey_owner_key(owner: &db::PasskeyOwner) -> (&'static str, &str) {
    match owner {
        db::PasskeyOwner::User(id) => ("user_id", id),
    }
}

impl TryInto<WebauthnCredential> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<WebauthnCredential, Self::Error> {
        Ok(WebauthnCredential {
            owner: match (
                self.string_field("user_id")?,
                self.string_field("person_id")?,
            ) {
                (Some(user_id), _) => db::PasskeyOwner::User(user_id),
                (None, _) => {
                    return Err(
                        anyhow!("WebauthnCredential has neither user_id nor person_id").into(),
                    );
                }
            },
            id: self.id()?,
            name: self
                .string_field("name")?
                .ok_or_else(|| anyhow!("WebauthnCredential missing name"))?,
            passkey_json: self
                .string_field("passkey_json")?
                .ok_or_else(|| anyhow!("WebauthnCredential missing passkey_json"))?,
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("WebauthnCredential missing created_at"))?
                as u64,
            last_used_at: self.i64_field("last_used_at")?.map(|i| i as u64),
        })
    }
}

impl db::AuthStore for Handler {
    async fn put_login_code(
        &self,
        email: &str,
        code_hash: &str,
        expires_at: u64,
        now: u64,
        min_interval: u64,
    ) -> db::Result<bool> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let result = self
            .client
            .put_item()
            .table_name(self.table_name("login_code"))
            .item("email", AttributeValue::S(email.to_string()))
            .item("code_hash", AttributeValue::S(code_hash.to_string()))
            .item("expires_at", AttributeValue::N(expires_at.to_string()))
            .item("attempts", AttributeValue::N("0".to_string()))
            .item("last_sent_at", AttributeValue::N(now.to_string()))
            .condition_expression("attribute_not_exists(last_sent_at) OR last_sent_at <= :cutoff")
            .expression_attribute_values(
                ":cutoff",
                AttributeValue::N(now.saturating_sub(min_interval).to_string()),
            )
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await;
        match result {
            Ok(resp) => {
                record_capacity("put_login_code", resp.consumed_capacity(), CapKind::Write);
                Ok(true)
            }
            Err(SdkError::ServiceError(se)) if se.err().is_conditional_check_failed_exception() => {
                Ok(false)
            }
            Err(e) => Err(Error::Infrastructure(sdk_err_msg(e))),
        }
    }

    async fn count_login_code_attempt(
        &self,
        email: &str,
        now: u64,
        max_attempts: u64,
    ) -> db::Result<LoginCodeAttempt> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let result = self
            .client
            .update_item()
            .table_name(self.table_name("login_code"))
            .key("email", AttributeValue::S(email.to_string()))
            .update_expression("ADD attempts :one")
            // False when there is no row, so this never creates one.
            .condition_expression("expires_at > :now AND attempts < :max")
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .expression_attribute_values(":now", AttributeValue::N(now.to_string()))
            .expression_attribute_values(":max", AttributeValue::N(max_attempts.to_string()))
            .return_values(ReturnValue::AllNew)
            .return_values_on_condition_check_failure(ReturnValuesOnConditionCheckFailure::AllOld)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await;
        match result {
            Ok(resp) => {
                record_capacity(
                    "count_login_code_attempt",
                    resp.consumed_capacity(),
                    CapKind::Write,
                );
                let item = resp.attributes.ok_or_else(|| {
                    Error::Infrastructure("count_login_code_attempt returned no code".into())
                })?;
                Ok(LoginCodeAttempt::Counted(Item(item).try_into()?))
            }
            Err(SdkError::ServiceError(ref se))
                if let UpdateItemError::ConditionalCheckFailedException(failed) = se.err() =>
            {
                // The version before this one could leave a row holding only `attempts`, by
                // counting one just after the code was used up. That is no code either.
                let Some(item) = failed.item().filter(|i| i.contains_key("code_hash")) else {
                    return Ok(LoginCodeAttempt::NoCode);
                };
                let code: LoginCode = Item(item.clone()).try_into()?;
                Ok(if now >= code.expires_at {
                    LoginCodeAttempt::Expired(code)
                } else {
                    LoginCodeAttempt::TooManyAttempts
                })
            }
            Err(e) => Err(Error::Infrastructure(sdk_err_msg(e))),
        }
    }

    async fn take_login_code(&self, email: &str, code_hash: &str) -> db::Result<bool> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let result = self
            .client
            .delete_item()
            .table_name(self.table_name("login_code"))
            .key("email", AttributeValue::S(email.to_string()))
            .condition_expression("code_hash = :hash")
            .expression_attribute_values(":hash", AttributeValue::S(code_hash.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await;
        match result {
            Ok(resp) => {
                record_capacity("take_login_code", resp.consumed_capacity(), CapKind::Write);
                Ok(true)
            }
            Err(SdkError::ServiceError(se)) if se.err().is_conditional_check_failed_exception() => {
                Ok(false)
            }
            Err(e) => Err(Error::Infrastructure(sdk_err_msg(e))),
        }
    }

    async fn create_oauth_grant(&self, grant: &OAuthGrant) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let mut req = self
            .client
            .put_item()
            .table_name(self.table_name("oauth_grant"))
            .item("id", AttributeValue::S(grant.id.clone()))
            .item("client_id", AttributeValue::S(grant.client_id.clone()))
            .item("client_name", AttributeValue::S(grant.client_name.clone()))
            .item(
                "redirect_uri",
                AttributeValue::S(grant.redirect_uri.clone()),
            )
            .item("resource", AttributeValue::S(grant.resource.clone()))
            .item("scope", AttributeValue::S(grant.scope.clone()))
            .item(
                "access_token_hash",
                AttributeValue::S(grant.access_token_hash.clone()),
            )
            .item(
                "access_expires_at",
                AttributeValue::N(grant.access_expires_at.to_string()),
            )
            .item(
                "refresh_token_hash",
                AttributeValue::S(grant.refresh_token_hash.clone()),
            )
            .item(
                "refresh_expires_at",
                AttributeValue::N(grant.refresh_expires_at.to_string()),
            )
            .item(
                "expires_at",
                AttributeValue::N(grant.expires_at.to_string()),
            )
            .item(
                "created_at",
                AttributeValue::N(grant.created_at.to_string()),
            );
        req = req.item("user_id", AttributeValue::S(grant.user_id.clone()));
        if let Some(last_used_at) = grant.last_used_at {
            req = req.item("last_used_at", AttributeValue::N(last_used_at.to_string()));
        }
        req.send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(())
    }

    async fn get_oauth_grant(&self, id: &str) -> db::Result<Option<OAuthGrant>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("oauth_grant"))
            .key("id", AttributeValue::S(id.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("get_oauth_grant", resp.consumed_capacity(), CapKind::Read);
        match resp.item {
            Some(item) => Ok(Some(Item(item).try_into()?)),
            None => Ok(None),
        }
    }

    async fn update_oauth_grant(
        &self,
        id: &str,
        change: db::OAuthGrantUpdateShape,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        match change {
            db::OAuthGrantUpdateShape::Rotate {
                expected_refresh_token_hash,
                access_token_hash,
                access_expires_at,
                refresh_token_hash,
                refresh_expires_at,
            } => {
                self.client
                    .update_item()
                    .table_name(self.table_name("oauth_grant"))
                    .key("id", AttributeValue::S(id.to_string()))
                    .condition_expression(
                        "attribute_exists(id) AND refresh_token_hash = :expected_refresh_token_hash",
                    )
                    .update_expression(
                        "SET access_token_hash = :access_token_hash, \
                         access_expires_at = :access_expires_at, \
                         refresh_token_hash = :refresh_token_hash, \
                         refresh_expires_at = :refresh_expires_at",
                    )
                    .expression_attribute_values(
                        ":expected_refresh_token_hash",
                        AttributeValue::S(expected_refresh_token_hash),
                    )
                    .expression_attribute_values(
                        ":access_token_hash",
                        AttributeValue::S(access_token_hash),
                    )
                    .expression_attribute_values(
                        ":access_expires_at",
                        AttributeValue::N(access_expires_at.to_string()),
                    )
                    .expression_attribute_values(
                        ":refresh_token_hash",
                        AttributeValue::S(refresh_token_hash),
                    )
                    .expression_attribute_values(
                        ":refresh_expires_at",
                        AttributeValue::N(refresh_expires_at.to_string()),
                    )
                    .send()
                    .await
                    .map_err(|e| map_update_err(e, format!("OAuthGrant {} not found", id)))?;
            }
            db::OAuthGrantUpdateShape::TouchLastUsed => {
                let now = crate::clock::now_sec();
                self.client
                    .update_item()
                    .table_name(self.table_name("oauth_grant"))
                    .key("id", AttributeValue::S(id.to_string()))
                    .condition_expression("attribute_exists(id)")
                    .update_expression("SET last_used_at = :last_used_at")
                    .expression_attribute_values(
                        ":last_used_at",
                        AttributeValue::N(now.to_string()),
                    )
                    .send()
                    .await
                    .map_err(|e| map_update_err(e, format!("OAuthGrant {} not found", id)))?;
            }
        }
        Ok(())
    }

    async fn delete_oauth_grant(&self, id: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        self.client
            .delete_item()
            .table_name(self.table_name("oauth_grant"))
            .key("id", AttributeValue::S(id.to_string()))
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(())
    }

    async fn list_oauth_grants_by_user(&self, user_id: &str) -> db::Result<Vec<OAuthGrant>> {
        query_all("list_oauth_grants_by_user", || {
            self.client
                .query()
                .table_name(self.table_name("oauth_grant"))
                .index_name("user_id-index")
                .key_condition_expression("user_id = :user_id")
                .expression_attribute_values(":user_id", AttributeValue::S(user_id.to_string()))
        })
        .await
    }

    async fn create_webauthn_credential(
        &self,
        id: &str,
        owner: &db::PasskeyOwner,
        name: &str,
        passkey_json: &str,
    ) -> db::Result<WebauthnCredential> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let now = crate::clock::now_sec();
        let (owner_attr, owner_id) = passkey_owner_key(owner);
        self.client
            .put_item()
            .table_name(self.table_name("webauthn_credential"))
            .item("id", AttributeValue::S(id.to_string()))
            .item(owner_attr, AttributeValue::S(owner_id.to_string()))
            .item("name", AttributeValue::S(name.to_string()))
            .item("passkey_json", AttributeValue::S(passkey_json.to_string()))
            .item("created_at", AttributeValue::N(now.to_string()))
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(WebauthnCredential {
            id: id.to_string(),
            owner: owner.clone(),
            name: name.to_string(),
            passkey_json: passkey_json.to_string(),
            created_at: now,
            last_used_at: None,
        })
    }

    async fn get_webauthn_credential(&self, id: &str) -> db::Result<Option<WebauthnCredential>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("webauthn_credential"))
            .key("id", AttributeValue::S(id.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_webauthn_credential",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        match resp.item {
            Some(item) => Ok(Some(Item(item).try_into()?)),
            None => Ok(None),
        }
    }

    async fn list_webauthn_credentials_by_owner(
        &self,
        owner: &db::PasskeyOwner,
    ) -> db::Result<Vec<WebauthnCredential>> {
        let (attr, owner_id) = passkey_owner_key(owner);
        query_all("list_webauthn_credentials_by_owner", || {
            self.client
                .query()
                .table_name(self.table_name("webauthn_credential"))
                .index_name(format!("{attr}-index"))
                .key_condition_expression(format!("{attr} = :owner"))
                .expression_attribute_values(":owner", AttributeValue::S(owner_id.to_string()))
        })
        .await
    }

    async fn count_webauthn_credentials_by_owner(
        &self,
        owner: &db::PasskeyOwner,
    ) -> db::Result<usize> {
        let (attr, owner_id) = passkey_owner_key(owner);
        // `Select::Count` still reports a per-page count alongside a continuation key, so
        // sum across pages rather than trusting the first response.
        let mut total: usize = 0;
        let mut exclusive_start_key: Option<HashMap<String, AttributeValue>> = None;

        loop {
            let mut builder = self
                .client
                .query()
                .table_name(self.table_name("webauthn_credential"))
                .index_name(format!("{attr}-index"))
                .key_condition_expression(format!("{attr} = :owner"))
                .expression_attribute_values(":owner", AttributeValue::S(owner_id.to_string()))
                .select(aws_sdk_dynamodb::types::Select::Count)
                .return_consumed_capacity(ReturnConsumedCapacity::Total);
            if let Some(esk) = exclusive_start_key.take() {
                builder = builder.set_exclusive_start_key(Some(esk));
            }

            let resp = builder
                .send()
                .await
                .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
            record_capacity(
                "count_webauthn_credentials_by_owner",
                resp.consumed_capacity(),
                CapKind::Read,
            );

            total += resp.count.max(0) as usize;
            exclusive_start_key = resp.last_evaluated_key;
            if exclusive_start_key.is_none() {
                return Ok(total);
            }
        }
    }

    async fn update_webauthn_credential(
        &self,
        id: &str,
        change: db::WebauthnCredentialUpdate,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        match change {
            db::WebauthnCredentialUpdate::Rename(name) => {
                self.client
                    .update_item()
                    .table_name(self.table_name("webauthn_credential"))
                    .key("id", AttributeValue::S(id.to_string()))
                    .condition_expression("attribute_exists(id)")
                    .update_expression("SET #n = :name")
                    .expression_attribute_names("#n", "name")
                    .expression_attribute_values(":name", AttributeValue::S(name))
                    .send()
                    .await
                    .map_err(|e| {
                        map_update_err(e, format!("WebauthnCredential {} not found", id))
                    })?;
            }
            db::WebauthnCredentialUpdate::TouchLastUsed { passkey_json } => {
                let now = crate::clock::now_sec();
                self.client
                    .update_item()
                    .table_name(self.table_name("webauthn_credential"))
                    .key("id", AttributeValue::S(id.to_string()))
                    .condition_expression("attribute_exists(id)")
                    .update_expression(
                        "SET last_used_at = :last_used_at, passkey_json = :passkey_json",
                    )
                    .expression_attribute_values(
                        ":last_used_at",
                        AttributeValue::N(now.to_string()),
                    )
                    .expression_attribute_values(":passkey_json", AttributeValue::S(passkey_json))
                    .send()
                    .await
                    .map_err(|e| {
                        map_update_err(e, format!("WebauthnCredential {} not found", id))
                    })?;
            }
        }
        Ok(())
    }

    async fn delete_webauthn_credential(&self, id: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        self.client
            .delete_item()
            .table_name(self.table_name("webauthn_credential"))
            .key("id", AttributeValue::S(id.to_string()))
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        Ok(())
    }

    // WebAuthn challenge state is stored in the generic `ephemeral_state` table: `kind`
    // ("reg"/"auth") passes through, and `user_id` + `state_json` are folded into the
    // JSON `payload`. These methods are a thin view over put/get/delete_ephemeral_state.
    async fn put_webauthn_state(
        &self,
        id: &str,
        kind: &str,
        user_id: Option<&str>,
        state_json: &str,
        expires_at: u64,
    ) -> db::Result<()> {
        let payload = serde_json::json!({
            "user_id": user_id,
            "state_json": state_json,
        })
        .to_string();
        self.put_ephemeral_state(id, kind, &payload, expires_at)
            .await
    }

    async fn get_webauthn_state(&self, id: &str) -> db::Result<Option<WebauthnState>> {
        let Some(state) = self.get_ephemeral_state(id).await? else {
            return Ok(None);
        };
        let payload: serde_json::Value = serde_json::from_str(&state.payload)
            .map_err(|e| Error::Hydration(format!("WebauthnState payload: {e}")))?;
        let state_json = payload
            .get("state_json")
            .and_then(|v| v.as_str())
            .ok_or_else(|| Error::Hydration("WebauthnState payload missing state_json".into()))?
            .to_string();
        let user_id = payload
            .get("user_id")
            .and_then(|v| v.as_str())
            .map(str::to_string);
        Ok(Some(WebauthnState {
            id: state.id,
            kind: state.kind,
            user_id,
            state_json,
            expires_at: state.expires_at,
        }))
    }

    async fn delete_webauthn_state(&self, id: &str) -> db::Result<()> {
        self.delete_ephemeral_state(id).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{AuthStore, PushDevice, PushDeviceStore, PushPlatform};
    use crate::oauth::{mint_grant, rotate_grant};
    use crate::tally_sign_in::{check_code, deliver_code};
    use futures_util::future::join_all;

    /// A stored grant of the `tally` client with a push device, and its tokens.
    async fn signed_in(db: &Handler, user_id: &str) -> (OAuthGrant, String, String) {
        let now = crate::clock::now_sec();
        let (grant, access, refresh) =
            mint_grant(user_id, "tally", "Tally", "tally://cb", "r", "s", now);
        db.create_oauth_grant(&grant).await.unwrap();
        db.put_push_device(&PushDevice {
            id: db::push_device_id(PushPlatform::Fcm, &grant.id),
            platform: PushPlatform::Fcm,
            token: grant.id.clone(),
            apns_environment: None,
            user_id: user_id.to_string(),
            grant_id: grant.id.clone(),
            app_version: None,
            created_at: now,
            updated_at: now,
            expires_at: grant.expires_at,
        })
        .await
        .unwrap();
        (grant, access, refresh)
    }

    async fn revoke(db: &Handler, token: &str, client_id: &str) -> u16 {
        let body = form_urlencoded::Serializer::new(String::new())
            .append_pair("token", token)
            .append_pair("client_id", client_id)
            .finish();
        crate::oauth_http::revoke(db, body.as_bytes()).await.status
    }

    #[tokio::test]
    async fn local_revoking_a_token_ends_its_grant_and_push_devices() {
        let Some(db) = super::super::audit::local_handler().await else {
            return;
        };
        let user = format!("test-revoke-{}", new_id());
        let (kept, _, _) = signed_in(&db, &user).await;
        let (by_refresh, _, refresh) = signed_in(&db, &user).await;
        let (by_access, access, _) = signed_in(&db, &user).await;
        let (by_rotated, _, rotated) = signed_in(&db, &user).await;
        let (shape, _, _) = rotate_grant(&by_rotated, crate::clock::now_sec());
        db.update_oauth_grant(&by_rotated.id, shape).await.unwrap();

        // Nothing is revoked by another client, a guessed access token or nonsense.
        assert_eq!(revoke(&db, &refresh, "tally-web").await, 400);
        assert_eq!(
            revoke(&db, &format!("slat_{}.guess", kept.id), "tally").await,
            200
        );
        assert_eq!(revoke(&db, "nonsense", "tally").await, 200);
        assert_eq!(crate::oauth_http::revoke(&db, b"").await.status, 400);
        assert_eq!(db.list_push_devices_by_user(&user).await.unwrap().len(), 4);

        for (grant, token) in [
            (&by_refresh, &refresh),
            (&by_access, &access),
            (&by_rotated, &rotated),
        ] {
            assert_eq!(revoke(&db, token, "tally").await, 200);
            assert!(db.get_oauth_grant(&grant.id).await.unwrap().is_none());
            // Again: already gone, which is still a success.
            assert_eq!(revoke(&db, token, "tally").await, 200);
        }

        // The user's other sign-in is untouched.
        assert!(db.get_oauth_grant(&kept.id).await.unwrap().is_some());
        let devices = db.list_push_devices_by_user(&user).await.unwrap();
        assert_eq!(devices.len(), 1);
        assert_eq!(devices[0].grant_id, kept.id);

        db.delete_oauth_grant(&kept.id).await.unwrap();
        db.delete_push_device(&devices[0].id).await.unwrap();
    }

    /// An email no other run of these tests has used.
    fn new_email() -> String {
        format!("code-{}@example.com", new_id()).to_lowercase()
    }

    async fn login_code_row(db: &Handler, email: &str) -> Option<HashMap<String, AttributeValue>> {
        db.client
            .get_item()
            .table_name(db.table_name("login_code"))
            .key("email", AttributeValue::S(email.to_string()))
            .consistent_read(true)
            .send()
            .await
            .unwrap()
            .item
    }

    /// Tidy up: use up whatever code the email has.
    async fn clear_login_code(db: &Handler, email: &str) {
        if let Some(row) = login_code_row(db, email).await {
            let hash = row["code_hash"].as_s().unwrap();
            assert!(db.take_login_code(email, hash).await.unwrap());
        }
    }

    /// The row the previous version could leave, by counting an attempt at a code just
    /// after it was used up.
    async fn put_attempts_only_row(db: &Handler, email: &str) {
        db.client
            .update_item()
            .table_name(db.table_name("login_code"))
            .key("email", AttributeValue::S(email.to_string()))
            .update_expression("ADD attempts :one")
            .expression_attribute_values(":one", AttributeValue::N("1".to_string()))
            .send()
            .await
            .unwrap();
    }

    fn attempts(row: &Option<HashMap<String, AttributeValue>>) -> &str {
        row.as_ref().unwrap()["attempts"].as_n().unwrap()
    }

    #[tokio::test]
    async fn local_attempts_at_a_code_stop_at_the_limit() {
        let Some(db) = super::super::audit::local_handler().await else {
            return;
        };
        let email = new_email();
        let now = crate::clock::now_sec();
        assert!(
            db.put_login_code(&email, "one", now + 600, now, 30)
                .await
                .unwrap()
        );

        // All at once: five are counted, each with its own number.
        let tried = join_all((0..40).map(|_| db.count_login_code_attempt(&email, now, 5))).await;
        let mut counted = Vec::new();
        for attempt in tried {
            match attempt.unwrap() {
                LoginCodeAttempt::Counted(code) => counted.push(code.attempts),
                other => assert_eq!(other, LoginCodeAttempt::TooManyAttempts),
            }
        }
        counted.sort();
        assert_eq!(counted, [1, 2, 3, 4, 5]);

        // The used-up code still holds back the next one, which starts afresh.
        assert!(
            !db.put_login_code(&email, "two", now + 629, now + 29, 30)
                .await
                .unwrap()
        );
        assert_eq!(attempts(&login_code_row(&db, &email).await), "5");
        assert!(
            db.put_login_code(&email, "two", now + 630, now + 30, 30)
                .await
                .unwrap()
        );
        assert_eq!(attempts(&login_code_row(&db, &email).await), "0");

        // A request that was checking the first code can't use up the second.
        assert!(!db.take_login_code(&email, "one").await.unwrap());
        assert!(db.take_login_code(&email, "two").await.unwrap());
        assert!(!db.take_login_code(&email, "two").await.unwrap());
    }

    #[tokio::test]
    async fn local_a_missing_or_expired_code_counts_no_attempt() {
        let Some(db) = super::super::audit::local_handler().await else {
            return;
        };
        let email = new_email();
        let now = crate::clock::now_sec();
        let count = || db.count_login_code_attempt(&email, now, 5);
        assert_eq!(count().await.unwrap(), LoginCodeAttempt::NoCode);
        assert!(login_code_row(&db, &email).await.is_none());

        // It expires at `expires_at`, not after it.
        db.put_login_code(&email, "one", now, now - 600, 30)
            .await
            .unwrap();
        assert!(matches!(
            count().await.unwrap(),
            LoginCodeAttempt::Expired(code) if code.attempts == 0
        ));
        assert_eq!(attempts(&login_code_row(&db, &email).await), "0");
        clear_login_code(&db, &email).await;

        // A row with no code in it is no code, and is replaced.
        put_attempts_only_row(&db, &email).await;
        assert_eq!(count().await.unwrap(), LoginCodeAttempt::NoCode);
        assert!(
            db.put_login_code(&email, "two", now + 600, now, 30)
                .await
                .unwrap()
        );
        clear_login_code(&db, &email).await;
    }

    #[tokio::test]
    async fn local_requests_sent_together_get_one_email_and_one_sign_in() {
        let Some(db) = super::super::audit::local_handler().await else {
            return;
        };
        let mail = crate::mockmail::Handler::new();
        let app = crate::app::new(
            db,
            crate::server_secret::ServerSecret::new("test-secret"),
            0,
            mail.clone(),
            crate::mockstorage::Handler::in_memory(),
            None,
        );
        let db = &app.db;
        let email = new_email();

        for sent in join_all((0..5).map(|_| deliver_code(&app, &email))).await {
            sent.unwrap();
        }
        let emails = mail.sent();
        assert_eq!(emails.len(), 1);
        let code = emails[0]
            .body
            .split("code is: ")
            .nth(1)
            .and_then(|rest| rest.get(..6))
            .unwrap();

        // The emailed code is the stored one, and works once.
        let used = join_all((0..5).map(|_| check_code(db, &email, code))).await;
        assert_eq!(used.into_iter().filter(|r| *r.as_ref().unwrap()).count(), 1);
        assert!(!check_code(db, &email, code).await.unwrap());
        assert!(login_code_row(db, &email).await.is_none());

        // Forty wrong guesses use up a new code, so the right one is refused, and asking
        // again straight away sends nothing.
        deliver_code(&app, &email).await.unwrap();
        let emails = mail.sent();
        assert_eq!(emails.len(), 2);
        let code = &emails[1].body.split("code is: ").nth(1).unwrap()[..6];
        let guesses = join_all((0..40).map(|_| check_code(db, &email, "wrong"))).await;
        assert!(guesses.into_iter().all(|r| !r.unwrap()));
        assert_eq!(attempts(&login_code_row(db, &email).await), "5");
        assert!(!check_code(db, &email, code).await.unwrap());
        deliver_code(&app, &email).await.unwrap();
        assert_eq!(mail.sent().len(), 2);
        clear_login_code(db, &email).await;
    }
}
