//! The rules behind a meeting's exported minutes ("Agendas"), kept free of I/O so they
//! can be tested on plain data. See `graphql::meeting_minutes` for how the data is
//! gathered and `Meeting.minutes` in `graphql::meetings` for the field.
//!
//! The output is Markdown limited to what Tally's note renderer understands
//! (`src/notes/markdown` there): a `# ` heading, paragraphs (a single newline is a line
//! break), `- ` lists with one nested level, `**bold**` and backslash escapes. It also
//! reads as plain text when pasted into an email.
//!
//! ```text
//! # Monthly unit meeting
//!
//! Test A Unit · Wed 18 Nov 2026, 7:32–8:41 pm
//!
//! - Vehicle servicing
//!   - Task: Book service — Bob Brown, due 21 Nov 2026
//!   - Equipment: KMA56 — Has an issue
//!   - 2 photos – view them in the Tally photos app
//! - Christmas BBQ
//!
//!   Sat 13 Dec.
//! ```
//!
//! It is laid out as the web app's meeting page is: a bullet for each topic in agenda
//! order with its text, and what is linked to it nested below in the order the page shows
//! it. Whose topic it is isn't shown. User text is escaped so
//! it cannot become structure of its own; a topic's text is the exception, kept as the
//! Markdown the member wrote, indented into its bullet, with its headings made bold (an
//! indented heading isn't one to Tally's renderer).

use chrono::{DateTime, Utc};
use chrono_tz::Australia::Sydney;

use crate::equipment::EquipmentStatus;

/// Everything the minutes show, already resolved to plain text.
#[derive(Clone, Debug, Default)]
pub struct MinutesInput {
    pub title: String,
    pub unit_name: String,
    /// From [`format_when`].
    pub when: String,
    /// Plain text; empty when none.
    pub description: String,
    /// In agenda order.
    pub items: Vec<MinutesItem>,
}

#[derive(Clone, Debug, Default)]
pub struct MinutesItem {
    /// Markdown, as written; empty when none.
    pub text: String,
    pub tasks: Vec<MinutesTask>,
    pub equipment: Vec<MinutesEquipment>,
    pub on_call: Vec<MinutesRole>,
    pub events: Vec<MinutesEvent>,
    pub reservations: Vec<MinutesReservation>,
    /// The titles of notes and documents.
    pub documents: Vec<String>,
    pub photo_count: usize,
}

#[derive(Clone, Debug, Default)]
pub struct MinutesTask {
    pub title: String,
    pub assignees: Vec<String>,
    /// A formatted date.
    pub due: Option<String>,
    pub done: bool,
}

#[derive(Clone, Debug, Default)]
pub struct MinutesEquipment {
    pub name: String,
    /// A label such as "Has an issue"; absent when it is in service, as on the page.
    pub status: Option<String>,
}

#[derive(Clone, Debug, Default)]
pub struct MinutesRole {
    pub name: String,
    pub primary: Option<String>,
    pub secondaries: Vec<String>,
}

#[derive(Clone, Debug, Default)]
pub struct MinutesEvent {
    pub title: String,
    /// From [`format_timing`].
    pub when: String,
    /// When it starts, to sort by.
    pub at: u64,
}

#[derive(Clone, Debug, Default)]
pub struct MinutesReservation {
    /// The names of what is reserved.
    pub equipment: Vec<String>,
    pub reserved_for: Vec<String>,
    /// From [`format_span`].
    pub when: String,
    /// When it starts, to sort by.
    pub at: u64,
}

/// An equipment status as people read it, as Tally labels it. An unknown stored value is
/// shown as it is.
pub fn equipment_status_label(status: &str) -> String {
    match EquipmentStatus::parse(status) {
        Some(EquipmentStatus::InService) => "In service".to_string(),
        Some(EquipmentStatus::HasIssue) => "Has an issue".to_string(),
        Some(EquipmentStatus::OutOfService) => "Out of service".to_string(),
        Some(EquipmentStatus::Missing) => "Missing".to_string(),
        Some(EquipmentStatus::Borrowed) => "Borrowed".to_string(),
        None => status.to_string(),
    }
}

/// A date for a task's due day, e.g. "21 Nov 2026".
pub fn format_due(d: chrono::NaiveDate) -> String {
    d.format("%-d %b %Y").to_string()
}

fn sydney(t: u64) -> DateTime<chrono_tz::Tz> {
    DateTime::<Utc>::from_timestamp(t as i64, 0)
        .unwrap_or_default()
        .with_timezone(&Sydney)
}

