//! How `Query.search` matches text: the rules the app's own search uses on the phone
//! (`app/src/contacts/db.ts`, `searchTerms`), so results from the two read the same.
//!
//! - Every word of the query must match the start of a word, ignoring case and accents.
//!   "pump" finds "pumps", not the other way round.
//! - A word with punctuation in it, such as "o'connor", matches those words in a row, or
//!   the same letters run together.
//! - A query that looks like a phone number is one run of digits, matched against the
//!   digits in the text with spaces and dashes left out, as 04… or 614….

/// One word of a query.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Term {
    /// The words of one query word, split at its punctuation: "o'connor" is `o`, `connor`.
    Words(Vec<String>),
    /// A phone number, as bare digits.
    Digits(String),
}

/// The fewest letters and digits a query needs, in all, to be searched.
pub const MIN_CHARS: usize = 2;

/// The words of `query` to match, or none when it has fewer than [`MIN_CHARS`] letters
/// and digits.
pub fn terms(query: &str) -> Vec<Term> {
    let query = query.trim();
    let chars = query.chars().filter(|c| c.is_alphanumeric()).count();
    if chars < MIN_CHARS {
        return Vec::new();
    }
    let digits: String = query.chars().filter(char::is_ascii_digit).collect();
    let phone_like = query
        .chars()
        .all(|c| c.is_ascii_digit() || matches!(c, '+' | ' ' | '(' | ')' | '-'));
    if phone_like && digits.len() >= 3 {
        return vec![Term::Digits(digits)];
    }
    query
        .split_whitespace()
        .filter_map(|word| {
            let words: Vec<String> = words(word).into_iter().map(|w| w.folded).collect();
            (!words.is_empty()).then_some(Term::Words(words))
        })
        .collect()
}

/// A word of some text: where it is in the text, in bytes, and folded for comparing.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Word {
    start: usize,
    end: usize,
    folded: String,
}

/// The words of `text`: runs of letters and digits.
fn words(text: &str) -> Vec<Word> {
    let mut out = Vec::new();
    let mut current: Option<Word> = None;
    for (at, c) in text.char_indices() {
        if c.is_alphanumeric() {
            let word = current.get_or_insert_with(|| Word {
                start: at,
                end: at,
                folded: String::new(),
            });
            fold_into(c, &mut word.folded);
            word.end = at + c.len_utf8();
        } else if let Some(word) = current.take() {
            out.push(word);
        }
    }
    out.extend(current);
    out
}

/// `c` lowercased and without its accent, added to `out`.
fn fold_into(c: char, out: &mut String) {
    for lower in c.to_lowercase() {
        match base_letter(lower) {
            Some(base) => out.push_str(base),
            None => out.push(lower),
        }
    }
}

/// The letters an accented lowercase Latin letter is written with plainly. Covers
/// Latin-1 and Latin Extended-A, which is what names and places here use.
fn base_letter(c: char) -> Option<&'static str> {
    Some(match c {
        'à'..='å' | 'ā' | 'ă' | 'ą' => "a",
        'æ' => "ae",
        'ç' | 'ć' | 'ĉ' | 'ċ' | 'č' => "c",
        'ď' | 'đ' => "d",
        'è'..='ë' | 'ē' | 'ĕ' | 'ė' | 'ę' | 'ě' => "e",
        'ĝ' | 'ğ' | 'ġ' | 'ģ' => "g",
        'ĥ' | 'ħ' => "h",
        'ì'..='ï' | 'ĩ' | 'ī' | 'ĭ' | 'į' | 'ı' => "i",
        'ĳ' => "ij",
        'ĵ' => "j",
        'ķ' => "k",
        'ĺ' | 'ļ' | 'ľ' | 'ŀ' | 'ł' => "l",
        'ñ' | 'ń' | 'ņ' | 'ň' | 'ŉ' => "n",
        'ò'..='ö' | 'ø' | 'ō' | 'ŏ' | 'ő' => "o",
        'œ' => "oe",
        'ŕ' | 'ŗ' | 'ř' => "r",
        'ś' | 'ŝ' | 'ş' | 'š' => "s",
        'ß' => "ss",
        'ţ' | 'ť' | 'ŧ' => "t",
        'ù'..='ü' | 'ũ' | 'ū' | 'ŭ' | 'ů' | 'ű' | 'ų' => "u",
        'ŵ' => "w",
        'ý' | 'ÿ' | 'ŷ' => "y",
        'ź' | 'ż' | 'ž' => "z",
        'þ' => "th",
        'ð' => "d",
        _ => return None,
    })
}

