//! `Query.search`: the records the app's offline copy doesn't hold (tasks, completed ones
//! included, calendar events, equipment reservations, meetings and their agenda topics),
//! searched on the server. Each unit's rows are read newest first, at most
//! [`MAX_ROWS`] of each type, and matched here by `crate::search`'s rules, which are the
//! phone's. See `plans/server-search.md`.

use anyhow::Result;
use async_graphql::{Context, Enum, ID, SimpleObject};
use chrono::NaiveDate;
use std::cmp::Reverse;
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::Instant;

use super::auth::require_member_location;
use crate::app::{App, HasDb};
use crate::calendar::{self, Timing};
use crate::db;
use crate::search::{self, Fields, Hit, Term};

/// The most rows of one type read from one unit for a search: the newest. Past this,
/// older ones aren't searched, and the group says so (`truncated`).
pub const MAX_ROWS: usize = 2000;
/// Results of each type when the caller doesn't say.
pub const DEFAULT_LIMIT: usize = 5;
/// The most results of each type a search may ask for.
pub const MAX_LIMIT: usize = 50;

/// A kind of record `search` finds.
#[derive(Enum, Copy, Clone, Eq, PartialEq, Hash, Debug)]
pub enum SearchType {
    /// Open and completed. Opens as `Query.task`.
    Task,
    /// Opens as `Query.calendarEvent`.
    CalendarEvent,
    /// An equipment reservation. Opens as `Query.equipmentReservation`.
    Reservation,
    /// A meeting in Agendas. Opens as `Query.meeting`.
    Meeting,
    /// A topic on a meeting's agenda. Opens as its meeting, at the topic.
    AgendaItem,
}

impl SearchType {
    const ALL: [SearchType; 5] = [
        SearchType::Task,
        SearchType::CalendarEvent,
        SearchType::Reservation,
        SearchType::Meeting,
        SearchType::AgendaItem,
    ];
}

/// A stretch of a result's text, and whether it is a word that matched.
#[derive(SimpleObject, Clone, Debug, PartialEq, Eq)]
pub struct ExcerptPart {
    pub text: String,
    pub matched: bool,
}

/// One record that matched.
#[derive(SimpleObject, Clone, Debug)]
pub struct SearchResult {
    #[graphql(name = "type")]
    pub result_type: SearchType,
    pub id: ID,
    pub location_id: ID,
    /// One line: a task's or event's title, the equipment a reservation is for, a
    /// meeting's title, or the first line of a topic.
    pub title: String,
    /// What tells it from others like it: a task's list, an event's calendar, who a
    /// reservation is for, or the meeting a topic is in. Null when there is none.
    pub context: Option<String>,
    /// The part of its longer text that matched, with the matching words marked. Null
    /// when the title had every word.
    pub excerpt: Option<Vec<ExcerptPart>>,
    /// A task completed, a meeting (or a topic's meeting) finished, or an event or
    /// reservation over.
    pub done: bool,
    /// When it starts, Unix seconds: a reservation, a meeting, a topic's meeting, or a
    /// timed event's occurrence (the next, or the last when they're over).
    pub start_time: Option<i64>,
    /// When a reservation or a timed event's occurrence ends, Unix seconds.
    pub end_time: Option<i64>,
    /// An all-day event occurrence's first date, `YYYY-MM-DD`.
    pub start_date: Option<String>,
    /// An all-day event occurrence's last date, inclusive.
    pub end_date: Option<String>,
    /// The day a task is due, `YYYY-MM-DD` (Sydney).
    pub due_date: Option<String>,
    /// When a task was completed, Unix seconds.
    pub completed_at: Option<i64>,
    /// The meeting a topic is in.
    pub meeting_id: Option<ID>,
}

/// One type's best matches.
#[derive(SimpleObject, Debug)]
pub struct SearchGroup {
    #[graphql(name = "type")]
    pub group_type: SearchType,
    /// The best first: those with more of the words in their title, then open or still
    /// to come before done or past, then the nearest in time.
    pub results: Vec<SearchResult>,
    /// There are more matches than `results`: ask again with a higher `limit`.
    pub more: bool,
    /// A unit had more of these than are searched, so older ones weren't.
    pub truncated: bool,
}

