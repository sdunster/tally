//! Reading AWS: log lines (free), table sizes (free), and the few CloudWatch metrics the
//! logs can't give.
//!
//! CloudWatch charges about $0.01 per 1,000 metrics fetched, however many data points each
//! has. So those are fetched hourly or daily, and a period missed while the exporter was
//! down is picked up by the next fetch at no extra cost.

use anyhow::{Context, Result, ensure};
use aws_sdk_cloudwatch::primitives::DateTime;
use aws_sdk_cloudwatch::types::{
    Dimension, Metric, MetricDataQuery, MetricStat, ScanBy, StatusCode,
};

use crate::logs::Group;
use crate::metrics::Registry;

pub struct Aws {
    logs: aws_sdk_cloudwatchlogs::Client,
    dynamodb: aws_sdk_dynamodb::Client,
    cloudwatch: aws_sdk_cloudwatch::Client,
    /// CloudFront's metrics are only in us-east-1.
    cloudwatch_us: aws_sdk_cloudwatch::Client,
}

pub struct LogLine {
    pub id: String,
    pub at: i64,
    pub message: String,
}

pub const HOUR: i64 = 60 * 60;
pub const DAY: i64 = 24 * HOUR;

/// What to do with a metric's value for each period.
#[derive(Clone, Copy)]
enum Into {
    /// Add it to a counter.
    Total,
    /// Set a gauge to the latest, times this.
    Latest(f64),
}