/// Runs of digits in `text`, joined across spaces, dashes, brackets and `+` between them,
/// with where each starts and ends in bytes.
fn digit_runs(text: &str) -> Vec<(usize, usize, String)> {
    let mut out = Vec::new();
    let mut current: Option<(usize, usize, String)> = None;
    for (at, c) in text.char_indices() {
        if c.is_ascii_digit() {
            let run = current.get_or_insert_with(|| (at, at, String::new()));
            run.2.push(c);
            run.1 = at + 1;
        } else if current.is_some() && matches!(c, ' ' | '-' | '(' | ')' | '+') {
            // Carries on only if more digits follow the separators.
            let rest = &text[at..];
            let next = rest
                .chars()
                .find(|c| !matches!(c, ' ' | '-' | '(' | ')' | '+'));
            if !next.is_some_and(|c| c.is_ascii_digit()) {
                out.extend(current.take());
            }
        } else {
            out.extend(current.take());
        }
    }
    out.extend(current);
    out
}

/// A phone number's digits as written, and in the other form (04… and 614…).
fn phone_forms(digits: &str) -> Vec<String> {
    let mut forms = vec![digits.to_string()];
    if let Some(rest) = digits.strip_prefix("61") {
        forms.push(format!("0{rest}"));
    } else if let Some(rest) = digits.strip_prefix('0') {
        forms.push(format!("61{rest}"));
    }
    forms
}

/// Where in `text` a term matches: byte ranges, empty when it doesn't.
fn find(term: &Term, text: &str, words: &[Word]) -> Vec<(usize, usize)> {
    match term {
        Term::Digits(digits) => {
            let forms = phone_forms(digits);
            digit_runs(text)
                .into_iter()
                .filter(|(_, _, run)| forms.iter().any(|f| run.starts_with(f.as_str())))
                .map(|(start, end, _)| (start, end))
                .collect()
        }
        Term::Words(parts) => {
            let (last, whole) = parts.split_last().expect("a term has a word");
            let joined: String = parts.concat();
            let mut out = Vec::new();
            for i in 0..words.len() {
                // The words in a row: all but the last whole, the last as a start.
                let in_a_row = i + parts.len() <= words.len()
                    && whole.iter().zip(&words[i..]).all(|(p, w)| *p == w.folded)
                    && words[i + parts.len() - 1].folded.starts_with(last.as_str());
                if in_a_row {
                    out.push((words[i].start, words[i + parts.len() - 1].end));
                    continue;
                }
                // Run together: "oconnor" for "O'Connor", or "o'connor" for "OConnor".
                // Only across an apostrophe, so "todo" doesn't find "to do".
                let mut run = String::new();
                for k in i..words.len().min(i + 3) {
                    if k > i && !apostrophe_between(text, words[k - 1].end, words[k].start) {
                        break;
                    }
                    run.push_str(&words[k].folded);
                    if run.starts_with(joined.as_str()) {
                        out.push((words[i].start, words[k].end));
                        break;
                    }
                    if !joined.starts_with(run.as_str()) {
                        break;
                    }
                }
            }
            out
        }
    }
}

fn apostrophe_between(text: &str, from: usize, to: usize) -> bool {
    matches!(&text[from..to], "'" | "’")
}

/// What a record is searched by.
#[derive(Clone, Debug, Default)]
pub struct Fields<'a> {
    pub title: &'a str,
    /// Names and labels: who it's for, its list, its calendar, …
    pub keywords: Vec<&'a str>,
    /// Its longer text, which an excerpt is taken from.
    pub body: &'a str,
}

/// A part of an excerpt, and whether it is a word that matched.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Part {
    pub text: String,
    pub matched: bool,
}

/// How a record matched.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Hit {
    /// How many of the terms are in the title: more ranks higher.
    pub in_title: usize,
    /// The part of the body that matched, with its matching words marked; only when some
    /// term isn't in the title.
    pub excerpt: Option<Vec<Part>>,
}

/// Characters of the body shown either side of the first match.
const AROUND: usize = 40;

/// Whether the record has every term in one of its fields, and how.
pub fn matches(terms: &[Term], fields: &Fields<'_>) -> Option<Hit> {
    if terms.is_empty() {
        return None;
    }
    let title_words = words(fields.title);
    let body_words = words(fields.body);
    let keyword_words: Vec<Vec<Word>> = fields.keywords.iter().map(|k| words(k)).collect();
    let mut in_title = 0;
    let mut body_ranges = Vec::new();
    for term in terms {
        let title = !find(term, fields.title, &title_words).is_empty();
        let body = find(term, fields.body, &body_words);
        let keyword = fields
            .keywords
            .iter()
            .zip(&keyword_words)
            .any(|(k, w)| !find(term, k, w).is_empty());
        if !(title || keyword || !body.is_empty()) {
            return None;
        }
        in_title += usize::from(title);
        body_ranges.extend(body);
    }
    let excerpt = (in_title < terms.len() && !body_ranges.is_empty())
        .then(|| excerpt(fields.body, body_ranges));
    Some(Hit { in_title, excerpt })
}

