//! What's stowed on a unit's vehicles, for the Tally app: read-only, through
//! `Equipment.stowedItems`, `Equipment.stowedIn` and the offline feed. It is imported with
//! `cli import-stowage`. See [`crate::stowage`] and SCHEMA.md's `stowed_item` section.
//!
//! Both fields hang off equipment the caller has already been allowed to read, and an item
//! is always in its vehicle's unit.

use anyhow::Result;
use async_graphql::{Context, ID, Object, SimpleObject};
use std::sync::Arc;

use super::equipment::Equipment;
use crate::app::{App, HasDb};
use crate::db::{self, EquipmentStore, StowageStore};

/// One place an item is stowed, and how many are there.
#[derive(SimpleObject, Clone, Debug)]
pub struct StowedPlace {
    /// As the vehicle labels it, such as "Locker 6" or "Cabin". Null when it isn't
    /// recorded.
    pub locker: Option<String>,
    /// The shelf, or the box or bag inside the locker.
    pub shelf: Option<String>,
    /// Null when it isn't known.
    pub quantity: Option<i32>,
}

impl From<&db::StowedPlace> for StowedPlace {
    fn from(p: &db::StowedPlace) -> Self {
        Self {
            locker: p.locker.clone(),
            shelf: p.shelf.clone(),
            quantity: p.quantity.and_then(|q| i32::try_from(q).ok()),
        }
    }
}

/// Something stowed on a vehicle.
pub struct StowedItem<A: App + HasDb + 'static> {
    _marker: std::marker::PhantomData<A>,
    rec: db::StowedItem,
}

impl<A: App + HasDb + Send + Sync + 'static> StowedItem<A> {
    pub fn new(rec: db::StowedItem) -> Self {
        Self {
            _marker: Default::default(),
            rec,
        }
    }
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> StowedItem<A> {
    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    async fn location_id(&self) -> ID {
        ID(self.rec.location_id.clone())
    }

    /// The equipment it's stowed on.
    async fn vehicle_id(&self) -> ID {
        ID(self.rec.vehicle_id.clone())
    }

    /// The equipment it's stowed on; null if that was deleted.
    async fn vehicle(&self, ctx: &Context<'_>) -> Result<Option<Equipment<A>>> {
        let vehicle = live_equipment::<A>(ctx, &self.rec.vehicle_id).await?;
        Ok(vehicle.map(Equipment::new))
    }

    /// One line of plain text.
    async fn name(&self) -> &str {
        &self.rec.name
    }

    /// What kind of gear it is, in the words of the vehicle's list; empty for none.
    async fn category(&self) -> &str {
        &self.rec.category
    }

    /// Plain text; empty when there is none.
    async fn notes(&self) -> &str {
        &self.rec.notes
    }

    /// Where it is, in the order shown. Empty when that isn't recorded.
    async fn places(&self) -> Vec<StowedPlace> {
        self.rec.places.iter().map(Into::into).collect()
    }

    /// Its own entry in the equipment register, when the unit tracks it. That may have
    /// been deleted since.
    async fn equipment_id(&self) -> Option<ID> {
        self.rec.equipment_id.clone().map(ID)
    }

    /// Bumped by every change.
    async fn version(&self) -> i32 {
        self.rec.version as i32
    }

    async fn created_at(&self) -> i64 {
        self.rec.created_at as i64
    }

    async fn updated_at(&self) -> i64 {
        self.rec.updated_at as i64
    }
}

async fn live_equipment<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    id: &str,
) -> Result<Option<db::Equipment>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let found = app.db().get_equipment(&[id]).await?;
    Ok(found.into_iter().flatten().find(|e| e.deleted.is_none()))
}

/// `Equipment.stowedItems`.
pub(super) async fn on_vehicle<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    vehicle: &db::Equipment,
) -> Result<Vec<StowedItem<A>>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let mut items = app.db().list_vehicle_stowed_items(&vehicle.id).await?;
    items.retain(|i| i.location_id == vehicle.location_id);
    items.sort_by(|a, b| (a.name.to_lowercase(), &a.id).cmp(&(b.name.to_lowercase(), &b.id)));
    Ok(items.into_iter().map(StowedItem::new).collect())
}

