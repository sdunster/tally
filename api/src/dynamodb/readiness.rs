//! [`db::ReadinessStore`] on DynamoDB.

use super::assets::asset_ref_item;
use super::audit::{Audited, Planned, TxError, is_live, put_err, require, version};
use super::*;
use crate::db::instance_scope;
use aws_sdk_dynamodb::types::Put;

const CLASS: Audited = Audited {
    entity_type: "readiness_class",
    table: "readiness_class",
    label: &["name"],
    skip: &["scope", "instance_id"],
    redact: &[],
    action: None,
};

/// The steps are left out of the history: every version is kept whole instead.
const CHECK: Audited = Audited {
    entity_type: "readiness_check",
    table: "readiness_check",
    label: &["name"],
    skip: &["scope", "instance_id", "steps"],
    redact: &[],
    action: None,
};

type Row = HashMap<String, AttributeValue>;

fn s(v: &str) -> AttributeValue {
    AttributeValue::S(v.to_string())
}

fn n(v: impl std::fmt::Display) -> AttributeValue {
    AttributeValue::N(v.to_string())
}

fn row<const N: usize>(attrs: [(&str, AttributeValue); N]) -> Row {
    attrs.into_iter().map(|(k, v)| (k.to_string(), v)).collect()
}

/// A list of plain structs, as JSON in a string attribute.
fn json_value<T: serde::Serialize>(value: &T) -> db::Result<AttributeValue> {
    serde_json::to_string(value)
        .map(AttributeValue::S)
        .map_err(|e| Error::TypeConversion(e.to_string()))
}

impl Item {
    fn need_s(&self, field: &str) -> Result<String, HydrationError> {
        Ok(self
            .string_field(field)?
            .ok_or_else(|| anyhow!("Row missing {field}"))?)
    }

    fn need_u64(&self, field: &str) -> Result<u64, HydrationError> {
        Ok(self
            .i64_field(field)?
            .ok_or_else(|| anyhow!("Row missing {field}"))? as u64)
    }

    fn json_field<T: serde::de::DeserializeOwned>(&self, field: &str) -> Result<T, HydrationError> {
        Ok(serde_json::from_str(&self.need_s(field)?)
            .map_err(|e| anyhow!("Row has bad {field}: {e}"))?)
    }
}

impl TryInto<db::ReadinessClass> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::ReadinessClass, Self::Error> {
        Ok(db::ReadinessClass {
            id: self.id()?,
            instance_id: self.need_s("instance_id")?,
            name: self.need_s("name")?,
            description: self.string_field("description")?.unwrap_or_default(),
            version: version(&self),
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self.need_u64("created_at")?,
            updated_at: self.need_u64("updated_at")?,
        })
    }
}

impl TryInto<db::ReadinessCheck> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::ReadinessCheck, Self::Error> {
        Ok(db::ReadinessCheck {
            id: self.id()?,
            instance_id: self.need_s("instance_id")?,
            class_id: self.need_s("class_id")?,
            name: self.need_s("name")?,
            description: self.string_field("description")?.unwrap_or_default(),
            position: self.i64_field("position")?.unwrap_or(0),
            steps: self.json_field("steps")?,
            version: version(&self),
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self.need_u64("created_at")?,
            updated_at: self.need_u64("updated_at")?,
        })
    }
}

impl TryInto<db::ReadinessCheckVersion> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::ReadinessCheckVersion, Self::Error> {
        Ok(db::ReadinessCheckVersion {
            id: self.id()?,
            check_id: self.need_s("check_id")?,
            version: self.need_u64("check_version")?,
            name: self.need_s("name")?,
            steps: self.json_field("steps")?,
            created_at: self.need_u64("created_at")?,
        })
    }
}

