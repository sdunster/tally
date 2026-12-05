//! Documents (beta): a unit's notes and PDFs in one list. See SCHEMA.md's "Documents"
//! section, and `crate::documents` for the rules.

use super::*;

/// What a document is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DocumentKind {
    /// Markdown written in Tally.
    Note,
    /// An uploaded PDF, with an optional Markdown description.
    Pdf,
}

impl DocumentKind {
    /// Stable string stored in the `kind` attribute.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Note => "note",
            Self::Pdf => "pdf",
        }
    }

    /// Inverse of [`DocumentKind::as_str`].
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "note" => Some(Self::Note),
            "pdf" => Some(Self::Pdf),
            _ => None,
        }
    }
}

/// Whose list a document or folder is on. Only `Location` is written for now; `Instance`
/// is the instance-wide list to come, which members will pick as they pick a unit.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DocumentScope<'a> {
    Location(&'a str),
    Instance(&'a str),
}

impl<'a> DocumentScope<'a> {
    /// The stored `scope`: the location's ID, or `instance#<id>`.
    pub fn key(self) -> String {
        match self {
            Self::Location(id) => id.to_string(),
            Self::Instance(id) => format!("instance#{id}"),
        }
    }

    pub fn location_id(self) -> Option<&'a str> {
        match self {
            Self::Location(id) => Some(id),
            Self::Instance(_) => None,
        }
    }
}

/// A PDF document's file.
#[derive(Clone, Debug, PartialEq)]
pub struct DocumentFile {
    /// An asset of kind `file`, with an `asset_ref` owned by `document#<id>`.
    pub asset_id: String,
    pub file_name: String,
    pub byte_size: u64,
}