/// One CloudWatch metric to fetch, and the metric of ours it becomes.
pub struct Fetch {
    namespace: &'static str,
    metric: &'static str,
    stat: &'static str,
    dimensions: Vec<(&'static str, String)>,
    to: &'static str,
    labels: Vec<(&'static str, String)>,
    into: Into,
}

/// Values for complete periods, oldest first, in the order of the fetches they answer.
pub type Values = Vec<Vec<f64>>;

impl Aws {
    pub async fn new(region: &str) -> Self {
        let config = |region: &str| {
            aws_config::defaults(aws_config::BehaviorVersion::latest())
                .region(aws_config::Region::new(region.to_owned()))
                .load()
        };
        let (here, us) = tokio::join!(config(region), config("us-east-1"));
        Self {
            logs: aws_sdk_cloudwatchlogs::Client::new(&here),
            dynamodb: aws_sdk_dynamodb::Client::new(&here),
            cloudwatch: aws_sdk_cloudwatch::Client::new(&here),
            cloudwatch_us: aws_sdk_cloudwatch::Client::new(&us),
        }
    }

    /// `group`'s lines from `since` (Unix ms) on.
    pub async fn log_lines(&self, group: &Group, since: i64) -> Result<Vec<LogLine>> {
        let mut request = self
            .logs
            .filter_log_events()
            .log_group_name(group.name)
            .start_time(since);
        if !group.filter.is_empty() {
            request = request.filter_pattern(group.filter);
        }
        let mut pages = request.into_paginator().send();
        let mut lines = Vec::new();
        while let Some(page) = pages.next().await {
            for event in page?.events.unwrap_or_default() {
                let (Some(id), Some(at)) = (event.event_id, event.timestamp) else {
                    continue;
                };
                lines.push(LogLine {
                    id,
                    at,
                    message: event.message.unwrap_or_default(),
                });
            }
        }
        Ok(lines)
    }

    /// The tables whose names start with `prefix`, each with its rows and bytes.
    pub async fn tables(&self, prefix: &str) -> Result<Vec<(String, i64, i64)>> {
        let mut names = self.dynamodb.list_tables().into_paginator().items().send();
        let mut tables = Vec::new();
        while let Some(name) = names.next().await {
            let name = name?;
            let Some(short) = name.strip_prefix(prefix) else {
                continue;
            };
            let reply = self
                .dynamodb
                .describe_table()
                .table_name(&name)
                .send()
                .await?;
            let table = reply.table.context("DescribeTable returned no table")?;
            tables.push((
                short.to_owned(),
                table.item_count.unwrap_or(0),
                table.table_size_bytes.unwrap_or(0),
            ));
        }
        ensure!(!tables.is_empty(), "no DynamoDB tables start with {prefix}");
        Ok(tables)
    }

    /// Fetch each metric's `period`s from `from` to `to` (Unix seconds, whole periods).
    pub async fn fetch(
        &self,
        fetches: &[Fetch],
        period: i64,
        from: i64,
        to: i64,
    ) -> Result<Values> {
        let mut values = vec![Vec::new(); fetches.len()];
        for (client, cloudfront) in [(&self.cloudwatch, false), (&self.cloudwatch_us, true)] {
            let queries: Vec<_> = fetches
                .iter()
                .enumerate()
                .filter(|(_, f)| (f.namespace == "AWS/CloudFront") == cloudfront)
                .map(|(i, f)| f.query(i, period))
                .collect::<Result<_>>()?;
            // The API's limit is 500 a request.
            for chunk in queries.chunks(500) {
                let mut pages = client
                    .get_metric_data()
                    .set_metric_data_queries(Some(chunk.to_vec()))
                    .start_time(DateTime::from_secs(from))
                    .end_time(DateTime::from_secs(to))
                    .scan_by(ScanBy::TimestampAscending)
                    .into_paginator()
                    .send();
                while let Some(page) = pages.next().await {
                    for result in page?.metric_data_results.unwrap_or_default() {
                        let failed = matches!(
                            result.status_code,
                            Some(StatusCode::InternalError | StatusCode::Forbidden)
                        );
                        ensure!(!failed, "CloudWatch couldn't read {:?}", result.label);
                        let i: usize = result.id.context("no id")?[1..].parse()?;
                        values[i].extend(result.values.unwrap_or_default());
                    }
                }
            }
        }
        Ok(values)
    }
}

impl Fetch {
    fn query(&self, i: usize, period: i64) -> Result<MetricDataQuery> {
        let dimensions = self
            .dimensions
            .iter()
            .map(|(name, value)| Dimension::builder().name(*name).value(value).build())
            .collect();
        let metric = Metric::builder()
            .namespace(self.namespace)
            .metric_name(self.metric)
            .set_dimensions(Some(dimensions))
            .build();
        let stat = MetricStat::builder()
            .metric(metric)
            .period(period as i32)
            .stat(self.stat)
            .build();
        Ok(MetricDataQuery::builder()
            .id(format!("m{i}"))
            .metric_stat(stat)
            .build())
    }
}

/// Record what [`Aws::fetch`] found. A metric with no data had nothing happen; its counter
/// is still made, so it reads 0 rather than being missing.
pub fn record(metrics: &mut Registry, fetches: &[Fetch], values: &Values) {
    for (fetch, values) in fetches.iter().zip(values) {
        let labels: Vec<_> = fetch.labels.iter().map(|(k, v)| (*k, v.as_str())).collect();
        match (fetch.into, values.last()) {
            (Into::Total, _) => metrics.add(fetch.to, &labels, values.iter().sum()),
            (Into::Latest(scale), Some(last)) => metrics.set(fetch.to, &labels, last * scale),
            (Into::Latest(_), None) => {}
        }
    }
}

pub fn hourly(distributions: &[(String, String)]) -> Vec<Fetch> {
    let functions = [
        "tally-api",
        "tally-preprod-api",
        "tally-media",
        "tally-preprod-media",
        "tally-push",
    ];
    let mut fetches: Vec<_> = functions
        .iter()
        .map(|function| Fetch {
            namespace: "AWS/Lambda",
            metric: "Throttles",
            stat: "Sum",
            dimensions: vec![("FunctionName", function.to_string())],
            to: "tally_lambda_throttles_total",
            labels: vec![("function", function.to_string())],
            into: Into::Total,
        })
        .collect();
    fetches.push(Fetch {
        namespace: "AWS/Lambda",
        metric: "IteratorAge",
        stat: "Maximum",
        dimensions: vec![("FunctionName", "tally-push".to_owned())],
        to: "tally_push_iterator_age_seconds",
        labels: vec![],
        into: Into::Latest(0.001),
    });
    for (env, id) in distributions {
        let mut add = |metric, stat, to, mut labels: Vec<_>, into| {
            labels.insert(0, ("env", env.clone()));
            fetches.push(Fetch {
                namespace: "AWS/CloudFront",
                metric,
                stat,
                dimensions: vec![
                    ("DistributionId", id.clone()),
                    ("Region", "Global".to_owned()),
                ],
                to,
                labels,
                into,
            });
        };
        add(
            "Requests",
            "Sum",
            "tally_cloudfront_requests_total",
            vec![],
            Into::Total,
        );
        // CloudFront gives percentages.
        for (metric, class) in [("4xxErrorRate", "4xx"), ("5xxErrorRate", "5xx")] {
            let labels = vec![("status", class.to_owned())];
            add(
                metric,
                "Average",
                "tally_cloudfront_error_ratio",
                labels,
                Into::Latest(0.01),
            );
        }
    }
    fetches
}

pub fn daily(prefix: &str, tables: &[String]) -> Vec<Fetch> {
    let mut fetches = Vec::new();
    for table in tables {
        for (metric, units) in [
            ("ConsumedReadCapacityUnits", "read"),
            ("ConsumedWriteCapacityUnits", "write"),
        ] {
            fetches.push(Fetch {
                namespace: "AWS/DynamoDB",
                metric,
                stat: "Sum",
                dimensions: vec![("TableName", format!("{prefix}{table}"))],
                to: "tally_dynamodb_table_units_total",
                labels: vec![("table", table.clone()), ("units", units.to_owned())],
                into: Into::Total,
            });
        }
    }
    for (metric, job, outcome) in [
        ("NumberOfBackupJobsCompleted", "backup", "completed"),
        ("NumberOfBackupJobsFailed", "backup", "failed"),
        ("NumberOfCopyJobsCompleted", "copy", "completed"),
        ("NumberOfCopyJobsFailed", "copy", "failed"),
    ] {
        fetches.push(Fetch {
            namespace: "AWS/Backup",
            metric,
            stat: "Sum",
            dimensions: vec![],
            to: "tally_backup_jobs_total",
            labels: vec![("kind", job.to_owned()), ("outcome", outcome.to_owned())],
            into: Into::Total,
        });
    }
    fetches
}
