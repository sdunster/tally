//! Equipment reservations.

use super::*;

/// A booking of one or more pieces of a location's equipment for a time range
/// ("Reservations"). See SCHEMA.md's `equipment_reservation` section and
/// [`crate::reservations`] for the rules.
///
/// It is for the members in `reserved_for_person_ids` (the member who made it, unless
/// changed) or, when `reserved_for_text` is set, for whoever that names; never both.
/// Overlapping reservations are allowed; the API reports them as a warning.
#[derive(Clone, Debug, PartialEq)]
pub struct EquipmentReservation {
    pub id: String,
    pub location_id: String,
    /// At least one, with no repeats. Stored as a set, so in no particular order.
    pub equipment_ids: Vec<String>,
    pub start_time: u64,
    pub end_time: u64,
    /// Person IDs, with no repeats. Stored as a set, so in no particular order. With
    /// `reserved_for_others`, who it is for; at least one of the two is non-empty.
    pub reserved_for_person_ids: Vec<String>,
    /// The location's shared contacts and free-text names it is for. Older
    /// reservations hold at most one text, and then no members.
    pub reserved_for_others: Others,
    pub description: String,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    /// Bumped by every [`EquipmentReservationUpdateShape`] write.
    pub version: u64,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for EquipmentReservation {
    fn id(&self) -> &str {
        &self.id
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct NewEquipmentReservation<'a> {
    pub location_id: &'a str,
    pub equipment_ids: &'a [String],
    pub start_time: u64,
    pub end_time: u64,
    pub reserved_for_person_ids: &'a [String],
    pub reserved_for_others: &'a Others,
    pub description: &'a str,
    pub created_by: Option<&'a str>,
}

/// Every write to a reservation. Each fails with [`Error::NotFound`] when it does not
/// exist, is deleted or — for `Fields` — is no longer at `expected_version`. Each
/// returns the reservation as it is after the write.
#[derive(Clone, Debug, PartialEq)]
pub enum EquipmentReservationUpdateShape<'a> {
    /// Replace the editable fields. Empty `reserved_for_person_ids` or
    /// `reserved_for_others` lists, or an empty description, are removed.
    Fields {
        equipment_ids: &'a [String],
        start_time: u64,
        end_time: u64,
        reserved_for_person_ids: &'a [String],
        reserved_for_others: &'a Others,
        description: &'a str,
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete the reservation.
    Delete { by: Option<&'a str> },
}

pub trait ReservationStore: Sync {
    fn get_equipment_reservations<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<EquipmentReservation>>>> + Send;

    /// A location's reservations that end after `ending_after` (Unix seconds), deleted
    /// ones left out, in no particular order. Reads a GSI keyed on the end time, so past
    /// reservations cost nothing, and a write may take a moment to show up.
    fn list_equipment_reservations(
        &self,
        location_id: &str,
        ending_after: u64,
    ) -> impl Future<Output = Result<Vec<EquipmentReservation>>> + Send;

    /// Up to `limit` of a location's reservations, deleted ones left out, those ending
    /// latest first.
    fn list_recent_equipment_reservations(
        &self,
        location_id: &str,
        limit: usize,
    ) -> impl Future<Output = Result<Vec<EquipmentReservation>>> + Send;

    fn create_equipment_reservation(
        &self,
        reservation: NewEquipmentReservation<'_>,
    ) -> impl Future<Output = Result<EquipmentReservation>> + Send;

    fn update_equipment_reservation(
        &self,
        id: &str,
        change: EquipmentReservationUpdateShape<'_>,
    ) -> impl Future<Output = Result<EquipmentReservation>> + Send;
}
