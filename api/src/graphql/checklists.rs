//! Checklists: lists of things to check that a location's members define, such as a
//! vehicle pre-start, used by the Tally app. The rules (validation) are in
//! [`crate::checklists`]; storage is described in SCHEMA.md. This module holds the
//! GraphQL types and the bodies of the `Location.checklists` / `Query.checklist` fields
//! and the checklist mutations, which `tally.rs`, `query.rs` and `mutations.rs` call
//! through thin resolvers.
//!
//! Working through a checklist is a [`ChecklistRun`]: `startChecklist` copies the
//! checklist's name and items into one, `setChecklistRunItem` checks an item off or
//! clears it, and `finishChecklistRun` closes it. A finished run is the result, and
//! can't be changed. Runs are read with `Location.checklistRuns` and
//! `Query.checklistRun`.
//!
//! Access is [`require_checklist_access`] on the checklist's (or run's) location
//! throughout: any member who can use the unit in Tally may read, add, edit and delete
//! its checklists, start and work through a run, and see every run's result. Who made
//! or changed something, or checked an item, is recorded by person ID and shown as the
//! member's name.

use anyhow::Result;
use async_graphql::{Context, Enum, ID, MaybeUndefined, Object};
use std::sync::Arc;

use super::auth::require_checklist_access;
use super::error::{ApiError, ErrorCode};
use crate::app::{App, HasDb};
use crate::checklists;
use crate::db::{self, ChecklistStore, Handler, LocationStore};

pub struct Checklist<A: App + HasDb + 'static> {
    _marker: std::marker::PhantomData<A>,
    rec: db::Checklist,
}

impl<A: App + HasDb + Send + Sync + 'static> Checklist<A> {
    pub fn new(rec: db::Checklist) -> Self {
        Self {
            _marker: Default::default(),
            rec,
        }
    }
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> Checklist<A> {
    /// Every change to it, oldest first. See `ChangeEvent`.
    async fn history(&self, ctx: &Context<'_>) -> Result<Vec<super::history::ChangeEvent<A>>> {
        super::history::record_history::<A>(ctx, &self.rec.location_id, &self.rec.id).await
    }

    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    /// One line.
    async fn name(&self) -> &str {
        &self.rec.name
    }

    /// Plain text: when to run it, what it is for.
    async fn description(&self) -> Option<&str> {
        self.rec.description.as_deref()
    }

    async fn location_id(&self) -> ID {
        ID(self.rec.location_id.clone())
    }

    /// What to check, one line each, in order. Never empty.
    async fn items(&self) -> &[String] {
        &self.rec.items
    }

    /// Bumped by every change; pass it back to `updateChecklist`.
    async fn version(&self) -> i32 {
        self.rec.version as i32
    }

    async fn created_at(&self) -> i64 {
        self.rec.created_at as i64
    }

    /// Name of the member who created the checklist.
    async fn created_by(&self, ctx: &Context<'_>) -> Result<Option<String>> {
        super::tally::member_name::<A>(ctx, self.rec.created_by.as_deref()).await
    }

    async fn updated_at(&self) -> i64 {
        self.rec.updated_at as i64
    }

    /// Name of the member who last changed the checklist.
    async fn updated_by(&self, ctx: &Context<'_>) -> Result<Option<String>> {
        super::tally::member_name::<A>(ctx, self.rec.updated_by.as_deref()).await
    }
}

/// Which of a location's checklist runs to list.
#[derive(Enum, Copy, Clone, Debug, Eq, PartialEq, Default)]
pub enum ChecklistRunState {
    /// Started and not yet finished.
    #[default]
    InProgress,
    /// Finished: the results.
    Finished,
}

/// One time through a checklist. Its name and items are copied from the checklist when
/// it starts, so they stay as they were even if the checklist is edited or deleted.
pub struct ChecklistRun<A: App + HasDb + 'static> {
    _marker: std::marker::PhantomData<A>,
    rec: db::ChecklistRun,
}