#[derive(SimpleObject, Debug)]
pub struct SearchResults {
    /// One for each type asked for, in the order asked, empty ones included.
    pub groups: Vec<SearchGroup>,
}

/// A match, with what it ranks by.
struct Ranked {
    result: SearchResult,
    in_title: usize,
    /// When it's at, Unix seconds, for "nearest in time".
    at: u64,
}

/// One type's rows from one unit, and whether there were more than [`MAX_ROWS`].
struct Rows<T> {
    rows: Vec<T>,
    truncated: bool,
}

fn capped<T>(mut rows: Vec<T>) -> Rows<T> {
    let truncated = rows.len() > MAX_ROWS;
    rows.truncate(MAX_ROWS);
    Rows { rows, truncated }
}

/// Everything read from one unit.
#[derive(Default)]
struct Unit {
    tasks: Option<Rows<db::Task>>,
    events: Option<Rows<db::CalendarEvent>>,
    reservations: Option<Rows<db::EquipmentReservation>>,
    meetings: Option<Rows<db::Meeting>>,
    topics: Option<Rows<db::AgendaItem>>,
    /// Names of the unit's task lists, calendars and equipment, by ID.
    names: HashMap<String, String>,
}

impl Unit {
    fn read_count(&self) -> usize {
        self.tasks.as_ref().map_or(0, |r| r.rows.len())
            + self.events.as_ref().map_or(0, |r| r.rows.len())
            + self.reservations.as_ref().map_or(0, |r| r.rows.len())
            + self.meetings.as_ref().map_or(0, |r| r.rows.len())
            + self.topics.as_ref().map_or(0, |r| r.rows.len())
    }
}

/// Reads one unit's rows of the types asked for, and the names they refer to, all at once.
async fn read_unit<D: db::Handler>(
    db: &D,
    location_id: &str,
    types: &[SearchType],
) -> Result<Unit> {
    let wants = |t| types.contains(&t);
    let (tasks, events, reservations, meetings, topics) = tokio::try_join!(
        async {
            if !wants(SearchType::Task) {
                return Ok::<_, anyhow::Error>((None, vec![]));
            }
            let (rows, lists) = tokio::try_join!(
                db.list_recent_tasks(location_id, MAX_ROWS + 1),
                db.list_task_lists(location_id),
            )?;
            Ok((
                Some(capped(rows)),
                lists.into_iter().map(|l| (l.id, l.name)).collect(),
            ))
        },
        async {
            if !wants(SearchType::CalendarEvent) {
                return Ok((None, vec![]));
            }
            let (rows, calendars) = tokio::try_join!(
                db.list_recent_calendar_events(location_id, MAX_ROWS + 1),
                db.list_calendars(location_id),
            )?;
            Ok((
                Some(capped(rows)),
                calendars.into_iter().map(|c| (c.id, c.name)).collect(),
            ))
        },
        async {
            if !wants(SearchType::Reservation) {
                return Ok((None, vec![]));
            }
            let (rows, equipment) = tokio::try_join!(
                db.list_recent_equipment_reservations(location_id, MAX_ROWS + 1),
                db.list_equipment(location_id),
            )?;
            Ok((
                Some(capped(rows)),
                equipment.into_iter().map(|e| (e.id, e.name)).collect(),
            ))
        },
        async {
            if !wants(SearchType::Meeting) {
                return Ok(None);
            }
            let rows = db
                .list_meetings(location_id, None, None, true, MAX_ROWS + 1)
                .await?;
            Ok(Some(capped(rows)))
        },
        async {
            if !wants(SearchType::AgendaItem) {
                return Ok(None);
            }
            let rows = db
                .list_recent_agenda_items(location_id, MAX_ROWS + 1)
                .await?;
            Ok(Some(capped(rows)))
        },
    )?;
    Ok(Unit {
        tasks: tasks.0,
        events: events.0,
        reservations: reservations.0,
        meetings,
        topics,
        names: tasks
            .1
            .into_iter()
            .chain(events.1)
            .chain(reservations.1)
            .collect(),
    })
}

