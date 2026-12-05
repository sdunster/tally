//! Documents (beta): a unit's notes and PDFs in one list, in folders. The rules are in
//! [`crate::documents`]; storage is described in SCHEMA.md's "Documents" section. This
//! module holds the GraphQL types and the bodies of the document queries and mutations,
//! which `query.rs` and `mutations.rs` call through thin resolvers.
//!
//! Every list is a scope's (see [`db::DocumentScope`]): only a unit's for now, taken as
//! a `locationId` argument, which an instance-wide list will sit beside. Access is
//! [`require_document_access`] on the scope throughout: any member of the unit.
//!
//! A PDF's file is never in a list response: `documentDownload` hands out a link that
//! works for an hour, straight from the bucket.

use anyhow::{Result, anyhow};
use async_graphql::dataloader::DataLoader;
use async_graphql::{Context, Enum, ID, MaybeUndefined, Object, SimpleObject};
use std::sync::Arc;

use super::DocumentFolderId;
use super::auth::require_document_access;
use super::dataloader::DatabaseLoader;
use super::error::{ApiError, ErrorCode};
use crate::app::{App, HasDb, HasStorage};
use crate::db::{self, DocumentStore, Handler};
use crate::documents;
use crate::storage::{self, Handler as _};

#[derive(Enum, Copy, Clone, Debug, Eq, PartialEq)]
pub enum DocumentKind {
    /// Markdown written in Tally.
    Note,
    /// An uploaded PDF, with an optional description.
    Pdf,
}

impl From<db::DocumentKind> for DocumentKind {
    fn from(kind: db::DocumentKind) -> Self {
        match kind {
            db::DocumentKind::Note => Self::Note,
            db::DocumentKind::Pdf => Self::Pdf,
        }
    }
}

/// A PDF document's file.
#[derive(SimpleObject)]
pub struct DocumentFile {
    /// As it was picked, e.g. `Flood plan.pdf`.
    pub file_name: String,
    pub byte_size: i64,
}

pub struct Document<A: App + HasDb + 'static> {
    _marker: std::marker::PhantomData<A>,
    pub(super) rec: db::Document,
}

impl<A: App + HasDb + Send + Sync + 'static> Document<A> {
    pub fn new(rec: db::Document) -> Self {
        Self {
            _marker: Default::default(),
            rec,
        }
    }
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> Document<A> {
    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    async fn kind(&self) -> DocumentKind {
        self.rec.kind.into()
    }

    /// One line of plain text.
    async fn title(&self) -> &str {
        &self.rec.title
    }

    /// Markdown: a note's text, or a PDF's description. Empty when there is none.
    async fn content(&self) -> &str {
        &self.rec.content
    }

    /// The unit whose list it is on; null for an instance-wide document.
    async fn location_id(&self) -> Option<ID> {
        self.rec.location_id.clone().map(ID)
    }

    async fn folder_id(&self) -> Option<ID> {
        self.rec.folder_id.clone().map(ID)
    }

    /// The folder it is in, if any. Null too when that folder has been deleted.
    async fn folder(&self, ctx: &Context<'_>) -> Result<Option<DocumentFolder<A>>> {
        let Some(folder_id) = &self.rec.folder_id else {
            return Ok(None);
        };
        let loader = ctx.data_unchecked::<DataLoader<DatabaseLoader<A>>>();
        Ok(loader
            .load_one(DocumentFolderId(folder_id.clone()))
            .await
            .map_err(|e| anyhow!("Failed to load document folder via DataLoader: {}", e))?
            .filter(|f| f.deleted.is_none())
            .map(DocumentFolder::new))
    }

    /// A PDF's file; null for a note.
    async fn file(&self) -> Option<DocumentFile> {
        self.rec.file.as_ref().map(|f| DocumentFile {
            file_name: f.file_name.clone(),
            byte_size: f.byte_size as i64,
        })
    }

    /// Bumped by every change; pass it back to `updateDocument`.
    async fn version(&self) -> i32 {
        self.rec.version as i32
    }

    async fn created_at(&self) -> i64 {
        self.rec.created_at as i64
    }

    /// Name of the member who added it.
    async fn created_by(&self, ctx: &Context<'_>) -> Result<Option<String>> {
        super::tally::member_name::<A>(ctx, self.rec.created_by.as_deref()).await
    }

    async fn updated_at(&self) -> i64 {
        self.rec.updated_at as i64
    }

    /// Name of the member who last changed it.
    async fn updated_by(&self, ctx: &Context<'_>) -> Result<Option<String>> {
        super::tally::member_name::<A>(ctx, self.rec.updated_by.as_deref()).await
    }

    /// When it was deleted (Unix seconds); null while it is live.
    async fn deleted_at(&self) -> Option<i64> {
        self.rec.deleted.map(|d| d as i64)
    }

    /// When a deleted document goes for good, and can no longer be restored.
    async fn purge_at(&self) -> Option<i64> {
        self.rec.purge_at.map(|d| d as i64)
    }

    /// Every change to it, oldest first. See `ChangeEvent`.
    async fn history(&self, ctx: &Context<'_>) -> Result<Vec<super::history::ChangeEvent<A>>> {
        let location_id =
            self.rec.location_id.as_deref().ok_or_else(|| {
                ApiError::forbidden("Instance-wide documents aren't available yet")
            })?;
        super::history::record_history::<A>(ctx, location_id, &self.rec.id).await
    }
}

