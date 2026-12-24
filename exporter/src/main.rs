//! Prometheus metrics for Tally, read from AWS: see README.md.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result};
use axum::{Router, http::header, routing::get};
use clap::Parser;
use serde::{Deserialize, Serialize};
use tracing::{error, info};

use crate::aws::{Aws, DAY, Fetch, HOUR, LogLine};
use crate::logs::{GROUPS, Group, Reader};
use crate::metrics::Registry;
use crate::operations::Operations;
use crate::users::{KEEP_MS, Users};

mod aws;
mod logs;
mod metrics;
mod operations;
mod users;

/// Lines can reach CloudWatch late, so each read starts this far before the last one and
/// skips what it has already counted.
const OVERLAP_MS: i64 = 5 * 60 * 1000;
/// How long after a period ends before CloudWatch's numbers for it are taken as final.
const SETTLE: i64 = 15 * 60;
/// Between tries of a paid fetch that failed.
const RETRY: i64 = 15 * 60;

#[derive(Parser)]
struct Args {
    #[arg(long, env, default_value = "0.0.0.0:9477")]
    listen: String,
    /// Keeps the counters, and where in the logs it is up to. Holds user IDs.
    #[arg(long, env, default_value = "data/state.json")]
    state_file: PathBuf,
    #[arg(long, env, default_value = "ap-southeast-2")]
    region: String,
    #[arg(long, env, default_value = "tally_prod_")]
    table_prefix: String,
    /// CloudFront distributions, as `env=id`.
    #[arg(
        long, env, value_delimiter = ',', value_parser = parse_pair,
        default_value = "prod=E3U9OYMLAI9NYO,preprod=EPAAH2VBYIU8U"
    )]
    distributions: Vec<(String, String)>,
    /// User IDs left out of the user counts and changes, comma-separated.
    #[arg(long, env, value_delimiter = ',')]
    exclude_users: Vec<String>,
}

fn parse_pair(s: &str) -> Result<(String, String)> {
    let (env, id) = s.split_once('=').context("expected env=id")?;
    Ok((env.to_owned(), id.to_owned()))
}

/// Everything kept across a restart.
#[derive(Default, Debug, PartialEq, Serialize, Deserialize)]
pub struct State {
    metrics: Registry,
    users: Users,
    /// Log group → where it is up to.
    cursors: BTreeMap<String, Cursor>,
    /// Schedule → the end of the last period fetched (Unix seconds).
    fetched: BTreeMap<String, i64>,
}

#[derive(Default, Debug, PartialEq, Serialize, Deserialize)]
struct Cursor {
    /// When the last read began (Unix ms).
    read_at: i64,
    /// The events the next read will see again, by ID, with their times.
    counted: BTreeMap<String, i64>,
}

impl State {
    fn load(path: &Path) -> Result<Self> {
        match std::fs::read(path) {
            Ok(bytes) => serde_json::from_slice(&bytes).with_context(|| {
                format!("{} is damaged; delete it to start again", path.display())
            }),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Self::default()),
            Err(e) => Err(e).with_context(|| path.display().to_string()),
        }
    }

    /// Written beside the old one and moved over it, so a crash can't leave half a file.
    fn save(&self, path: &Path) -> Result<()> {
        use std::io::Write;
        use std::os::unix::fs::OpenOptionsExt;
        let next = path.with_extension("tmp");
        let mut options = std::fs::OpenOptions::new();
        let mut file = options
            .write(true)
            .create(true)
            .truncate(true)
            .mode(0o600)
            .open(&next)?;
        file.write_all(&serde_json::to_vec(self)?)?;
        file.sync_all()?;
        std::fs::rename(&next, path)?;
        Ok(())
    }

    /// Where to read `group` from: the first time, as far back as users are remembered.
    fn read_from(&self, group: &Group, now: i64) -> i64 {
        self.cursors
            .get(group.name)
            .map_or(now - KEEP_MS, |c| c.read_at - OVERLAP_MS)
    }

    /// Count the lines not counted before, from a read that began at `read_at`.
    fn count(&mut self, reader: &Reader, group: &Group, read_at: i64, lines: Vec<LogLine>) {
        let mut cursor = self.cursors.remove(group.name).unwrap_or_default();
        for line in lines {
            if cursor.counted.insert(line.id, line.at).is_none() {
                reader.line(self, group, line.at, &line.message);
            }
        }
        cursor.read_at = read_at;
        cursor.counted.retain(|_, at| *at >= read_at - OVERLAP_MS);
        self.cursors.insert(group.name.to_owned(), cursor);
    }

    fn succeeded(&mut self, source: &str) {
        let labels = [("source", source)];
        self.metrics.set(
            "tally_exporter_last_success_timestamp_seconds",
            &labels,
            now_ms() as f64 / 1000.0,
        );
        // Made at 0, so the first failure shows as an increase.
        self.metrics
            .add("tally_exporter_errors_total", &labels, 0.0);
    }

    fn failed(&mut self, source: &str, e: &anyhow::Error) {
        error!("{source}: {e:#}");
        self.metrics
            .add("tally_exporter_errors_total", &[("source", source)], 1.0);
    }
}

