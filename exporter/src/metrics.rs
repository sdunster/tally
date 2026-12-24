//! The metrics themselves: a small registry that is saved to disk with the rest of the
//! state, so counters carry on across a restart, and rendered as Prometheus text.

use std::collections::BTreeMap;
use std::fmt::Write;

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Counter,
    Gauge,
    Histogram,
}

/// Every metric: a name not listed here is a bug, and panics in tests and debug builds.
const METRICS: &[(&str, Kind, &str)] = &[
    (
        "tally_requests_total",
        Kind::Counter,
        "API requests, by operation and HTTP status.",
    ),
    (
        "tally_request_duration_seconds",
        Kind::Histogram,
        "Time the API spent on a request, probes left out. Excludes Lambda's own start-up.",
    ),
    (
        "tally_graphql_errors_total",
        Kind::Counter,
        "Failed top-level GraphQL fields (the HTTP status is still 200).",
    ),
    (
        "tally_dynamodb_request_units_total",
        Kind::Counter,
        "DynamoDB request units used by API requests, by operation.",
    ),
    (
        "tally_changes_total",
        Kind::Counter,
        "Successful changes made by members, by feature.",
    ),
    (
        "tally_active_users",
        Kind::Gauge,
        "Distinct signed-in users over the window, prod and preprod together.",
    ),
    (
        "tally_feature_users",
        Kind::Gauge,
        "Distinct users of a feature over the window: those who changed something, and those who only viewed.",
    ),
    (
        "tally_lambda_invocations_total",
        Kind::Counter,
        "Lambda invocations, by outcome and cold or warm start.",
    ),
    (
        "tally_lambda_duration_seconds",
        Kind::Histogram,
        "Lambda run time, including start-up when cold.",
    ),
    (
        "tally_lambda_max_memory_bytes",
        Kind::Gauge,
        "Most memory used, as of the function's latest invocation.",
    ),
    (
        "tally_lambda_throttles_total",
        Kind::Counter,
        "Throttled Lambda invocations. Updated hourly.",
    ),
    (
        "tally_push_iterator_age_seconds",
        Kind::Gauge,
        "Furthest the push Lambda fell behind in the last hour with data. Updated hourly.",
    ),
    (
        "tally_push_total",
        Kind::Counter,
        "Push notifications by outcome.",
    ),
    (
        "tally_email_events_total",
        Kind::Counter,
        "Email delivery events.",
    ),
    (
        "tally_cloudfront_requests_total",
        Kind::Counter,
        "CloudFront requests. Updated hourly.",
    ),
    (
        "tally_cloudfront_error_ratio",
        Kind::Gauge,
        "Share of CloudFront requests that failed in the last hour with data. Updated hourly.",
    ),
    (
        "tally_dynamodb_table_units_total",
        Kind::Counter,
        "DynamoDB units used by a table, indexes left out, whoever used them. Updated daily.",
    ),
    (
        "tally_dynamodb_table_items",
        Kind::Gauge,
        "Rows in a table. DynamoDB refreshes this about every 6 hours; read daily.",
    ),
    (
        "tally_dynamodb_table_bytes",
        Kind::Gauge,
        "Size of a table. DynamoDB refreshes this about every 6 hours; read daily.",
    ),
    (
        "tally_backup_jobs_total",
        Kind::Counter,
        "AWS Backup jobs by kind and outcome. Updated daily.",
    ),
    (
        "tally_exporter_last_success_timestamp_seconds",
        Kind::Gauge,
        "When each source was last read successfully.",
    ),
    (
        "tally_exporter_errors_total",
        Kind::Counter,
        "Failed reads of each source.",
    ),
    (
        "tally_exporter_unreadable_lines_total",
        Kind::Counter,
        "Log lines that weren't in a form this exporter knows.",
    ),
];

/// Upper bounds, in seconds. Warm requests take about 0.1 s and cold ones about 1.5 s.
const BUCKETS: [f64; 11] = [0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 1.5, 2.0, 5.0, 10.0, 30.0];

#[derive(Clone, Default, Debug, PartialEq, Serialize, Deserialize)]
struct Histogram {
    /// How many fell in each bucket alone (rendering adds them up).
    counts: [u64; BUCKETS.len()],
    count: u64,
    sum: f64,
}

/// Values are keyed by metric, then by the labels as rendered: `env="prod",status="200"`.
#[derive(Default, Debug, PartialEq, Serialize, Deserialize)]
pub struct Registry {
    values: BTreeMap<String, BTreeMap<String, f64>>,
    histograms: BTreeMap<String, BTreeMap<String, Histogram>>,
}

