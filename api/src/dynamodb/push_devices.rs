//! [`db::PushDeviceStore`] on DynamoDB.

use super::*;

impl TryInto<db::PushDevice> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::PushDevice, Self::Error> {
        let required = |field: &str| -> Result<String, HydrationError> {
            Ok(self
                .string_field(field)?
                .ok_or_else(|| anyhow!("PushDevice missing {field}"))?)
        };
        let number = |field: &str| -> Result<u64, HydrationError> {
            Ok(self
                .i64_field(field)?
                .ok_or_else(|| anyhow!("PushDevice missing {field}"))? as u64)
        };
        let platform = required("platform")?;
        let platform = db::PushPlatform::parse(&platform)
            .ok_or_else(|| anyhow!("PushDevice has unknown platform {platform:?}"))?;
        let apns_environment = match self.string_field("apns_environment")? {
            Some(e) => Some(
                db::ApnsEnvironment::parse(&e)
                    .ok_or_else(|| anyhow!("PushDevice has unknown apns_environment {e:?}"))?,
            ),
            None => None,
        };
        Ok(db::PushDevice {
            id: required("id")?,
            platform,
            token: required("token")?,
            apns_environment,
            user_id: required("user_id")?,
            grant_id: required("grant_id")?,
            app_version: self.string_field("app_version")?,
            created_at: number("created_at")?,
            updated_at: number("updated_at")?,
            expires_at: number("expires_at")?,
        })
    }
}

fn push_device_item(d: &db::PushDevice) -> HashMap<String, AttributeValue> {
    let s = |v: &str| AttributeValue::S(v.to_string());
    let num = |v: u64| AttributeValue::N(v.to_string());
    let mut item = HashMap::from([
        ("id".to_string(), s(&d.id)),
        ("platform".to_string(), s(d.platform.as_str())),
        ("token".to_string(), s(&d.token)),
        ("user_id".to_string(), s(&d.user_id)),
        ("grant_id".to_string(), s(&d.grant_id)),
        ("created_at".to_string(), num(d.created_at)),
        ("updated_at".to_string(), num(d.updated_at)),
        ("expires_at".to_string(), num(d.expires_at)),
    ]);
    if let Some(env) = d.apns_environment {
        item.insert("apns_environment".to_string(), s(env.as_str()));
    }
    if let Some(v) = &d.app_version {
        item.insert("app_version".to_string(), s(v));
    }
    item
}

impl db::PushDeviceStore for Handler {
    async fn put_push_device(&self, device: &db::PushDevice) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("push_device"))
            .set_item(Some(push_device_item(device)))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("put_push_device", resp.consumed_capacity(), CapKind::Write);
        Ok(())
    }

    async fn get_push_device(&self, id: &str) -> db::Result<Option<db::PushDevice>> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("push_device"))
            .key("id", AttributeValue::S(id.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("get_push_device", resp.consumed_capacity(), CapKind::Read);
        match resp.item {
            Some(item) => Ok(Some(hydrate_item(item)?)),
            None => Ok(None),
        }
    }

    async fn list_push_devices_by_user(&self, user_id: &str) -> db::Result<Vec<db::PushDevice>> {
        query_all("list_push_devices_by_user", || {
            self.client
                .query()
                .table_name(self.table_name("push_device"))
                .index_name("user_id-index")
                .key_condition_expression("user_id = :user_id")
                .expression_attribute_values(":user_id", AttributeValue::S(user_id.to_string()))
        })
        .await
    }

    async fn delete_push_device(&self, id: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .delete_item()
            .table_name(self.table_name("push_device"))
            .key("id", AttributeValue::S(id.to_string()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "delete_push_device",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn item_round_trips() {
        let device = db::PushDevice {
            id: db::push_device_id(db::PushPlatform::Apns, "ab12"),
            platform: db::PushPlatform::Apns,
            token: "ab12".to_string(),
            apns_environment: Some(db::ApnsEnvironment::Sandbox),
            user_id: "u1".to_string(),
            grant_id: "g1".to_string(),
            app_version: Some("0.4.0".to_string()),
            created_at: 1,
            updated_at: 2,
            expires_at: 3,
        };
        let back: db::PushDevice = Item(push_device_item(&device)).try_into().unwrap();
        assert_eq!(back, device);

        let bare = db::PushDevice {
            apns_environment: None,
            app_version: None,
            platform: db::PushPlatform::Fcm,
            ..device
        };
        let item = push_device_item(&bare);
        assert!(!item.contains_key("apns_environment"));
        assert!(!item.contains_key("app_version"));
        let back: db::PushDevice = Item(item).try_into().unwrap();
        assert_eq!(back, bare);
    }
}
