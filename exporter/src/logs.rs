//! Turns CloudWatch log lines into metrics. Which lines are asked for is in [`GROUPS`]:
//! the API also logs email addresses, and those lines are never downloaded.

use std::collections::BTreeSet;

use serde_json::Value;

use crate::State;
use crate::operations::{Operations, PROBE};

pub enum Source {
    Api {
        env: &'static str,
    },
    Push,
    /// Only its Lambda reports.
    Lambda,
    Email,
}

pub struct Group {
    pub name: &'static str,
    pub source: Source,
    /// A CloudWatch Logs filter pattern.
    pub filter: &'static str,
}

const API_FILTER: &str = r#"{ $.type = "platform.report" || $.fields.log_type = "api_request" || $.fields.log_type = "graphql_error" }"#;
const REPORT_FILTER: &str = r#"{ $.type = "platform.report" }"#;

pub const GROUPS: [Group; 6] = [
    Group {
        name: "/aws/lambda/tally-api",
        source: Source::Api { env: "prod" },
        filter: API_FILTER,
    },
    Group {
        name: "/aws/lambda/tally-preprod-api",
        source: Source::Api { env: "preprod" },
        filter: API_FILTER,
    },
    Group {
        name: "/aws/lambda/tally-media",
        source: Source::Lambda,
        filter: REPORT_FILTER,
    },
    Group {
        name: "/aws/lambda/tally-preprod-media",
        source: Source::Lambda,
        filter: REPORT_FILTER,
    },
    Group {
        name: "/aws/lambda/tally-push",
        source: Source::Push,
        filter: r#"{ $.type = "platform.report" || $.fields.message = "push: batch sent" }"#,
    },
    // These do hold recipients' addresses; only the kind of event is kept.
    Group {
        name: "/aws/events/tally-ses-events",
        source: Source::Email,
        filter: "",
    },
];

pub struct Reader {
    pub operations: Operations,
    /// Users left out of the user counts and changes, such as the developer.
    pub excluded: BTreeSet<String>,
}

impl Reader {
    /// Start every kind of change at 0. Prometheus can't see an increase in a series that
    /// first appears at 1, and with this few users that first one matters.
    pub fn start_counters(&self, state: &mut State) {
        for env in ["prod", "preprod"] {
            for used in self.operations.changes() {
                let labels = [
                    ("env", env),
                    ("feature", used.feature),
                    ("action", used.action),
                ];
                state.metrics.add("tally_changes_total", &labels, 0.0);
            }
        }
    }

    /// Count one log line, written at `at` (Unix ms).
    pub fn line(&self, state: &mut State, group: &Group, at: i64, message: &str) {
        let line: Value = serde_json::from_str(message).unwrap_or_default();
        let known = if line["type"] == "platform.report" {
            lambda_report(state, group.name, &line["record"])
        } else {
            match group.source {
                Source::Api { env } if line["fields"]["log_type"] == "api_request" => {
                    self.api_request(state, env, at, &line["fields"])
                }
                Source::Api { env } if line["fields"]["log_type"] == "graphql_error" => {
                    graphql_error(state, env, &line["fields"])
                }
                Source::Push => push_batch(state, &line["fields"]),
                Source::Email => email_event(state, &line),
                _ => None,
            }
        };
        if known.is_none() {
            let labels = [("group", group.name)];
            state
                .metrics
                .add("tally_exporter_unreadable_lines_total", &labels, 1.0);
        }
    }

    fn api_request(&self, state: &mut State, env: &str, at: i64, f: &Value) -> Option<()> {
        let kind = f["operation_type"].as_str()?;
        let name = f["operation_name"].as_str()?;
        let status = f["status"].as_u64()?;
        let seconds = f["latency_ms"].as_f64()? / 1000.0;
        let operation = self.operations.label(kind, name);

        let m = &mut state.metrics;
        let labels = [
            ("env", env),
            ("operation", operation),
            ("status", &status.to_string()),
        ];
        m.add("tally_requests_total", &labels, 1.0);
        if operation != PROBE {
            m.observe("tally_request_duration_seconds", &[("env", env)], seconds);
        }
        for (units, field) in [("read", "rru"), ("write", "wru")] {
            if let Some(n) = f[field].as_f64().filter(|n| *n > 0.0) {
                let labels = [("env", env), ("operation", operation), ("units", units)];
                m.add("tally_dynamodb_request_units_total", &labels, n);
            }
        }

        let user = f["caller_id"].as_str()?;
        if f["caller_type"] != "member" || self.excluded.contains(user) {
            return Some(());
        }
        state.users.seen(user, at);
        let succeeded = status == 200 && f["graphql_error_count"].as_u64()? == 0;
        if let Some(used) = self.operations.used(kind, name).filter(|_| succeeded) {
            let changed = used.action != "view";
            state.users.used(user, used.feature, changed, at);
            if changed {
                let labels = [
                    ("env", env),
                    ("feature", used.feature),
                    ("action", used.action),
                ];
                state.metrics.add("tally_changes_total", &labels, 1.0);
            }
        }
        Some(())
    }
}