/// A note or PDF on a scope's list. See SCHEMA.md's `document` section.
#[derive(Clone, Debug, PartialEq)]
pub struct Document {
    pub id: String,
    /// See [`DocumentScope::key`].
    pub scope: String,
    pub instance_id: String,
    /// `None` for an instance-wide document.
    pub location_id: Option<String>,
    pub folder_id: Option<String>,
    pub kind: DocumentKind,
    pub title: String,
    /// Markdown; empty when absent.
    pub content: String,
    /// Set exactly when `kind` is `Pdf`.
    pub file: Option<DocumentFile>,
    pub created_by: Option<String>,
    pub updated_by: Option<String>,
    pub version: u64,
    pub deleted: Option<u64>,
    /// When a deleted document may be removed for good.
    pub purge_at: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl Document {
    /// The bytes this document counts against its scope's quota while it is live.
    pub fn bytes(&self) -> u64 {
        self.file.as_ref().map_or(0, |f| f.byte_size)
    }
}

impl HasID for Document {
    fn id(&self) -> &str {
        &self.id
    }
}

/// The `asset_ref` owner of a document's file, e.g. `document#abc123`.
pub fn document_asset_owner(document_id: &str) -> String {
    asset_owner("document", document_id)
}

/// The fields of a document being created. See [`Document`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewDocument<'a> {
    pub scope: DocumentScope<'a>,
    pub instance_id: &'a str,
    pub folder_id: Option<&'a str>,
    pub title: &'a str,
    pub content: &'a str,
    /// A PDF's file (its asset must be a ready `file` at the scope's location); `None`
    /// for a note.
    pub file: Option<NewDocumentFile<'a>>,
    pub created_by: Option<&'a str>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct NewDocumentFile<'a> {
    pub asset_id: &'a str,
    pub file_name: &'a str,
    pub byte_size: u64,
}

/// Every write to a document. Each fails with [`Error::NotFound`] when the document does
/// not exist, or is deleted (restored, for `Restore`), or — where one is given — is no
/// longer at `expected_version`. One that would take its scope past `quota` bytes fails
/// with [`Error::QuotaExceeded`]. Each returns the document as it is after the write.
#[derive(Clone, Debug, PartialEq)]
pub enum DocumentUpdateShape<'a> {
    /// Replace the editable fields. An absent folder, or empty content, is removed.
    Fields {
        folder_id: Option<&'a str>,
        title: &'a str,
        content: &'a str,
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Give a PDF a new file. The old one's reference is dropped.
    ReplaceFile {
        file: NewDocumentFile<'a>,
        quota: u64,
        by: Option<&'a str>,
        expected_version: u64,
    },
    /// Soft-delete: it goes to Recently deleted until `purge_at`.
    Delete { purge_at: u64, by: Option<&'a str> },
    /// Bring a deleted document back, before it is purged.
    Restore { quota: u64, by: Option<&'a str> },
}

/// A named folder on a scope's list. One level only.
#[derive(Clone, Debug, PartialEq)]
pub struct DocumentFolder {
    pub id: String,
    pub scope: String,
    pub instance_id: String,
    pub location_id: Option<String>,
    pub name: String,
    pub created_by: Option<String>,
    pub deleted: Option<u64>,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for DocumentFolder {
    fn id(&self) -> &str {
        &self.id
    }
}

/// One owner's link to a document: a `document_ref` row. See SCHEMA.md.
#[derive(Clone, Debug, PartialEq)]
pub struct DocumentRef {
    pub document_id: String,
    /// `<owner_type>#<owner_id>`, as [`note_owner`] makes.
    pub owner: String,
    pub location_id: String,
    pub created_at: u64,
}

pub trait DocumentStore: Sync {
    fn get_documents<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Document>>>> + Send;

    /// A scope's documents, in no particular order: the live ones, or with `deleted` the
    /// deleted ones (purged or not). Reads a GSI, so a write may take a moment to show.
    fn list_documents(
        &self,
        scope: DocumentScope<'_>,
        deleted: bool,
    ) -> impl Future<Output = Result<Vec<Document>>> + Send;

    /// Creates the document; for a PDF, in one transaction with its asset reference and
    /// its scope's usage, failing with [`Error::NotFound`] unless the asset is a ready
    /// file at the location, and with [`Error::QuotaExceeded`] if it would take the
    /// scope past `quota` bytes.
    fn create_document(
        &self,
        document: NewDocument<'_>,
        quota: u64,
    ) -> impl Future<Output = Result<Document>> + Send;

    fn update_document(
        &self,
        id: &str,
        change: DocumentUpdateShape<'_>,
    ) -> impl Future<Output = Result<Document>> + Send;

    /// Bytes of live PDFs on the scope's list.
    fn get_document_usage(
        &self,
        scope: DocumentScope<'_>,
    ) -> impl Future<Output = Result<u64>> + Send;

    fn get_document_folders<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<DocumentFolder>>>> + Send;

    /// A scope's folders, deleted ones left out.
    fn list_document_folders(
        &self,
        scope: DocumentScope<'_>,
    ) -> impl Future<Output = Result<Vec<DocumentFolder>>> + Send;

    fn create_document_folder(
        &self,
        scope: DocumentScope<'_>,
        instance_id: &str,
        name: &str,
        created_by: Option<&str>,
    ) -> impl Future<Output = Result<DocumentFolder>> + Send;

    /// Renames the folder, or with `None` deletes it (its documents keep `folder_id` and
    /// show as unfiled). Fails with [`Error::NotFound`] when it does not exist or is
    /// deleted.
    fn update_document_folder(
        &self,
        id: &str,
        name: Option<&str>,
    ) -> impl Future<Output = Result<DocumentFolder>> + Send;

    /// Every owner linking to the document. Strongly consistent. A row can be stray, so
    /// a reader must check the owner still names the document.
    fn list_document_refs(
        &self,
        document_id: &str,
    ) -> impl Future<Output = Result<Vec<DocumentRef>>> + Send;

    /// Records that `owner` links to the document. Writing one that exists is not an
    /// error. Checks nothing about the document: callers validate it first.
    fn put_document_ref(
        &self,
        document_id: &str,
        owner: &str,
        location_id: &str,
    ) -> impl Future<Output = Result<()>> + Send;

    /// Removes an owner's reference. One that is already gone is not an error.
    fn delete_document_ref(
        &self,
        document_id: &str,
        owner: &str,
    ) -> impl Future<Output = Result<()>> + Send;
}