/// The names of the members and contacts the units' rows name, and the meetings their
/// topics are in, each looked up once.
struct Lookups {
    people: HashMap<String, String>,
    contacts: HashMap<String, String>,
    meetings: HashMap<String, db::Meeting>,
}

impl Lookups {
    fn name(&self, party: &db::Party) -> Option<String> {
        match party {
            db::Party::Person(id) => self.people.get(id).cloned(),
            db::Party::Contact(id) => self.contacts.get(id).cloned(),
            db::Party::Text(t) => Some(t.clone()).filter(|t| !t.trim().is_empty()),
        }
    }

    fn names(&self, people: &[String], others: &db::Others) -> Vec<String> {
        crate::parties::join(people, others)
            .iter()
            .filter_map(|p| self.name(p))
            .collect()
    }
}

async fn look_up<D: db::Handler>(db: &D, units: &[(String, Unit)]) -> Result<Lookups> {
    let mut named: Vec<db::Party> = Vec::new();
    let mut meeting_ids: HashSet<String> = HashSet::new();
    for (_, unit) in units {
        for t in unit.tasks.iter().flat_map(|r| &r.rows) {
            named.extend(crate::parties::join(&t.assignee_ids, &t.assignee_others));
        }
        for r in unit.reservations.iter().flat_map(|r| &r.rows) {
            named.extend(crate::parties::join(
                &r.reserved_for_person_ids,
                &r.reserved_for_others,
            ));
        }
        for i in unit.topics.iter().flat_map(|r| &r.rows) {
            named.extend(i.presenter.clone());
            meeting_ids.insert(i.meeting_id.clone());
        }
    }
    let (mut person_ids, others) = crate::parties::split(&named);
    person_ids.sort();
    person_ids.dedup();
    let mut contact_ids = others.contact_ids;
    contact_ids.sort();
    contact_ids.dedup();
    let mut meeting_ids: Vec<String> = meeting_ids.into_iter().collect();
    meeting_ids.sort();

    let (people, contacts, meetings) = tokio::try_join!(
        async {
            if person_ids.is_empty() {
                return Ok::<_, anyhow::Error>(HashMap::new());
            }
            Ok(db
                .get_persons(&person_ids)
                .await?
                .into_iter()
                .flatten()
                .filter(|p| p.deleted.is_none() && !p.name.is_empty())
                .map(|p| (p.id, p.name))
                .collect())
        },
        async {
            if contact_ids.is_empty() {
                return Ok(HashMap::new());
            }
            Ok(db
                .get_shared_contacts(&contact_ids)
                .await?
                .into_iter()
                .flatten()
                .filter(|c| c.deleted.is_none())
                .map(|c| (c.id, c.name))
                .collect())
        },
        async {
            if meeting_ids.is_empty() {
                return Ok(HashMap::new());
            }
            Ok(db
                .get_meetings(&meeting_ids)
                .await?
                .into_iter()
                .flatten()
                .filter(|m| m.deleted.is_none())
                .map(|m| (m.id.clone(), m))
                .collect())
        },
    )?;
    Ok(Lookups {
        people,
        contacts,
        meetings,
    })
}

fn excerpt(hit: &Hit) -> Option<Vec<ExcerptPart>> {
    hit.excerpt.as_ref().map(|parts| {
        parts
            .iter()
            .map(|p| ExcerptPart {
                text: p.text.clone(),
                matched: p.matched,
            })
            .collect()
    })
}

/// Sydney midnight at the start of `d`, Unix seconds.
fn day_starts(d: NaiveDate) -> u64 {
    calendar::sort_time(Timing::AllDay { start: d, end: d })
}

fn blank(result_type: SearchType, id: &str, location_id: &str, title: String) -> SearchResult {
    SearchResult {
        result_type,
        id: ID(id.to_string()),
        location_id: ID(location_id.to_string()),
        title,
        context: None,
        excerpt: None,
        done: false,
        start_time: None,
        end_time: None,
        start_date: None,
        end_date: None,
        due_date: None,
        completed_at: None,
        meeting_id: None,
    }
}

