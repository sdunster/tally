//! [`db::DocumentStore`] on DynamoDB.

use aws_sdk_dynamodb::types::{ConditionCheck, Delete, Put, Update};

use super::assets::asset_ref_item;
use super::audit::{Audited, Planned, TxError, is_live, put_err, rename_or_delete, require};
use super::*;

const DOCUMENT: Audited = Audited {
    entity_type: "document",
    table: "document",
    label: &["title"],
    skip: &["scope", "instance_id", "purge_at"],
    redact: &[],
    action: None,
};

const DOCUMENT_FOLDER: Audited = Audited {
    entity_type: "document_folder",
    table: "document_folder",
    label: &["name"],
    skip: &["scope", "instance_id"],
    redact: &[],
    action: None,
};

impl TryInto<db::Document> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Document, Self::Error> {
        let kind = self
            .string_field("kind")?
            .and_then(|k| db::DocumentKind::parse(&k))
            .ok_or_else(|| anyhow!("Document missing or unknown kind"))?;
        let file = match self.string_field("asset_id")? {
            Some(asset_id) => Some(db::DocumentFile {
                asset_id,
                file_name: self.string_field("file_name")?.unwrap_or_default(),
                byte_size: self.i64_field("byte_size")?.unwrap_or(0).max(0) as u64,
            }),
            None => None,
        };
        Ok(db::Document {
            id: self.id()?,
            scope: self
                .string_field("scope")?
                .ok_or_else(|| anyhow!("Document missing scope"))?,
            instance_id: self
                .string_field("instance_id")?
                .ok_or_else(|| anyhow!("Document missing instance_id"))?,
            location_id: self.string_field("location_id")?,
            folder_id: self.string_field("folder_id")?,
            kind,
            title: self.string_field("title")?.unwrap_or_default(),
            content: self.string_field("content")?.unwrap_or_default(),
            file,
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            purge_at: self.i64_field("purge_at")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Document missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Document missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::DocumentFolder> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::DocumentFolder, Self::Error> {
        Ok(db::DocumentFolder {
            id: self.id()?,
            scope: self
                .string_field("scope")?
                .ok_or_else(|| anyhow!("DocumentFolder missing scope"))?,
            instance_id: self
                .string_field("instance_id")?
                .ok_or_else(|| anyhow!("DocumentFolder missing instance_id"))?,
            location_id: self.string_field("location_id")?,
            name: self.string_field("name")?.unwrap_or_default(),
            created_by: self.string_field("created_by")?,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("DocumentFolder missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("DocumentFolder missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::DocumentRef> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::DocumentRef, Self::Error> {
        let s = |field: &str| -> Result<String, HydrationError> {
            Ok(self
                .string_field(field)?
                .ok_or_else(|| anyhow!("DocumentRef missing {field}"))?)
        };
        Ok(db::DocumentRef {
            document_id: s("document_id")?,
            owner: s("owner")?,
            location_id: s("location_id")?,
            created_at: self.i64_field("created_at")?.unwrap_or(0) as u64,
        })
    }
}

fn s(v: impl Into<String>) -> AttributeValue {
    AttributeValue::S(v.into())
}

fn n(v: u64) -> AttributeValue {
    AttributeValue::N(v.to_string())
}

fn build_err(e: aws_sdk_dynamodb::error::BuildError) -> db::Error {
    Error::Infrastructure(e.to_string())
}

/// The quota error members see.
fn over_quota() -> db::Error {
    db::Error::QuotaExceeded("There isn't enough space left for this file".to_string())
}

/// The fields every scoped row has: `scope`, `instance_id`, and `location_id` when the
/// scope is a location.
fn scoped(
    item: &mut HashMap<String, AttributeValue>,
    scope: db::DocumentScope<'_>,
    instance_id: &str,
) {
    item.insert("scope".to_string(), s(scope.key()));
    item.insert("instance_id".to_string(), s(instance_id));
    if let Some(location_id) = scope.location_id() {
        item.insert("location_id".to_string(), s(location_id));
    }
}

impl Handler {
    /// Adds `delta` bytes to the scope's usage. A positive delta is conditional on the
    /// total staying within `quota`; a negative one always applies.
    fn usage_change(&self, scope: &str, delta: i64, quota: u64) -> db::Result<TransactWriteItem> {
        let mut update = Update::builder()
            .table_name(self.table_name("document_usage"))
            .key("scope", s(scope))
            .update_expression("SET #bytes = if_not_exists(#bytes, :zero) + :delta")
            .expression_attribute_names("#bytes", "bytes")
            .expression_attribute_values(":zero", n(0))
            .expression_attribute_values(":delta", AttributeValue::N(delta.to_string()));
        if delta > 0 {
            let limit = quota.checked_sub(delta as u64).ok_or_else(over_quota)?;
            update = update
                .condition_expression("attribute_not_exists(#bytes) OR #bytes <= :limit")
                .expression_attribute_values(":limit", n(limit));
        }
        Ok(TransactWriteItem::builder()
            .update(update.build().map_err(build_err)?)
            .build())
    }

    /// The asset must be a ready file at the location, and the document's reference to
    /// it goes in alongside.
    fn file_ref_items(
        &self,
        asset_id: &str,
        document_id: &str,
        location_id: &str,
    ) -> db::Result<[TransactWriteItem; 2]> {
        let check: ConditionCheck =
            self.asset_ready_check(asset_id, location_id, db::AssetKind::File)?;
        let put = Put::builder()
            .table_name(self.table_name("asset_ref"))
            .set_item(Some(asset_ref_item(&db::AssetRef {
                asset_id: asset_id.to_string(),
                owner: db::document_asset_owner(document_id),
                location_id: location_id.to_string(),
                created_at: crate::clock::now_sec(),
            })))
            .build()
            .map_err(build_err)?;
        Ok([
            TransactWriteItem::builder().condition_check(check).build(),
            TransactWriteItem::builder().put(put).build(),
        ])
    }

    fn drop_file_ref_item(
        &self,
        asset_id: &str,
        document_id: &str,
    ) -> db::Result<TransactWriteItem> {
        let delete = Delete::builder()
            .table_name(self.table_name("asset_ref"))
            .key("asset_id", s(asset_id))
            .key("owner", s(db::document_asset_owner(document_id)))
            .build()
            .map_err(build_err)?;
        Ok(TransactWriteItem::builder().delete(delete).build())
    }

    async fn query_scope<T>(
        &self,
        op: &'static str,
        table: &'static str,
        scope: &str,
        deleted: bool,
    ) -> db::Result<Vec<T>>
    where
        Item: TryInto<T, Error = HydrationError>,
    {
        let filter = if deleted {
            "attribute_exists(deleted)"
        } else {
            "attribute_not_exists(deleted)"
        };
        query_all(op, || {
            self.client
                .query()
                .table_name(self.table_name(table))
                .index_name("scope-index")
                .key_condition_expression("#scope = :scope")
                .filter_expression(filter)
                .expression_attribute_names("#scope", "scope")
                .expression_attribute_values(":scope", s(scope))
        })
        .await
    }
}

/// Which item of a document transaction failed its condition, as the error to return.
/// `at` positions: 0 the document, then the extras in the order the write built them.
fn condition_error(at: &[usize], usage_at: Option<usize>, missing: String) -> db::Error {
    if usage_at.is_some_and(|u| at.contains(&u)) {
        over_quota()
    } else {
        db::Error::NotFound(missing)
    }
}

/// The positions in `audited_update`'s "(condition failed on item [1, 3])".
fn failed_items(message: &str) -> Vec<usize> {
    message
        .rsplit_once("item [")
        .and_then(|(_, rest)| rest.split_once(']'))
        .map(|(list, _)| {
            list.split(',')
                .filter_map(|p| p.trim().parse().ok())
                .collect()
        })
        .unwrap_or_default()
}

impl db::DocumentStore for Handler {
    async fn get_documents<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::Document>>> {
        self.get_records("document", ids).await
    }

    async fn list_documents(
        &self,
        scope: db::DocumentScope<'_>,
        deleted: bool,
    ) -> db::Result<Vec<db::Document>> {
        self.query_scope("list_documents", "document", &scope.key(), deleted)
            .await
    }

    async fn create_document(
        &self,
        document: db::NewDocument<'_>,
        quota: u64,
    ) -> db::Result<db::Document> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let id = new_id();
        let now = crate::clock::now_sec();
        let kind = if document.file.is_some() {
            db::DocumentKind::Pdf
        } else {
            db::DocumentKind::Note
        };
        let mut item = HashMap::from([
            ("id".to_string(), s(&id)),
            ("kind".to_string(), s(kind.as_str())),
            ("title".to_string(), s(document.title)),
            ("v".to_string(), n(1)),
            ("created_at".to_string(), n(now)),
            ("updated_at".to_string(), n(now)),
        ]);
        scoped(&mut item, document.scope, document.instance_id);
        if let Some(folder_id) = document.folder_id {
            item.insert("folder_id".to_string(), s(folder_id));
        }
        if !document.content.is_empty() {
            item.insert("content".to_string(), s(document.content));
        }
        if let Some(by) = document.created_by {
            item.insert("created_by".to_string(), s(by));
        }

        let mut extra = Vec::new();
        let mut usage_at = None;
        if let Some(file) = document.file {
            let location_id = document
                .scope
                .location_id()
                .ok_or_else(|| Error::Integrity("A PDF must be on a unit's list".into()))?;
            item.insert("asset_id".to_string(), s(file.asset_id));
            item.insert("file_name".to_string(), s(file.file_name));
            item.insert("byte_size".to_string(), n(file.byte_size));
            extra.extend(self.file_ref_items(file.asset_id, &id, location_id)?);
            usage_at = Some(1 + extra.len());
            extra.push(self.usage_change(&document.scope.key(), file.byte_size as i64, quota)?);
        }
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &DOCUMENT,
            "create_document",
            item,
            None,
            document.created_by,
            extra,
        )
        .await
        .map_err(|e| match e {
            TxError::ConditionFailed(at) if at.contains(&0) => {
                put_err(TxError::ConditionFailed(at), || format!("Document {id}"))
            }
            TxError::ConditionFailed(at) => condition_error(
                &at,
                usage_at,
                "The file isn't ready, or belongs to another unit".to_string(),
            ),
            TxError::Other(e) => e,
        })?;
        Ok(row)
    }

    async fn update_document(
        &self,
        id: &str,
        change: db::DocumentUpdateShape<'_>,
    ) -> db::Result<db::Document> {
        let missing = || format!("Document {id} not found, or changed");
        let now = crate::clock::now_sec();
        // The position of the usage update among the transaction's items, once planned:
        // 0 is the document, then the extras.
        let usage_at = std::sync::Mutex::new(None);
        let result = self
            .audited_update(&DOCUMENT, "update_document", id, missing, |before| {
                let doc: db::Document = hydrate_item(before.0.clone())?;
                let mut update = UpdateExpr::default();
                update.set("updated_at", n(now));
                let mut extra = Vec::new();
                let by = match &change {
                    db::DocumentUpdateShape::Fields {
                        folder_id,
                        title,
                        content,
                        by,
                        expected_version,
                    } => {
                        require(
                            is_live(before) && doc.version == *expected_version,
                            &missing,
                        )?;
                        update.set("title", s(*title));
                        update.set_or_remove("folder_id", folder_id.map(s));
                        update.set_or_remove("content", (!content.is_empty()).then(|| s(*content)));
                        *by
                    }
                    db::DocumentUpdateShape::ReplaceFile {
                        file,
                        quota,
                        by,
                        expected_version,
                    } => {
                        require(
                            is_live(before)
                                && doc.version == *expected_version
                                && doc.kind == db::DocumentKind::Pdf,
                            &missing,
                        )?;
                        let location_id = doc.location_id.as_deref().ok_or_else(|| {
                            Error::Integrity(format!("Document {id} has a file but no unit"))
                        })?;
                        update.set("asset_id", s(file.asset_id));
                        update.set("file_name", s(file.file_name));
                        update.set("byte_size", n(file.byte_size));
                        extra.extend(self.file_ref_items(file.asset_id, id, location_id)?);
                        if let Some(old) = doc.file.as_ref().filter(|f| f.asset_id != file.asset_id)
                        {
                            extra.push(self.drop_file_ref_item(&old.asset_id, id)?);
                        }
                        let delta = file.byte_size as i64 - doc.bytes() as i64;
                        if delta != 0 {
                            *usage_at.lock().unwrap() = Some(1 + extra.len());
                            extra.push(self.usage_change(&doc.scope, delta, *quota)?);
                        }
                        *by
                    }
                    db::DocumentUpdateShape::Delete { purge_at, by } => {
                        require(is_live(before), &missing)?;
                        update.set("deleted", n(now));
                        update.set("purge_at", n(*purge_at));
                        if doc.bytes() > 0 {
                            extra.push(self.usage_change(&doc.scope, -(doc.bytes() as i64), 0)?);
                        }
                        *by
                    }
                    db::DocumentUpdateShape::Restore { quota, by } => {
                        require(!is_live(before), &missing)?;
                        update.remove("deleted");
                        update.remove("purge_at");
                        if doc.bytes() > 0 {
                            *usage_at.lock().unwrap() = Some(1 + extra.len());
                            extra.push(self.usage_change(
                                &doc.scope,
                                doc.bytes() as i64,
                                *quota,
                            )?);
                        }
                        *by
                    }
                };
                update.set_or_remove("updated_by", by.map(s));
                Ok(Planned {
                    by: by.map(str::to_string),
                    extra,
                    ..Planned::new(update)
                })
            })
            .await;
        match result {
            Ok((after, _)) => Ok(hydrate_item(after.0)?),
            // `audited_update` reports an extra item's failed condition as NotFound
            // naming its position; the usage update's is the quota.
            Err(db::Error::NotFound(message)) => {
                let quota_failed = usage_at
                    .lock()
                    .unwrap()
                    .is_some_and(|u| failed_items(&message).contains(&u));
                Err(if quota_failed {
                    over_quota()
                } else {
                    db::Error::NotFound(message)
                })
            }
            Err(e) => Err(e),
        }
    }

    async fn get_document_usage(&self, scope: db::DocumentScope<'_>) -> db::Result<u64> {
        let resp = self
            .client
            .get_item()
            .table_name(self.table_name("document_usage"))
            .key("scope", s(scope.key()))
            .consistent_read(true)
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "get_document_usage",
            resp.consumed_capacity(),
            CapKind::Read,
        );
        Ok(resp
            .item
            .and_then(|i| i.get("bytes").and_then(|v| v.as_n().ok()).cloned())
            .and_then(|b| b.parse::<i64>().ok())
            .unwrap_or(0)
            .max(0) as u64)
    }

    async fn get_document_folders<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::DocumentFolder>>> {
        self.get_records("document_folder", ids).await
    }

    async fn list_document_folders(
        &self,
        scope: db::DocumentScope<'_>,
    ) -> db::Result<Vec<db::DocumentFolder>> {
        self.query_scope(
            "list_document_folders",
            "document_folder",
            &scope.key(),
            false,
        )
        .await
    }

    async fn create_document_folder(
        &self,
        scope: db::DocumentScope<'_>,
        instance_id: &str,
        name: &str,
        created_by: Option<&str>,
    ) -> db::Result<db::DocumentFolder> {
        let id = new_id();
        let now = crate::clock::now_sec();
        let mut item = HashMap::from([
            ("id".to_string(), s(&id)),
            ("name".to_string(), s(name)),
            ("created_at".to_string(), n(now)),
            ("updated_at".to_string(), n(now)),
        ]);
        scoped(&mut item, scope, instance_id);
        if let Some(by) = created_by {
            item.insert("created_by".to_string(), s(by));
        }
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &DOCUMENT_FOLDER,
            "create_document_folder",
            item,
            None,
            created_by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("Document folder {id}")))?;
        Ok(row)
    }

    async fn update_document_folder(
        &self,
        id: &str,
        name: Option<&str>,
    ) -> db::Result<db::DocumentFolder> {
        let after = self
            .audited_edit(
                &DOCUMENT_FOLDER,
                "update_document_folder",
                id,
                || format!("Document folder {id} not found"),
                None,
                None,
                rename_or_delete(name),
            )
            .await?;
        Ok(hydrate_item(after.0)?)
    }

    async fn list_document_refs(&self, document_id: &str) -> db::Result<Vec<db::DocumentRef>> {
        query_all("list_document_refs", || {
            self.client
                .query()
                .table_name(self.table_name("document_ref"))
                .consistent_read(true)
                .key_condition_expression("document_id = :document_id")
                .expression_attribute_values(":document_id", s(document_id))
        })
        .await
    }

    async fn put_document_ref(
        &self,
        document_id: &str,
        owner: &str,
        location_id: &str,
    ) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .put_item()
            .table_name(self.table_name("document_ref"))
            .item("document_id", s(document_id))
            .item("owner", s(owner))
            .item("location_id", s(location_id))
            .item("created_at", n(crate::clock::now_sec()))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity("put_document_ref", resp.consumed_capacity(), CapKind::Write);
        Ok(())
    }

