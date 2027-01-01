//! Which feature each GraphQL operation belongs to (`operations.txt`).
//!
//! Clients choose their operation names, so only the ones listed there become labels:
//! anything else is `other`, or a stranger could create metrics without limit.

use std::collections::HashMap;

pub const FEATURES: &[&str] = &[
    "calendar",
    "checklists",
    "contacts",
    "documents",
    "equipment",
    "history",
    "locate",
    "map",
    "meetings",
    "members",
    "notes",
    "notifications",
    "on_call",
    "photos",
    "readiness",
    "reservations",
    "search",
    "tasks",
];

/// What blackbox_exporter calls its query (see deploy/blackbox.yml).
pub const PROBE: &str = "TallyProbe";

/// Operation names the API gives requests that aren't a named GraphQL operation.
const SERVER_NAMES: [&str; 5] = [
    "unknown",
    "oauth:token",
    "oauth:revoke",
    "offline:sync",
    PROBE,
];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Use {
    pub feature: &'static str,
    /// `view`, or what was changed: `create`, `update`…
    pub action: &'static str,
}

/// Operation type → name → what it's using.
pub struct Operations(HashMap<&'static str, HashMap<&'static str, Option<Use>>>);

impl Operations {
    pub fn load() -> Self {
        let mut operations: HashMap<_, HashMap<_, _>> = HashMap::new();
        for line in include_str!("operations.txt").lines() {
            if line.starts_with('#') || line.trim().is_empty() {
                continue;
            }
            let words: Vec<_> = line.split_whitespace().collect();
            let [kind, name, feature, action] = words[..] else {
                panic!("operations.txt: expected 4 columns: {line}");
            };
            let used = (feature != "-").then_some(Use { feature, action });
            operations.entry(kind).or_default().insert(name, used);
        }
        Self(operations)
    }

    /// The operation's name as a label.
    pub fn label(&self, kind: &str, name: &str) -> &'static str {
        if let Some(name) = SERVER_NAMES.iter().find(|n| **n == name) {
            return name;
        }
        self.entry(kind, name).map_or("other", |(name, _)| name)
    }

    /// What a member doing this operation is using, if it says anything.
    pub fn used(&self, kind: &str, name: &str) -> Option<Use> {
        self.entry(kind, name)?.1
    }

    /// Every kind of change there is.
    pub fn changes(&self) -> impl Iterator<Item = Use> {
        self.0
            .values()
            .flat_map(HashMap::values)
            .flatten()
            .copied()
            .filter(|u| u.action != "view")
    }

    fn entry(&self, kind: &str, name: &str) -> Option<(&'static str, Option<Use>)> {
        self.0
            .get(kind)?
            .get_key_value(name)
            .map(|(name, used)| (*name, *used))
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;
    use std::path::Path;

    use super::*;

    #[test]
    fn every_feature_is_declared_and_used() {
        let ops = Operations::load();
        let used: BTreeSet<_> = ops
            .0
            .values()
            .flat_map(HashMap::values)
            .flatten()
            .map(|u| u.feature)
            .collect();
        assert_eq!(used, BTreeSet::from_iter(FEATURES.iter().copied()));
    }

    #[test]
    fn views_are_queries_and_changes_are_mutations() {
        for (kind, operations) in &Operations::load().0 {
            for (name, used) in operations {
                if let Some(used) = used {
                    assert_eq!(*kind == "query", used.action == "view", "{name}");
                }
            }
        }
    }

    #[test]
    fn the_type_tells_apart_operations_with_one_name() {
        let ops = Operations::load();
        assert_eq!(
            ops.used("mutation", "TallyInvite").unwrap().feature,
            "members"
        );
        assert_eq!(ops.used("query", "TallyInvite"), None);
        assert_eq!(ops.label("query", "TallyInvite"), "TallyInvite");
        assert_eq!(ops.label("query", "MadeUp"), "other");
    }

    /// Fails when a client has an operation `operations.txt` doesn't, or the other way round.
    #[test]
    fn lists_exactly_what_the_clients_send() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let mut sent = BTreeSet::new();
        for client in ["app/src", "web/src"] {
            scan(&root.join(client), &mut sent);
        }
        let ops = Operations::load();
        let listed: BTreeSet<_> = ops
            .0
            .iter()
            .flat_map(|(kind, names)| names.keys().map(|n| (kind.to_string(), n.to_string())))
            .collect();
        let missing: Vec<_> = sent.difference(&listed).collect();
        let stale: Vec<_> = listed.difference(&sent).collect();
        assert!(missing.is_empty(), "add to operations.txt: {missing:?}");
        assert!(
            stale.is_empty(),
            "no client sends these any more: {stale:?}"
        );
    }

    fn scan(dir: &Path, sent: &mut BTreeSet<(String, String)>) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let name = path.file_name().unwrap().to_str().unwrap();
            if path.is_dir() {
                if !["__generated__", "__tests__"].contains(&name) {
                    scan(&path, sent);
                }
            } else if (name.ends_with(".ts") || name.ends_with(".tsx")) && !name.contains(".test.")
            {
                find_operations(&std::fs::read_to_string(&path).unwrap(), sent);
            }
        }
    }

    /// `query Name($…) {`, `mutation Name {` or `query Name @directive {`, wherever it appears in the source.
    fn find_operations(source: &str, sent: &mut BTreeSet<(String, String)>) {
        for kind in ["query", "mutation"] {
            for (at, _) in source.match_indices(kind) {
                if source[..at].ends_with(|c: char| c.is_alphanumeric()) {
                    continue;
                }
                let rest = &source[at + kind.len()..];
                let after = rest.trim_start();
                let end = after
                    .find(|c: char| !c.is_alphanumeric())
                    .unwrap_or(after.len());
                let (name, tail) = after.split_at(end);
                let tail = tail.trim_start();
                let opens = tail.starts_with(['{', '@']) || tail.starts_with("($") || {
                    tail.strip_prefix('(')
                        .is_some_and(|t| t.trim_start().starts_with('$'))
                };
                if rest.starts_with(char::is_whitespace) && !name.is_empty() && opens {
                    sent.insert((kind.to_owned(), name.to_owned()));
                }
            }
        }
    }
}
