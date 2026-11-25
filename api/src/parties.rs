//! The rules for who a task, reservation, on-call role or agenda topic names (its
//! "parties"), kept free of I/O. A party is one of the location's members, one of the
//! location's own shared contacts, or a line of free text such as "Council" (see
//! [`db::Party`]). `graphql::parties` checks the members and contacts exist.

use crate::db::{self, Party};

pub const MAX_TEXT_CHARS: usize = 200;

/// A free-text party: one trimmed, non-empty line of at most [`MAX_TEXT_CHARS`].
pub fn validate_text(text: &str) -> Result<String, String> {
    let text = text.trim();
    if text.is_empty() {
        return Err("A name can't be blank".to_string());
    }
    if text.contains(['\n', '\r']) {
        return Err("A name must be a single line".to_string());
    }
    if text.chars().count() > MAX_TEXT_CHARS {
        return Err(format!("A name can be at most {MAX_TEXT_CHARS} characters"));
    }
    Ok(text.to_string())
}

/// `parties` with repeats dropped and the order otherwise kept, or `too_many` when
/// more than `max` are left.
pub fn dedupe(parties: Vec<Party>, max: usize, too_many: &str) -> Result<Vec<Party>, String> {
    let mut out: Vec<Party> = Vec::new();
    for p in parties {
        if !out.contains(&p) {
            out.push(p);
        }
    }
    if out.len() > max {
        return Err(too_many.to_string());
    }
    Ok(out)
}

/// Parties as they are stored: the members' person IDs, and everyone else.
pub fn split(parties: &[Party]) -> (Vec<String>, db::Others) {
    let mut people = Vec::new();
    let mut others = db::Others::default();
    for p in parties {
        match p {
            Party::Person(id) => people.push(id.clone()),
            Party::Contact(id) => others.contact_ids.push(id.clone()),
            Party::Text(t) => others.texts.push(t.clone()),
        }
    }
    (people, others)
}

/// The reverse of [`split`]: members first, then contacts, then texts.
pub fn join(people: &[String], others: &db::Others) -> Vec<Party> {
    people
        .iter()
        .cloned()
        .map(Party::Person)
        .chain(others.contact_ids.iter().cloned().map(Party::Contact))
        .chain(others.texts.iter().cloned().map(Party::Text))
        .collect()
}

/// Whether two lists name the same parties, whatever their order.
pub fn same(a: &[Party], b: &[Party]) -> bool {
    a.len() == b.len() && a.iter().all(|p| b.contains(p))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn person(id: &str) -> Party {
        Party::Person(id.into())
    }

    #[test]
    fn texts_are_one_trimmed_line() {
        assert_eq!(validate_text("  Council ").unwrap(), "Council");
        assert!(validate_text("  ").is_err());
        assert!(validate_text("a\nb").is_err());
        assert!(validate_text(&"x".repeat(MAX_TEXT_CHARS)).is_ok());
        assert!(validate_text(&"x".repeat(MAX_TEXT_CHARS + 1)).is_err());
    }

    #[test]
    fn repeats_are_dropped_and_the_total_capped() {
        let parties = vec![
            person("a"),
            Party::Text("Council".into()),
            person("a"),
            Party::Contact("c".into()),
        ];
        let kept = dedupe(parties, 3, "too many").unwrap();
        assert_eq!(kept.len(), 3);
        assert_eq!(dedupe(kept, 2, "too many").unwrap_err(), "too many");
    }

    #[test]
    fn split_and_join_round_trip_by_kind() {
        let parties = vec![
            Party::Text("Council".into()),
            person("a"),
            Party::Contact("c".into()),
        ];
        let (people, others) = split(&parties);
        assert_eq!(people, vec!["a"]);
        assert_eq!(others.contact_ids, vec!["c"]);
        assert_eq!(others.texts, vec!["Council"]);
        let joined = join(&people, &others);
        assert_eq!(joined[0], person("a"));
        assert!(same(&joined, &parties));
        assert!(!same(&joined, &parties[..2]));
    }
}