/// The whole periods to fetch, if one has ended and settled since `last`.
fn due(last: Option<i64>, period: i64, now: i64) -> Option<(i64, i64)> {
    let to = (now - SETTLE).div_euclid(period) * period;
    let from = last.unwrap_or(to - period);
    (from < to).then_some((from, to))
}

struct Exporter {
    aws: Aws,
    reader: Reader,
    args: Args,
    state: Arc<Mutex<State>>,
    /// Schedule → when it was last tried, for [`RETRY`].
    tried: BTreeMap<&'static str, i64>,
}

fn lock(state: &Mutex<State>) -> MutexGuard<'_, State> {
    state
        .lock()
        .expect("nothing panics while holding the state")
}

impl Exporter {
    async fn tick(&mut self) {
        self.read_logs().await;
        self.scheduled("hourly", HOUR).await;
        self.scheduled("daily", DAY).await;

        let mut state = lock(&self.state);
        let now = now_ms();
        // After the first read, not before, or its 30 days would look like they just happened.
        self.reader.start_counters(&mut state);
        let State { metrics, users, .. } = &mut *state;
        users.prune(now, &self.reader.excluded);
        users.export(metrics, now);
        match state.save(&self.args.state_file) {
            Ok(()) => state.succeeded("state"),
            Err(e) => state.failed("state", &e),
        }
    }

    async fn read_logs(&self) {
        for group in &GROUPS {
            let now = now_ms();
            let since = lock(&self.state).read_from(group, now);
            let result = self.aws.log_lines(group, since).await;
            let mut state = lock(&self.state);
            match result {
                Ok(lines) => {
                    state.count(&self.reader, group, now, lines);
                    state.succeeded(group.name);
                }
                Err(e) => state.failed(group.name, &e),
            }
        }
    }

    async fn scheduled(&mut self, name: &'static str, period: i64) {
        let now = now_ms() / 1000;
        let last = lock(&self.state).fetched.get(name).copied();
        let Some((from, to)) = due(last, period, now) else {
            return;
        };
        if self.tried.get(name).is_some_and(|at| now < at + RETRY) {
            return;
        }
        self.tried.insert(name, now);
        let result = self.fetch(name, period, from, to).await;
        let mut state = lock(&self.state);
        match result {
            Ok((tables, fetches, values)) => {
                if !tables.is_empty() {
                    state.metrics.clear("tally_dynamodb_table_items");
                    state.metrics.clear("tally_dynamodb_table_bytes");
                }
                for (table, items, bytes) in tables {
                    let labels = [("table", table.as_str())];
                    state
                        .metrics
                        .set("tally_dynamodb_table_items", &labels, items as f64);
                    state
                        .metrics
                        .set("tally_dynamodb_table_bytes", &labels, bytes as f64);
                }
                aws::record(&mut state.metrics, &fetches, &values);
                state.fetched.insert(name.to_owned(), to);
                state.succeeded(name);
                info!("{name}: fetched {} CloudWatch metrics", fetches.len());
            }
            Err(e) => state.failed(name, &e),
        }
    }

    #[allow(clippy::type_complexity)]
    async fn fetch(
        &self,
        name: &str,
        period: i64,
        from: i64,
        to: i64,
    ) -> Result<(Vec<(String, i64, i64)>, Vec<Fetch>, aws::Values)> {
        let prefix = &self.args.table_prefix;
        let (tables, fetches) = if name == "daily" {
            let tables = self.aws.tables(prefix).await?;
            let names: Vec<_> = tables.iter().map(|(name, ..)| name.clone()).collect();
            (tables, aws::daily(prefix, &names))
        } else {
            (Vec::new(), aws::hourly(&self.args.distributions))
        };
        let values = self.aws.fetch(&fetches, period, from, to).await?;
        Ok((tables, fetches, values))
    }
}

