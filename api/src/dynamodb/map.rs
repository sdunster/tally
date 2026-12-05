//! [`db::MapStore`] on DynamoDB.

use super::audit::{Audited, put_err};
use super::*;

const MAP_PIN: Audited = Audited {
    entity_type: "map_pin",
    table: "map_pin",
    label: &["title"],
    skip: &[],
    redact: &[],
    action: None,
};

const MAP_LAYER: Audited = Audited {
    entity_type: "map_layer",
    table: "map_layer",
    label: &["name"],
    skip: &[],
    redact: &[],
    action: None,
};

impl TryInto<db::MapPin> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::MapPin, Self::Error> {
        Ok(db::MapPin {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("MapPin missing location_id"))?,
            layer_id: self.string_field("layer_id")?,
            pin_type: self.string_field("pin_type")?,
            title: self.string_field("title")?.unwrap_or_default(),
            latitude: self
                .f64_field("latitude")?
                .ok_or_else(|| anyhow!("MapPin missing latitude"))?,
            longitude: self
                .f64_field("longitude")?
                .ok_or_else(|| anyhow!("MapPin missing longitude"))?,
            address: self.string_field("address")?.unwrap_or_default(),
            note: self.string_field("note")?.unwrap_or_default(),
            photo_asset_ids: self.string_list_field("photo_asset_ids")?,
            note_ids: self.string_list_field("note_ids")?,
            document_ids: self.string_list_field("document_ids")?,
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("MapPin missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("MapPin missing updated_at"))?
                as u64,
        })
    }
}

impl TryInto<db::MapLayer> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::MapLayer, Self::Error> {
        Ok(db::MapLayer {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("MapLayer missing location_id"))?,
            name: self.string_field("name")?.unwrap_or_default(),
            created_by: self.string_field("created_by")?,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("MapLayer missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("MapLayer missing updated_at"))?
                as u64,
        })
    }
}

impl db::MapStore for Handler {
    async fn get_map_pins<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::MapPin>>> {
        self.get_records("map_pin", ids).await
    }