/// The body around its first match, with each match in that stretch marked, on one line.
fn excerpt(body: &str, mut ranges: Vec<(usize, usize)>) -> Vec<Part> {
    ranges.sort_unstable();
    let (first, _) = ranges[0];
    let from = back_chars(body, first, AROUND);
    let to = forward_chars(body, ranges[0].1, AROUND);
    let mut parts: Vec<Part> = Vec::new();
    let mut push = |text: &str, matched: bool| {
        let text = one_line(text);
        if text.is_empty() {
            return;
        }
        match parts.last_mut() {
            Some(last) if last.matched == matched => last.text.push_str(&text),
            _ => parts.push(Part { text, matched }),
        }
    };
    if from > 0 {
        push("…", false);
    }
    let mut at = from;
    for (start, end) in ranges {
        if start < at || end > to {
            continue;
        }
        push(&body[at..start], false);
        push(&body[start..end], true);
        at = end;
    }
    push(&body[at..to], false);
    if to < body.len() {
        push("…", false);
    }
    parts
}

/// Runs of whitespace as one space.
fn one_line(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut space = false;
    for c in text.chars() {
        if c.is_whitespace() {
            space = true;
        } else {
            if space {
                out.push(' ');
            }
            space = false;
            out.push(c);
        }
    }
    if space {
        out.push(' ');
    }
    out
}

/// The byte offset `n` characters before `at`, moved on to the start of a word.
fn back_chars(text: &str, at: usize, n: usize) -> usize {
    let Some((from, _)) = text[..at].char_indices().rev().nth(n) else {
        return 0;
    };
    // Don't start part-way through a word.
    text[from..at]
        .char_indices()
        .find(|(_, c)| c.is_whitespace())
        .map_or(from, |(i, c)| from + i + c.len_utf8())
}

/// The byte offset `n` characters after `at`, moved back to the end of a word.
fn forward_chars(text: &str, at: usize, n: usize) -> usize {
    let Some((to, _)) = text[at..].char_indices().nth(n) else {
        return text.len();
    };
    let to = at + to;
    text[at..to]
        .char_indices()
        .rev()
        .find(|(_, c)| c.is_whitespace())
        .map_or(to, |(i, _)| at + i)
}

/// Markdown as plain text, for searching and excerpts: emphasis, headings, list
/// markers, quotes and code marks left out, and a link as its text.
pub fn plain_text(markdown: &str) -> String {
    let mut out = String::with_capacity(markdown.len());
    for line in markdown.lines() {
        let line = line.trim_start();
        let line = line.trim_start_matches(['#', '>']).trim_start();
        let line = ["- [ ] ", "- [x] ", "- [X] ", "- ", "* ", "+ "]
            .iter()
            .find_map(|m| line.strip_prefix(m))
            .unwrap_or(line);
        let mut chars = line.chars().peekable();
        while let Some(c) = chars.next() {
            match c {
                '*' | '_' | '`' | '~' => {}
                // `[text](url)` as `text`.
                ']' if chars.peek() == Some(&'(') => {
                    for c in chars.by_ref() {
                        if c == ')' {
                            break;
                        }
                    }
                }
                '[' => {}
                c => out.push(c),
            }
        }
        out.push('\n');
    }
    out.truncate(out.trim_end().len());
    out
}