    async fn delete_document_ref(&self, document_id: &str, owner: &str) -> db::Result<()> {
        if self.read_only {
            return Err(db::Error::MutationDisabled);
        }
        let resp = self
            .client
            .delete_item()
            .table_name(self.table_name("document_ref"))
            .key("document_id", s(document_id))
            .key("owner", s(owner))
            .return_consumed_capacity(ReturnConsumedCapacity::Total)
            .send()
            .await
            .map_err(|e| Error::Infrastructure(sdk_err_msg(e)))?;
        record_capacity(
            "delete_document_ref",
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
    fn reads_failed_positions() {
        assert_eq!(
            failed_items("Document x (condition failed on item [1, 3])"),
            vec![1, 3]
        );
        assert_eq!(failed_items("Document x not found"), Vec::<usize>::new());
    }

    async fn ready_file(db: &Handler, location_id: &str, bytes: u64) -> String {
        use db::AssetStore;
        let asset = db
            .create_asset(db::NewAsset {
                location_id,
                kind: db::AssetKind::File,
                content_type: "application/pdf",
                byte_size: bytes,
                original_filename: Some("a.pdf"),
                width: None,
                height: None,
                taken_at: None,
                camera_make: None,
                camera_model: None,
                created_by: "p1",
            })
            .await
            .unwrap();
        db.complete_asset(&asset.id, "application/pdf")
            .await
            .unwrap();
        asset.id
    }

    #[tokio::test]
    async fn local_pdfs_count_against_the_quota_until_deleted() {
        use db::DocumentStore;
        let Some(db) = super::super::audit::local_handler().await else {
            return;
        };
        let location = format!("test-docs-{}", new_id());
        let scope = db::DocumentScope::Location(&location);
        let new = |asset_id: &'static str, bytes| db::NewDocument {
            scope,
            instance_id: "I",
            folder_id: None,
            title: "Plan",
            content: "",
            file: Some(db::NewDocumentFile {
                asset_id,
                file_name: "plan.pdf",
                byte_size: bytes,
            }),
            created_by: Some("p1"),
        };
        let a: &'static str = Box::leak(ready_file(&db, &location, 600).await.into_boxed_str());
        let b: &'static str = Box::leak(ready_file(&db, &location, 600).await.into_boxed_str());

        let first = db.create_document(new(a, 600), 1000).await.unwrap();
        assert_eq!(first.kind, db::DocumentKind::Pdf);
        assert_eq!(db.get_document_usage(scope).await.unwrap(), 600);
        assert!(matches!(
            db.create_document(new(b, 600), 1000).await,
            Err(db::Error::QuotaExceeded(_))
        ));

        // Another unit's file can't be used.
        let other = format!("{location}-other");
        assert!(matches!(
            db.create_document(
                db::NewDocument {
                    scope: db::DocumentScope::Location(&other),
                    ..new(b, 10)
                },
                1000
            )
            .await,
            Err(db::Error::NotFound(_))
        ));

        let deleted = db
            .update_document(
                &first.id,
                db::DocumentUpdateShape::Delete {
                    purge_at: 99,
                    by: Some("p1"),
                },
            )
            .await
            .unwrap();
        assert_eq!(deleted.purge_at, Some(99));
        assert_eq!(db.get_document_usage(scope).await.unwrap(), 0);
        let second = db.create_document(new(b, 600), 1000).await.unwrap();
        assert!(matches!(
            db.update_document(
                &first.id,
                db::DocumentUpdateShape::Restore {
                    quota: 1000,
                    by: None
                }
            )
            .await,
            Err(db::Error::QuotaExceeded(_))
        ));
        db.update_document(
            &second.id,
            db::DocumentUpdateShape::Delete {
                purge_at: 99,
                by: None,
            },
        )
        .await
        .unwrap();
        let restored = db
            .update_document(
                &first.id,
                db::DocumentUpdateShape::Restore {
                    quota: 1000,
                    by: None,
                },
            )
            .await
            .unwrap();
        assert!(restored.deleted.is_none() && restored.purge_at.is_none());
        assert_eq!(db.get_document_usage(scope).await.unwrap(), 600);
    }
}