pub struct DocumentFolder<A: App + HasDb + 'static> {
    _marker: std::marker::PhantomData<A>,
    rec: db::DocumentFolder,
}

impl<A: App + HasDb + Send + Sync + 'static> DocumentFolder<A> {
    pub fn new(rec: db::DocumentFolder) -> Self {
        Self {
            _marker: Default::default(),
            rec,
        }
    }
}

#[Object]
impl<A: App + HasDb + Send + Sync + 'static> DocumentFolder<A> {
    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    async fn name(&self) -> &str {
        &self.rec.name
    }

    async fn location_id(&self) -> Option<ID> {
        self.rec.location_id.clone().map(ID)
    }

    async fn created_at(&self) -> i64 {
        self.rec.created_at as i64
    }
}

/// How much of a unit's space its PDFs use.
#[derive(SimpleObject)]
pub struct DocumentUsage {
    pub bytes: i64,
    pub quota_bytes: i64,
}

/// A link that opens a PDF, for a short while.
#[derive(SimpleObject)]
pub struct DocumentDownload {
    /// Absolute, or relative to the API origin (on a local server).
    pub url: String,
    pub content_type: String,
    pub file_name: String,
    /// Unix seconds after which the link stops working; ask for another.
    pub expires_at: i64,
}

// ── Helpers ──────────────────────────────────────────────────────────────────

fn first<T>(rows: Vec<Option<T>>) -> Option<T> {
    rows.into_iter().next().flatten()
}

fn bad_request(message: String) -> anyhow::Error {
    ApiError::bad_request(message).into()
}

fn caller_id<'a>(ctx: &'a Context<'_>, location_id: Option<&str>) -> Option<&'a str> {
    super::tally::member_id(ctx, location_id?)
}

/// The scope of a stored row.
fn row_scope<'a>(location_id: Option<&'a str>, instance_id: &'a str) -> db::DocumentScope<'a> {
    match location_id {
        Some(id) => db::DocumentScope::Location(id),
        None => db::DocumentScope::Instance(instance_id),
    }
}

/// The quota for a scope.
fn quota(scope: db::DocumentScope<'_>) -> u64 {
    match scope {
        db::DocumentScope::Location(_) | db::DocumentScope::Instance(_) => {
            documents::LOCATION_QUOTA_BYTES
        }
    }
}

fn quota_error(e: db::Error) -> anyhow::Error {
    match e {
        db::Error::QuotaExceeded(_) => ApiError::new(
            ErrorCode::QuotaExceeded,
            "Your unit's documents are using all of their space. Delete some PDFs, and empty Recently deleted, to make room.",
        )
        .into(),
        e => e.into(),
    }
}

/// A save that lost a race: the document was changed since it was read.
fn conflict() -> anyhow::Error {
    ApiError::new(
        ErrorCode::Conflict,
        "This document was changed by someone else. Refresh and try again.",
    )
    .into()
}

/// The unit's instance, checking the unit exists.
async fn location_instance(db: &impl Handler, location_id: &str) -> Result<String> {
    Ok(first(db.get_locations(&[location_id]).await?)
        .ok_or_else(|| ApiError::not_found("Location", location_id))?
        .instance_id)
}

/// A document the caller may change: live, or with `deleted`, deleted.
async fn load_document(
    ctx: &Context<'_>,
    db: &impl Handler,
    id: &str,
    deleted: bool,
) -> Result<db::Document> {
    let rec = first(db.get_documents(&[id]).await?)
        .filter(|d| d.deleted.is_some() == deleted)
        .ok_or_else(|| ApiError::not_found("Document", id))?;
    require_document_access(ctx, row_scope(rec.location_id.as_deref(), &rec.instance_id))?;
    Ok(rec)
}

