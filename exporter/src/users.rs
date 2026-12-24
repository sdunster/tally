//! Who has used Tally, and what they used, as the latest time for each: enough to count
//! distinct users over any window up to [`KEEP_MS`]. User IDs are kept only here (and in
//! the state file); they are never a label.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::metrics::Registry;
use crate::operations::FEATURES;

const DAY_MS: i64 = 24 * 60 * 60 * 1000;
const WINDOWS: [(&str, i64); 3] = [("1d", DAY_MS), ("7d", 7 * DAY_MS), ("30d", 30 * DAY_MS)];
/// How far back a first run reads the logs, and how long a user is remembered.
pub const KEEP_MS: i64 = 30 * DAY_MS;

#[derive(Default, Debug, PartialEq, Serialize, Deserialize)]
pub struct Users {
    /// User → when they last made a request.
    active: BTreeMap<String, i64>,
    /// Feature → user → when they last used it.
    features: BTreeMap<String, BTreeMap<String, LastUse>>,
}

#[derive(Default, Debug, PartialEq, Serialize, Deserialize)]
struct LastUse {
    viewed: Option<i64>,
    changed: Option<i64>,
}

impl LastUse {
    fn latest(&self) -> Option<i64> {
        self.viewed.max(self.changed)
    }
}

impl Users {
    pub fn seen(&mut self, user: &str, at: i64) {
        let last = self.active.entry(user.to_owned()).or_insert(at);
        *last = at.max(*last);
    }

    pub fn used(&mut self, user: &str, feature: &str, changed: bool, at: i64) {
        let last = self
            .features
            .entry(feature.to_owned())
            .or_default()
            .entry(user.to_owned())
            .or_default();
        let slot = if changed {
            &mut last.changed
        } else {
            &mut last.viewed
        };
        *slot = Some(at).max(*slot);
    }

    pub fn export(&self, metrics: &mut Registry, now: i64) {
        for (window, length) in WINDOWS {
            let since = now - length;
            let active = self.active.values().filter(|at| **at > since).count();
            metrics.set("tally_active_users", &[("window", window)], active as f64);
            // Every feature, used or not, so an unused one reads 0 instead of vanishing.
            for feature in FEATURES {
                let users = || {
                    self.features
                        .get(*feature)
                        .into_iter()
                        .flat_map(|u| u.values())
                };
                let used = users().filter(|u| u.latest() > Some(since)).count();
                let changed = users().filter(|u| u.changed > Some(since)).count();
                for (mode, n) in [("changed", changed), ("view_only", used - changed)] {
                    let labels = [("feature", *feature), ("mode", mode), ("window", window)];
                    metrics.set("tally_feature_users", &labels, n as f64);
                }
            }
        }
    }

    /// Drop whoever no window counts any more, and anyone in `excluded`.
    pub fn prune(&mut self, now: i64, excluded: &BTreeSet<String>) {
        let since = now - KEEP_MS;
        self.active
            .retain(|user, at| *at > since && !excluded.contains(user));
        for users in self.features.values_mut() {
            users.retain(|user, last| last.latest() > Some(since) && !excluded.contains(user));
        }
        self.features.retain(|_, users| !users.is_empty());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn has(users: &Users, now: i64, line: &str) {
        let mut m = Registry::default();
        users.export(&mut m, now);
        let text = m.render();
        assert!(text.lines().any(|l| l == line), "no {line} in\n{text}");
    }

    #[test]
    fn counts_each_user_once_as_changed_or_view_only() {
        let now = 100 * DAY_MS;
        let mut u = Users::default();
        u.used("a", "tasks", false, now - 1);
        u.used("a", "tasks", true, now - 2 * DAY_MS);
        u.used("b", "tasks", false, now - 1);
        // Today a only looked; over the week a made a change.
        has(
            &u,
            now,
            r#"tally_feature_users{feature="tasks",mode="changed",window="1d"} 0"#,
        );
        has(
            &u,
            now,
            r#"tally_feature_users{feature="tasks",mode="view_only",window="1d"} 2"#,
        );
        has(
            &u,
            now,
            r#"tally_feature_users{feature="tasks",mode="changed",window="7d"} 1"#,
        );
        has(
            &u,
            now,
            r#"tally_feature_users{feature="tasks",mode="view_only",window="7d"} 1"#,
        );
        has(
            &u,
            now,
            r#"tally_feature_users{feature="map",mode="changed",window="7d"} 0"#,
        );
    }

    #[test]
    fn an_older_event_never_moves_a_user_back() {
        let now = 100 * DAY_MS;
        let mut u = Users::default();
        u.seen("a", now - 1);
        u.seen("a", now - 9 * DAY_MS);
        has(&u, now, r#"tally_active_users{window="1d"} 1"#);
    }

    #[test]
    fn prunes_the_old_and_the_excluded() {
        let now = 100 * DAY_MS;
        let mut u = Users::default();
        u.seen("old", now - 31 * DAY_MS);
        u.seen("me", now);
        u.used("me", "map", true, now);
        u.prune(now, &BTreeSet::from(["me".to_owned()]));
        assert_eq!(u, Users::default());
    }
}