fn day(t: u64) -> String {
    sydney(t).format("%a %-d %b %Y").to_string()
}

fn clock(t: u64) -> String {
    sydney(t).format("%-I:%M %P").to_string()
}

/// When the meeting is or was, in Sydney time: "Planned for Wed 18 Nov 2026, 7:30 pm",
/// "In progress since Wed 18 Nov 2026, 7:32 pm" or "Wed 18 Nov 2026, 7:32–8:41 pm" (the
/// shared am/pm is shown once; a meeting that ends on another day shows both dates).
/// `started_at` is kept when a meeting is reopened and so is what counts, not
/// `starts_at`, once it has begun.
pub fn format_when(starts_at: u64, started_at: Option<u64>, finished_at: Option<u64>) -> String {
    match (started_at, finished_at) {
        (None, _) => format!("Planned for {}, {}", day(starts_at), clock(starts_at)),
        (Some(s), None) => format!("In progress since {}, {}", day(s), clock(s)),
        (Some(s), Some(f)) => {
            if day(s) != day(f) {
                format!("{}, {} – {}, {}", day(s), clock(s), day(f), clock(f))
            } else {
                let (start, end) = (clock(s), clock(f));
                let (start_time, start_ampm) = start.split_once(' ').unwrap_or((&start, ""));
                let (_, end_ampm) = end.split_once(' ').unwrap_or((&end, ""));
                if start_ampm == end_ampm {
                    format!("{}, {}–{}", day(s), start_time, end)
                } else {
                    format!("{}, {}–{}", day(s), start, end)
                }
            }
        }
    }
}

/// From one time to another, in Sydney time: "Sat 21 Nov 2026, 9:00 am – 12:00 pm", or
/// with both dates when it ends on another day.
pub fn format_span(start: u64, end: u64) -> String {
    if day(start) == day(end) {
        format!("{}, {} – {}", day(start), clock(start), clock(end))
    } else {
        format!(
            "{}, {} – {}, {}",
            day(start),
            clock(start),
            day(end),
            clock(end)
        )
    }
}

/// When a calendar event is: a [`format_span`], or the date or dates of an all-day one.
pub fn format_timing(timing: crate::calendar::Timing) -> String {
    use crate::calendar::Timing;
    let date = |d: chrono::NaiveDate| d.format("%a %-d %b %Y").to_string();
    match timing {
        Timing::Timed { start, end } => format_span(start, end),
        Timing::AllDay { start, end } if start == end => date(start),
        Timing::AllDay { start, end } => format!("{} – {}", date(start), date(end)),
    }
}

/// Tell the presenter of `item` at `meeting` that they are presenting:
/// "You're presenting at <meeting>" / "<topic> · Wed 18 Nov 2026, 7:30 pm · <verb> <name>".
/// `topic` is the item's name (the first line of its text, else its first link's name, else
/// "Topic n": see [`crate::agenda_text::label`]). `verb` is "added by" for a new topic and
/// "assigned by" when an existing topic's presenter changed. Best-effort, like every
/// notification; `notify` itself leaves out the acting member, and callers skip the call when
/// the presenter is the caller. A presenter who isn't a member (a contact or free text) is
/// told nothing.
pub async fn notify_presenter(
    app: &(impl crate::app::HasDb + Sync),
    meeting: &crate::db::Meeting,
    item: &crate::db::AgendaItem,
    topic: &str,
    verb: &str,
    by_name: &str,
) {
    let person_id = item.presenter.as_ref().and_then(|p| p.person_id());
    let Some(person_id) = person_id.map(str::to_string) else {
        return;
    };
    let person_id = Some(person_id);
    let when = format!("{}, {}", day(meeting.starts_at), clock(meeting.starts_at));
    let body = if by_name.is_empty() {
        format!("{topic} · {when}")
    } else {
        format!("{topic} · {when} · {verb} {by_name}")
    };
    crate::notifications::notify(
        app,
        crate::notifications::NewNotification::new(
            "agendas",
            "agenda.presenter_assigned",
            &format!("You're presenting at {}", meeting.title),
        )
        .location(&item.location_id)
        .body(&body)
        .target("agenda_item", &item.id),
        crate::notifications::Audience::Members(person_id.into_iter().collect()),
    )
    .await;
}

