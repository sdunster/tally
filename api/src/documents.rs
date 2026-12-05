//! The rules behind Documents (beta), kept free of I/O. See SCHEMA.md's "Documents"
//! section for storage and `graphql::documents` for the API.
//!
//! Titles, content and folder names follow the same limits as notes (`crate::notes`),
//! since every note will move here.

use crate::notes;

/// How many bytes of PDFs one unit's list may hold: 2 GiB.
pub const LOCATION_QUOTA_BYTES: u64 = 2 * 1024 * 1024 * 1024;

/// How long a deleted document stays in Recently deleted.
pub const RESTORE_WINDOW_SECS: u64 = 30 * 24 * 60 * 60;

/// Whether Notes has been replaced by Documents (`NOTES_RETIRED=1`), so the app hides it.
pub fn notes_retired() -> bool {
    matches!(
        std::env::var("NOTES_RETIRED").as_deref().map(str::trim),
        Ok("1" | "true")
    )
}

/// How long a link to open a PDF works.
pub const DOWNLOAD_URL_TTL_SECS: u64 = 60 * 60;

pub fn validate_title(title: &str) -> Result<String, String> {
    notes::validate_title(title).map_err(|e| e.replace("note", "document"))
}

/// A note's text, or a PDF's description.
pub fn validate_content(content: &str) -> Result<String, String> {
    notes::validate_content(content).map_err(|e| e.replace("A note", "A document's text"))
}

pub fn validate_folder_name(name: &str) -> Result<String, String> {
    notes::validate_folder_name(name)
}

/// A PDF's title when none is given: its file name without `.pdf`, as one line of at
/// most [`notes::MAX_TITLE_CHARS`] characters; "Untitled PDF" if nothing is left.
pub fn title_from_file_name(file_name: &str) -> String {
    let stem = match file_name.len().checked_sub(4) {
        Some(at)
            if file_name.is_char_boundary(at) && file_name[at..].eq_ignore_ascii_case(".pdf") =>
        {
            &file_name[..at]
        }
        _ => file_name,
    };
    let line: String = stem
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let title: String = line.trim().chars().take(notes::MAX_TITLE_CHARS).collect();
    let title = title.trim_end();
    if title.is_empty() {
        "Untitled PDF".to_string()
    } else {
        title.to_string()
    }
}

/// Whether `title` matches a search, as Notes matches.
pub fn title_matches(title: &str, search: &str) -> bool {
    notes::title_matches(title, search)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_pdf_is_titled_after_its_file() {
        assert_eq!(title_from_file_name("Flood plan.PDF"), "Flood plan");
        assert_eq!(title_from_file_name("notes.txt"), "notes.txt");
        assert_eq!(title_from_file_name(".pdf"), "Untitled PDF");
        assert_eq!(title_from_file_name("a\nb.pdf"), "a b");
        assert_eq!(title_from_file_name("é.pdf"), "é");
    }

    #[test]
    fn messages_say_document() {
        assert_eq!(validate_title(" ").unwrap_err(), "A document needs a title");
    }
}
