//! Documents (beta) linked from the same records that link notes: a task, a map pin, a
//! piece of equipment, a calendar event, an on-call role or an agenda item. It mirrors
//! [`super::linked_notes`] exactly (order, references in `document_ref`, the same
//! protocol), and shares its limit: [`db::MAX_LINKED_NOTES`] notes and documents
//! together, checked by [`check_total`]. Notes will move into Documents at the cutover,
//! and with them every `noteIds` into `documentIds`.

use anyhow::{Result, anyhow};
use async_graphql::dataloader::DataLoader;
use async_graphql::{Context, ID};
use std::collections::HashSet;
use tracing::warn;

use super::DocumentId;
use super::dataloader::DatabaseLoader;
use super::documents::Document;
use super::error::ApiError;
use crate::app::{App, HasDb};
use crate::db::{self, DocumentStore};

pub(super) use super::linked_notes::{
    AGENDA_ITEM, CALENDAR_EVENT, EQUIPMENT, MAP_PIN, ON_CALL_ROLE, TASK, added,
};

const UNAVAILABLE: &str = "That document can't be linked. It may have been deleted.";

/// The linked documents, in order, for an object's `documents` field. Ones that were deleted or
/// can no longer be read are left out.
pub(super) async fn load<A>(ctx: &Context<'_>, document_ids: &[String]) -> Result<Vec<Document<A>>>
where
    A: App + HasDb + Send + Sync + 'static,
{
    if document_ids.is_empty() {
        return Ok(vec![]);
    }
    let loader = ctx.data_unchecked::<DataLoader<DatabaseLoader<A>>>();
    let mut found = loader
        .load_many(document_ids.iter().cloned().map(DocumentId))
        .await
        .map_err(|e| anyhow!("Failed to load documents via DataLoader: {}", e))?;
    Ok(document_ids
        .iter()
        .filter_map(|id| found.remove(&DocumentId(id.clone())))
        .filter(|n| n.deleted.is_none())
        .map(Document::new)
        .collect())
}

/// Checks a requested list of documents for an owner at `location_id` and returns it as document
/// IDs. `current` is what the owner has now (empty for a new one): those may stay
/// whatever has become of them, so an edit never fails over a document nobody touched.
pub(super) async fn validate<A>(
    app: &A,
    location_id: &str,
    requested: &[ID],
    current: &[String],
) -> Result<Vec<String>>
where
    A: App + HasDb + Send + Sync + 'static,
{
    if requested.len() > db::MAX_LINKED_NOTES {
        return Err(ApiError::bad_request(format!(
            "At most {} documents and documents can be linked",
            db::MAX_LINKED_NOTES
        ))
        .into());
    }
    let ids: Vec<String> = requested.iter().map(|id| id.to_string()).collect();
    let mut seen = HashSet::new();
    if !ids.iter().all(|id| seen.insert(id.as_str())) {
        return Err(ApiError::bad_request("The same document is linked twice").into());
    }
    let new: Vec<&String> = ids.iter().filter(|id| !current.contains(id)).collect();
    if new.is_empty() {
        return Ok(ids);
    }
    for document in app.db().get_documents(&new).await? {
        let usable = document
            .is_some_and(|n| n.deleted.is_none() && n.location_id.as_deref() == Some(location_id));
        if !usable {
            return Err(ApiError::bad_request(UNAVAILABLE).into());
        }
    }
    Ok(ids)
}

/// Writes the references for documents about to be linked, before the owner is written.
/// References already written stay behind if a later one or the owner's write fails,
/// which is harmless: readers check the owner still names the document.
pub(super) async fn add_refs<A>(
    app: &A,
    owner_type: &str,
    owner_id: &str,
    location_id: &str,
    document_ids: &[&str],
) -> Result<()>
where
    A: App + HasDb + Send + Sync + 'static,
{
    let owner = db::note_owner(owner_type, owner_id);
    for document_id in document_ids {
        app.db()
            .put_document_ref(document_id, &owner, location_id)
            .await?;
    }
    Ok(())
}

/// Removes the references for documents no longer linked, once the owner's write has
/// succeeded. Best-effort: a stray reference is harmless, so a failure is logged and the
/// caller's write stands.
pub(super) async fn drop_refs<A>(app: &A, owner_type: &str, owner_id: &str, document_ids: &[&str])
where
    A: App + HasDb + Send + Sync + 'static,
{
    let owner = db::note_owner(owner_type, owner_id);
    for document_id in document_ids {
        if let Err(e) = app.db().delete_document_ref(document_id, &owner).await {
            warn!("Failed to remove document reference {owner} on {document_id}: {e}");
        }
    }
}

/// Notes and documents linked to one record count against one limit.
pub(super) fn check_total(note_ids: &[String], document_ids: &[String]) -> Result<()> {
    if note_ids.len() + document_ids.len() > db::MAX_LINKED_NOTES {
        return Err(ApiError::bad_request(format!(
            "At most {} notes and documents can be linked",
            db::MAX_LINKED_NOTES
        ))
        .into());
    }
    Ok(())
}