fn graphql_error(state: &mut State, env: &str, f: &Value) -> Option<()> {
    // Both come from the server: the schema's field names and the API's own codes.
    let labels = [
        ("env", env),
        ("field", f["field"].as_str()?),
        ("code", f["code"].as_str()?),
    ];
    state
        .metrics
        .add("tally_graphql_errors_total", &labels, 1.0);
    Some(())
}

fn lambda_report(state: &mut State, group: &str, record: &Value) -> Option<()> {
    let function = group.rsplit('/').next()?;
    let metrics = &record["metrics"];
    let init = metrics["initDurationMs"].as_f64();
    let start = if init.is_some() { "cold" } else { "warm" };
    let seconds = (metrics["durationMs"].as_f64()? + init.unwrap_or(0.0)) / 1000.0;
    let status = record["status"].as_str()?;

    let m = &mut state.metrics;
    let labels = [("function", function), ("status", status), ("start", start)];
    m.add("tally_lambda_invocations_total", &labels, 1.0);
    m.observe(
        "tally_lambda_duration_seconds",
        &[("function", function), ("start", start)],
        seconds,
    );
    if let Some(mb) = metrics["maxMemoryUsedMB"].as_f64() {
        m.set(
            "tally_lambda_max_memory_bytes",
            &[("function", function)],
            mb * 1024.0 * 1024.0,
        );
    }
    Some(())
}

fn push_batch(state: &mut State, f: &Value) -> Option<()> {
    for outcome in ["delivered", "retry", "failed", "unregistered"] {
        let n = f[outcome].as_f64()?;
        state
            .metrics
            .add("tally_push_total", &[("outcome", outcome)], n);
    }
    Some(())
}

