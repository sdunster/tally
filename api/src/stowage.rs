//! What's stowed on vehicles ("Stowed equipment"), kept free of I/O: the limits on a
//! stowed item, and how a vehicle's list is imported from a CSV (`cli import-stowage`).
//! See SCHEMA.md's `stowed_item` section for storage.
//!
//! The CSV has a header and the columns `category`, `name`, `locker`, `shelf`, `quantity`,
//! `notes` and `equipment_id`; only `name` must be filled in. An item in several places has
//! a line for each, with the same category and name: the lines become one item.

use std::collections::{HashMap, HashSet};

use serde::Deserialize;

use crate::db::{StowedItem, StowedItemFields, StowedPlace};

pub const MAX_NAME_CHARS: usize = 200;
pub const MAX_LABEL_CHARS: usize = 100;
pub const MAX_NOTES_CHARS: usize = 1_000;
pub const MAX_PLACES: usize = 20;
pub const MAX_QUANTITY: u32 = 100_000;

/// An item of a vehicle's list, as a CSV gives it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct ListedItem {
    pub name: String,
    pub category: String,
    pub notes: String,
    pub places: Vec<StowedPlace>,
    pub equipment_id: Option<String>,
}

impl ListedItem {
    pub fn fields(&self) -> StowedItemFields<'_> {
        StowedItemFields {
            name: &self.name,
            category: &self.category,
            notes: &self.notes,
            places: &self.places,
            equipment_id: self.equipment_id.as_deref(),
        }
    }

    fn is(&self, item: &StowedItem) -> bool {
        self.name == item.name
            && self.category == item.category
            && self.notes == item.notes
            && self.places == item.places
            && self.equipment_id == item.equipment_id
    }
}

#[derive(Deserialize)]
struct Line {
    #[serde(default)]
    category: String,
    name: String,
    #[serde(default)]
    locker: String,
    #[serde(default)]
    shelf: String,
    #[serde(default)]
    quantity: String,
    #[serde(default)]
    notes: String,
    #[serde(default)]
    equipment_id: String,
}

/// One trimmed line of at most `max` characters.
fn one_line(what: &str, text: &str, max: usize) -> Result<String, String> {
    let text = text.trim();
    if text.contains(['\n', '\r']) {
        return Err(format!("{what} must be a single line"));
    }
    if text.chars().count() > max {
        return Err(format!("{what} can be at most {max} characters"));
    }
    Ok(text.to_string())
}

fn some(text: String) -> Option<String> {
    (!text.is_empty()).then_some(text)
}

/// What tells one item of a vehicle's list from another.
fn key(category: &str, name: &str) -> (String, String) {
    (category.to_lowercase(), name.to_lowercase())
}

/// Reads a vehicle's list. Errors name the line they're on.
pub fn parse_csv(text: &str) -> Result<Vec<ListedItem>, String> {
    let mut items: Vec<ListedItem> = Vec::new();
    let mut index: HashMap<(String, String), usize> = HashMap::new();
    let mut reader = csv::ReaderBuilder::new()
        .trim(csv::Trim::All)
        // A spreadsheet may save a byte order mark before the first heading.
        .from_reader(text.trim_start_matches('\u{feff}').as_bytes());
    for (i, line) in reader.deserialize::<Line>().enumerate() {
        let line = line.map_err(|e| e.to_string())?;
        add_line(line, &mut items, &mut index).map_err(|e| format!("Item line {}: {e}", i + 1))?;
    }
    let mut linked = HashSet::new();
    for id in items.iter().filter_map(|i| i.equipment_id.as_deref()) {
        if !linked.insert(id) {
            return Err(format!("Two items are linked to equipment {id}"));
        }
    }
    Ok(items)
}

