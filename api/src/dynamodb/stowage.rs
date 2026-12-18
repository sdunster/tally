//! [`db::StowageStore`] on DynamoDB.

use super::audit::{Audited, put_err};
use super::*;

const STOWED_ITEM: Audited = Audited {
    entity_type: "stowed_item",
    table: "stowed_item",
    label: &["name"],
    skip: &[],
    redact: &[],
    action: None,
};

impl TryInto<db::StowedItem> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::StowedItem, Self::Error> {
        let required = |field: &str| -> anyhow::Result<String> {
            self.string_field(field)?
                .ok_or_else(|| anyhow!("StowedItem missing {field}"))
        };
        let time = |field: &str| -> anyhow::Result<u64> {
            Ok(self
                .i64_field(field)?
                .ok_or_else(|| anyhow!("StowedItem missing {field}"))? as u64)
        };
        Ok(db::StowedItem {
            id: self.id()?,
            location_id: required("location_id")?,
            vehicle_id: required("vehicle_id")?,
            name: self.string_field("name")?.unwrap_or_default(),
            category: self.string_field("category")?.unwrap_or_default(),
            notes: self.string_field("notes")?.unwrap_or_default(),
            places: places_field(&self)?,
            equipment_id: self.string_field("equipment_id")?,
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: time("created_at")?,
            updated_at: time("updated_at")?,
        })
    }
}

fn places_field(item: &Item) -> anyhow::Result<Vec<db::StowedPlace>> {
    let Some(value) = item.0.get("places") else {
        return Ok(Vec::new());
    };
    value
        .as_l()
        .map_err(|_| anyhow!("StowedItem places is not a list"))?
        .iter()
        .map(|place| {
            let place = Item(
                place
                    .as_m()
                    .map_err(|_| anyhow!("StowedItem place is not a map"))?
                    .clone(),
            );
            Ok(db::StowedPlace {
                locker: place.string_field("locker")?,
                shelf: place.string_field("shelf")?,
                quantity: place
                    .i64_field("quantity")?
                    .map(u32::try_from)
                    .transpose()?,
            })
        })
        .collect()
}

fn places_value(places: &[db::StowedPlace]) -> Option<AttributeValue> {
    let place = |p: &db::StowedPlace| {
        let mut m = HashMap::new();
        if let Some(locker) = &p.locker {
            m.insert("locker".to_string(), AttributeValue::S(locker.clone()));
        }
        if let Some(shelf) = &p.shelf {
            m.insert("shelf".to_string(), AttributeValue::S(shelf.clone()));
        }
        if let Some(quantity) = p.quantity {
            m.insert(
                "quantity".to_string(),
                AttributeValue::N(quantity.to_string()),
            );
        }
        AttributeValue::M(m)
    };
    (!places.is_empty()).then(|| AttributeValue::L(places.iter().map(place).collect()))
}

/// The editable attributes; those with nothing in them are left out of the row.
fn attributes(f: &db::StowedItemFields<'_>) -> [(&'static str, Option<AttributeValue>); 5] {
    let text = |s: &str| (!s.is_empty()).then(|| AttributeValue::S(s.to_string()));
    [
        ("name", text(f.name)),
        ("category", text(f.category)),
        ("notes", text(f.notes)),
        ("places", places_value(f.places)),
        ("equipment_id", f.equipment_id.and_then(text)),
    ]
}

impl Handler {
    async fn stowed_items_by(
        &self,
        op: &'static str,
        attr: &str,
        id: &str,
    ) -> db::Result<Vec<db::StowedItem>> {
        query_all(op, || {
            self.client
                .query()
                .table_name(self.table_name("stowed_item"))
                .index_name(format!("{attr}-index"))
                .key_condition_expression("#key = :id")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_names("#key", attr)
                .expression_attribute_values(":id", AttributeValue::S(id.to_string()))
        })
        .await
    }
}

impl db::StowageStore for Handler {
    async fn get_stowed_items<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::StowedItem>>> {
        self.get_records("stowed_item", ids).await
    }

    async fn list_stowed_items(&self, location_id: &str) -> db::Result<Vec<db::StowedItem>> {
        self.stowed_items_by("list_stowed_items", "location_id", location_id)
            .await
    }

    async fn list_vehicle_stowed_items(&self, vehicle_id: &str) -> db::Result<Vec<db::StowedItem>> {
        self.stowed_items_by("list_vehicle_stowed_items", "vehicle_id", vehicle_id)
            .await
    }