impl<A: App + HasDb + Send + Sync + 'static> ChecklistRun<A> {
    pub fn new(rec: db::ChecklistRun) -> Self {
        Self {
            _marker: Default::default(),
            rec,
        }
    }
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> ChecklistRun<A> {
    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    /// The checklist it was started from, which may since have been changed or deleted.
    async fn checklist_id(&self) -> ID {
        ID(self.rec.checklist_id.clone())
    }

    /// The checklist's name when the run started.
    async fn name(&self) -> &str {
        &self.rec.name
    }

    async fn location_id(&self) -> ID {
        ID(self.rec.location_id.clone())
    }

    /// The checklist's items when the run started, in order, each with whether it has
    /// been checked.
    async fn items(&self) -> Vec<ChecklistRunItem<A>> {
        self.rec
            .items
            .iter()
            .zip(&self.rec.checks)
            .enumerate()
            .map(|(index, (text, check))| ChecklistRunItem {
                _marker: Default::default(),
                index,
                text: text.clone(),
                check: check.clone(),
            })
            .collect()
    }

    async fn item_count(&self) -> i32 {
        self.rec.items.len() as i32
    }

    async fn checked_count(&self) -> i32 {
        checklists::checked_count(&self.rec) as i32
    }

    async fn started_at(&self) -> i64 {
        self.rec.created_at as i64
    }

    /// Name of the member who started it.
    async fn started_by(&self, ctx: &Context<'_>) -> Result<Option<String>> {
        super::tally::member_name::<A>(ctx, self.rec.created_by.as_deref()).await
    }

    /// Whether it has been finished. Once it has, it can't be changed.
    async fn finished(&self) -> bool {
        self.rec.finished_at.is_some()
    }

    async fn finished_at(&self) -> Option<i64> {
        self.rec.finished_at.map(|t| t as i64)
    }

    /// Name of the member who finished it.
    async fn finished_by(&self, ctx: &Context<'_>) -> Result<Option<String>> {
        super::tally::member_name::<A>(ctx, self.rec.finished_by.as_deref()).await
    }

    async fn updated_at(&self) -> i64 {
        self.rec.updated_at as i64
    }
}

/// One item of a checklist run.
pub struct ChecklistRunItem<A: App + HasDb + 'static> {
    _marker: std::marker::PhantomData<A>,
    index: usize,
    text: String,
    check: Option<db::ChecklistCheck>,
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> ChecklistRunItem<A> {
    /// Its place in the run, from 0: pass it to `setChecklistRunItem`.
    async fn index(&self) -> i32 {
        self.index as i32
    }

    async fn text(&self) -> &str {
        &self.text
    }

    async fn checked(&self) -> bool {
        self.check.is_some()
    }

    async fn checked_at(&self) -> Option<i64> {
        self.check.as_ref().map(|c| c.at as i64)
    }

    /// Name of the member who checked it.
    async fn checked_by(&self, ctx: &Context<'_>) -> Result<Option<String>> {
        let by = self.check.as_ref().and_then(|c| c.by.as_deref());
        super::tally::member_name::<A>(ctx, by).await
    }
}

// ── Reads ────────────────────────────────────────────────────────────────────

/// `Location.checklists`, by name.
pub(super) async fn location_checklists<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
) -> Result<Vec<Checklist<A>>> {
    require_checklist_access(ctx, location_id)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let mut rows = app.db().list_checklists(location_id).await?;
    rows.sort_by(|a, b| (a.name.to_lowercase(), &a.id).cmp(&(b.name.to_lowercase(), &b.id)));
    Ok(rows.into_iter().map(Checklist::new).collect())
}

/// `Query.checklist`: null for a checklist that does not exist or was deleted.
pub(super) async fn checklist<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    id: &str,
) -> Result<Option<Checklist<A>>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let Some(rec) = first(app.db().get_checklists(&[id]).await?) else {
        return Ok(None);
    };
    require_checklist_access(ctx, &rec.location_id)?;
    Ok(rec.deleted.is_none().then(|| Checklist::new(rec)))
}

/// `Location.checklistRuns`, most recently started first.
pub(super) async fn location_checklist_runs<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
    state: ChecklistRunState,
    checklist_id: Option<ID>,
    started_before: Option<i64>,
    limit: i32,
) -> Result<Vec<ChecklistRun<A>>> {
    require_checklist_access(ctx, location_id)?;
    if limit < 1 {
        return Err(bad_request("limit must be at least 1".to_string()));
    }
    let limit = (limit as usize).min(checklists::MAX_RUN_LIST_LIMIT);
    let checklist_id = checklist_id.as_ref().map(|id| id.as_str());
    let app = ctx.data_unchecked::<Arc<A>>();
    let rows = match state {
        ChecklistRunState::InProgress => {
            // Few runs are in progress at once, so they are all read and narrowed here.
            let mut rows = app.db().list_open_checklist_runs(location_id).await?;
            rows.retain(|r| {
                checklist_id.is_none_or(|c| r.checklist_id == c)
                    && started_before.is_none_or(|t| (r.created_at as i64) < t)
            });
            rows.sort_by(|a, b| (b.created_at, &b.id).cmp(&(a.created_at, &a.id)));
            rows.truncate(limit);
            rows
        }
        ChecklistRunState::Finished => {
            app.db()
                .list_finished_checklist_runs(
                    location_id,
                    checklist_id,
                    started_before.map(|t| t.max(0) as u64),
                    limit,
                )
                .await?
        }
    };
    Ok(rows.into_iter().map(ChecklistRun::new).collect())
}

