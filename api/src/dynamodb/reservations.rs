//! [`db::ReservationStore`] on DynamoDB.

use super::audit::{Audited, put_err};
use super::*;

const RESERVATION: Audited = Audited {
    entity_type: "equipment_reservation",
    table: "equipment_reservation",
    label: &["description"],
    skip: &[],
    redact: &[],
    action: None,
};

impl TryInto<db::EquipmentReservation> for Item {
    type Error = HydrationError;
    fn try_into(self) -> Result<db::EquipmentReservation, Self::Error> {
        Ok(db::EquipmentReservation {
            id: self.id()?,
            location_id: self
                .string_field("location_id")?
                .ok_or_else(|| anyhow!("EquipmentReservation missing location_id"))?,
            equipment_ids: self.string_set_field("equipment_ids")?,
            start_time: self
                .i64_field("start_time")?
                .ok_or_else(|| anyhow!("EquipmentReservation missing start_time"))?
                as u64,
            end_time: self
                .i64_field("end_time")?
                .ok_or_else(|| anyhow!("EquipmentReservation missing end_time"))?
                as u64,
            // Reservations made before they could be for several members hold one
            // person ID in `reserved_for_person_id`; the next edit moves it to the set.
            reserved_for_person_ids: {
                let ids = self.string_set_field("reserved_for_person_ids")?;
                if ids.is_empty() {
                    self.string_field("reserved_for_person_id")?
                        .into_iter()
                        .collect()
                } else {
                    ids
                }
            },
            reserved_for_others: {
                let mut others = self.others_field("reserved_for")?;
                // Older reservations hold their one text in `reserved_for_text`.
                if others.texts.is_empty() {
                    others.texts = self
                        .string_field("reserved_for_text")?
                        .into_iter()
                        .collect();
                }
                others
            },
            description: self.string_field("description")?.unwrap_or_default(),
            created_by: self.string_field("created_by")?,
            updated_by: self.string_field("updated_by")?,
            version: self.i64_field("v")?.unwrap_or(1) as u64,
            deleted: self.i64_field("deleted")?.map(|i| i as u64),
            created_at: self
                .i64_field("created_at")?
                .ok_or_else(|| anyhow!("EquipmentReservation missing created_at"))?
                as u64,
            updated_at: self
                .i64_field("updated_at")?
                .ok_or_else(|| anyhow!("EquipmentReservation missing updated_at"))?
                as u64,
        })
    }
}

impl db::ReservationStore for Handler {
    async fn get_equipment_reservations<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> db::Result<Vec<Option<db::EquipmentReservation>>> {
        self.get_records("equipment_reservation", ids).await
    }

    async fn list_equipment_reservations(
        &self,
        location_id: &str,
        ending_after: u64,
    ) -> db::Result<Vec<db::EquipmentReservation>> {
        query_all("list_equipment_reservations", || {
            self.client
                .query()
                .table_name(self.table_name("equipment_reservation"))
                .index_name("location_id-end_time-index")
                .key_condition_expression("location_id = :location_id AND end_time > :after")
                .filter_expression("attribute_not_exists(deleted)")
                .expression_attribute_values(
                    ":location_id",
                    AttributeValue::S(location_id.to_string()),
                )
                .expression_attribute_values(":after", AttributeValue::N(ending_after.to_string()))
        })
        .await
    }

    async fn list_recent_equipment_reservations(
        &self,
        location_id: &str,
        limit: usize,
    ) -> db::Result<Vec<db::EquipmentReservation>> {
        self.newest(
            "list_recent_equipment_reservations",
            "equipment_reservation",
            "location_id-end_time-index",
            location_id,
            limit,
        )
        .await
    }