/// What the time now is, for ranking and for what's over.
#[derive(Clone, Copy)]
struct Now {
    secs: u64,
    today: NaiveDate,
}

fn match_tasks(terms: &[Term], unit: &Unit, look: &Lookups, out: &mut Vec<Ranked>) {
    for t in unit.tasks.iter().flat_map(|r| &r.rows) {
        let list = t
            .list_id
            .as_ref()
            .and_then(|id| unit.names.get(id))
            .cloned();
        let assignees = look.names(&t.assignee_ids, &t.assignee_others);
        let mut keywords: Vec<&str> = assignees.iter().map(String::as_str).collect();
        keywords.extend(list.as_deref());
        let fields = Fields {
            title: &t.title,
            keywords,
            body: t.description.as_deref().unwrap_or(""),
        };
        let Some(hit) = search::matches(terms, &fields) else {
            continue;
        };
        let at = match (t.open, t.due_date) {
            (false, _) => t.completed_at.unwrap_or(t.updated_at),
            (true, Some(due)) => day_starts(due),
            (true, None) => t.created_at,
        };
        let mut result = blank(SearchType::Task, &t.id, &t.location_id, t.title.clone());
        result.context = list;
        result.excerpt = excerpt(&hit);
        result.done = !t.open;
        result.due_date = t.due_date.map(crate::tasks::format_date);
        result.completed_at = t.completed_at.map(|c| c as i64);
        out.push(Ranked {
            result,
            in_title: hit.in_title,
            at,
        });
    }
}

fn match_events(terms: &[Term], unit: &Unit, now: Now, out: &mut Vec<Ranked>) {
    for e in unit.events.iter().flat_map(|r| &r.rows) {
        let calendar_name = e
            .calendar_id
            .as_ref()
            .and_then(|id| unit.names.get(id))
            .cloned();
        let fields = Fields {
            title: &e.title,
            keywords: calendar_name.as_deref().into_iter().collect(),
            body: &e.description,
        };
        let Some(hit) = search::matches(terms, &fields) else {
            continue;
        };
        // The next occurrence, or once they're all over, the last.
        let mut occurrence = calendar::occurrence_from(e.timing, e.recurrence, now.secs);
        let over = |t: Timing| match t {
            Timing::Timed { end, .. } => end <= now.secs,
            Timing::AllDay { end, .. } => end < now.today,
        };
        if over(occurrence) && e.recurrence.is_some() {
            let start = calendar::sort_time(e.timing);
            if let Some(last) =
                calendar::occurrences(e.timing, e.recurrence, start, now.secs, usize::MAX)
                    .into_iter()
                    .rfind(|t| over(*t))
            {
                occurrence = last;
            }
        }
        let mut result = blank(
            SearchType::CalendarEvent,
            &e.id,
            &e.location_id,
            e.title.clone(),
        );
        result.context = calendar_name;
        result.excerpt = excerpt(&hit);
        result.done = over(occurrence);
        match occurrence {
            Timing::Timed { start, end } => {
                result.start_time = Some(start as i64);
                result.end_time = Some(end as i64);
            }
            Timing::AllDay { start, end } => {
                result.start_date = Some(crate::tasks::format_date(start));
                result.end_date = Some(crate::tasks::format_date(end));
            }
        }
        out.push(Ranked {
            result,
            in_title: hit.in_title,
            at: calendar::sort_time(occurrence),
        });
    }
}