fn add_line(
    line: Line,
    items: &mut Vec<ListedItem>,
    index: &mut HashMap<(String, String), usize>,
) -> Result<(), String> {
    let name = one_line("A name", &line.name, MAX_NAME_CHARS)?;
    if name.is_empty() {
        return Err("An item needs a name".to_string());
    }
    let category = one_line("A category", &line.category, MAX_LABEL_CHARS)?;
    let notes = line.notes.trim().to_string();
    if notes.chars().count() > MAX_NOTES_CHARS {
        return Err(format!("Notes can be at most {MAX_NOTES_CHARS} characters"));
    }
    let quantity = match line.quantity.trim() {
        "" => None,
        q => Some(
            q.parse::<u32>()
                .ok()
                .filter(|q| *q <= MAX_QUANTITY)
                .ok_or_else(|| format!("{q} isn't a quantity"))?,
        ),
    };
    let place = StowedPlace {
        locker: some(one_line("A locker", &line.locker, MAX_LABEL_CHARS)?),
        shelf: some(one_line("A shelf", &line.shelf, MAX_LABEL_CHARS)?),
        quantity,
    };
    if place.shelf.is_some() && place.locker.is_none() {
        return Err("A shelf needs a locker".to_string());
    }
    let equipment_id = some(line.equipment_id.trim().to_string());

    let at = *index.entry(key(&category, &name)).or_insert_with(|| {
        items.push(ListedItem {
            name,
            category,
            ..Default::default()
        });
        items.len() - 1
    });
    let item = &mut items[at];
    // Any of an item's lines can have its notes and link, but they can't disagree.
    if !notes.is_empty() {
        if !item.notes.is_empty() && item.notes != notes {
            return Err(format!("{} has two different notes", item.name));
        }
        item.notes = notes;
    }
    if equipment_id.is_some() {
        if item.equipment_id.is_some() && item.equipment_id != equipment_id {
            return Err(format!("{} is linked to two things", item.name));
        }
        item.equipment_id = equipment_id;
    }
    if place != StowedPlace::default() {
        let same = |p: &StowedPlace| p.locker == place.locker && p.shelf == place.shelf;
        if item.places.iter().any(same) {
            return Err(format!("{} is listed twice in the same place", item.name));
        }
        if item.places.len() == MAX_PLACES {
            return Err(format!("{} is in too many places", item.name));
        }
        item.places.push(place);
    }
    Ok(())
}

/// What an import would do to a vehicle's items.
#[derive(Debug, Default)]
pub struct ImportPlan {
    pub add: Vec<ListedItem>,
    pub update: Vec<(StowedItem, ListedItem)>,
    pub remove: Vec<StowedItem>,
    pub unchanged: usize,
}

impl ImportPlan {
    /// The items it would change or remove that a person, not an import, changed last.
    pub fn overwrites(&self) -> Vec<&StowedItem> {
        let changed = self.update.iter().map(|(item, _)| item);
        changed
            .chain(&self.remove)
            .filter(|i| i.updated_by.is_some())
            .collect()
    }
}

/// Makes `existing`, a vehicle's items, match `listed`. An item is the same one when its
/// category and name are, ignoring case.
pub fn plan_import(existing: Vec<StowedItem>, listed: Vec<ListedItem>) -> ImportPlan {
    let mut plan = ImportPlan::default();
    let mut by_key: HashMap<(String, String), StowedItem> = HashMap::new();
    for item in existing {
        if let Some(twin) = by_key.insert(key(&item.category, &item.name), item) {
            plan.remove.push(twin);
        }
    }
    for item in listed {
        match by_key.remove(&key(&item.category, &item.name)) {
            None => plan.add.push(item),
            Some(old) if item.is(&old) => plan.unchanged += 1,
            Some(old) => plan.update.push((old, item)),
        }
    }
    plan.remove.extend(by_key.into_values());
    plan.remove
        .sort_by(|a, b| (&a.name, &a.id).cmp(&(&b.name, &b.id)));
    plan
}

#[cfg(test)]
mod tests {
    use super::*;

    const HEADER: &str = "category,name,locker,shelf,quantity,notes,equipment_id\n";

