//! What is stowed on vehicles.

use super::*;

/// Something stowed on a vehicle (or trailer, boat, …): what it is and which lockers it's
/// in. See SCHEMA.md's `stowed_item` section and [`crate::stowage`] for the rules.
///
/// These aren't in the equipment register. One the unit tracks by itself has a register
/// entry too, which `equipment_id` names: its status, log and reservations are that
/// entry's.
#[derive(Clone, Debug, PartialEq)]
pub struct StowedItem {
    pub id: String,
    pub location_id: String,
    /// The [`Equipment`] it's on, which may have been deleted since.
    pub vehicle_id: String,
    /// One line of plain text.
    pub name: String,
    /// What kind of gear it is, in the words of the vehicle's list; empty for none.
    pub category: String,
    /// Plain text; empty for none.
    pub notes: String,
    /// Where it is on the vehicle, in the order shown. Empty when that isn't recorded.
    pub places: Vec<StowedPlace>,
    /// Its own entry in the register, if it has one. That may have been deleted since.
    pub equipment_id: Option<String>,
    pub created_by: Option<String>,
    /// Who last changed it; `None` for an import.
    pub updated_by: Option<String>,
    /// Bumped by every change.
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

/// One place an item is, and how many are there.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct StowedPlace {
    /// As the vehicle labels it: "Locker 6", "Cabin", "Roof". `None` when it isn't
    /// recorded, for a quantity whose locker isn't known.
    pub locker: Option<String>,
    /// The shelf, or the box or bag inside the locker.
    pub shelf: Option<String>,
    /// `None` when it isn't known.
    pub quantity: Option<u32>,
}

impl HasID for StowedItem {
    fn id(&self) -> &str {
        &self.id
    }
}

/// What can be changed about a [`StowedItem`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct StowedItemFields<'a> {
    pub name: &'a str,
    pub category: &'a str,
    pub notes: &'a str,
    pub places: &'a [StowedPlace],
    pub equipment_id: Option<&'a str>,
}

/// Every write to a stowed item. Each fails with [`Error::NotFound`] when it does not
/// exist, is deleted or is no longer at `expected_version`.
#[derive(Clone, Debug, PartialEq)]
pub enum StowedItemUpdateShape<'a> {
    /// Replace the editable fields.
    Fields(StowedItemFields<'a>),
    /// Soft-delete it.
    Delete,
}

pub trait StowageStore: Sync {
    fn get_stowed_items<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<StowedItem>>>> + Send;

    /// Everything stowed on a location's vehicles, deleted items left out, in no
    /// particular order. Reads a GSI, so a write may take a moment to show up.
    fn list_stowed_items(
        &self,
        location_id: &str,
    ) -> impl Future<Output = Result<Vec<StowedItem>>> + Send;

    /// The same, for one vehicle.
    fn list_vehicle_stowed_items(
        &self,
        vehicle_id: &str,
    ) -> impl Future<Output = Result<Vec<StowedItem>>> + Send;

    fn create_stowed_item(
        &self,
        location_id: &str,
        vehicle_id: &str,
        fields: StowedItemFields<'_>,
        by: Option<&str>,
    ) -> impl Future<Output = Result<StowedItem>> + Send;

    fn update_stowed_item(
        &self,
        id: &str,
        expected_version: u64,
        change: StowedItemUpdateShape<'_>,
        by: Option<&str>,
    ) -> impl Future<Output = Result<StowedItem>> + Send;
}