fn match_reservations(
    terms: &[Term],
    unit: &Unit,
    look: &Lookups,
    now: Now,
    out: &mut Vec<Ranked>,
) {
    for r in unit.reservations.iter().flat_map(|r| &r.rows) {
        let mut equipment: Vec<&str> = r
            .equipment_ids
            .iter()
            .filter_map(|id| unit.names.get(id).map(String::as_str))
            .collect();
        equipment.sort_by_key(|n| n.to_lowercase());
        let title = if equipment.is_empty() {
            "Reservation".to_string()
        } else {
            equipment.join(", ")
        };
        let who = look.names(&r.reserved_for_person_ids, &r.reserved_for_others);
        let fields = Fields {
            title: &title,
            keywords: who.iter().map(String::as_str).collect(),
            body: &r.description,
        };
        let Some(hit) = search::matches(terms, &fields) else {
            continue;
        };
        let mut result = blank(SearchType::Reservation, &r.id, &r.location_id, title);
        result.context = Some(who.join(", ")).filter(|w| !w.is_empty());
        result.excerpt = excerpt(&hit);
        result.done = r.end_time <= now.secs;
        result.start_time = Some(r.start_time as i64);
        result.end_time = Some(r.end_time as i64);
        out.push(Ranked {
            result,
            in_title: hit.in_title,
            at: r.start_time,
        });
    }
}

fn match_meetings(terms: &[Term], unit: &Unit, out: &mut Vec<Ranked>) {
    for m in unit.meetings.iter().flat_map(|r| &r.rows) {
        let fields = Fields {
            title: &m.title,
            keywords: vec![],
            body: &m.description,
        };
        let Some(hit) = search::matches(terms, &fields) else {
            continue;
        };
        let mut result = blank(SearchType::Meeting, &m.id, &m.location_id, m.title.clone());
        result.excerpt = excerpt(&hit);
        result.done = m.finished_at.is_some();
        result.start_time = Some(m.starts_at as i64);
        out.push(Ranked {
            result,
            in_title: hit.in_title,
            at: m.starts_at,
        });
    }
}

fn match_topics(terms: &[Term], unit: &Unit, look: &Lookups, out: &mut Vec<Ranked>) {
    for i in unit.topics.iter().flat_map(|r| &r.rows) {
        // A topic of a deleted meeting can't be opened.
        let Some(meeting) = look
            .meetings
            .get(&i.meeting_id)
            .filter(|m| m.location_id == i.location_id)
        else {
            continue;
        };
        let text = search::plain_text(&i.text);
        let title = search::first_line(&text);
        let body = text
            .trim_start()
            .strip_prefix(title)
            .unwrap_or(&text)
            .trim_start();
        let presenter = i.presenter.as_ref().and_then(|p| look.name(p));
        let shown = if title.is_empty() {
            "Topic".to_string()
        } else {
            title.to_string()
        };
        let fields = Fields {
            title,
            keywords: presenter.as_deref().into_iter().collect(),
            body,
        };
        let Some(hit) = search::matches(terms, &fields) else {
            continue;
        };
        let mut result = blank(SearchType::AgendaItem, &i.id, &i.location_id, shown);
        result.context = Some(meeting.title.clone());
        result.excerpt = excerpt(&hit);
        result.done = meeting.finished_at.is_some();
        result.start_time = Some(meeting.starts_at as i64);
        result.meeting_id = Some(ID(meeting.id.clone()));
        out.push(Ranked {
            result,
            in_title: hit.in_title,
            at: meeting.starts_at,
        });
    }
}

/// The best first: more of the words in the title, then not done, then nearest to now,
/// then by title.
fn rank(found: &mut [Ranked], now: u64) {
    found.sort_by_cached_key(|r| {
        (
            Reverse(r.in_title),
            r.result.done,
            r.at.abs_diff(now),
            r.result.title.to_lowercase(),
            r.result.id.to_string(),
        )
    });
}

/// Body of `Query.search`.
pub(super) async fn search<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_ids: Vec<ID>,
    text: &str,
    types: Option<Vec<SearchType>>,
    limit: Option<i32>,
) -> Result<SearchResults> {
    let mut seen = HashSet::new();
    let location_ids: Vec<String> = location_ids
        .into_iter()
        .map(|id| id.0)
        .filter(|id| seen.insert(id.clone()))
        .collect();
    for id in &location_ids {
        require_member_location(ctx, id, "Only available in Tally")?;
    }
    let types = types.unwrap_or_else(|| SearchType::ALL.to_vec());
    let limit = limit.map_or(DEFAULT_LIMIT, |l| (l.max(1) as usize).min(MAX_LIMIT));
    let app = ctx.data_unchecked::<Arc<A>>();
    run(app.db(), &location_ids, text, types, limit).await
}

