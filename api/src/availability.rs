//! The rules behind Availability, kept free of I/O: members saying when their unit can
//! call on them. See SCHEMA.md's `availability` section for storage and
//! `graphql::availability` for the API.
//!
//! A member answers for a date at a location, separately for its day and its night:
//! available, if needed, or unavailable, with an optional one-line note ("after 2pm").
//! No answer is different from unavailable, so it is simply not stored. Dates are
//! calendar dates as the member's phone sees them; the server only checks they are
//! near today.

use chrono::{DateTime, Days, NaiveDate};

use crate::db::AvailabilityStatus;

/// How far ahead a member may answer, in days from today (UTC).
pub const MAX_DAYS_AHEAD: u64 = 90;
/// How far back: yesterday (UTC) may still be today on a phone west of Greenwich.
pub const MAX_DAYS_BACK: u64 = 1;
/// The most days one read may span.
pub const MAX_RANGE_DAYS: i64 = 62;
pub const MAX_NOTE_CHARS: usize = 200;
/// How long an answer is kept after its date: 30 days.
pub const KEEP_SECS: u64 = 30 * 24 * 60 * 60;

/// A calendar date, `YYYY-MM-DD`.
pub fn parse_date(date: &str) -> Result<NaiveDate, String> {
    crate::tasks::parse_date(date)
}

/// A date as it is stored and sorted: always zero-padded.
pub fn format_date(date: NaiveDate) -> String {
    crate::tasks::format_date(date)
}

/// Today's date in UTC.
pub fn today(now: u64) -> NaiveDate {
    DateTime::from_timestamp(now as i64, 0)
        .unwrap_or_default()
        .date_naive()
}

/// A date a member may answer for: from yesterday to [`MAX_DAYS_AHEAD`] days ahead.
pub fn validate_date(date: &str, now: u64) -> Result<NaiveDate, String> {
    let date = parse_date(date)?;
    let today = today(now);
    let earliest = today
        .checked_sub_days(Days::new(MAX_DAYS_BACK))
        .unwrap_or(today);
    let latest = today
        .checked_add_days(Days::new(MAX_DAYS_AHEAD))
        .unwrap_or(today);
    if date < earliest {
        return Err("That day has passed".to_string());
    }
    if date > latest {
        return Err(format!(
            "Availability can be set up to {MAX_DAYS_AHEAD} days ahead"
        ));
    }
    Ok(date)
}

/// The first and last dates of a read, at most [`MAX_RANGE_DAYS`] apart.
pub fn validate_range(from: &str, to: &str) -> Result<(NaiveDate, NaiveDate), String> {
    let (from, to) = (parse_date(from)?, parse_date(to)?);
    if to < from {
        return Err("The last day must not be before the first".to_string());
    }
    if (to - from).num_days() >= MAX_RANGE_DAYS {
        return Err(format!(
            "Availability can be read for at most {MAX_RANGE_DAYS} days at a time"
        ));
    }
    Ok((from, to))
}

/// A note: one trimmed line. Blank means none.
pub fn validate_note(note: &str) -> Result<String, String> {
    let note = note.trim();
    if note.contains(['\n', '\r']) {
        return Err("A note must be a single line".to_string());
    }
    if note.chars().count() > MAX_NOTE_CHARS {
        return Err(format!("A note can be at most {MAX_NOTE_CHARS} characters"));
    }
    Ok(note.to_string())
}

/// Whether an answer says nothing, and so is removed rather than stored.
pub fn is_blank(
    day: Option<AvailabilityStatus>,
    night: Option<AvailabilityStatus>,
    note: &str,
) -> bool {
    day.is_none() && night.is_none() && note.is_empty()
}

/// When an answer for `date` is dropped (the table's TTL): [`KEEP_SECS`] after the
/// date starts in UTC.
pub fn expires_at(date: NaiveDate) -> u64 {
    let midnight = date
        .and_hms_opt(0, 0, 0)
        .map(|t| t.and_utc().timestamp())
        .unwrap_or(0);
    midnight.max(0) as u64 + KEEP_SECS
}

/// A date for people to read, e.g. `Sat 21 Nov`.
pub fn describe_date(date: NaiveDate) -> String {
    date.format("%a %-d %b").to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn day(y: i32, m: u32, d: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, d).unwrap()
    }

    /// 2026-11-16 03:00 UTC.
    const NOW: u64 = 1_794_798_000;

    #[test]
    fn today_is_the_utc_date() {
        assert_eq!(today(NOW), day(2026, 11, 16));
    }

    #[test]
    fn dates_must_be_near_today() {
        assert_eq!(validate_date("2026-11-16", NOW).unwrap(), day(2026, 11, 16));
        // Yesterday in UTC is still today somewhere.
        assert!(validate_date("2026-11-15", NOW).is_ok());
        assert!(validate_date("2026-11-14", NOW).is_err());
        assert!(validate_date("2027-02-14", NOW).is_ok());
        assert!(validate_date("2027-02-15", NOW).is_err());
        assert!(validate_date("16/11/2026", NOW).is_err());
        assert!(validate_date("2026-02-30", NOW).is_err());
    }

    #[test]
    fn dates_are_stored_zero_padded() {
        assert_eq!(format_date(parse_date("2026-1-5").unwrap()), "2026-01-05");
    }

    #[test]
    fn ranges_are_ordered_and_bounded() {
        assert_eq!(
            validate_range("2026-11-16", "2026-11-16").unwrap(),
            (day(2026, 11, 16), day(2026, 11, 16))
        );
        assert!(validate_range("2026-11-17", "2026-11-16").is_err());
        assert!(validate_range("2026-11-01", "2027-01-01").is_ok());
        assert!(validate_range("2026-11-01", "2027-01-02").is_err());
    }

    #[test]
    fn notes_are_one_trimmed_line() {
        assert_eq!(validate_note("  after 2pm ").unwrap(), "after 2pm");
        assert_eq!(validate_note(" \t").unwrap(), "");
        assert!(validate_note("after\n2pm").is_err());
        assert!(validate_note(&"x".repeat(MAX_NOTE_CHARS)).is_ok());
        assert!(validate_note(&"x".repeat(MAX_NOTE_CHARS + 1)).is_err());
    }

    #[test]
    fn an_answer_with_nothing_in_it_is_blank() {
        assert!(is_blank(None, None, ""));
        assert!(!is_blank(Some(AvailabilityStatus::Unavailable), None, ""));
        assert!(!is_blank(None, Some(AvailabilityStatus::IfNeeded), ""));
        assert!(!is_blank(None, None, "back Tuesday"));
    }

    #[test]
    fn answers_are_kept_for_thirty_days_after_their_date() {
        // 2026-11-16 00:00 UTC.
        assert_eq!(expires_at(day(2026, 11, 16)), 1_794_787_200 + KEEP_SECS);
    }

    #[test]
    fn dates_read_as_weekday_day_month() {
        assert_eq!(describe_date(day(2026, 11, 21)), "Sat 21 Nov");
        assert_eq!(describe_date(day(2026, 12, 5)), "Sat 5 Dec");
    }

    #[test]
    fn statuses_round_trip() {
        for s in [
            AvailabilityStatus::Available,
            AvailabilityStatus::IfNeeded,
            AvailabilityStatus::Unavailable,
        ] {
            assert_eq!(AvailabilityStatus::parse(s.as_str()), Some(s));
        }
        assert_eq!(AvailabilityStatus::parse("MAYBE"), None);
    }
}