impl TryInto<db::ReadinessSubmission> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::ReadinessSubmission, Self::Error> {
        Ok(db::ReadinessSubmission {
            id: self.id()?,
            instance_id: self.need_s("instance_id")?,
            class_id: self.need_s("class_id")?,
            class_name: self.need_s("class_name")?,
            check_id: self.need_s("check_id")?,
            check_name: self.need_s("check_name")?,
            check_version: self.need_u64("check_version")?,
            equipment_identifier: self.need_s("equipment_identifier")?,
            person_id: self.need_s("person_id")?,
            person_name: self.need_s("person_name")?,
            person_email: self.need_s("person_email")?,
            answers: self.json_field("answers")?,
            problems: self.json_field("problems")?,
            stays_online: self.bool_field("stays_online")?,
            created_at: self.need_u64("created_at")?,
        })
    }
}

impl TryInto<db::ReadinessMedia> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::ReadinessMedia, Self::Error> {
        Ok(db::ReadinessMedia {
            id: self.id()?,
            instance_id: self.need_s("instance_id")?,
            created_at: self.need_u64("created_at")?,
        })
    }
}

fn submission_item(sub: &db::ReadinessSubmission) -> db::Result<Row> {
    let mut item = row([
        ("id", s(&sub.id)),
        ("scope", s(&instance_scope(&sub.instance_id))),
        ("instance_id", s(&sub.instance_id)),
        ("class_id", s(&sub.class_id)),
        ("class_name", s(&sub.class_name)),
        ("check_id", s(&sub.check_id)),
        ("check_name", s(&sub.check_name)),
        ("check_version", n(sub.check_version)),
        ("equipment_identifier", s(&sub.equipment_identifier)),
        (
            "equipment_key",
            s(&equipment_key(&sub.equipment_identifier)),
        ),
        ("person_id", s(&sub.person_id)),
        ("person_name", s(&sub.person_name)),
        ("person_email", s(&sub.person_email)),
        ("answers", json_value(&sub.answers)?),
        ("problems", json_value(&sub.problems)?),
        ("problem_count", n(sub.problems.len())),
        ("created_at", n(sub.created_at)),
    ]);
    if let Some(online) = sub.stays_online {
        item.insert("stays_online".to_string(), AttributeValue::Bool(online));
    }
    Ok(item)
}

/// How call signs are compared: ignoring case and surrounding space.
fn equipment_key(identifier: &str) -> String {
    identifier.trim().to_lowercase()
}

impl Handler {
    /// The write of a check's version, for the transaction that saves the check.
    fn readiness_version_put(
        &self,
        check_id: &str,
        version: u64,
        fields: db::ReadinessCheckFields<'_>,
    ) -> db::Result<TransactWriteItem> {
        let item = row([
            ("id", s(&db::readiness_version_id(check_id, version))),
            ("check_id", s(check_id)),
            ("check_version", n(version)),
            ("name", s(fields.name)),
            ("steps", json_value(&fields.steps)?),
            ("created_at", n(crate::clock::now_sec())),
        ]);
        Put::builder()
            .table_name(self.table_name("readiness_check_version"))
            .set_item(Some(item))
            .condition_expression("attribute_not_exists(id)")
            .build()
            .map(|p| TransactWriteItem::builder().put(p).build())
            .map_err(|e| Error::Infrastructure(e.to_string()))
    }

    async fn list_by<T>(
        &self,
        op: &'static str,
        table: &str,
        index: &str,
        key: &str,
        value: &str,
    ) -> db::Result<Vec<T>>
    where
        Item: TryInto<T, Error = HydrationError>,
    {
        query_all(op, || {
            self.client
                .query()
                .table_name(self.table_name(table))
                .index_name(index)
                .key_condition_expression("#key = :key")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_names("#key", key)
                .expression_attribute_values(":key", s(value))
        })
        .await
    }
}

fn deletion() -> UpdateExpr {
    let now = crate::clock::now_sec();
    let mut update = UpdateExpr::default();
    update.set("updated_at", n(now));
    update.set("deleted", n(now));
    update
}

