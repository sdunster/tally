//! `Query.search` (`crate::graphql::search`) against DynamoDB Local, through the
//! indexes it reads.

use super::*;
use crate::db::{
    AgendaStore, CalendarStore, EquipmentStore, ReservationStore, TaskStore, UserStore,
};
use crate::graphql::search::{SearchResults, SearchType, run};

fn day(s: &str) -> chrono::NaiveDate {
    chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
}

/// Each group's results' titles, by type.
fn titles(results: &SearchResults, t: SearchType) -> Vec<String> {
    results
        .groups
        .iter()
        .find(|g| g.group_type == t)
        .map(|g| g.results.iter().map(|r| r.title.clone()).collect())
        .unwrap_or_default()
}

async fn find(db: &Handler, location: &str, text: &str) -> SearchResults {
    run(
        db,
        &[location.to_string()],
        text,
        vec![
            SearchType::Task,
            SearchType::CalendarEvent,
            SearchType::Reservation,
            SearchType::Meeting,
            SearchType::AgendaItem,
        ],
        50,
    )
    .await
    .unwrap()
}

fn new_task<'a>(
    id: &'a str,
    location: &'a str,
    title: &'a str,
    list: Option<&'a str>,
) -> db::NewTask<'a> {
    db::NewTask {
        id,
        location_id: location,
        list_id: list,
        title,
        description: Some("Check the hose reel and the pump primer"),
        due_date: Some(day("2026-12-20")),
        show_date: day("2026-12-20"),
        recurrence: None,
        assignee_ids: &[],
        assignee_others: &EMPTY,
        photo_asset_ids: &[],
        note_ids: &[],
        document_ids: &[],
        created_by: None,
    }
}

static EMPTY: db::Others = db::Others {
    contact_ids: Vec::new(),
    texts: Vec::new(),
};