type Labels<'a> = &'a [(&'a str, &'a str)];

impl Registry {
    pub fn add(&mut self, name: &str, labels: Labels, by: f64) {
        debug_assert!(is(name, Kind::Counter), "{name} is not a counter");
        *self.value(name, labels) += by;
    }

    pub fn set(&mut self, name: &str, labels: Labels, to: f64) {
        debug_assert!(is(name, Kind::Gauge), "{name} is not a gauge");
        *self.value(name, labels) = to;
    }

    pub fn observe(&mut self, name: &str, labels: Labels, value: f64) {
        debug_assert!(is(name, Kind::Histogram), "{name} is not a histogram");
        let h = self
            .histograms
            .entry(name.to_owned())
            .or_default()
            .entry(render_labels(labels))
            .or_default();
        if let Some(i) = BUCKETS.iter().position(|b| value <= *b) {
            h.counts[i] += 1;
        }
        h.count += 1;
        h.sum += value;
    }

    /// Forget a gauge's values, before setting it afresh.
    pub fn clear(&mut self, name: &str) {
        self.values.remove(name);
    }

    fn value(&mut self, name: &str, labels: Labels) -> &mut f64 {
        self.values
            .entry(name.to_owned())
            .or_default()
            .entry(render_labels(labels))
            .or_default()
    }

    pub fn render(&self) -> String {
        let mut out = String::new();
        for (name, kind, help) in METRICS {
            let kind_name = match kind {
                Kind::Counter => "counter",
                Kind::Gauge => "gauge",
                Kind::Histogram => "histogram",
            };
            let _ = writeln!(out, "# HELP {name} {help}\n# TYPE {name} {kind_name}");
            for (labels, value) in self.values.get(*name).into_iter().flatten() {
                let braces = if labels.is_empty() {
                    String::new()
                } else {
                    format!("{{{labels}}}")
                };
                let _ = writeln!(out, "{name}{braces} {value}");
            }
            for (labels, h) in self.histograms.get(*name).into_iter().flatten() {
                let mut total = 0;
                for (bound, count) in BUCKETS.iter().zip(h.counts) {
                    total += count;
                    let _ = writeln!(out, "{name}_bucket{{{labels},le=\"{bound}\"}} {total}");
                }
                let _ = writeln!(out, "{name}_bucket{{{labels},le=\"+Inf\"}} {}", h.count);
                let _ = writeln!(out, "{name}_sum{{{labels}}} {}", h.sum);
                let _ = writeln!(out, "{name}_count{{{labels}}} {}", h.count);
            }
        }
        out
    }
}

fn is(name: &str, kind: Kind) -> bool {
    METRICS.iter().any(|(n, k, _)| *n == name && *k == kind)
}

fn render_labels(labels: Labels) -> String {
    let escape = |v: &str| {
        v.replace('\\', "\\\\")
            .replace('"', "\\\"")
            .replace('\n', "\\n")
    };
    labels
        .iter()
        .map(|(k, v)| format!("{k}=\"{}\"", escape(v)))
        .collect::<Vec<_>>()
        .join(",")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_counters_and_escapes_labels() {
        let mut r = Registry::default();
        r.add(
            "tally_exporter_errors_total",
            &[("source", "a\"b\\c\nd")],
            2.0,
        );
        r.add(
            "tally_exporter_errors_total",
            &[("source", "a\"b\\c\nd")],
            1.0,
        );
        let line = r#"tally_exporter_errors_total{source="a\"b\\c\nd"} 3"#;
        assert!(r.render().lines().any(|l| l == line), "{}", r.render());
    }

    #[test]
    fn histogram_buckets_are_cumulative() {
        let mut r = Registry::default();
        for v in [0.01, 0.1, 1.7, 60.0] {
            r.observe("tally_request_duration_seconds", &[("env", "prod")], v);
        }
        let text = r.render();
        for line in [
            r#"tally_request_duration_seconds_bucket{env="prod",le="0.025"} 1"#,
            r#"tally_request_duration_seconds_bucket{env="prod",le="0.1"} 2"#,
            r#"tally_request_duration_seconds_bucket{env="prod",le="30"} 3"#,
            r#"tally_request_duration_seconds_bucket{env="prod",le="+Inf"} 4"#,
            r#"tally_request_duration_seconds_count{env="prod"} 4"#,
        ] {
            assert!(text.lines().any(|l| l == line), "no {line} in\n{text}");
        }
    }
}