/// `Equipment.stowedIn`. A unit has hundreds of stowed items, and this is asked for one
/// piece of equipment at a time, so it looks through them rather than keep an index.
pub(super) async fn stowed_in<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    equipment: &db::Equipment,
) -> Result<Option<StowedItem<A>>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let mut items = app.db().list_stowed_items(&equipment.location_id).await?;
    items.retain(|i| i.equipment_id.as_deref() == Some(equipment.id.as_str()));
    items.sort_by(|a, b| a.id.cmp(&b.id));
    for item in items {
        if live_equipment::<A>(ctx, &item.vehicle_id).await?.is_some() {
            return Ok(Some(StowedItem::new(item)));
        }
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::auth::{AuthInfo, Membership};
    use crate::db::{LocationRole, NewEquipment, StowedItemFields, new_id};
    use async_graphql::{Request, Response, Variables};
    use serde_json::json;

    async fn equipment(db: &impl db::Handler, location_id: &str, name: &str) -> String {
        let id = new_id();
        db.create_equipment(NewEquipment {
            id: &id,
            location_id,
            equipment_type: "vehicle",
            name,
            description: "",
            status: "in_service",
            comment: "",
            photo_asset_ids: &[],
            note_ids: &[],
            document_ids: &[],
            created_by: None,
        })
        .await
        .unwrap();
        id
    }

    /// Against DynamoDB Local (see `dynamodb::audit::local_handler`): the app's queries,
    /// and that only members of the unit can make them.
    #[tokio::test]
    async fn stowage_is_read_over_graphql_in_dynamodb_local() {
        if std::env::var("TALLY_LOCAL_DDB").as_deref() != Ok("1") {
            return;
        }
        crate::local_dev::require_local_dynamodb_endpoint().unwrap();
        let app = Arc::new(crate::app::new(
            crate::dynamodb::Handler::new("tally_local", false).await,
            crate::server_secret::ServerSecret::new("test-secret"),
            0,
            crate::mockmail::Handler::new(),
            crate::mockstorage::Handler::in_memory(),
            None,
        ));
        let location = format!("test-{}", new_id());
        let truck = equipment(app.db(), &location, "KMA48").await;
        let vortex = equipment(app.db(), &location, "Vortex").await;
        let places = [db::StowedPlace {
            locker: Some("Locker 6".into()),
            shelf: None,
            quantity: Some(1),
        }];
        app.db()
            .create_stowed_item(
                &location,
                &truck,
                StowedItemFields {
                    name: "VORTEX KIT",
                    category: "HEIGHTS",
                    notes: "",
                    places: &places,
                    equipment_id: Some(&vortex),
                },
                None,
            )
            .await
            .unwrap();

        let webauthn = Arc::new(crate::app::build_webauthn().unwrap());
        let schema = super::super::build_schema(app.clone(), webauthn);
        let ask =
            async |location_id: &str, query: &str, variables: serde_json::Value| -> Response {
                let caller = AuthInfo::Member {
                    user_id: "u1".into(),
                    is_super: false,
                    memberships: vec![Membership {
                        location_id: location_id.into(),
                        instance_id: "i1".into(),
                        person_id: "p1".into(),
                        role: LocationRole::Member,
                    }],
                    grant_id: "g1".into(),
                    client_id: "tally-app".into(),
                };
                let request = Request::new(query)
                    .variables(Variables::from_json(variables))
                    .data(caller)
                    .data(app.clone())
                    .data(super::super::get_dataloader(app.clone()));
                schema.execute(request).await
            };

        let on = "query($id: ID!) { equipment(id: $id) { stowedItems {
            name category notes vehicleId equipmentId places { locker shelf quantity }
        } stowedIn { name vehicle { id name } } } }";
        let data = async |id: &str| {
            let response = ask(&location, on, json!({ "id": id })).await;
            assert!(response.errors.is_empty(), "{:?}", response.errors);
            response.data.into_json().unwrap()["equipment"].clone()
        };
        assert_eq!(
            data(&truck).await,
            json!({
                "stowedItems": [{
                    "name": "VORTEX KIT", "category": "HEIGHTS", "notes": "",
                    "vehicleId": truck, "equipmentId": vortex,
                    "places": [{ "locker": "Locker 6", "shelf": null, "quantity": 1 }],
                }],
                "stowedIn": null,
            })
        );
        assert_eq!(
            data(&vortex).await,
            json!({
                "stowedItems": [],
                "stowedIn": { "name": "VORTEX KIT", "vehicle": { "id": truck, "name": "KMA48" } },
            })
        );

        let feed =
            "query($scope: ID!) { syncRecords(scope: $scope, types: [EQUIPMENT, STOWED_ITEM]) {
            stowedItems { name } equipment { name } snapshotComplete
        } }";
        let synced = ask(&location, feed, json!({ "scope": location })).await;
        assert!(synced.errors.is_empty(), "{:?}", synced.errors);
        let page = &synced.data.into_json().unwrap()["syncRecords"];
        assert_eq!(page["stowedItems"], json!([{ "name": "VORTEX KIT" }]));
        assert_eq!(page["snapshotComplete"], json!(true));

        for (query, variables) in [
            (on, json!({ "id": truck })),
            (feed, json!({ "scope": location })),
        ] {
            let refused = ask("elsewhere", query, variables).await;
            assert!(!refused.errors.is_empty());
        }
    }
}