/// Every type found by what it's matched on: completed tasks too, names from other
/// records, topics as their meeting's, and nothing deleted or from another unit.
#[tokio::test]
async fn local_search_finds_each_type() {
    let Some(db) = audit::local_handler().await else {
        return;
    };
    let location = format!("test-{}", new_id());
    let instance = format!("test-{}", new_id());
    let user = db
        .create_user(&format!("{}@example.com", new_id()), false)
        .await
        .unwrap();
    let sam = db
        .create_person(&user.id, &instance, "Sam O’Connor")
        .await
        .unwrap();

    // Tasks: an open one on a list, a completed one, a deleted one, another unit's.
    let list = db
        .create_task_list(&location, "Vehicle checks", None)
        .await
        .unwrap();
    let open_id = new_id();
    let assignees = [sam.id.clone()];
    let mut open = new_task(&open_id, &location, "Service Flood Boat", Some(&list.id));
    open.assignee_ids = &assignees;
    db.create_task(open).await.unwrap();
    let done_id = new_id();
    let done = db
        .create_task(new_task(&done_id, &location, "Wash the flood truck", None))
        .await
        .unwrap();
    db.update_task(
        &done.id,
        db::TaskUpdateShape::Complete {
            by: None,
            expected_version: done.version,
        },
    )
    .await
    .unwrap();
    let gone_id = new_id();
    db.create_task(new_task(&gone_id, &location, "Flood gone task", None))
        .await
        .unwrap();
    db.update_task(&gone_id, db::TaskUpdateShape::Delete { by: None })
        .await
        .unwrap();
    let other_id = new_id();
    let other_unit = format!("test-{}", new_id());
    db.create_task(new_task(&other_id, &other_unit, "Flood elsewhere", None))
        .await
        .unwrap();

    // An event in a calendar, and a reservation of named equipment for Sam.
    let calendar = db
        .create_calendar(&location, "Training", "blue", None)
        .await
        .unwrap();
    let event_id = new_id();
    db.create_calendar_event(db::NewCalendarEvent {
        id: &event_id,
        location_id: &location,
        calendar_id: Some(&calendar.id),
        title: "Chainsaw course",
        description: "Bring boots",
        timing: crate::calendar::Timing::AllDay {
            start: day("2026-03-01"),
            end: day("2026-03-01"),
        },
        recurrence: None,
        note_ids: &[],
        document_ids: &[],
        created_by: None,
    })
    .await
    .unwrap();
    let boat_id = new_id();
    db.create_equipment(db::NewEquipment {
        id: &boat_id,
        location_id: &location,
        equipment_type: "VEHICLE",
        name: "Flood Rescue Boat",
        description: "",
        status: "AVAILABLE",
        comment: "",
        photo_asset_ids: &[],
        note_ids: &[],
        document_ids: &[],
        created_by: None,
    })
    .await
    .unwrap();
    let equipment = [boat_id.clone()];
    let people = [sam.id.clone()];
    db.create_equipment_reservation(db::NewEquipmentReservation {
        location_id: &location,
        equipment_ids: &equipment,
        start_time: 1_900_000_000,
        end_time: 1_900_003_600,
        reserved_for_person_ids: &people,
        reserved_for_others: &EMPTY,
        description: "Exercise on the river",
        created_by: None,
    })
    .await
    .unwrap();

    // A meeting with a topic, and a deleted meeting whose topic can't be opened.
    let meeting = db
        .create_meeting(db::NewMeeting {
            location_id: &location,
            title: "Monthly meeting",
            description: "At the shed",
            starts_at: 1_800_000_000,
            created_by: None,
        })
        .await
        .unwrap();
    let topic_id = new_id();
    db.create_agenda_item(db::NewAgendaItem {
        id: &topic_id,
        meeting_id: &meeting.id,
        location_id: &location,
        text: "**Sandbag stock**\nWe have 200 left after the last flood",
        presenter: None,
        position: 1,
        task_ids: &[],
        equipment_ids: &[],
        on_call_role_ids: &[],
        calendar_event_ids: &[],
        reservation_ids: &[],
        photo_asset_ids: &[],
        note_ids: &[],
        document_ids: &[],
        created_by: None,
    })
    .await
    .unwrap();
    let old = db
        .create_meeting(db::NewMeeting {
            location_id: &location,
            title: "Old meeting",
            description: "",
            starts_at: 1_700_000_000,
            created_by: None,
        })
        .await
        .unwrap();
    let orphan_id = new_id();
    db.create_agenda_item(db::NewAgendaItem {
        id: &orphan_id,
        meeting_id: &old.id,
        location_id: &location,
        text: "Flood orphan topic",
        presenter: None,
        position: 1,
        task_ids: &[],
        equipment_ids: &[],
        on_call_role_ids: &[],
        calendar_event_ids: &[],
        reservation_ids: &[],
        photo_asset_ids: &[],
        note_ids: &[],
        document_ids: &[],
        created_by: None,
    })
    .await
    .unwrap();
    db.update_meeting(&old.id, db::MeetingUpdateShape::Delete { by: None })
        .await
        .unwrap();

    let found = find(&db, &location, "flood").await;
    // Open before done; nothing deleted or from the other unit.
    assert_eq!(
        titles(&found, SearchType::Task),
        ["Service Flood Boat", "Wash the flood truck"]
    );
    let tasks = &found.groups[0].results;
    assert!(!tasks[0].done && tasks[1].done);
    assert_eq!(tasks[0].context.as_deref(), Some("Vehicle checks"));
    assert_eq!(tasks[0].due_date.as_deref(), Some("2026-12-20"));
    assert!(tasks[1].completed_at.is_some());
    assert_eq!(
        titles(&found, SearchType::Reservation),
        ["Flood Rescue Boat"]
    );
    let topics = &found.groups[4];
    assert_eq!(titles(&found, SearchType::AgendaItem), ["Sandbag stock"]);
    assert_eq!(
        topics.results[0].context.as_deref(),
        Some("Monthly meeting")
    );
    assert_eq!(
        topics.results[0]
            .meeting_id
            .as_ref()
            .map(|id| id.to_string()),
        Some(meeting.id.clone())
    );
    // The match was in the topic's text, not its title, so there's an excerpt.
    let excerpt = topics.results[0].excerpt.as_ref().unwrap();
    assert!(excerpt.iter().any(|p| p.matched && p.text == "flood"));

    // Names held by other records: assignee, list, calendar, who it's for.
    assert_eq!(
        titles(&find(&db, &location, "oconnor").await, SearchType::Task),
        ["Service Flood Boat"]
    );
    assert_eq!(
        titles(&find(&db, &location, "vehicle").await, SearchType::Task),
        ["Service Flood Boat"]
    );
    let training = find(&db, &location, "training").await;
    assert_eq!(
        titles(&training, SearchType::CalendarEvent),
        ["Chainsaw course"]
    );
    assert_eq!(
        training.groups[1].results[0].start_date.as_deref(),
        Some("2026-03-01")
    );
    // March 2026 is over.
    assert!(training.groups[1].results[0].done);
    assert_eq!(
        titles(
            &find(&db, &location, "sam river").await,
            SearchType::Reservation
        ),
        ["Flood Rescue Boat"]
    );
    // Descriptions, and meetings.
    assert_eq!(
        titles(&find(&db, &location, "primer").await, SearchType::Task).len(),
        2
    );
    assert_eq!(
        titles(&find(&db, &location, "shed").await, SearchType::Meeting),
        ["Monthly meeting"]
    );

    // A limit, with `more`.
    let one = run(
        &db,
        std::slice::from_ref(&location),
        "flood",
        vec![SearchType::Task],
        1,
    )
    .await
    .unwrap();
    assert_eq!(one.groups.len(), 1);
    assert_eq!(one.groups[0].results.len(), 1);
    assert!(one.groups[0].more && !one.groups[0].truncated);

    // Too short to search: a group for each type, each empty.
    let short = find(&db, &location, "f").await;
    assert_eq!(short.groups.len(), 5);
    assert!(short.groups.iter().all(|g| g.results.is_empty()));
}
