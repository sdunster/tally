//! The offline change feed (`crate::record_sync`) against DynamoDB Local.

use super::*;
use crate::db::{LocationStore, MapStore, UserStore};
use crate::record_sync::{self, Page, Record, Request, Scope, SyncError, SyncType};

const KEY: &[u8] = b"test-key";

async fn page(
    db: &Handler,
    scope: &str,
    types: &[SyncType],
    cursor: Option<&str>,
    limit: usize,
) -> Result<Page, SyncError> {
    page_at(db, scope, types, cursor, limit, crate::clock::now_us()).await
}

async fn page_at(
    db: &Handler,
    scope: &str,
    types: &[SyncType],
    cursor: Option<&str>,
    limit: usize,
    now_us: u64,
) -> Result<Page, SyncError> {
    let scope = Scope::parse(scope).unwrap();
    let types = record_sync::normalise_types(scope, types);
    record_sync::sync_page(
        db,
        Request {
            scope,
            types: &types,
            cursor,
            limit,
            key: KEY,
            env: "test-",
            now_us,
        },
    )
    .await
}

fn ids(page: &Page) -> Vec<String> {
    page.records.iter().map(Record::id).collect()
}

fn removed(page: &Page) -> Vec<(SyncType, String)> {
    page.removed
        .iter()
        .map(|r| (r.sync_type, r.id.clone()))
        .collect()
}

/// Reads on from `cursor` until there's nothing more, gathering every page.
async fn drain(
    db: &Handler,
    scope: &str,
    types: &[SyncType],
    cursor: &str,
    limit: usize,
) -> (Vec<Page>, String) {
    let mut pages = Vec::new();
    let mut cursor = cursor.to_string();
    loop {
        let p = page(db, scope, types, Some(&cursor), limit).await.unwrap();
        cursor = p.next_cursor.clone();
        let more = p.has_more;
        pages.push(p);
        if !more {
            return (pages, cursor);
        }
    }
}

/// A snapshot pages through each type, then the feed sends what changed: an edit, a
/// delete, someone leaving and a member's new mobile number, each once.
#[tokio::test]
async fn snapshot_then_changes_in_dynamodb_local() {
    let Some(db) = audit::local_handler().await else {
        return;
    };
    let location = format!("test-{}", new_id());
    let instance = format!("test-{}", new_id());
    let mut people = Vec::new();
    for name in ["Alex Ng", "Sam Lee"] {
        let user = db
            .create_user(&format!("{}@example.com", new_id()), false)
            .await
            .unwrap();
        let person = db.create_person(&user.id, &instance, name).await.unwrap();
        db.add_location_member(
            &db::LocationMember {
                location_id: location.clone(),
                person_id: person.id.clone(),
                user_id: user.id.clone(),
                instance_id: instance.clone(),
                role: db::LocationRole::Member,
                created_at: 1,
                updated_at: 1,
            },
            None,
        )
        .await
        .unwrap();
        people.push(person);
    }
    let kept = db.create_map_layer(&location, "Roads", None).await.unwrap();
    let doomed = db
        .create_map_layer(&location, "Floods", None)
        .await
        .unwrap();
    // Another unit's layer stays out of this one's feed.
    let elsewhere = db
        .create_map_layer(&format!("test-{}", new_id()), "Other", None)
        .await
        .unwrap();
    let types = [SyncType::MapLayer, SyncType::Member];

    // A snapshot one record at a time: members first, then layers, each by ID.
    let mut cursor: Option<String> = None;
    let mut sent = Vec::new();
    let mut pages = 0;
    loop {
        let p = page(&db, &location, &types, cursor.as_deref(), 1)
            .await
            .unwrap();
        assert!(p.records.len() <= 1 && p.removed.is_empty());
        sent.extend(ids(&p));
        cursor = Some(p.next_cursor.clone());
        pages += 1;
        assert!(p.has_more, "a snapshot carries on into the feed");
        if p.snapshot_complete {
            break;
        }
        assert!(pages < 10);
    }
    let mut members: Vec<String> = people
        .iter()
        .map(|p| record_sync::member_record_id(&location, &p.id))
        .collect();
    members.sort();
    let mut layers = vec![kept.id.clone(), doomed.id.clone()];
    layers.sort();
    assert_eq!(sent, [members.clone(), layers].concat());
    assert!(!sent.contains(&elsewhere.id));

    // Straight after, the overlap sends the recent creations again, which is harmless,
    // and nothing is removed.
    let (after, cursor) = drain(&db, &location, &types, cursor.as_deref().unwrap(), 100).await;
    assert!(after.iter().all(|p| p.removed.is_empty()));

    db.update_map_layer(
        &kept.id,
        db::MapLayerUpdateShape::Name { name: "Main roads" },
    )
    .await
    .unwrap();
    db.update_map_layer(&doomed.id, db::MapLayerUpdateShape::Delete)
        .await
        .unwrap();
    db.delete_location_member(&location, &people[1].id)
        .await
        .unwrap();
    db.update_person(
        &people[0].id,
        db::PersonUpdate {
            mobile: Some(Some("0400 000 000")),
            ..Default::default()
        },
    )
    .await
    .unwrap();

    let (changes, _) = drain(&db, &location, &types, &cursor, 100).await;
    let records: Vec<&Record> = changes.iter().flat_map(|p| &p.records).collect();
    let gone: Vec<(SyncType, String)> = changes.iter().flat_map(removed).collect();
    let layer = records
        .iter()
        .find_map(|r| match r {
            Record::MapLayer(l) if l.id == kept.id => Some(l),
            _ => None,
        })
        .expect("the renamed layer");
    assert_eq!(layer.name, "Main roads");
    let alex = records
        .iter()
        .find_map(|r| match r {
            Record::Member(m) if m.person_id == people[0].id => Some(m),
            _ => None,
        })
        .expect("the member with a new number");
    assert_eq!(alex.mobile.as_deref(), Some("0400 000 000"));
    assert!(gone.contains(&(SyncType::MapLayer, doomed.id.clone())));
    assert!(gone.contains(&(
        SyncType::Member,
        record_sync::member_record_id(&location, &people[1].id)
    )));
    // Each record once a page, however often it changed.
    for p in &changes {
        let mut all: Vec<String> = ids(p);
        all.extend(p.removed.iter().map(|r| r.id.clone()));
        let n = all.len();
        all.sort();
        all.dedup();
        assert_eq!(all.len(), n);
    }
    // Nothing removed is also sent as live.
    for (_, id) in &gone {
        assert!(!records.iter().any(|r| &r.id() == id));
    }

    // A page of one carries on exactly where it stopped.
    let (one_at_a_time, _) = drain(&db, &location, &types, &cursor, 1).await;
    assert!(one_at_a_time.len() > 1);
    assert!(
        one_at_a_time
            .iter()
            .all(|p| p.records.len() + p.removed.len() <= 1)
    );
}