    async fn create_stowed_item(
        &self,
        location_id: &str,
        vehicle_id: &str,
        fields: db::StowedItemFields<'_>,
        by: Option<&str>,
    ) -> db::Result<db::StowedItem> {
        let id = new_id();
        let now = AttributeValue::N(crate::clock::now_sec().to_string());
        let text = |s: &str| AttributeValue::S(s.to_string());
        let mut item = HashMap::from([
            ("id".to_string(), text(&id)),
            ("location_id".to_string(), text(location_id)),
            ("vehicle_id".to_string(), text(vehicle_id)),
            ("v".to_string(), AttributeValue::N("1".to_string())),
            ("created_at".to_string(), now.clone()),
            ("updated_at".to_string(), now),
        ]);
        for (attr, value) in attributes(&fields) {
            if let Some(value) = value {
                item.insert(attr.to_string(), value);
            }
        }
        if let Some(by) = by {
            item.insert("created_by".to_string(), text(by));
            item.insert("updated_by".to_string(), text(by));
        }
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &STOWED_ITEM,
            "create_stowed_item",
            item,
            None,
            by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("Stowed item {id}")))?;
        Ok(row)
    }

    async fn update_stowed_item(
        &self,
        id: &str,
        expected_version: u64,
        change: db::StowedItemUpdateShape<'_>,
        by: Option<&str>,
    ) -> db::Result<db::StowedItem> {
        let now = AttributeValue::N(crate::clock::now_sec().to_string());
        let mut update = UpdateExpr::default();
        update.set("updated_at", now.clone());
        match change {
            db::StowedItemUpdateShape::Fields(fields) => {
                for (attr, value) in attributes(&fields) {
                    update.set_or_remove(attr, value);
                }
            }
            db::StowedItemUpdateShape::Delete => update.set("deleted", now),
        }
        update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
        let after = self
            .audited_edit(
                &STOWED_ITEM,
                "update_stowed_item",
                id,
                || format!("Stowed item {id} not found, or changed"),
                Some(expected_version),
                by,
                update,
            )
            .await?;
        Ok(hydrate_item(after.0)?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{StowageStore, StowedItemFields, StowedItemUpdateShape, StowedPlace};

    /// Against DynamoDB Local: what's written reads back by unit and by vehicle, is in the
    /// history and the offline feed, and a stale edit is refused.
    #[tokio::test]
    async fn stowed_items_are_kept_in_dynamodb_local() {
        use crate::record_sync::{self, Record, Request, Scope, SyncType};
        let Some(db) = super::super::audit::local_handler().await else {
            return;
        };
        let location = format!("test-{}", new_id());
        let vehicle = new_id();
        let places = [
            StowedPlace {
                locker: Some("Locker 2".into()),
                shelf: Some("Top".into()),
                quantity: Some(3),
            },
            StowedPlace {
                locker: Some("Locker 6".into()),
                shelf: None,
                quantity: None,
            },
        ];
        let fields = StowedItemFields {
            name: "BLANKET",
            category: "PATIENT",
            notes: "",
            places: &places,
            equipment_id: None,
        };
        let made = db
            .create_stowed_item(&location, &vehicle, fields, None)
            .await
            .unwrap();
        assert_eq!(made.places, places);
        let other = db
            .create_stowed_item(&location, &new_id(), fields, None)
            .await
            .unwrap();
        let on_vehicle = db.list_vehicle_stowed_items(&vehicle).await.unwrap();
        assert_eq!(on_vehicle, std::slice::from_ref(&made));
        assert_eq!(db.list_stowed_items(&location).await.unwrap().len(), 2);

        let edited = db
            .update_stowed_item(
                &made.id,
                1,
                StowedItemUpdateShape::Fields(StowedItemFields {
                    places: &[],
                    equipment_id: Some("e1"),
                    ..fields
                }),
                Some("p1"),
            )
            .await
            .unwrap();
        assert_eq!((edited.version, edited.places.len()), (2, 0));
        assert_eq!(edited.equipment_id.as_deref(), Some("e1"));
        assert!(matches!(
            db.update_stowed_item(&made.id, 1, StowedItemUpdateShape::Delete, None)
                .await,
            Err(db::Error::NotFound(_))
        ));
        db.update_stowed_item(&made.id, 2, StowedItemUpdateShape::Delete, None)
            .await
            .unwrap();
        assert!(
            db.list_vehicle_stowed_items(&vehicle)
                .await
                .unwrap()
                .is_empty()
        );
        let history = db::AuditStore::entity_history(&db, &made.id).await.unwrap();
        let actions: Vec<_> = history.iter().map(|e| e.action.as_str()).collect();
        assert_eq!(actions, ["created", "updated", "deleted"]);

        let types = [SyncType::StowedItem];
        let request = |cursor| Request {
            scope: Scope::Location(&location),
            types: &types,
            cursor,
            limit: 10,
            key: b"k",
            env: "test-",
            now_us: crate::clock::now_us(),
        };
        let snapshot = record_sync::sync_page(&db, request(None)).await.unwrap();
        let ids: Vec<_> = snapshot.records.iter().map(Record::id).collect();
        assert_eq!(ids, std::slice::from_ref(&other.id));
        let changes = record_sync::sync_page(&db, request(Some(&snapshot.next_cursor)))
            .await
            .unwrap();
        assert!(changes.removed.iter().any(|r| r.id == made.id));
    }
}
