//! The rules behind a location's checklists ("Checklists"), kept free of I/O. See
//! SCHEMA.md's `checklist` section for storage and `graphql::checklists` for the API.
//!
//! A checklist, such as a vehicle pre-start, has a one-line name, an optional
//! plain-text description and an ordered list of one-line items to check.
//!
//! Working through one is a run: it copies the checklist's name and items when it
//! starts, members check items off, and someone finishes it. A finished run is the
//! record of what was checked, by whom and when, and can no longer be changed.

use crate::db::ChecklistRun;

pub const MAX_NAME_CHARS: usize = 100;
pub const MAX_DESCRIPTION_CHARS: usize = 2_000;
pub const MAX_ITEMS: usize = 100;
pub const MAX_ITEM_CHARS: usize = 200;
/// The most finished runs one request lists.
pub const MAX_RUN_LIST_LIMIT: usize = 200;

/// How many of a run's items are checked.
pub fn checked_count(run: &ChecklistRun) -> usize {
    run.checks.iter().filter(|c| c.is_some()).count()
}

/// Whether the item at `index` of a run is checked, or an error if it has no such item.
pub fn is_checked(run: &ChecklistRun, index: i32) -> Result<(usize, bool), String> {
    usize::try_from(index)
        .ok()
        .and_then(|i| run.checks.get(i).map(|c| (i, c.is_some())))
        .ok_or_else(|| format!("This checklist has no item {index}"))
}

/// A checklist name: one line, trimmed, not empty.
pub fn validate_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("A checklist needs a name".to_string());
    }
    if name.contains(['\n', '\r']) {
        return Err("A checklist name must be a single line".to_string());
    }
    if name.chars().count() > MAX_NAME_CHARS {
        return Err(format!(
            "A checklist name can be at most {MAX_NAME_CHARS} characters"
        ));
    }
    Ok(name.to_string())
}

/// A checklist description, trimmed; blank means none.
pub fn validate_description(description: &str) -> Result<Option<String>, String> {
    let description = description.trim();
    if description.chars().count() > MAX_DESCRIPTION_CHARS {
        return Err(format!(
            "A checklist description can be at most {MAX_DESCRIPTION_CHARS} characters"
        ));
    }
    Ok((!description.is_empty()).then(|| description.to_string()))
}

/// A checklist's items, each trimmed, in the order given: 1 to [`MAX_ITEMS`] of them,
/// each one line and not blank. The same text may appear twice.
pub fn validate_items<T: AsRef<str>>(items: &[T]) -> Result<Vec<String>, String> {
    if items.is_empty() {
        return Err("A checklist needs at least one item".to_string());
    }
    if items.len() > MAX_ITEMS {
        return Err(format!("A checklist can have at most {MAX_ITEMS} items"));
    }
    items
        .iter()
        .map(|item| {
            let item = item.as_ref().trim();
            if item.is_empty() {
                return Err("A checklist item can't be blank".to_string());
            }
            if item.contains(['\n', '\r']) {
                return Err("A checklist item must be a single line".to_string());
            }
            if item.chars().count() > MAX_ITEM_CHARS {
                return Err(format!(
                    "A checklist item can be at most {MAX_ITEM_CHARS} characters"
                ));
            }
            Ok(item.to_string())
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(checks: Vec<Option<u64>>) -> ChecklistRun {
        ChecklistRun {
            id: "r".to_string(),
            location_id: "l".to_string(),
            checklist_id: "c".to_string(),
            name: "Pre-start".to_string(),
            items: checks.iter().map(|_| "Item".to_string()).collect(),
            checks: checks
                .into_iter()
                .map(|at| at.map(|at| crate::db::ChecklistCheck { at, by: None }))
                .collect(),
            created_by: None,
            finished_at: None,
            finished_by: None,
            deleted: None,
            created_at: 1,
            updated_at: 1,
        }
    }

    #[test]
    fn a_run_counts_its_checked_items() {
        assert_eq!(checked_count(&run(vec![Some(5), None, Some(9)])), 2);
        assert_eq!(checked_count(&run(vec![None])), 0);
    }

    #[test]
    fn an_item_is_found_by_its_index() {
        let run = run(vec![Some(5), None]);
        assert_eq!(is_checked(&run, 0), Ok((0, true)));
        assert_eq!(is_checked(&run, 1), Ok((1, false)));
        assert!(is_checked(&run, 2).is_err());
        assert!(is_checked(&run, -1).is_err());
    }

    #[test]
    fn names_are_one_trimmed_line() {
        assert_eq!(validate_name("  Pre-start ").unwrap(), "Pre-start");
        assert!(validate_name("   ").is_err());
        assert!(validate_name("Pre\nstart").is_err());
        assert!(validate_name(&"x".repeat(MAX_NAME_CHARS + 1)).is_err());
        assert!(validate_name(&"é".repeat(MAX_NAME_CHARS)).is_ok());
    }

    #[test]
    fn a_blank_description_is_none() {
        assert_eq!(validate_description(" \n").unwrap(), None);
        assert_eq!(
            validate_description(" Before\nevery drive ")
                .unwrap()
                .as_deref(),
            Some("Before\nevery drive")
        );
        assert!(validate_description(&"x".repeat(MAX_DESCRIPTION_CHARS + 1)).is_err());
    }

    #[test]
    fn items_are_trimmed_and_keep_their_order() {
        assert_eq!(
            validate_items(&[" Tyres ", "Lights", "Tyres"]).unwrap(),
            vec!["Tyres", "Lights", "Tyres"]
        );
    }

    #[test]
    fn a_checklist_needs_one_to_a_hundred_items() {
        assert!(validate_items::<&str>(&[]).is_err());
        let many = vec!["x"; MAX_ITEMS + 1];
        assert!(validate_items(&many[..MAX_ITEMS]).is_ok());
        assert!(validate_items(&many).is_err());
    }

    #[test]
    fn an_item_is_one_line_and_not_blank() {
        assert!(validate_items(&["Tyres", "  "]).is_err());
        assert!(validate_items(&["Tyres\nLights"]).is_err());
        assert!(validate_items(&["x".repeat(MAX_ITEM_CHARS + 1)]).is_err());
        assert!(validate_items(&["é".repeat(MAX_ITEM_CHARS)]).is_ok());
    }
}