    async fn create_equipment_reservation(
        &self,
        r: db::NewEquipmentReservation<'_>,
    ) -> db::Result<db::EquipmentReservation> {
        if r.equipment_ids.is_empty() {
            return Err(Error::Infrastructure(
                "A reservation needs at least one piece of equipment".to_string(),
            ));
        }
        let id = new_id();
        let now = crate::clock::now_sec();
        // Optional attributes are omitted when absent rather than stored as Null.
        let mut item: HashMap<String, AttributeValue> = HashMap::new();
        item.insert("id".to_string(), AttributeValue::S(id.clone()));
        item.insert(
            "location_id".to_string(),
            AttributeValue::S(r.location_id.to_string()),
        );
        item.insert(
            "equipment_ids".to_string(),
            AttributeValue::Ss(r.equipment_ids.to_vec()),
        );
        item.insert(
            "start_time".to_string(),
            AttributeValue::N(r.start_time.to_string()),
        );
        item.insert(
            "end_time".to_string(),
            AttributeValue::N(r.end_time.to_string()),
        );
        item.insert("v".to_string(), AttributeValue::N("1".to_string()));
        item.insert("created_at".to_string(), AttributeValue::N(now.to_string()));
        item.insert("updated_at".to_string(), AttributeValue::N(now.to_string()));
        if !r.reserved_for_person_ids.is_empty() {
            item.insert(
                "reserved_for_person_ids".to_string(),
                AttributeValue::Ss(r.reserved_for_person_ids.to_vec()),
            );
        }
        for (attr, value) in others_values("reserved_for", r.reserved_for_others) {
            if let Some(value) = value {
                item.insert(attr, value);
            }
        }
        if !r.description.is_empty() {
            item.insert(
                "description".to_string(),
                AttributeValue::S(r.description.to_string()),
            );
        }
        if let Some(by) = r.created_by {
            item.insert("created_by".to_string(), AttributeValue::S(by.to_string()));
        }
        let row = hydrate_item(item.clone())?;
        self.audited_put(
            &RESERVATION,
            "create_equipment_reservation",
            item,
            None,
            r.created_by,
            Vec::new(),
        )
        .await
        .map_err(|e| put_err(e, || format!("Equipment reservation {}", id)))?;

        Ok(row)
    }

    async fn update_equipment_reservation(
        &self,
        id: &str,
        change: db::EquipmentReservationUpdateShape<'_>,
    ) -> db::Result<db::EquipmentReservation> {
        let now = crate::clock::now_sec();
        let mut update = UpdateExpr::default();
        update.set("updated_at", AttributeValue::N(now.to_string()));
        let (expected_version, by) = match change {
            db::EquipmentReservationUpdateShape::Fields {
                equipment_ids,
                start_time,
                end_time,
                reserved_for_person_ids,
                reserved_for_others,
                description,
                by,
                expected_version,
            } => {
                if equipment_ids.is_empty() {
                    return Err(Error::Infrastructure(
                        "A reservation needs at least one piece of equipment".to_string(),
                    ));
                }
                update.set("equipment_ids", AttributeValue::Ss(equipment_ids.to_vec()));
                update.set("start_time", AttributeValue::N(start_time.to_string()));
                update.set("end_time", AttributeValue::N(end_time.to_string()));
                update.set_or_remove(
                    "reserved_for_person_ids",
                    (!reserved_for_person_ids.is_empty())
                        .then(|| AttributeValue::Ss(reserved_for_person_ids.to_vec())),
                );
                // The single-member attribute older reservations have; see hydration.
                update.remove("reserved_for_person_id");
                // The single text older reservations have; see hydration.
                update.remove("reserved_for_text");
                for (attr, value) in others_values("reserved_for", reserved_for_others) {
                    update.set_or_remove(&attr, value);
                }
                update.set_or_remove(
                    "description",
                    (!description.is_empty()).then(|| AttributeValue::S(description.to_string())),
                );
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (Some(expected_version), by)
            }
            db::EquipmentReservationUpdateShape::Delete { by } => {
                update.set("deleted", AttributeValue::N(now.to_string()));
                update.set_or_remove("updated_by", by.map(|b| AttributeValue::S(b.to_string())));
                (None, by)
            }
        };

        let after = self
            .audited_edit(
                &RESERVATION,
                "update_equipment_reservation",
                id,
                || format!("Equipment reservation {id} not found, or changed"),
                expected_version,
                by,
                update,
            )
            .await?;
        Ok(hydrate_item(after.0)?)
    }
}