/// Escape one line of user text so Tally shows it as typed: `*`, `` ` ``, `~` and `[`
/// always (they could open bold, code, strikethrough or a link), a backslash only where
/// it would otherwise escape the next character, and a leading `#`, `>`, `-` or `+ `-style
/// marker that could start a block. Underscores are never emphasis, so they stay plain.
fn escape_line(line: &str) -> String {
    const ESCAPABLE: &str = "*_`~[]#>-\\";
    let chars: Vec<char> = line.chars().collect();
    let mut out = String::with_capacity(line.len() + 4);
    for (i, &c) in chars.iter().enumerate() {
        match c {
            '*' | '`' | '~' | '[' => {
                out.push('\\');
                out.push(c);
            }
            '\\' if chars.get(i + 1).is_some_and(|n| ESCAPABLE.contains(*n)) => {
                out.push_str("\\\\")
            }
            // A marker only starts a block at the start of a line.
            '#' | '>' | '-' if i == 0 => {
                out.push('\\');
                out.push(c);
            }
            _ => out.push(c),
        }
    }
    out
}

/// Escape text that sits inside a line of our own (a name):
/// nothing there can start a block, so only the inline escapes apply. It is one line.
fn escape_inline(text: &str) -> String {
    let one_line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let escaped = escape_line(&one_line);
    // `escape_line` also guards a block start, which here is not at a line start.
    match escaped.strip_prefix('\\') {
        Some(rest) if rest.starts_with(['#', '>', '-']) => rest.to_string(),
        _ => escaped,
    }
}

/// Escape multi-line plain text (a description) line by line, so no line becomes a
/// heading, quote or list item. Blank lines are kept; a run of them is one.
fn escape_block(text: &str) -> String {
    let mut out: Vec<String> = Vec::new();
    for line in text.replace("\r\n", "\n").replace('\r', "\n").lines() {
        let line = line.trim();
        if line.is_empty() {
            if out.last().is_some_and(|l| !l.is_empty()) {
                out.push(String::new());
            }
        } else {
            out.push(escape_line(line));
        }
    }
    while out.last().is_some_and(|l| l.is_empty()) {
        out.pop();
    }
    out.join("\n")
}