/// A cursor only works for the scope, types and environment it was made for.
#[tokio::test]
async fn cursors_are_checked_in_dynamodb_local() {
    let Some(db) = audit::local_handler().await else {
        return;
    };
    let location = format!("test-{}", new_id());
    let types = [SyncType::MapPin];
    let first = page(&db, &location, &types, None, 10).await.unwrap();
    assert!(first.snapshot_complete && first.records.is_empty());
    let cursor = first.next_cursor;

    assert!(
        page(&db, &location, &types, Some(&cursor), 10)
            .await
            .is_ok()
    );
    let expired = |r: Result<Page, SyncError>| matches!(r, Err(SyncError::CursorExpired));
    assert!(expired(
        page(
            &db,
            &format!("test-{}", new_id()),
            &types,
            Some(&cursor),
            10
        )
        .await
    ));
    assert!(expired(
        page(
            &db,
            &location,
            &[SyncType::MapPin, SyncType::Member],
            Some(&cursor),
            10
        )
        .await
    ));
    assert!(expired(
        page(&db, &location, &types, Some("forged.cursor"), 10).await
    ));
    // Another environment's cursor.
    let scope = Scope::Location(&location);
    let other_env = record_sync::sync_page(
        &db,
        Request {
            scope,
            types: &types,
            cursor: Some(&cursor),
            limit: 10,
            key: KEY,
            env: "prod-",
            now_us: crate::clock::now_us(),
        },
    )
    .await;
    assert!(expired(other_env));
}

/// An event that reaches the index late, with a sort key just before the cursor, is still
/// picked up; one from well before isn't sent again.
#[tokio::test]
async fn a_late_event_inside_the_overlap_is_read_in_dynamodb_local() {
    let Some(db) = audit::local_handler().await else {
        return;
    };
    use crate::db::AuditStore;
    let location = format!("test-{}", new_id());
    let late = db.create_map_layer(&location, "Late", None).await.unwrap();
    let old = db.create_map_layer(&location, "Old", None).await.unwrap();
    let types = [SyncType::MapLayer];
    // A snapshot whose clock is ten minutes ahead, so the layers' own creation events fall
    // well before its cursor and only the events below are near it.
    let ahead = crate::clock::now_us() + 10 * record_sync::OVERLAP_US;
    let snapshot = page_at(&db, &location, &types, None, 10, ahead)
        .await
        .unwrap();
    assert!(snapshot.snapshot_complete);
    let cursor = snapshot.next_cursor;
    let (pages, _) = drain(&db, &location, &types, &cursor, 100).await;
    assert!(pages.iter().all(|p| p.records.is_empty()));

    let now = ahead;
    let event = |layer: &db::MapLayer, at_us: u64| db::AuditEvent {
        id: new_id(),
        location_id: Some(location.clone()),
        scope: Some(location.clone()),
        at_us,
        entity_type: "map_layer".into(),
        entity_id: layer.id.clone(),
        entity_version: 1,
        action: "updated".into(),
        label: layer.name.clone(),
        changes: Vec::new(),
        comment: None,
        actor_person_id: None,
        actor_user_id: None,
        via: None,
        ip: None,
    };
    db.import_audit_events(&[
        event(&late, now - 30_000_000),
        event(&old, now - 3 * record_sync::OVERLAP_US),
    ])
    .await
    .unwrap();

    let (pages, _) = drain(&db, &location, &types, &cursor, 100).await;
    let sent: Vec<String> = pages.iter().flat_map(ids).collect();
    assert!(sent.contains(&late.id), "{sent:?}");
    assert!(!sent.contains(&old.id), "{sent:?}");
}