/// A live folder the caller may change.
async fn load_folder(ctx: &Context<'_>, db: &impl Handler, id: &str) -> Result<db::DocumentFolder> {
    let rec = first(db.get_document_folders(&[id]).await?)
        .filter(|f| f.deleted.is_none())
        .ok_or_else(|| ApiError::not_found("Document folder", id))?;
    require_document_access(ctx, row_scope(rec.location_id.as_deref(), &rec.instance_id))?;
    Ok(rec)
}

/// Checks a folder a document is being put in is live and on the same list.
async fn check_folder_for(db: &impl Handler, folder_id: &str, scope: &str) -> Result<()> {
    match first(db.get_document_folders(&[folder_id]).await?) {
        Some(folder) if folder.deleted.is_none() && folder.scope == scope => Ok(()),
        _ => Err(ApiError::not_found("Document folder", folder_id).into()),
    }
}

/// A ready PDF uploaded to the unit, as the file to give a document.
async fn ready_pdf(db: &impl Handler, asset_id: &str, location_id: &str) -> Result<db::Asset> {
    match first(db.get_assets(&[asset_id]).await?) {
        Some(asset)
            if asset.status == db::AssetStatus::Ready
                && asset.kind == db::AssetKind::File
                && asset.location_id == location_id =>
        {
            Ok(asset)
        }
        _ => Err(ApiError::bad_request(
            "That file hasn't finished uploading, or isn't a PDF. Try adding it again.",
        )
        .into()),
    }
}

fn file_name_of(asset: &db::Asset) -> String {
    asset
        .original_filename
        .clone()
        .unwrap_or_else(|| "document.pdf".to_string())
}

// ── Reads ────────────────────────────────────────────────────────────────────

/// `Query.documents`: a unit's live documents, most recently changed first.
pub(super) async fn documents<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
    folder_id: Option<ID>,
    search: Option<String>,
) -> Result<Vec<Document<A>>> {
    let scope = db::DocumentScope::Location(location_id);
    require_document_access(ctx, scope)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let mut rows = app.db().list_documents(scope, false).await?;
    if let Some(folder_id) = folder_id {
        rows.retain(|d| d.folder_id.as_deref() == Some(folder_id.as_str()));
    }
    if let Some(search) = search {
        rows.retain(|d| documents::title_matches(&d.title, &search));
    }
    rows.sort_by(|a, b| (b.updated_at, &b.id).cmp(&(a.updated_at, &a.id)));
    Ok(rows.into_iter().map(Document::new).collect())
}

/// `Query.deletedDocuments`: Recently deleted, most recently deleted first. Ones past
/// their `purgeAt` are left out.
pub(super) async fn deleted_documents<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
) -> Result<Vec<Document<A>>> {
    let scope = db::DocumentScope::Location(location_id);
    require_document_access(ctx, scope)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let now = crate::clock::now_sec();
    let mut rows = app.db().list_documents(scope, true).await?;
    rows.retain(|d| d.purge_at.is_none_or(|p| p > now));
    rows.sort_by(|a, b| (b.deleted, &b.id).cmp(&(a.deleted, &a.id)));
    Ok(rows.into_iter().map(Document::new).collect())
}

/// `Query.documentFolders`, by name.
pub(super) async fn document_folders<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
) -> Result<Vec<DocumentFolder<A>>> {
    let scope = db::DocumentScope::Location(location_id);
    require_document_access(ctx, scope)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let mut folders = app.db().list_document_folders(scope).await?;
    folders.sort_by(|a, b| (a.name.to_lowercase(), &a.id).cmp(&(b.name.to_lowercase(), &b.id)));
    Ok(folders.into_iter().map(DocumentFolder::new).collect())
}

/// `Query.document`: null for one that does not exist or was deleted.
pub(super) async fn document<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    id: &str,
) -> Result<Option<Document<A>>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let Some(rec) = first(app.db().get_documents(&[id]).await?) else {
        return Ok(None);
    };
    require_document_access(ctx, row_scope(rec.location_id.as_deref(), &rec.instance_id))?;
    Ok(rec.deleted.is_none().then(|| Document::new(rec)))
}

/// `Query.documentUsage`.
pub(super) async fn document_usage<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
) -> Result<DocumentUsage> {
    let scope = db::DocumentScope::Location(location_id);
    require_document_access(ctx, scope)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    Ok(DocumentUsage {
        bytes: app.db().get_document_usage(scope).await? as i64,
        quota_bytes: quota(scope) as i64,
    })
}