/// The first line of some plain text with something in it, for a title.
pub fn first_line(text: &str) -> &str {
    text.lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hit(query: &str, title: &str, body: &str) -> Option<Hit> {
        matches(
            &terms(query),
            &Fields {
                title,
                keywords: vec![],
                body,
            },
        )
    }

    fn found(query: &str, text: &str) -> bool {
        hit(query, text, "").is_some()
    }

    #[test]
    fn every_word_must_start_a_word() {
        assert!(found("pump", "Check the pumps"));
        assert!(!found("pumps", "Check the pump"));
        assert!(!found("ump", "Check the pumps"));
        assert!(found("check pump", "Check the pumps"));
        assert!(found("pump check", "Check the pumps"));
        assert!(!found("check hose", "Check the pumps"));
    }

    #[test]
    fn case_and_accents_are_ignored() {
        assert!(found("CAFE", "Café meeting"));
        assert!(found("café", "CAFE MEETING"));
        assert!(found("zoe", "Zoë Brown"));
        assert!(found("strasse", "Lange Straße"));
    }

    #[test]
    fn apostrophes_match_either_way() {
        assert!(found("o'connor", "Sam O’Connor"));
        assert!(found("oconnor", "Sam O’Connor"));
        assert!(found("o’con", "Sam O'Connor"));
        assert!(found("o'connor", "Sam OConnor"));
        assert!(found("connor", "Sam O’Connor"));
        // Only an apostrophe joins words: "todo" isn't "to do".
        assert!(!found("todo", "Things to do"));
    }

    #[test]
    fn phone_numbers_match_in_either_form() {
        assert!(found("0412 345", "Call 0412 345 678"));
        assert!(found("0412345678", "Call 0412-345-678"));
        assert!(found("61412345", "Call 0412 345 678"));
        assert!(found("0412", "Call +61 412 345 678"));
        assert!(!found("0413", "Call 0412 345 678"));
        // Digits must start a run.
        assert!(!found("345", "Call 0412345678"));
        assert!(found("345", "Room 345"));
    }

    #[test]
    fn short_or_empty_queries_find_nothing() {
        assert!(terms("").is_empty());
        assert!(terms("a").is_empty());
        assert!(terms(" - ").is_empty());
        assert!(terms("\"").is_empty());
        assert!(!terms("ab").is_empty());
        assert!(!found("-", "Anything - at all"));
    }

    #[test]
    fn quotes_and_punctuation_in_a_query_are_words_only() {
        assert!(found("\"pump\"", "Check the pumps"));
        assert!(found("pump,", "Check the pumps"));
        assert!(found("(flood)", "Flood boat"));
    }

    #[test]
    fn keywords_count_but_not_as_the_title() {
        let terms = terms("sam pump");
        let fields = Fields {
            title: "Service the pump",
            keywords: vec!["Sam Smith"],
            body: "",
        };
        assert_eq!(
            matches(&terms, &fields),
            Some(Hit {
                in_title: 1,
                excerpt: None
            })
        );
    }

    #[test]
    fn an_excerpt_shows_the_body_around_the_match() {
        let body = "The quick brown fox jumps over the lazy dog, and then the hose reel needs checking before the next callout, as it leaked last time.";
        let h = hit("hose", "Tasks", body).unwrap();
        let parts = h.excerpt.unwrap();
        let text: String = parts.iter().map(|p| p.text.as_str()).collect();
        assert!(text.starts_with('…'), "{text}");
        assert!(text.ends_with('…'), "{text}");
        assert!(parts.contains(&Part {
            text: "hose".into(),
            matched: true
        }));
        // Words aren't cut in half.
        assert!(!text.contains("…og"), "{text}");
    }

    #[test]
    fn an_excerpt_marks_each_match_and_keeps_one_line() {
        let h = hit("pump", "Truck", "Pump one\n\nand pump two").unwrap();
        assert_eq!(
            h.excerpt.unwrap(),
            vec![
                Part {
                    text: "Pump".into(),
                    matched: true
                },
                Part {
                    text: " one and ".into(),
                    matched: false
                },
                Part {
                    text: "pump".into(),
                    matched: true
                },
                Part {
                    text: " two".into(),
                    matched: false
                },
            ]
        );
    }

    #[test]
    fn no_excerpt_when_the_title_has_every_term() {
        let h = hit("pump", "Pump service", "The pump is due").unwrap();
        assert_eq!(h.in_title, 1);
        assert_eq!(h.excerpt, None);
        let h = hit("pump due", "Pump service", "The pump is due").unwrap();
        assert!(h.excerpt.is_some());
    }

    #[test]
    fn markdown_reads_as_plain_text() {
        assert_eq!(
            plain_text(
                "# Heading\n- **Bold** and _it_\n- [ ] Task with [a link](https://x.y)\n> quote `code`"
            ),
            "Heading\nBold and it\nTask with a link\nquote code"
        );
        assert_eq!(first_line("\n\n  First one \nSecond"), "First one");
    }

    #[test]
    fn excerpts_handle_multibyte_text() {
        let body = "Ça va — the café’s pump is near Zoë’s place, past the old bridge and the long winding road.";
        let h = hit("cafe", "x", body).unwrap();
        let text: String = h.excerpt.unwrap().iter().map(|p| p.text.clone()).collect();
        assert!(text.contains("café"), "{text}");
    }
}