impl db::ReadinessStore for Handler {
    async fn get_readiness_classes<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::ReadinessClass>>> {
        self.get_records("readiness_class", ids).await
    }

    async fn list_readiness_classes(
        &self,
        instance_id: &str,
    ) -> db::Result<Vec<db::ReadinessClass>> {
        self.list_by(
            "list_readiness_classes",
            "readiness_class",
            "scope-index",
            "scope",
            &instance_scope(instance_id),
        )
        .await
    }

    async fn create_readiness_class(
        &self,
        instance_id: &str,
        name: &str,
        description: &str,
        by: Option<&str>,
    ) -> db::Result<db::ReadinessClass> {
        let id = new_id();
        let now = crate::clock::now_sec();
        let mut item = row([
            ("id", s(&id)),
            ("scope", s(&instance_scope(instance_id))),
            ("instance_id", s(instance_id)),
            ("name", s(name)),
            ("v", n(1)),
            ("created_at", n(now)),
            ("updated_at", n(now)),
        ]);
        if !description.is_empty() {
            item.insert("description".to_string(), s(description));
        }
        if let Some(by) = by {
            item.insert("created_by".to_string(), s(by));
        }
        let class = hydrate_item(item.clone())?;
        self.audited_put(&CLASS, "create_readiness_class", item, None, by, vec![])
            .await
            .map_err(|e| put_err(e, || format!("Readiness class {id}")))?;
        Ok(class)
    }

    async fn update_readiness_class(
        &self,
        id: &str,
        name: &str,
        description: &str,
        by: Option<&str>,
        expected_version: u64,
    ) -> db::Result<db::ReadinessClass> {
        let mut update = UpdateExpr::default();
        update.set("updated_at", n(crate::clock::now_sec()));
        update.set("name", s(name));
        update.set_or_remove(
            "description",
            (!description.is_empty()).then(|| s(description)),
        );
        update.set_or_remove("updated_by", by.map(s));
        let after = self
            .audited_edit(
                &CLASS,
                "update_readiness_class",
                id,
                || format!("Readiness class {id} not found, or changed"),
                Some(expected_version),
                by,
                update,
            )
            .await?;
        Ok(hydrate_item(after.0)?)
    }

    async fn delete_readiness_class(&self, id: &str, by: Option<&str>) -> db::Result<()> {
        self.audited_edit(
            &CLASS,
            "delete_readiness_class",
            id,
            || format!("Readiness class {id} not found"),
            None,
            by,
            deletion(),
        )
        .await
        .map(|_| ())
    }

    async fn get_readiness_checks<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::ReadinessCheck>>> {
        self.get_records("readiness_check", ids).await
    }

    async fn list_readiness_checks(&self, class_id: &str) -> db::Result<Vec<db::ReadinessCheck>> {
        self.list_by(
            "list_readiness_checks",
            "readiness_check",
            "class_id-index",
            "class_id",
            class_id,
        )
        .await
    }

    async fn create_readiness_check(
        &self,
        id: &str,
        class: &db::ReadinessClass,
        fields: db::ReadinessCheckFields<'_>,
        by: Option<&str>,
    ) -> db::Result<db::ReadinessCheck> {
        let now = crate::clock::now_sec();
        let mut item = row([
            ("id", s(id)),
            ("scope", s(&instance_scope(&class.instance_id))),
            ("instance_id", s(&class.instance_id)),
            ("class_id", s(&class.id)),
            ("name", s(fields.name)),
            ("position", n(fields.position)),
            ("steps", json_value(&fields.steps)?),
            ("v", n(1)),
            ("created_at", n(now)),
            ("updated_at", n(now)),
        ]);
        if !fields.description.is_empty() {
            item.insert("description".to_string(), s(fields.description));
        }
        if let Some(by) = by {
            item.insert("created_by".to_string(), s(by));
        }
        let check = hydrate_item(item.clone())?;
        let version = self.readiness_version_put(id, 1, fields)?;
        self.audited_put(
            &CHECK,
            "create_readiness_check",
            item,
            None,
            by,
            vec![version],
        )
        .await
        .map_err(|e| put_err(e, || format!("Readiness check {id}")))?;
        Ok(check)
    }