/// `Query.documentDownload`: a link to a live PDF's file.
pub(super) async fn document_download<A>(ctx: &Context<'_>, id: &str) -> Result<DocumentDownload>
where
    A: App + HasDb + HasStorage + Send + Sync + 'static,
{
    let app = ctx.data_unchecked::<Arc<A>>();
    let rec = load_document(ctx, app.db(), id, false).await?;
    let file = rec
        .file
        .ok_or_else(|| ApiError::bad_request("This document has no file"))?;
    let ttl = std::time::Duration::from_secs(documents::DOWNLOAD_URL_TTL_SECS);
    let url = app
        .storage()
        .presign_get(
            &storage::original_key(&file.asset_id),
            crate::assets::PDF,
            &file.file_name,
            ttl,
        )
        .await
        .map_err(|e| match e {
            storage::Error::Unavailable => {
                bad_request("Files are not available on this environment".to_string())
            }
            e => anyhow!("Storage error: {e}"),
        })?;
    Ok(DocumentDownload {
        url,
        content_type: crate::assets::PDF.to_string(),
        file_name: file.file_name,
        expires_at: (crate::clock::now_sec() + ttl.as_secs()) as i64,
    })
}

// ── Writes ───────────────────────────────────────────────────────────────────

pub(super) struct CreateDocumentArgs {
    pub location_id: ID,
    /// Optional for a PDF, which is then titled after its file.
    pub title: Option<String>,
    pub content: Option<String>,
    pub folder_id: Option<ID>,
    /// An uploaded PDF (see `createAssetUpload`), making this a PDF document.
    pub asset_id: Option<ID>,
}

pub(super) async fn create_document<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    args: CreateDocumentArgs,
) -> Result<Document<A>> {
    let scope = db::DocumentScope::Location(&args.location_id);
    require_document_access(ctx, scope)?;
    let instance_id = location_instance(app.db(), &args.location_id).await?;
    let content =
        documents::validate_content(args.content.as_deref().unwrap_or("")).map_err(bad_request)?;
    if let Some(folder_id) = &args.folder_id {
        check_folder_for(app.db(), folder_id, &scope.key()).await?;
    }
    let asset = match &args.asset_id {
        Some(asset_id) => Some(ready_pdf(app.db(), asset_id, &args.location_id).await?),
        None => None,
    };
    let file_name = asset.as_ref().map(file_name_of);
    let title = match (&args.title, &file_name) {
        (Some(t), _) => documents::validate_title(t).map_err(bad_request)?,
        (None, Some(name)) => documents::title_from_file_name(name),
        (None, None) => return Err(bad_request("A document needs a title".to_string())),
    };
    let file = match (&asset, &file_name) {
        (Some(asset), Some(name)) => Some(db::NewDocumentFile {
            asset_id: &asset.id,
            file_name: name,
            byte_size: asset.byte_size,
        }),
        _ => None,
    };
    let rec = app
        .db()
        .create_document(
            db::NewDocument {
                scope,
                instance_id: &instance_id,
                folder_id: args.folder_id.as_ref().map(|f| f.as_str()),
                title: &title,
                content: &content,
                file,
                created_by: caller_id(ctx, Some(&args.location_id)),
            },
            quota(scope),
        )
        .await
        .map_err(|e| match e {
            db::Error::NotFound(_) => ApiError::bad_request(
                "That file hasn't finished uploading, or isn't a PDF. Try adding it again.",
            )
            .into(),
            e => quota_error(e),
        })?;
    Ok(Document::new(rec))
}

pub(super) struct UpdateDocumentArgs {
    pub id: ID,
    pub expected_version: i32,
    pub title: Option<String>,
    pub content: Option<String>,
    pub folder_id: MaybeUndefined<ID>,
}

pub(super) async fn update_document<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    args: UpdateDocumentArgs,
) -> Result<Document<A>> {
    let rec = load_document(ctx, app.db(), &args.id, false).await?;
    let expected_version = u64::try_from(args.expected_version).unwrap_or(u64::MAX);
    if rec.version != expected_version {
        return Err(conflict());
    }
    let title = match &args.title {
        Some(t) => documents::validate_title(t).map_err(bad_request)?,
        None => rec.title.clone(),
    };
    let content = match &args.content {
        Some(c) => documents::validate_content(c).map_err(bad_request)?,
        None => rec.content.clone(),
    };
    let folder_id = match &args.folder_id {
        MaybeUndefined::Undefined => rec.folder_id.clone(),
        MaybeUndefined::Null => None,
        MaybeUndefined::Value(f) => {
            check_folder_for(app.db(), f, &rec.scope).await?;
            Some(f.to_string())
        }
    };
    let rec = app
        .db()
        .update_document(
            &rec.id,
            db::DocumentUpdateShape::Fields {
                folder_id: folder_id.as_deref(),
                title: &title,
                content: &content,
                by: caller_id(ctx, rec.location_id.as_deref()),
                expected_version,
            },
        )
        .await
        .map_err(|e| match e {
            db::Error::NotFound(_) => conflict(),
            e => e.into(),
        })?;
    Ok(Document::new(rec))
}