/// The search itself, for units the caller is known to be in.
pub async fn run<D: db::Handler>(
    db: &D,
    location_ids: &[String],
    text: &str,
    mut types: Vec<SearchType>,
    limit: usize,
) -> Result<SearchResults> {
    let mut seen = HashSet::new();
    types.retain(|t| seen.insert(*t));
    let terms = search::terms(text);
    if terms.is_empty() || location_ids.is_empty() {
        return Ok(SearchResults {
            groups: types
                .into_iter()
                .map(|t| SearchGroup {
                    group_type: t,
                    results: vec![],
                    more: false,
                    truncated: false,
                })
                .collect(),
        });
    }

    let started = Instant::now();
    // Every unit at once: each is a handful of small queries.
    let units = futures_util::future::try_join_all(location_ids.iter().map(|id| {
        let types = &types;
        async move { Ok::<_, anyhow::Error>((id.clone(), read_unit(db, id, types).await?)) }
    }))
    .await?;
    let look = look_up(db, &units).await?;
    let now = Now {
        secs: crate::clock::now_sec(),
        today: crate::tasks::today_sydney(),
    };

    let mut groups = Vec::new();
    for t in &types {
        let mut found = Vec::new();
        let mut truncated = false;
        for (_, unit) in &units {
            match t {
                SearchType::Task => {
                    truncated |= unit.tasks.as_ref().is_some_and(|r| r.truncated);
                    match_tasks(&terms, unit, &look, &mut found);
                }
                SearchType::CalendarEvent => {
                    truncated |= unit.events.as_ref().is_some_and(|r| r.truncated);
                    match_events(&terms, unit, now, &mut found);
                }
                SearchType::Reservation => {
                    truncated |= unit.reservations.as_ref().is_some_and(|r| r.truncated);
                    match_reservations(&terms, unit, &look, now, &mut found);
                }
                SearchType::Meeting => {
                    truncated |= unit.meetings.as_ref().is_some_and(|r| r.truncated);
                    match_meetings(&terms, unit, &mut found);
                }
                SearchType::AgendaItem => {
                    truncated |= unit.topics.as_ref().is_some_and(|r| r.truncated);
                    match_topics(&terms, unit, &look, &mut found);
                }
            }
        }
        rank(&mut found, now.secs);
        let more = found.len() > limit;
        found.truncate(limit);
        groups.push(SearchGroup {
            group_type: *t,
            results: found.into_iter().map(|r| r.result).collect(),
            more,
            truncated,
        });
    }

    // How costly searches are, without what was searched for.
    tracing::info!(
        units = units.len(),
        rows = units.iter().map(|(_, u)| u.read_count()).sum::<usize>(),
        ms = started.elapsed().as_millis() as u64,
        "search"
    );
    Ok(SearchResults { groups })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ranked(title: &str, in_title: usize, done: bool, at: u64) -> Ranked {
        let mut result = blank(SearchType::Task, title, "loc", title.to_string());
        result.done = done;
        Ranked {
            result,
            in_title,
            at,
        }
    }

    #[test]
    fn ranks_by_title_then_open_then_nearest() {
        let now = 1_000_000;
        let mut found = vec![
            ranked("far open", 1, false, now + 900),
            ranked("done", 1, true, now),
            ranked("body only", 0, false, now),
            ranked("near open", 1, false, now - 10),
        ];
        rank(&mut found, now);
        let order: Vec<&str> = found.iter().map(|r| r.result.title.as_str()).collect();
        assert_eq!(order, ["near open", "far open", "done", "body only"]);
    }

    #[test]
    fn caps_rows_and_says_so() {
        let r = capped((0..MAX_ROWS + 1).collect::<Vec<_>>());
        assert!(r.truncated);
        assert_eq!(r.rows.len(), MAX_ROWS);
        let r = capped((0..3).collect::<Vec<_>>());
        assert!(!r.truncated);
    }
}