    async fn update_readiness_check(
        &self,
        id: &str,
        fields: db::ReadinessCheckFields<'_>,
        by: Option<&str>,
        expected_version: u64,
    ) -> db::Result<db::ReadinessCheck> {
        let missing = || format!("Readiness check {id} not found, or changed");
        let mut update = UpdateExpr::default();
        update.set("updated_at", n(crate::clock::now_sec()));
        update.set("name", s(fields.name));
        update.set_or_remove(
            "description",
            (!fields.description.is_empty()).then(|| s(fields.description)),
        );
        update.set("position", n(fields.position));
        update.set("steps", json_value(&fields.steps)?);
        update.set_or_remove("updated_by", by.map(s));
        let (after, _) = self
            .audited_update(&CHECK, "update_readiness_check", id, missing, |before| {
                require(
                    is_live(before) && version(before) == expected_version,
                    &missing,
                )?;
                let next = self.readiness_version_put(id, expected_version + 1, fields)?;
                Ok(Planned {
                    by: by.map(str::to_string),
                    extra: vec![next],
                    ..Planned::new(update.clone())
                })
            })
            .await?;
        Ok(hydrate_item(after.0)?)
    }

    async fn delete_readiness_check(&self, id: &str, by: Option<&str>) -> db::Result<()> {
        self.audited_edit(
            &CHECK,
            "delete_readiness_check",
            id,
            || format!("Readiness check {id} not found"),
            None,
            by,
            deletion(),
        )
        .await
        .map(|_| ())
    }

    async fn get_readiness_check_version(
        &self,
        check_id: &str,
        version: u64,
    ) -> db::Result<Option<db::ReadinessCheckVersion>> {
        let id = db::readiness_version_id(check_id, version);
        Ok(self
            .get_records("readiness_check_version", &[id])
            .await?
            .pop()
            .flatten())
    }

    async fn create_readiness_submission(
        &self,
        submission: &db::ReadinessSubmission,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let build_err =
            |e: aws_sdk_dynamodb::error::BuildError| Error::Infrastructure(e.to_string());
        let scope = instance_scope(&submission.instance_id);
        let put = Put::builder()
            .table_name(self.table_name("readiness_submission"))
            .set_item(Some(submission_item(submission)?))
            .condition_expression("attribute_not_exists(id)")
            .build()
            .map_err(build_err)?;
        let mut items = vec![TransactWriteItem::builder().put(put).build()];
        for asset_id in submission.problems.iter().flat_map(|p| &p.media) {
            let check = aws_sdk_dynamodb::types::ConditionCheck::builder()
                .table_name(self.table_name("asset"))
                .key("id", s(asset_id))
                .condition_expression("#status = :ready AND location_id = :scope")
                .expression_attribute_names("#status", "status")
                .expression_attribute_values(":ready", s(db::AssetStatus::Ready.as_str()))
                .expression_attribute_values(":scope", s(&scope))
                .build()
                .map_err(build_err)?;
            let put_ref = Put::builder()
                .table_name(self.table_name("asset_ref"))
                .set_item(Some(asset_ref_item(&db::AssetRef {
                    asset_id: asset_id.clone(),
                    owner: db::asset_owner("readiness_submission", &submission.id),
                    location_id: scope.clone(),
                    created_at: submission.created_at,
                })))
                .build()
                .map_err(build_err)?;
            items.push(TransactWriteItem::builder().condition_check(check).build());
            items.push(TransactWriteItem::builder().put(put_ref).build());
        }
        self.transact("create_readiness_submission", items)
            .await
            .map_err(|e| match e {
                TxError::ConditionFailed(at) if at.contains(&0) => {
                    db::Error::Conflict(format!("Submission {} already exists", submission.id))
                }
                TxError::ConditionFailed(_) => {
                    db::Error::NotFound("A photo or video isn't ready".to_string())
                }
                TxError::Other(e) => e,
            })
    }