fn email_event(state: &mut State, line: &Value) -> Option<()> {
    // "Email Delivered" → "delivered"
    let event = line["detail-type"]
        .as_str()?
        .strip_prefix("Email ")?
        .to_lowercase();
    let labels = [("event", event.replace(' ', "_"))];
    state.metrics.add(
        "tally_email_events_total",
        &[(labels[0].0, &labels[0].1)],
        1.0,
    );
    Some(())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn read(lines: &[(usize, Value)]) -> String {
        let reader = Reader {
            operations: Operations::load(),
            excluded: BTreeSet::from(["me".to_owned()]),
        };
        let mut state = State::default();
        for (group, line) in lines {
            reader.line(&mut state, &GROUPS[*group], 1000, &line.to_string());
        }
        state.users.export(&mut state.metrics, 1001);
        state.metrics.render()
    }

    fn request(kind: &str, op: &str, user: &str, errors: u64) -> Value {
        json!({"level": "INFO", "fields": {
            "log_type": "api_request", "operation_type": kind, "operation_name": op,
            "caller_type": "member", "caller_id": user, "status": 200, "latency_ms": 80.0,
            "graphql_error_count": errors, "rru": 1.5, "wru": 0.0,
        }})
    }

    fn has(text: &str, line: &str) {
        assert!(text.lines().any(|l| l == line), "no {line} in\n{text}");
    }

    #[test]
    fn counts_requests_users_and_changes() {
        let text = read(&[
            (0, request("query", "TallyTasks", "a", 0)),
            (1, request("mutation", "TallyCreateTask", "b", 0)),
        ]);
        has(
            &text,
            r#"tally_requests_total{env="prod",operation="TallyTasks",status="200"} 1"#,
        );
        has(
            &text,
            r#"tally_dynamodb_request_units_total{env="prod",operation="TallyTasks",units="read"} 1.5"#,
        );
        has(
            &text,
            r#"tally_changes_total{env="preprod",feature="tasks",action="create"} 1"#,
        );
        has(&text, r#"tally_active_users{window="1d"} 2"#);
        has(
            &text,
            r#"tally_feature_users{feature="tasks",mode="changed",window="1d"} 1"#,
        );
        has(
            &text,
            r#"tally_feature_users{feature="tasks",mode="view_only",window="1d"} 1"#,
        );
    }

    #[test]
    fn counters_start_at_zero_and_keep_what_they_had() {
        let reader = Reader {
            operations: Operations::load(),
            excluded: BTreeSet::new(),
        };
        let mut state = State::default();
        let line = request("mutation", "TallyCreateTask", "a", 0).to_string();
        reader.line(&mut state, &GROUPS[0], 1000, &line);
        reader.start_counters(&mut state);
        let text = state.metrics.render();
        has(
            &text,
            r#"tally_changes_total{env="prod",feature="tasks",action="create"} 1"#,
        );
        has(
            &text,
            r#"tally_changes_total{env="prod",feature="tasks",action="delete"} 0"#,
        );
        assert!(!text.contains(r#"action="view""#), "{text}");
    }

    #[test]
    fn a_failed_change_is_not_a_change() {
        let text = read(&[(0, request("mutation", "TallyCreateTask", "a", 1))]);
        assert!(!text.contains("tally_changes_total{"), "{text}");
        has(&text, r#"tally_active_users{window="1d"} 1"#);
    }

    #[test]
    fn excluded_users_count_as_load_but_not_as_use() {
        let text = read(&[(0, request("mutation", "TallyCreateTask", "me", 0))]);
        has(
            &text,
            r#"tally_requests_total{env="prod",operation="TallyCreateTask",status="200"} 1"#,
        );
        assert!(!text.contains("tally_changes_total{"), "{text}");
        has(&text, r#"tally_active_users{window="1d"} 0"#);
    }

    #[test]
    fn made_up_operation_names_share_a_label_and_users_stay_out() {
        let text = read(&[
            (0, request("query", "Junk1", "secret-user", 0)),
            (0, request("query", "Junk2", "secret-user", 0)),
        ]);
        has(
            &text,
            r#"tally_requests_total{env="prod",operation="other",status="200"} 2"#,
        );
        assert!(
            !text.contains("secret-user") && !text.contains("Junk"),
            "{text}"
        );
    }

    #[test]
    fn reads_lambda_push_and_email_lines() {
        let text = read(&[
            (
                0,
                json!({"type": "platform.report", "record": {"status": "success", "metrics":
                {"durationMs": 1500.0, "initDurationMs": 200.0, "maxMemoryUsedMB": 43}}}),
            ),
            (
                0,
                json!({"type": "platform.report", "record": {"status": "timeout", "metrics":
                {"durationMs": 30000.0}}}),
            ),
            (
                4,
                json!({"fields": {"message": "push: batch sent", "records": 2, "delivered": 2,
                "retry": 0, "failed": 0, "unregistered": 1}}),
            ),
            (
                5,
                json!({"detail-type": "Email Delivery Delayed", "detail": {}}),
            ),
            (
                0,
                json!({"fields": {"log_type": "graphql_error", "field": "tasks", "code": "INTERNAL"}}),
            ),
        ]);
        has(
            &text,
            r#"tally_lambda_invocations_total{function="tally-api",status="success",start="cold"} 1"#,
        );
        has(
            &text,
            r#"tally_lambda_invocations_total{function="tally-api",status="timeout",start="warm"} 1"#,
        );
        has(
            &text,
            r#"tally_lambda_duration_seconds_sum{function="tally-api",start="cold"} 1.7"#,
        );
        has(&text, r#"tally_push_total{outcome="delivered"} 2"#);
        has(
            &text,
            r#"tally_email_events_total{event="delivery_delayed"} 1"#,
        );
        has(
            &text,
            r#"tally_graphql_errors_total{env="prod",field="tasks",code="INTERNAL"} 1"#,
        );
        assert!(!text.contains("unreadable_lines_total{"), "{text}");
    }

    #[test]
    fn counts_what_it_cannot_read() {
        let text = read(&[(0, json!("panicked at")), (4, json!({"fields": {}}))]);
        has(
            &text,
            r#"tally_exporter_unreadable_lines_total{group="/aws/lambda/tally-api"} 1"#,
        );
        has(
            &text,
            r#"tally_exporter_unreadable_lines_total{group="/aws/lambda/tally-push"} 1"#,
        );
    }
}
