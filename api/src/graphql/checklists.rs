//! Checklists: lists of things to check that a location's members define, such as a
//! vehicle pre-start, used by the Tally app. The rules (validation) are in
//! [`crate::checklists`]; storage is described in SCHEMA.md. This module holds the
//! GraphQL types and the bodies of the `Location.checklists` / `Query.checklist` fields
//! and the checklist mutations, which `tally.rs`, `query.rs` and `mutations.rs` call
//! through thin resolvers.
//!
//! Access is [`require_checklist_access`] on the checklist's location throughout: any
//! member who can use the unit in Tally may read, add, edit and delete its checklists.
//! Who made or last changed one is recorded by person ID and shown as the member's name.

use anyhow::Result;
use async_graphql::{Context, ID, MaybeUndefined, Object};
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