    async fn get_readiness_submissions<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::ReadinessSubmission>>> {
        self.get_records("readiness_submission", ids).await
    }

    async fn list_readiness_submissions(
        &self,
        instance_id: &str,
        filter: db::ReadinessSubmissionFilter<'_>,
        after: Option<(u64, &str)>,
        limit: usize,
    ) -> db::Result<(Vec<db::ReadinessSubmission>, bool)> {
        let scope = instance_scope(instance_id);
        let mut conditions = Vec::new();
        let mut values = row([(":scope", s(&scope))]);
        if let Some(class_id) = filter.class_id {
            conditions.push("class_id = :class_id");
            values.insert(":class_id".to_string(), s(class_id));
        }
        if let Some(identifier) = filter.equipment_identifier {
            conditions.push("equipment_key = :equipment_key");
            values.insert(":equipment_key".to_string(), s(&equipment_key(identifier)));
        }
        if filter.with_problems {
            conditions.push("problem_count > :zero");
            values.insert(":zero".to_string(), n(0));
        }
        let mut start = after.map(|(created_at, id)| {
            row([
                ("id", s(id)),
                ("scope", s(&scope)),
                ("created_at", n(created_at)),
            ])
        });
        let mut found: Vec<db::ReadinessSubmission> = Vec::new();
        // One more than asked for says whether there are more.
        while found.len() <= limit {
            let resp = self
                .client
                .query()
                .table_name(self.table_name("readiness_submission"))
                .index_name("scope-created_at-index")
                .key_condition_expression("#scope = :scope")
                .expression_attribute_names("#scope", "scope")
                .set_expression_attribute_values(Some(values.clone()))
                .set_filter_expression((!conditions.is_empty()).then(|| conditions.join(" AND ")))
                .scan_index_forward(false)
                .limit(i32::try_from((limit + 1 - found.len()).max(25)).unwrap_or(i32::MAX))
                .set_exclusive_start_key(start.take())
                .return_consumed_capacity(ReturnConsumedCapacity::Total)
                .send()
                .await
                .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
            record_capacity(
                "list_readiness_submissions",
                resp.consumed_capacity(),
                CapKind::Read,
            );
            found.extend(hydrate_items::<db::ReadinessSubmission>(resp.items)?);
            start = resp.last_evaluated_key;
            if start.is_none() {
                break;
            }
        }
        let more = found.len() > limit;
        found.truncate(limit);
        Ok((found, more))
    }

    async fn put_readiness_media(&self, instance_id: &str, asset_id: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let item = row([
            ("id", s(asset_id)),
            ("scope", s(&instance_scope(instance_id))),
            ("instance_id", s(instance_id)),
            ("created_at", n(crate::clock::now_sec())),
        ]);
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("readiness_media"))
            .set_item(Some(item))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "put_readiness_media",
            resp.consumed_capacity(),
            CapKind::Write,
        );
        Ok(())
    }

    async fn list_readiness_media(
        &self,
        instance_id: &str,
        limit: usize,
    ) -> db::Result<Vec<db::ReadinessMedia>> {
        let resp = self
            .client
            .query()
            .table_name(self.table_name("readiness_media"))
            .index_name("scope-created_at-index")
            .key_condition_expression("#scope = :scope")
            .expression_attribute_names("#scope", "scope")
            .expression_attribute_values(":scope", s(&instance_scope(instance_id)))
            .scan_index_forward(false)
            .limit(i32::try_from(limit).unwrap_or(i32::MAX))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "list_readiness_media",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        Ok(hydrate_items(resp.items)?)
    }
}