/// `Query.checklistRun`: null for a run that does not exist or was deleted.
pub(super) async fn checklist_run<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    id: &str,
) -> Result<Option<ChecklistRun<A>>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let Some(rec) = first(app.db().get_checklist_runs(&[id]).await?) else {
        return Ok(None);
    };
    require_checklist_access(ctx, &rec.location_id)?;
    Ok(rec.deleted.is_none().then(|| ChecklistRun::new(rec)))
}

// ── Writes ───────────────────────────────────────────────────────────────────

pub(super) fn first<T>(rows: Vec<Option<T>>) -> Option<T> {
    rows.into_iter().next().flatten()
}

pub(super) fn bad_request(message: String) -> anyhow::Error {
    ApiError::bad_request(message).into()
}

pub(super) fn caller_id<'a>(ctx: &'a Context<'_>, location_id: &str) -> Option<&'a str> {
    super::tally::member_id(ctx, location_id)
}

/// A live checklist the caller may use.
pub(super) async fn load_checklist(
    ctx: &Context<'_>,
    db: &impl Handler,
    id: &str,
) -> Result<db::Checklist> {
    let rec = first(db.get_checklists(&[id]).await?)
        .filter(|c| c.deleted.is_none())
        .ok_or_else(|| ApiError::not_found("Checklist", id))?;
    require_checklist_access(ctx, &rec.location_id)?;
    Ok(rec)
}

pub(super) struct CreateChecklistArgs {
    pub location_id: ID,
    pub name: String,
    pub description: Option<String>,
    pub items: Vec<String>,
}

pub(super) async fn create_checklist<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    args: CreateChecklistArgs,
) -> Result<Checklist<A>> {
    require_checklist_access(ctx, &args.location_id)?;
    first(app.db().get_locations(&[&args.location_id]).await?)
        .ok_or_else(|| ApiError::not_found("Location", args.location_id.as_str()))?;
    let name = checklists::validate_name(&args.name).map_err(bad_request)?;
    let description = match &args.description {
        Some(d) => checklists::validate_description(d).map_err(bad_request)?,
        None => None,
    };
    let items = checklists::validate_items(&args.items).map_err(bad_request)?;
    let rec = app
        .db()
        .create_checklist(db::NewChecklist {
            location_id: &args.location_id,
            name: &name,
            description: description.as_deref(),
            items: &items,
            created_by: caller_id(ctx, &args.location_id),
        })
        .await?;
    Ok(Checklist::new(rec))
}

pub(super) struct UpdateChecklistArgs {
    pub id: ID,
    pub expected_version: i32,
    pub name: Option<String>,
    pub description: MaybeUndefined<String>,
    pub items: Option<Vec<String>>,
}

pub(super) async fn update_checklist<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    args: UpdateChecklistArgs,
) -> Result<Checklist<A>> {
    let rec = load_checklist(ctx, app.db(), &args.id).await?;
    let conflict = || {
        ApiError::new(
            ErrorCode::Conflict,
            "This checklist was changed by someone else. Refresh and try again.",
        )
    };
    let expected_version = u64::try_from(args.expected_version).unwrap_or(u64::MAX);
    if rec.version != expected_version {
        return Err(conflict().into());
    }
    let name = match &args.name {
        Some(n) => checklists::validate_name(n).map_err(bad_request)?,
        None => rec.name.clone(),
    };
    let description = match &args.description {
        MaybeUndefined::Undefined => rec.description.clone(),
        MaybeUndefined::Null => None,
        MaybeUndefined::Value(d) => checklists::validate_description(d).map_err(bad_request)?,
    };
    let items = match &args.items {
        Some(items) => checklists::validate_items(items).map_err(bad_request)?,
        None => rec.items.clone(),
    };
    let rec = app
        .db()
        .update_checklist(
            &rec.id,
            db::ChecklistUpdateShape::Fields {
                name: &name,
                description: description.as_deref(),
                items: &items,
                by: caller_id(ctx, &rec.location_id),
                expected_version,
            },
        )
        .await
        .map_err(|e| match e {
            db::Error::NotFound(_) => conflict().into(),
            e => anyhow::Error::from(e),
        })?;
    Ok(Checklist::new(rec))
}