/// Gives a PDF document a new file, keeping its title, description, links and history.
pub(super) async fn replace_document_file<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
    expected_version: i32,
    asset_id: &str,
) -> Result<Document<A>> {
    let rec = load_document(ctx, app.db(), id, false).await?;
    if rec.kind != db::DocumentKind::Pdf {
        return Err(bad_request("Only a PDF's file can be replaced".to_string()));
    }
    let expected_version = u64::try_from(expected_version).unwrap_or(u64::MAX);
    if rec.version != expected_version {
        return Err(conflict());
    }
    let location_id = rec
        .location_id
        .clone()
        .ok_or_else(|| ApiError::not_found("Document", id))?;
    let asset = ready_pdf(app.db(), asset_id, &location_id).await?;
    let file_name = file_name_of(&asset);
    let rec = app
        .db()
        .update_document(
            &rec.id,
            db::DocumentUpdateShape::ReplaceFile {
                file: db::NewDocumentFile {
                    asset_id: &asset.id,
                    file_name: &file_name,
                    byte_size: asset.byte_size,
                },
                quota: quota(db::DocumentScope::Location(&location_id)),
                by: caller_id(ctx, Some(&location_id)),
                expected_version,
            },
        )
        .await
        .map_err(|e| match e {
            db::Error::NotFound(_) => conflict(),
            e => quota_error(e),
        })?;
    Ok(Document::new(rec))
}

/// Moves a document to Recently deleted, from which it can be restored for
/// [`documents::RESTORE_WINDOW_SECS`].
pub(super) async fn delete_document<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
) -> Result<Document<A>> {
    let rec = load_document(ctx, app.db(), id, false).await?;
    let rec = app
        .db()
        .update_document(
            &rec.id,
            db::DocumentUpdateShape::Delete {
                purge_at: crate::clock::now_sec() + documents::RESTORE_WINDOW_SECS,
                by: caller_id(ctx, rec.location_id.as_deref()),
            },
        )
        .await
        .map_err(|e| match e {
            db::Error::NotFound(_) => ApiError::not_found("Document", id).into(),
            e => anyhow::Error::from(e),
        })?;
    Ok(Document::new(rec))
}

/// Brings a document back from Recently deleted. A PDF needs room in the quota again.
pub(super) async fn restore_document<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
) -> Result<Document<A>> {
    let rec = load_document(ctx, app.db(), id, true).await?;
    if rec.purge_at.is_some_and(|p| p <= crate::clock::now_sec()) {
        return Err(ApiError::not_found("Document", id).into());
    }
    let scope = row_scope(rec.location_id.as_deref(), &rec.instance_id);
    let restored = app
        .db()
        .update_document(
            &rec.id,
            db::DocumentUpdateShape::Restore {
                quota: quota(scope),
                by: caller_id(ctx, rec.location_id.as_deref()),
            },
        )
        .await
        .map_err(|e| match e {
            db::Error::NotFound(_) => ApiError::not_found("Document", id).into(),
            e => quota_error(e),
        })?;
    Ok(Document::new(restored))
}

pub(super) async fn create_document_folder<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    location_id: &str,
    name: &str,
) -> Result<DocumentFolder<A>> {
    let scope = db::DocumentScope::Location(location_id);
    require_document_access(ctx, scope)?;
    let instance_id = location_instance(app.db(), location_id).await?;
    let name = documents::validate_folder_name(name).map_err(bad_request)?;
    let rec = app
        .db()
        .create_document_folder(
            scope,
            &instance_id,
            &name,
            caller_id(ctx, Some(location_id)),
        )
        .await?;
    Ok(DocumentFolder::new(rec))
}

pub(super) async fn rename_document_folder<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
    name: &str,
) -> Result<DocumentFolder<A>> {
    let rec = load_folder(ctx, app.db(), id).await?;
    let name = documents::validate_folder_name(name).map_err(bad_request)?;
    let rec = app
        .db()
        .update_document_folder(&rec.id, Some(&name))
        .await?;
    Ok(DocumentFolder::new(rec))
}

/// Deletes a folder. Its documents stay on the list, unfiled.
pub(super) async fn delete_document_folder<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
) -> Result<ID> {
    let rec = load_folder(ctx, app.db(), id).await?;
    app.db().update_document_folder(&rec.id, None).await?;
    Ok(ID(rec.id))
}
