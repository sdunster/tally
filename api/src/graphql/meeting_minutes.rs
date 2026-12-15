//! `Meeting.minutes`: gathers what [`crate::agendas::render_minutes`] shows. Everything
//! is read through the same access-checked meeting the field hangs off (any member who
//! can use the unit, see `meetings.rs`); linked things that were deleted, and people who
//! were, are left out as they are on `AgendaItem`'s own fields.

use anyhow::Result;
use async_graphql::Context;
use std::collections::HashMap;
use std::sync::Arc;

use super::agenda_items::sort_items;
use super::attached_photos;
use super::auth::require_meeting_access;
use crate::agendas::{
    MinutesEquipment, MinutesEvent, MinutesInput, MinutesItem, MinutesReservation, MinutesRole,
    MinutesTask, equipment_status_label, format_due, format_span, format_timing, format_when,
    render_minutes,
};
use crate::app::{App, HasDb};
use crate::db::{
    self, AgendaStore, CalendarStore, DocumentStore, EquipmentStore, LocationStore, NoteStore,
    OnCallStore, ReservationStore, SharedContactStore, TaskStore, UserStore,
};
use crate::equipment::EquipmentStatus;

/// The live linked rows of one kind, in the order of `ids`.
fn live<T>(rows: Vec<Option<T>>, deleted: impl Fn(&T) -> bool) -> Vec<T> {
    rows.into_iter().flatten().filter(|r| !deleted(r)).collect()
}