    fn parse(lines: &str) -> Result<Vec<ListedItem>, String> {
        parse_csv(&format!("{HEADER}{lines}"))
    }

    fn place(locker: &str, shelf: Option<&str>, quantity: Option<u32>) -> StowedPlace {
        StowedPlace {
            locker: Some(locker.into()),
            shelf: shelf.map(Into::into),
            quantity,
        }
    }

    fn stored(id: &str, item: &ListedItem, updated_by: Option<&str>) -> StowedItem {
        StowedItem {
            id: id.into(),
            location_id: "L".into(),
            vehicle_id: "V".into(),
            name: item.name.clone(),
            category: item.category.clone(),
            notes: item.notes.clone(),
            places: item.places.clone(),
            equipment_id: item.equipment_id.clone(),
            created_by: None,
            updated_by: updated_by.map(Into::into),
            version: 1,
            deleted: None,
            created_at: 1,
            updated_at: 1,
        }
    }

    #[test]
    fn lines_for_one_item_become_its_places() {
        let items = parse(
            "PATIENT,\"BLANKET, RESCUE\",Locker 2,,3,,\n\
             PATIENT,\"BLANKET, RESCUE\",Locker 6,Top,2,Cotton,e1\n\
             POWER,LEAD,,,1,No locker given,\n\
             POWER,BOARD,,,,,\n",
        )
        .unwrap();
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].name, "BLANKET, RESCUE");
        assert_eq!(
            items[0].places,
            [
                place("Locker 2", None, Some(3)),
                place("Locker 6", Some("Top"), Some(2))
            ]
        );
        assert_eq!(items[0].notes, "Cotton");
        assert_eq!(items[0].equipment_id.as_deref(), Some("e1"));
        // A quantity is kept without a locker.
        assert_eq!(items[1].places[0].quantity, Some(1));
        assert_eq!(items[1].places[0].locker, None);
        assert!(items[2].places.is_empty());
    }

    #[test]
    fn mistakes_are_refused() {
        for (lines, says) in [
            ("A,,Locker 1,,1,,\n", "needs a name"),
            ("A,X,Locker 1,,two,,\n", "isn't a quantity"),
            ("A,X,Locker 1,,-1,,\n", "isn't a quantity"),
            ("A,X,,Top,1,,\n", "needs a locker"),
            ("A,X,Locker 1,,1,,\nA,x,Locker 1,,2,,\n", "twice"),
            (
                "A,X,Locker 1,,1,a,\nA,X,Locker 2,,2,b,\n",
                "different notes",
            ),
            ("A,X,Locker 1,,1,,e\nA,Y,Locker 2,,2,,e\n", "Two items"),
        ] {
            let error = parse(lines).unwrap_err();
            assert!(error.contains(says), "{error}");
        }
    }

    #[test]
    fn an_import_changes_only_what_differs() {
        let list = parse(
            "A,Same,Locker 1,,1,,\nA,Moved,Locker 1,,1,,\nA,Gone,Locker 1,,1,,\nB,Same,Roof,,1,,\n",
        )
        .unwrap();
        let existing = vec![
            stored("1", &list[0], None),
            stored("2", &list[1], Some("p1")),
            stored("3", &list[2], None),
        ];
        let wanted =
            parse("A,Same,Locker 1,,1,,\nA,Moved,Locker 4,,1,,\nB,Same,Roof,,1,,\n").unwrap();
        let plan = plan_import(existing, wanted.clone());
        assert_eq!(plan.unchanged, 1);
        assert_eq!(plan.add, [wanted[2].clone()]);
        assert_eq!(plan.update.len(), 1);
        assert_eq!(plan.update[0].0.id, "2");
        assert_eq!(plan.remove.len(), 1);
        assert_eq!(plan.remove[0].id, "3");
        let overwrites: Vec<_> = plan.overwrites().iter().map(|i| i.id.as_str()).collect();
        assert_eq!(overwrites, ["2"]);
    }
}