pub(super) async fn delete_checklist<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
) -> Result<ID> {
    let rec = load_checklist(ctx, app.db(), id).await?;
    app.db()
        .update_checklist(
            &rec.id,
            db::ChecklistUpdateShape::Delete {
                by: caller_id(ctx, &rec.location_id),
            },
        )
        .await
        .map_err(|e| match e {
            db::Error::NotFound(_) => ApiError::not_found("Checklist", id).into(),
            e => anyhow::Error::from(e),
        })?;
    Ok(ID(rec.id))
}

// ── Runs ─────────────────────────────────────────────────────────────────────

/// A live run the caller may use, in progress or finished.
async fn load_run(ctx: &Context<'_>, db: &impl Handler, id: &str) -> Result<db::ChecklistRun> {
    let rec = first(db.get_checklist_runs(&[id]).await?)
        .filter(|r| r.deleted.is_none())
        .ok_or_else(|| ApiError::not_found("Checklist run", id))?;
    require_checklist_access(ctx, &rec.location_id)?;
    Ok(rec)
}

/// A change to a run that someone else has finished (or, in a race, deleted).
fn already_finished() -> anyhow::Error {
    ApiError::new(
        ErrorCode::Conflict,
        "This checklist has already been finished. Refresh to see the result.",
    )
    .into()
}

fn finished_conflict(e: db::Error) -> anyhow::Error {
    match e {
        db::Error::NotFound(_) => already_finished(),
        e => e.into(),
    }
}

/// Start working through a checklist: a new run with a copy of its name and items.
pub(super) async fn start_checklist<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    checklist_id: &str,
) -> Result<ChecklistRun<A>> {
    let checklist = load_checklist(ctx, app.db(), checklist_id).await?;
    let rec = app
        .db()
        .create_checklist_run(db::NewChecklistRun {
            location_id: &checklist.location_id,
            checklist_id: &checklist.id,
            name: &checklist.name,
            items: &checklist.items,
            created_by: caller_id(ctx, &checklist.location_id),
        })
        .await?;
    Ok(ChecklistRun::new(rec))
}

/// Check or clear one item of a run in progress. Setting it to what it already is
/// changes nothing, so the first member to check an item stays the one recorded.
pub(super) async fn set_checklist_run_item<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
    index: i32,
    checked: bool,
) -> Result<ChecklistRun<A>> {
    let rec = load_run(ctx, app.db(), id).await?;
    if rec.finished_at.is_some() {
        return Err(already_finished());
    }
    let (index, is_checked) = checklists::is_checked(&rec, index).map_err(bad_request)?;
    if is_checked == checked {
        return Ok(ChecklistRun::new(rec));
    }
    let change = if checked {
        db::ChecklistRunUpdateShape::Check {
            index,
            by: caller_id(ctx, &rec.location_id),
        }
    } else {
        db::ChecklistRunUpdateShape::Uncheck { index }
    };
    let rec = app
        .db()
        .update_checklist_run(&rec.id, change)
        .await
        .map_err(finished_conflict)?;
    Ok(ChecklistRun::new(rec))
}

/// Finish a run, whether or not every item is checked.
pub(super) async fn finish_checklist_run<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
) -> Result<ChecklistRun<A>> {
    let rec = load_run(ctx, app.db(), id).await?;
    if rec.finished_at.is_some() {
        return Err(already_finished());
    }
    let rec = app
        .db()
        .update_checklist_run(
            &rec.id,
            db::ChecklistRunUpdateShape::Finish {
                by: caller_id(ctx, &rec.location_id),
            },
        )
        .await
        .map_err(finished_conflict)?;
    Ok(ChecklistRun::new(rec))
}

pub(super) async fn delete_checklist_run<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
) -> Result<ID> {
    let rec = load_run(ctx, app.db(), id).await?;
    app.db()
        .update_checklist_run(&rec.id, db::ChecklistRunUpdateShape::Delete)
        .await
        .map_err(|e| match e {
            db::Error::NotFound(_) => ApiError::not_found("Checklist run", id).into(),
            e => anyhow::Error::from(e),
        })?;
    Ok(ID(rec.id))
}