pub(super) async fn minutes<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    meeting: &db::Meeting,
) -> Result<String> {
    require_meeting_access(ctx, &meeting.location_id)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let db = app.db();

    let mut items = db.list_agenda_items(&meeting.id).await?;
    sort_items(&mut items);

    // The linked rows, one batch per kind across every topic.
    let all = |f: fn(&db::AgendaItem) -> &Vec<String>| -> Vec<String> {
        let mut ids: Vec<String> = items.iter().flat_map(|i| f(i).iter().cloned()).collect();
        ids.sort();
        ids.dedup();
        ids
    };
    let by_id = |ids: &[String]| -> Vec<String> { ids.to_vec() };
    let task_rows: HashMap<String, db::Task> =
        live(db.get_tasks(&by_id(&all(|i| &i.task_ids))).await?, |t| {
            t.deleted.is_some()
        })
        .into_iter()
        .map(|t| (t.id.clone(), t))
        .collect();
    let equipment_rows: HashMap<String, db::Equipment> =
        live(db.get_equipment(&all(|i| &i.equipment_ids)).await?, |e| {
            e.deleted.is_some()
        })
        .into_iter()
        .map(|e| (e.id.clone(), e))
        .collect();
    let role_rows: HashMap<String, db::OnCallRole> = live(
        db.get_on_call_roles(&all(|i| &i.on_call_role_ids)).await?,
        |r| r.deleted.is_some(),
    )
    .into_iter()
    .map(|r| (r.id.clone(), r))
    .collect();
    let event_rows: HashMap<String, db::CalendarEvent> = live(
        db.get_calendar_events(&all(|i| &i.calendar_event_ids))
            .await?,
        |e| e.deleted.is_some(),
    )
    .into_iter()
    .map(|e| (e.id.clone(), e))
    .collect();
    let reservation_rows: HashMap<String, db::EquipmentReservation> = live(
        db.get_equipment_reservations(&all(|i| &i.reservation_ids))
            .await?,
        |r| r.deleted.is_some(),
    )
    .into_iter()
    .map(|r| (r.id.clone(), r))
    .collect();
    // What is reserved needn't be linked itself.
    let mut reserved_ids: Vec<String> = reservation_rows
        .values()
        .flat_map(|r| r.equipment_ids.iter().cloned())
        .collect();
    reserved_ids.sort();
    reserved_ids.dedup();
    let reserved_names: HashMap<String, String> =
        live(db.get_equipment(&reserved_ids).await?, |e| {
            e.deleted.is_some()
        })
        .into_iter()
        .map(|e| (e.id, e.name))
        .collect();
    let note_rows: HashMap<String, db::Note> =
        live(db.get_notes(&all(|i| &i.note_ids)).await?, |n| {
            n.deleted.is_some()
        })
        .into_iter()
        .map(|n| (n.id.clone(), n))
        .collect();
    let document_rows: HashMap<String, db::Document> =
        live(db.get_documents(&all(|i| &i.document_ids)).await?, |d| {
            d.deleted.is_some()
        })
        .into_iter()
        .map(|d| (d.id.clone(), d))
        .collect();

    // Everyone named anywhere (assignees, people on call, who a reservation is for),
    // members and contacts each looked up once.
    let mut named: Vec<db::Party> = Vec::new();
    for t in task_rows.values() {
        named.extend(crate::parties::join(&t.assignee_ids, &t.assignee_others));
    }
    for r in role_rows.values() {
        named.extend(r.primary.clone());
        named.extend(crate::parties::join(
            &r.secondary_person_ids,
            &r.secondary_others,
        ));
    }
    for r in reservation_rows.values() {
        named.extend(crate::parties::join(
            &r.reserved_for_person_ids,
            &r.reserved_for_others,
        ));
    }
    let (mut person_ids, others) = crate::parties::split(&named);
    person_ids.sort();
    person_ids.dedup();
    let mut contact_ids = others.contact_ids;
    contact_ids.sort();
    contact_ids.dedup();
    let people: HashMap<String, String> =
        live(db.get_persons(&person_ids).await?, |p| p.deleted.is_some())
            .into_iter()
            .map(|p| (p.id.clone(), p.name.clone()))
            .filter(|(_, name)| !name.is_empty())
            .collect();
    let contacts: HashMap<String, String> =
        live(db.get_shared_contacts(&contact_ids).await?, |c| {
            c.deleted.is_some()
        })
        .into_iter()
        .map(|c| (c.id.clone(), c.name.clone()))
        .collect();
    let name_of = |party: &db::Party| match party {
        db::Party::Person(id) => people.get(id).cloned(),
        db::Party::Contact(id) => contacts.get(id).cloned(),
        db::Party::Text(t) => Some(t.clone()),
    };
    let names_of = |ids: &[String], others: &db::Others| -> Vec<String> {
        crate::parties::join(ids, others)
            .iter()
            .filter_map(name_of)
            .collect()
    };

    let unit_name = db
        .get_locations(&[&meeting.location_id])
        .await?
        .into_iter()
        .flatten()
        .next()
        .map(|l| l.name)
        .unwrap_or_default();

    let mut out_items = Vec::new();
    for item in &items {
        let photo_count = attached_photos::load::<A>(ctx, &item.photo_asset_ids)
            .await?
            .len();
        out_items.push(MinutesItem {
            text: item.text.clone(),
            tasks: item
                .task_ids
                .iter()
                .filter_map(|id| task_rows.get(id))
                .map(|t| MinutesTask {
                    title: t.title.clone(),
                    assignees: names_of(&t.assignee_ids, &t.assignee_others),
                    due: t.due_date.map(format_due),
                    done: !t.open,
                })
                .collect(),
            equipment: item
                .equipment_ids
                .iter()
                .filter_map(|id| equipment_rows.get(id))
                .map(|e| MinutesEquipment {
                    name: e.name.clone(),
                    status: (EquipmentStatus::parse(&e.status) != Some(EquipmentStatus::InService))
                        .then(|| equipment_status_label(&e.status)),
                })
                .collect(),
            on_call: item
                .on_call_role_ids
                .iter()
                .filter_map(|id| role_rows.get(id))
                .map(|r| MinutesRole {
                    name: r.name.clone(),
                    primary: r.primary.as_ref().and_then(name_of),
                    secondaries: names_of(&r.secondary_person_ids, &r.secondary_others),
                })
                .collect(),
            events: item
                .calendar_event_ids
                .iter()
                .filter_map(|id| event_rows.get(id))
                .map(|e| {
                    let timing = crate::calendar::occurrence_from(
                        e.timing,
                        e.recurrence,
                        meeting.started_at.unwrap_or(meeting.starts_at),
                    );
                    MinutesEvent {
                        title: e.title.clone(),
                        when: format_timing(timing),
                        at: crate::calendar::sort_time(timing),
                    }
                })
                .collect(),
            reservations: item
                .reservation_ids
                .iter()
                .filter_map(|id| reservation_rows.get(id))
                .map(|r| {
                    let mut equipment: Vec<String> = r
                        .equipment_ids
                        .iter()
                        .filter_map(|id| reserved_names.get(id).cloned())
                        .collect();
                    equipment.sort();
                    MinutesReservation {
                        equipment,
                        reserved_for: names_of(&r.reserved_for_person_ids, &r.reserved_for_others),
                        when: format_span(r.start_time, r.end_time),
                        at: r.start_time,
                    }
                })
                .collect(),
            documents: item
                .note_ids
                .iter()
                .filter_map(|id| note_rows.get(id))
                .map(|n| n.title.clone())
                // Documents are listed with the notes: they are notes' successor.
                .chain(
                    item.document_ids
                        .iter()
                        .filter_map(|id| document_rows.get(id))
                        .map(|d| d.title.clone()),
                )
                .collect(),
            photo_count,
        });
    }

    Ok(render_minutes(&MinutesInput {
        title: meeting.title.clone(),
        unit_name,
        when: format_when(meeting.starts_at, meeting.started_at, meeting.finished_at),
        description: meeting.description.clone(),
        items: out_items,
    }))
}
