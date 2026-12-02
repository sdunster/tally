//! [`db::NoteStore`] on DynamoDB.

use super::audit::{Audited, named_item, put_err, rename_or_delete};
use super::*;

const NOTE: Audited = Audited {
    entity_type: "note",
    table: "note",
    label: &["title"],
    skip: &[],
    redact: &[],
    action: None,
};

const NOTE_FOLDER: Audited = Audited {
    entity_type: "note_folder",
    table: "note_folder",
    label: &["name"],
    skip: &[],
    redact: &[],
    action: None,
};

impl TryInto<db::Note> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::Note, Self::Error> {
        Ok(db::Note {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("Note missing location_id"))?,
            folder_id: self.string_field("folder_id")?,
            title: self.string_field("title")?.unwrap_or_default(),
            content: self.string_field("content")?.unwrap_or_default(),
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("Note missing created_at"))? as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("Note missing updated_at"))? as u64,
        })
    }
}

impl TryInto<db::NoteFolder> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::NoteFolder, Self::Error> {
        Ok(db::NoteFolder {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("NoteFolder missing location_id"))?,
            name: self.string_field("name")?.unwrap_or_default(),
            created_by: self.string_field("created_by")?,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("NoteFolder missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("NoteFolder missing updated_at"))?
                as u64,
        })
    }
}

impl db::NoteStore for Handler {
    async fn get_notes<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::Note>>> {
        self.get_records("note", ids).await
    }

    async fn list_notes(&self, location_id: &str) -> db::Result<Vec<db::Note>> {
        query_all("list_notes", || {
            self.client
                .query()
                .table_name(self.table_name("note"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn create_note(&self, note: db::NewNote<'_>) -> db::Result<db::Note> {
        let id = new_id();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut item = HashMap::from([
            ("id".to_string(), AttributeValue::S(id.clone())),
            (
                "location_id".to_string(),
                AttributeValue::S(note.location_id.to_string()),
            ),
            (
                "title".to_string(),
                AttributeValue::S(note.title.to_string()),
            ),
            ("v".to_string(), AttributeValue::N("1".to_string())),
            ("created_at".to_string(), AttributeValue::N(now.to_string())),
            ("updated_at".to_string(), AttributeValue::N(now.to_string())),
        ]);
        if let Some(folder_id) = note.folder_id {
            item.insert(
                "folder_id".to_string(),
                AttributeValue::S(folder_id.to_string()),
            );
        }
        if !note.content.is_empty() {
            item.insert(
                "content".to_string(),
                AttributeValue::S(note.content.to_string()),
            );
        }
        if let Some(by) = note.created_by {
            item.insert("created_by".to_string(), AttributeValue::S(by.to_string()));
        }
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &NOTE,
            "create_note",
            item,
            None,
            note.created_by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("Note {id}")))?;
        Ok(row)
    }

    async fn update_note(&self, id: &str, change: db::NoteUpdateShape<'_>) -> db::Result<db::Note> {
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let (expected_version, by) = match change {
            db::NoteUpdateShape::Fields {
                folder_id,
                title,
                content,
                by,
                expected_version,
            } => {
                update.set("title", AttributeValue::S(title.to_string()));
                update.set_or_remove(
                    "folder_id",
                    folder_id.map(|f| AttributeValue::S(f.to_string())),
                );
                update.set_or_remove(
                    "content",
                    (!content.is_empty()).then(|| AttributeValue::S(content.to_string())),
                );
                (Some(expected_version), by)
            }
            db::NoteUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                (None, by)
            }
        };
        update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
        let after = self
            .audited_edit(
                &NOTE,
                "update_note",
                id,
                || format!("Note {id} not found, or changed"),
                expected_version,
                by,
                update,
            )
            .await?;
        Ok(hydrate_item(after.0)?)
    }

    async fn get_note_folders<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::NoteFolder>>> {
        self.get_records("note_folder", ids).await
    }

    async fn list_note_folders(&self, location_id: &str) -> db::Result<Vec<db::NoteFolder>> {
        query_all("list_note_folders", || {
            self.client
                .query()
                .table_name(self.table_name("note_folder"))
                .index_name("location_id-index")
                .key_condition_expression("location_id = :location_id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
        })
        .await
    }

    async fn create_note_folder(
        &self,
        location_id: &str,
        name: &str,
        created_by: Option<&str>,
    ) -> db::Result<db::NoteFolder> {
        let id = new_id();
        let item = named_item(&id, location_id, name, created_by);
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &NOTE_FOLDER,
            "create_note_folder",
            item,
            None,
            created_by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("Note folder {id}")))?;
        Ok(row)
    }

    async fn update_note_folder(
        &self,
        id: &str,
        change: db::NoteFolderUpdateShape<'_>,
    ) -> db::Result<db::NoteFolder> {
        let name = match change {
            db::NoteFolderUpdateShape::Name { name } => Some(name),
            db::NoteFolderUpdateShape::Delete => None,
        };
        let after = self
            .audited_edit(
                &NOTE_FOLDER,
                "update_note_folder",
                id,
                || format!("Note folder {id} not found"),
                None,
                None,
                rename_or_delete(name),
            )
            .await?;
        Ok(hydrate_item(after.0)?)
    }
}