    async fn list_map_pins(&self, location_id: &str) -> db::Result<Vec<db::MapPin>> {
        query_all("list_map_pins", || {
            self.client
                .query()
                .table_name(self.table_name("map_pin"))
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

    async fn create_map_pin(&self, pin: db::NewMapPin<'_>) -> db::Result<db::MapPin> {
        let id = pin.id.to_string();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut item: HashMap<String, AttributeValue> = HashMap::new();
        item.insert("id".to_string(), AttributeValue::S(id.clone()));
        item.insert(
            "location_id".to_string(),
            AttributeValue::S(pin.location_id.to_string()),
        );
        item.insert(
            "title".to_string(),
            AttributeValue::S(pin.title.to_string()),
        );
        item.insert(
            "latitude".to_string(),
            AttributeValue::N(pin.latitude.to_string()),
        );
        item.insert(
            "longitude".to_string(),
            AttributeValue::N(pin.longitude.to_string()),
        );
        item.insert("v".to_string(), AttributeValue::N("1".to_string()));
        item.insert("created_at".to_string(), AttributeValue::N(now.to_string()));
        item.insert("updated_at".to_string(), AttributeValue::N(now.to_string()));
        if let Some(layer_id) = pin.layer_id {
            item.insert(
                "layer_id".to_string(),
                AttributeValue::S(layer_id.to_string()),
            );
        }
        if let Some(pin_type) = pin.pin_type {
            item.insert(
                "pin_type".to_string(),
                AttributeValue::S(pin_type.to_string()),
            );
        }
        if !pin.address.is_empty() {
            item.insert(
                "address".to_string(),
                AttributeValue::S(pin.address.to_string()),
            );
        }
        if !pin.note.is_empty() {
            item.insert("note".to_string(), AttributeValue::S(pin.note.to_string()));
        }
        if let Some(photos) = string_list_value(pin.photo_asset_ids) {
            item.insert("photo_asset_ids".to_string(), photos);
        }
        if let Some(notes) = string_list_value(pin.note_ids) {
            item.insert("note_ids".to_string(), notes);
        }
        if let Some(documents) = string_list_value(pin.document_ids) {
            item.insert("document_ids".to_string(), documents);
        }
        if let Some(by) = pin.created_by {
            item.insert("created_by".to_string(), AttributeValue::S(by.to_string()));
        }
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &MAP_PIN,
            "create_map_pin",
            item,
            None,
            pin.created_by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("Map pin {}", id)))?;

        Ok(row)
    }

    async fn update_map_pin(
        &self,
        id: &str,
        change: db::MapPinUpdateShape<'_>,
    ) -> db::Result<db::MapPin> {
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let (expected_version, by) = match change {
            db::MapPinUpdateShape::Fields {
                layer_id,
                pin_type,
                title,
                latitude,
                longitude,
                address,
                note,
                photo_asset_ids,
                note_ids,
                document_ids,
                by,
                expected_version,
            } => {
                update.set("title", AttributeValue::S(title.to_string()));
                update.set("latitude", AttributeValue::N(latitude.to_string()));
                update.set("longitude", AttributeValue::N(longitude.to_string()));
                update.set_or_remove(
                    "layer_id",
                    layer_id.map(|l| AttributeValue::S(l.to_string())),
                );
                update.set_or_remove(
                    "pin_type",
                    pin_type.map(|t| AttributeValue::S(t.to_string())),
                );
                update.set_or_remove(
                    "address",
                    (!address.is_empty()).then(|| AttributeValue::S(address.to_string())),
                );
                update.set_or_remove(
                    "note",
                    (!note.is_empty()).then(|| AttributeValue::S(note.to_string())),
                );
                update.set_or_remove("photo_asset_ids", string_list_value(photo_asset_ids));
                update.set_or_remove("note_ids", string_list_value(note_ids));
                update.set_or_remove("document_ids", string_list_value(document_ids));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (Some(expected_version), by)
            }
            db::MapPinUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (None, by)
            }
        };

        let after = self
            .audited_edit(
                &MAP_PIN,
                "update_map_pin",
                id,
                || format!("Map pin {id} not found, or changed"),
                expected_version,
                by,
                update,
            )
            .await?;
        Ok(hydrate_item(after.0)?)
    }

    async fn get_map_layers<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::MapLayer>>> {
        self.get_records("map_layer", ids).await
    }

    async fn list_map_layers(&self, location_id: &str) -> db::Result<Vec<db::MapLayer>> {
        query_all("list_map_layers", || {
            self.client
                .query()
                .table_name(self.table_name("map_layer"))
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

    async fn create_map_layer(
        &self,
        location_id: &str,
        name: &str,
        created_by: Option<&str>,
    ) -> db::Result<db::MapLayer> {
        let id = new_id();
        let now = crate::clock::now_sec();
        let mut item: HashMap<String, AttributeValue> = HashMap::new();
        item.insert("id".to_string(), AttributeValue::S(id.clone()));
        item.insert(
            "location_id".to_string(),
            AttributeValue::S(location_id.to_string()),
        );
        item.insert("name".to_string(), AttributeValue::S(name.to_string()));
        item.insert("created_at".to_string(), AttributeValue::N(now.to_string()));
        item.insert("updated_at".to_string(), AttributeValue::N(now.to_string()));
        if let Some(by) = created_by {
            item.insert("created_by".to_string(), AttributeValue::S(by.to_string()));
        }
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &MAP_LAYER,
            "create_map_layer",
            item,
            None,
            created_by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("Map layer {}", id)))?;
        Ok(row)
    }

    async fn update_map_layer(
        &self,
        id: &str,
        change: db::MapLayerUpdateShape<'_>,
    ) -> db::Result<db::MapLayer> {
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        match change {
            db::MapLayerUpdateShape::Name { name } => {
                update.set("name", AttributeValue::S(name.to_string()))
            }
            db::MapLayerUpdateShape::Delete => {
                update.set("deleted", AttributeValue::N(now.to_string()))
            }
        }
        let after = self
            .audited_edit(
                &MAP_LAYER,
                "update_map_layer",
                id,
                || format!("Map layer {id} not found"),
                None,
                None,
                update,
            )
            .await?;
        Ok(hydrate_item(after.0)?)
    }
}