fn now_ms() -> i64 {
    let since = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("the clock is after 1970");
    since.as_millis() as i64
}

#[tokio::main]
async fn main() -> Result<()> {
    // The AWS SDK logs its credentials' key ID at info.
    let filter = tracing_subscriber::EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| "warn,tally_exporter=info".into());
    tracing_subscriber::fmt().with_env_filter(filter).init();
    let args = Args::parse();
    if let Some(dir) = args.state_file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let state = Arc::new(Mutex::new(State::load(&args.state_file)?));
    // Fail now, not after counting for a while, if it can't be saved.
    lock(&state)
        .save(&args.state_file)
        .context("can't write the state file")?;

    let listener = tokio::net::TcpListener::bind(&args.listen).await?;
    info!("listening on {}", args.listen);
    let mut exporter = Exporter {
        aws: Aws::new(&args.region).await,
        reader: Reader {
            operations: Operations::load(),
            excluded: args
                .exclude_users
                .iter()
                .filter(|u| !u.is_empty())
                .cloned()
                .collect::<BTreeSet<_>>(),
        },
        args,
        state: state.clone(),
        tried: BTreeMap::new(),
    };
    let polling = tokio::spawn(async move {
        let mut timer = tokio::time::interval(Duration::from_secs(60));
        timer.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        loop {
            timer.tick().await;
            exporter.tick().await;
        }
    });

    let metrics = move || {
        let text = lock(&state).metrics.render();
        async { ([(header::CONTENT_TYPE, "text/plain; version=0.0.4")], text) }
    };
    let app = Router::new().route("/metrics", get(metrics));
    let mut terminate = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())?;
    tokio::select! {
        served = axum::serve(listener, app) => served?,
        // Exit, for whatever runs this to restart it, rather than serve stale numbers.
        ended = polling => ended.context("polling stopped")?,
        _ = tokio::signal::ctrl_c() => {}
        _ = terminate.recv() => {}
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(id: &str, at: i64) -> LogLine {
        let message = r#"{"fields":{"log_type":"graphql_error","field":"f","code":"C"}}"#;
        LogLine {
            id: id.to_owned(),
            at,
            message: message.to_owned(),
        }
    }

    #[test]
    fn overlapping_reads_count_each_line_once() {
        let reader = Reader {
            operations: Operations::load(),
            excluded: BTreeSet::new(),
        };
        let mut state = State::default();
        let start = 10 * KEEP_MS;
        assert_eq!(state.read_from(&GROUPS[0], start), start - KEEP_MS);
        state.count(
            &reader,
            &GROUPS[0],
            start,
            vec![line("a", start - 1000), line("old", 5)],
        );
        let next = start + 60_000;
        assert_eq!(state.read_from(&GROUPS[0], next), start - OVERLAP_MS);

        // Saved and loaded in between, as over a restart; "late" arrived after the first read.
        let path = std::env::temp_dir().join(format!("tally-exporter-{}.json", std::process::id()));
        state.save(&path).unwrap();
        let mut state = State::load(&path).unwrap();
        std::fs::remove_file(&path).unwrap();
        let lines = vec![
            line("a", start - 1000),
            line("late", start - 2000),
            line("b", start + 5),
        ];
        state.count(&reader, &GROUPS[0], next, lines);

        let want = r#"tally_graphql_errors_total{env="prod",field="f",code="C"} 4"#;
        let text = state.metrics.render();
        assert!(text.lines().any(|l| l == want), "{text}");
    }

    #[test]
    fn fetches_whole_settled_periods_once() {
        let noon = 100 * DAY + 12 * HOUR;
        assert_eq!(due(None, HOUR, noon), Some((noon - 2 * HOUR, noon - HOUR)));
        assert_eq!(due(Some(noon - HOUR), HOUR, noon), None);
        assert_eq!(
            due(Some(noon - HOUR), HOUR, noon + SETTLE),
            Some((noon - HOUR, noon))
        );
        // Three hours down: one fetch covers them all.
        assert_eq!(
            due(Some(noon - 4 * HOUR), HOUR, noon + SETTLE),
            Some((noon - 4 * HOUR, noon))
        );
    }
}