/// A topic's text is Markdown the members wrote, so it is kept as written apart from
/// line endings, surrounding blank space, and headings, which become bold.
fn topic_text(text: &str) -> String {
    let text = text.replace("\r\n", "\n").replace('\r', "\n");
    let mut in_code = false;
    text.trim()
        .lines()
        .map(|line| {
            if line.starts_with("```") {
                in_code = !in_code;
            }
            if in_code {
                line.to_string()
            } else {
                bold_heading(line)
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// `## Decided` as `**Decided**`; any other line as it is.
fn bold_heading(line: &str) -> String {
    let rest = line.trim_start_matches('#');
    let level = line.len() - rest.len();
    let title = rest.trim();
    if !(1..=6).contains(&level) || !rest.starts_with(' ') || title.is_empty() {
        line.to_string()
    } else if title.contains("**") {
        // Already has bold of its own, which can't be nested.
        title.to_string()
    } else {
        format!("**{title}**")
    }
}

fn names(list: &[String]) -> String {
    list.iter()
        .map(|n| escape_inline(n))
        .collect::<Vec<_>>()
        .join(", ")
}

/// What is linked to a topic, a line each, in the order the web app's page shows them:
/// what has a time first, soonest first.
fn links(item: &MinutesItem) -> Vec<String> {
    let mut timed: Vec<(u64, String)> = Vec::new();
    for e in &item.events {
        timed.push((
            e.at,
            format!("Event: {} — {}", escape_inline(&e.title), e.when),
        ));
    }
    for r in &item.reservations {
        let mut line = format!("Reservation: {} — {}", reserved(r), r.when);
        if !r.reserved_for.is_empty() {
            line.push_str(&format!(", for {}", names(&r.reserved_for)));
        }
        timed.push((r.at, line));
    }
    timed.sort_by_key(|(at, _)| *at);
    let mut lines: Vec<String> = timed.into_iter().map(|(_, line)| line).collect();

    for t in &item.tasks {
        let mut line = format!("Task: {}", escape_inline(&t.title));
        let mut details = Vec::new();
        if !t.assignees.is_empty() {
            details.push(names(&t.assignees));
        }
        if let Some(due) = &t.due {
            details.push(format!("due {due}"));
        }
        if !details.is_empty() {
            line.push_str(&format!(" — {}", details.join(", ")));
        }
        if t.done {
            line.push_str(" (done)");
        }
        lines.push(line);
    }
    for r in &item.on_call {
        let who = match (&r.primary, r.secondaries.is_empty()) {
            (Some(p), true) => escape_inline(p),
            (Some(p), false) => format!("{} (+ {})", escape_inline(p), names(&r.secondaries)),
            (None, true) => "nobody".to_string(),
            (None, false) => format!("nobody primary (+ {})", names(&r.secondaries)),
        };
        lines.push(format!("On call: {} — {who}", escape_inline(&r.name)));
    }
    for e in &item.equipment {
        let mut line = format!("Equipment: {}", escape_inline(&e.name));
        if let Some(status) = &e.status {
            line.push_str(&format!(" — {}", escape_inline(status)));
        }
        lines.push(line);
    }
    for d in &item.documents {
        lines.push(format!("Document: {}", escape_inline(d)));
    }
    match item.photo_count {
        0 => {}
        1 => lines.push("1 photo – view it in the Tally photos app".to_string()),
        n => lines.push(format!("{n} photos – view them in the Tally photos app")),
    }
    lines
}

fn reserved(r: &MinutesReservation) -> String {
    if r.equipment.is_empty() {
        "deleted equipment".to_string()
    } else {
        names(&r.equipment)
    }
}

/// What a topic with no text is called, as on the web app's page: the one thing linked to
/// it, or else what kinds of thing are ("Calendar items, tasks and photos").
fn untitled(item: &MinutesItem) -> String {
    let mut only: Vec<String> = Vec::new();
    only.extend(item.events.iter().map(|e| escape_inline(&e.title)));
    only.extend(item.reservations.iter().map(reserved));
    only.extend(item.tasks.iter().map(|t| escape_inline(&t.title)));
    only.extend(item.on_call.iter().map(|r| escape_inline(&r.name)));
    only.extend(item.equipment.iter().map(|e| escape_inline(&e.name)));
    only.extend(item.documents.iter().map(|d| escape_inline(d)));
    only.extend((0..item.photo_count).map(|_| "Photo".to_string()));
    if only.len() == 1 {
        return only.remove(0);
    }
    let kinds: Vec<&str> = [
        ("calendar items", item.events.len()),
        ("reservations", item.reservations.len()),
        ("tasks", item.tasks.len()),
        ("on calls", item.on_call.len()),
        ("equipment", item.equipment.len()),
        ("documents", item.documents.len()),
        ("photos", item.photo_count),
    ]
    .into_iter()
    .filter(|(_, count)| *count > 0)
    .map(|(kind, _)| kind)
    .collect();
    let list = match kinds.split_last() {
        None => return "Nothing here yet".to_string(),
        Some((last, [])) => last.to_string(),
        Some((last, rest)) => format!("{} and {last}", rest.join(", ")),
    };
    list[..1].to_uppercase() + &list[1..]
}

/// One topic as a bullet: its text, and its links nested under it.
fn topic(item: &MinutesItem) -> String {
    let mut text = topic_text(&item.text);
    if text.is_empty() {
        text = untitled(item);
    }
    for link in links(item) {
        text.push_str(&format!("\n- {link}"));
    }
    // Everything after the first line is inside the bullet.
    let mut out = String::from("- ");
    for (i, line) in text.lines().enumerate() {
        if i > 0 {
            out.push('\n');
            if !line.is_empty() {
                out.push_str("  ");
            }
        }
        out.push_str(line);
    }
    out
}

/// The minutes as Markdown; see the module docs for the layout.
pub fn render_minutes(input: &MinutesInput) -> String {
    let mut blocks = vec![format!("# {}", escape_inline(&input.title))];
    let when = match (input.unit_name.trim(), input.when.trim()) {
        ("", w) => w.to_string(),
        (u, "") => escape_inline(u),
        (u, w) => format!("{} · {w}", escape_inline(u)),
    };
    if !when.is_empty() {
        blocks.push(when);
    }
    let description = escape_block(&input.description);
    if !description.is_empty() {
        blocks.push(description);
    }

    if input.items.is_empty() {
        blocks.push("No topics were added to the agenda.".to_string());
    }
    if !input.items.is_empty() {
        let topics: Vec<String> = input.items.iter().map(topic).collect();
        blocks.push(topics.join("\n"));
    }
    let mut text = blocks.join("\n\n");
    text.push('\n');
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn events_and_reservations_say_what_when_and_who_soonest_first() {
        let mut coming_up = item("Coming up");
        coming_up.events = vec![MinutesEvent {
            title: "Boat training".into(),
            when: format_span(at("2026-11-21 19:00"), at("2026-11-21 21:00")),
            at: at("2026-11-21 19:00"),
        }];
        coming_up.reservations = vec![
            MinutesReservation {
                equipment: vec!["KMA56".into(), "Trailer".into()],
                reserved_for: vec!["Bob Brown".into()],
                when: format_span(at("2026-11-21 18:00"), at("2026-11-22 08:00")),
                at: at("2026-11-21 18:00"),
            },
            MinutesReservation {
                when: "later".into(),
                at: at("2026-12-01 18:00"),
                ..Default::default()
            },
        ];
        assert_eq!(
            links(&coming_up),
            vec![
                "Reservation: KMA56, Trailer — Sat 21 Nov 2026, 6:00 pm – Sun 22 Nov 2026, 8:00 am, for Bob Brown",
                "Event: Boat training — Sat 21 Nov 2026, 7:00 pm – 9:00 pm",
                "Reservation: deleted equipment — later",
            ]
        );
    }

    fn at(date: &str) -> u64 {
        // A Sydney wall-clock time as Unix seconds.
        let local = chrono::NaiveDateTime::parse_from_str(date, "%Y-%m-%d %H:%M").unwrap();
        use chrono::TimeZone;
        Sydney.from_local_datetime(&local).unwrap().timestamp() as u64
    }

    fn item(text: &str) -> MinutesItem {
        MinutesItem {
            text: text.to_string(),
            ..Default::default()
        }
    }

    #[test]
    fn an_empty_meeting_has_a_title_a_when_and_a_note_that_nothing_was_added() {
        let text = render_minutes(&MinutesInput {
            title: "Monthly".into(),
            unit_name: "Unit A".into(),
            when: "Planned for Wed 18 Nov 2026, 7:30 pm".into(),
            ..Default::default()
        });
        assert_eq!(
            text,
            "# Monthly\n\nUnit A · Planned for Wed 18 Nov 2026, 7:30 pm\n\nNo topics were added to the agenda.\n"
        );
    }

    #[test]
    fn a_full_meeting_renders_every_part_in_order() {
        let mut vehicles = item("Vehicle servicing\n\n- Book it in\n- **Bob** drives\n");
        vehicles.tasks = vec![
            MinutesTask {
                title: "Book service".into(),
                assignees: vec!["Bob Brown".into(), "Dana Dualunit".into()],
                due: Some("21 Nov 2026".into()),
                done: true,
            },
            MinutesTask {
                title: "Wash it".into(),
                ..Default::default()
            },
        ];
        vehicles.equipment = vec![
            MinutesEquipment {
                name: "KMA56".into(),
                status: Some("Has an issue".into()),
            },
            MinutesEquipment {
                name: "Trailer".into(),
                status: None,
            },
        ];
        vehicles.on_call = vec![
            MinutesRole {
                name: "Duty officer".into(),
                primary: Some("Dana Dualunit".into()),
                secondaries: vec!["Al Adams".into(), "Bea Baker".into()],
            },
            MinutesRole {
                name: "Spare".into(),
                ..Default::default()
            },
        ];
        vehicles.documents = vec!["Service checklist".into()];
        vehicles.photo_count = 2;
        let roster = item("Roster");
        let text = render_minutes(&MinutesInput {
            title: "Monthly unit meeting".into(),
            unit_name: "Test A Unit".into(),
            when: "Wed 18 Nov 2026, 7:32–8:41 pm".into(),
            description: "At the shed".into(),
            items: vec![vehicles, roster],
        });
        assert_eq!(
            text,
            "# Monthly unit meeting\n\
\n\
Test A Unit · Wed 18 Nov 2026, 7:32–8:41 pm\n\
\n\
At the shed\n\
\n\
- Vehicle servicing\n\
\n\
\x20 - Book it in\n\
\x20 - **Bob** drives\n\
\x20 - Task: Book service — Bob Brown, Dana Dualunit, due 21 Nov 2026 (done)\n\
\x20 - Task: Wash it\n\
\x20 - On call: Duty officer — Dana Dualunit (+ Al Adams, Bea Baker)\n\
\x20 - On call: Spare — nobody\n\
\x20 - Equipment: KMA56 — Has an issue\n\
\x20 - Equipment: Trailer\n\
\x20 - Document: Service checklist\n\
\x20 - 2 photos – view them in the Tally photos app\n\
- Roster\n"
        );
    }

    #[test]
    fn topics_are_bullets_in_the_given_order_with_no_other_business() {
        let a = item("Christmas BBQ\n\nSat 13 Dec.");
        let b = item("Budget");
        let text = render_minutes(&MinutesInput {
            title: "M".into(),
            items: vec![a, b],
            ..Default::default()
        });
        assert_eq!(text, "# M\n\n- Christmas BBQ\n\n  Sat 13 Dec.\n- Budget\n");
        assert!(!text.contains("Other business"));
    }

    #[test]
    fn a_topic_with_no_text_is_called_what_is_linked_to_it() {
        let mut linked = item("  ");
        linked.tasks = vec![MinutesTask {
            title: "Book service".into(),
            ..Default::default()
        }];
        let mut photos = item("");
        photos.photo_count = 1;
        let mut both = item("");
        both.documents = vec!["Checklist".into()];
        both.photo_count = 3;
        let text = render_minutes(&MinutesInput {
            title: "M".into(),
            items: vec![linked, photos, both, item("")],
            ..Default::default()
        });
        assert_eq!(
            text,
            "# M\n\n\
- Book service\n\
\x20 - Task: Book service\n\
- Photo\n\
\x20 - 1 photo – view it in the Tally photos app\n\
- Documents and photos\n\
\x20 - Document: Checklist\n\
\x20 - 3 photos – view them in the Tally photos app\n\
- Nothing here yet\n"
        );
    }

    #[test]
    fn user_text_cannot_become_structure() {
        let mut i = item("# Big *news* [x](https://e.com) `code`");
        i.tasks = vec![MinutesTask {
            title: "~~gone~~".into(),
            ..Default::default()
        }];
        let text = render_minutes(&MinutesInput {
            title: "# Hash".into(),
            description: "# not a heading\n> not a quote\n- not a list\n* nor this\n```\n![img](a)"
                .into(),
            items: vec![i],
            ..Default::default()
        });
        // The topic's own text is Markdown; everything else is escaped.
        assert_eq!(
            text,
            "# # Hash\n\n\\# not a heading\n\\> not a quote\n\\- not a list\n\\* nor this\n\\`\\`\\`\n!\\[img](a)\n\n- **Big *news* [x](https://e.com) `code`**\n  - Task: \\~\\~gone\\~\\~\n"
        );
    }

    #[test]
    fn a_multi_line_title_is_one_line_and_backslashes_survive() {
        let text = render_minutes(&MinutesInput {
            title: "Line one\nline  two \\* c:\\temp".into(),
            ..Default::default()
        });
        assert!(
            text.starts_with("# Line one line two \\\\\\* c:\\temp\n"),
            "{text}"
        );
    }

    #[test]
    fn text_is_kept_with_its_headings_bold_and_line_endings_normalised() {
        let i = item(
            "\r\n## Decided\r\n1. One\r\n2. Two\r\n### **Now**\r\n#tag\r\n```\r\n# code\r\n```\r\n",
        );
        let text = render_minutes(&MinutesInput {
            title: "M".into(),
            items: vec![i],
            ..Default::default()
        });
        assert_eq!(
            text,
            "# M\n\n- **Decided**\n  1. One\n  2. Two\n  **Now**\n  #tag\n  ```\n  # code\n  ```\n"
        );
    }

    #[test]
    fn when_covers_planned_in_progress_and_finished() {
        let s = at("2026-11-18 19:30");
        assert_eq!(
            format_when(s, None, None),
            "Planned for Wed 18 Nov 2026, 7:30 pm"
        );
        let started = at("2026-11-18 19:32");
        assert_eq!(
            format_when(s, Some(started), None),
            "In progress since Wed 18 Nov 2026, 7:32 pm"
        );
        assert_eq!(
            format_when(s, Some(started), Some(at("2026-11-18 20:41"))),
            "Wed 18 Nov 2026, 7:32–8:41 pm"
        );
        assert_eq!(
            format_when(
                s,
                Some(at("2026-11-18 11:30")),
                Some(at("2026-11-18 12:15"))
            ),
            "Wed 18 Nov 2026, 11:30 am–12:15 pm"
        );
        assert_eq!(
            format_when(
                s,
                Some(at("2026-11-18 23:30")),
                Some(at("2026-11-19 00:15"))
            ),
            "Wed 18 Nov 2026, 11:30 pm – Thu 19 Nov 2026, 12:15 am"
        );
    }

    #[test]
    fn equipment_statuses_read_as_labels() {
        assert_eq!(equipment_status_label("has_issue"), "Has an issue");
        assert_eq!(equipment_status_label("in_service"), "In service");
        assert_eq!(equipment_status_label("odd"), "odd");
    }
}
