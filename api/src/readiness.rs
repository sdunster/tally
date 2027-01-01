//! The rules behind Readiness, kept free of I/O: what a readiness check is made of, and
//! what makes a submission of one complete. See SCHEMA.md's "Readiness" section for
//! storage and `graphql::readiness` for the API.
//!
//! Readiness belongs to an instance, never a unit. Its super users write a library: a
//! *class* of equipment ("HCV Gen 2") has *checks*, one for each stage of an operation,
//! and a check is an ordered list of [`Step`]s. Anyone in the instance can work through a
//! check in the app and submit it, naming the equipment (its call sign, as free text).
//!
//! Every save of a check makes a new version, kept forever. A submission names the
//! version it was made with, so it is always shown against the steps the person saw.
//!
//! Steps, answers and problems are stored as JSON in one attribute each. Anything added to
//! them must have a serde default, as preprod and prod read each other's rows.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

pub const MAX_NAME_CHARS: usize = 100;
pub const MAX_DESCRIPTION_CHARS: usize = 1_000;
pub const MAX_STEPS: usize = 100;
pub const MAX_TITLE_CHARS: usize = 150;
pub const MAX_BODY_CHARS: usize = 4_000;
pub const MAX_PROMPT_CHARS: usize = 200;
/// The most photos and videos on one step, or on one reported problem.
pub const MAX_MEDIA: usize = 10;
/// The most on a whole submission. Each takes two items of the submission's transaction,
/// which holds 100.
pub const MAX_SUBMISSION_MEDIA: usize = 40;
pub const MAX_IDENTIFIER_CHARS: usize = 50;
pub const MAX_PROBLEM_CHARS: usize = 1_000;
pub const MAX_LOCATION_CHARS: usize = 300;
pub const MAX_PASSENGERS: usize = 60;
pub const MAX_PASSENGER_CHARS: usize = 100;
/// A DynamoDB row holds 400 KB, and a check's row and its version's each hold the steps.
pub const MAX_STEPS_BYTES: usize = 200_000;
pub const MAX_KEY_CHARS: usize = 100;

pub const DEFAULT_PAGE_SIZE: i32 = 50;
pub const MAX_PAGE_SIZE: i32 = 200;

/// One screen of a check.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Step {
    /// Stable across versions when an edit sends it back, and unique within a check.
    pub id: String,
    pub title: String,
    /// What to do, in plain text; line breaks are kept.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub body: String,
    /// Photos and videos showing how, as ready asset IDs of the instance, in order.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub media: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub input: Option<StepInput>,
    /// Whether the step offers "Report a problem".
    #[serde(default)]
    pub report_problem: bool,
}

/// Something a step asks for.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct StepInput {
    pub kind: InputKind,
    /// The question, where the step's title doesn't already ask it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prompt: Option<String>,
    /// Whether the check can't be submitted without it.
    #[serde(default)]
    pub required: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, async_graphql::Enum)]
#[serde(rename_all = "snake_case")]
#[graphql(name = "ReadinessInputKind")]
pub enum InputKind {
    /// How full the tank is. The app urges refuelling at half or less.
    Fuel,
    /// Where the equipment is: typed, or the phone's position.
    Location,
    /// Who is on board, by name.
    Passengers,
    YesNo,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, async_graphql::Enum)]
#[serde(rename_all = "snake_case")]
#[graphql(name = "ReadinessFuelLevel")]
pub enum FuelLevel {
    Full,
    ThreeQuarters,
    Half,
    /// A quarter or below.
    Quarter,
}

/// The answer to one step's input.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Answer {
    pub step_id: String,
    pub value: AnswerValue,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AnswerValue {
    Fuel {
        level: FuelLevel,
    },
    /// Words, a position, or both.
    Location {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        text: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        position: Option<Position>,
    },
    Passengers {
        names: Vec<String>,
    },
    YesNo {
        yes: bool,
    },
}

impl AnswerValue {
    pub fn kind(&self) -> InputKind {
        match self {
            Self::Fuel { .. } => InputKind::Fuel,
            Self::Location { .. } => InputKind::Location,
            Self::Passengers { .. } => InputKind::Passengers,
            Self::YesNo { .. } => InputKind::YesNo,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, async_graphql::SimpleObject)]
#[graphql(name = "ReadinessPosition")]
pub struct Position {
    pub latitude: f64,
    pub longitude: f64,
    /// Metres.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accuracy: Option<f64>,
}

/// A problem found at one step.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Problem {
    pub step_id: String,
    pub description: String,
    /// Photos and videos of it, as ready asset IDs of the instance.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub media: Vec<String>,
}

type Checked<T> = Result<T, String>;

/// One line, trimmed, not empty.
fn line(what: &str, value: &str, max: usize) -> Checked<String> {
    let value = value.trim();
    if value.is_empty() {
        return Err(format!("{what} can't be blank"));
    }
    if value.contains(['\n', '\r']) {
        return Err(format!("{what} must be a single line"));
    }
    if value.chars().count() > max {
        return Err(format!("{what} can be at most {max} characters"));
    }
    Ok(value.to_string())
}

/// Text that may be blank and may have line breaks, trimmed.
fn text(what: &str, value: &str, max: usize) -> Checked<String> {
    let value = value.trim();
    if value.chars().count() > max {
        return Err(format!("{what} can be at most {max} characters"));
    }
    Ok(value.to_string())
}

pub fn validate_name(name: &str) -> Checked<String> {
    line("The name", name, MAX_NAME_CHARS)
}

pub fn validate_description(description: &str) -> Checked<String> {
    text("The description", description, MAX_DESCRIPTION_CHARS)
}

pub fn validate_identifier(identifier: &str) -> Checked<String> {
    line("The equipment's name", identifier, MAX_IDENTIFIER_CHARS)
}

fn validate_media(what: &str, media: &[String]) -> Checked<()> {
    if media.len() > MAX_MEDIA {
        return Err(format!(
            "{what} can have at most {MAX_MEDIA} photos and videos"
        ));
    }
    let mut seen = HashSet::new();
    if !media.iter().all(|m| seen.insert(m)) {
        return Err(format!("{what} has the same photo or video twice"));
    }
    Ok(())
}

/// A check's steps, tidied. A step with a blank ID gets one from `new_id`.
pub fn validate_steps(steps: Vec<Step>, new_id: impl Fn() -> String) -> Checked<Vec<Step>> {
    if steps.is_empty() {
        return Err("A check needs at least one step".to_string());
    }
    if steps.len() > MAX_STEPS {
        return Err(format!("A check can have at most {MAX_STEPS} steps"));
    }
    let mut ids = HashSet::new();
    let steps = steps
        .into_iter()
        .enumerate()
        .map(|(i, step)| {
            let what = format!("Step {}", i + 1);
            let id = match step.id.trim() {
                "" => new_id(),
                id => line(&format!("{what}'s ID"), id, MAX_KEY_CHARS)?,
            };
            if !ids.insert(id.clone()) {
                return Err(format!("{what} has the same ID as another step"));
            }
            validate_media(&what, &step.media)?;
            let input = step
                .input
                .map(|input| {
                    let prompt = input
                        .prompt
                        .as_deref()
                        .map(str::trim)
                        .filter(|p| !p.is_empty())
                        .map(|p| line(&format!("{what}'s prompt"), p, MAX_PROMPT_CHARS))
                        .transpose()?;
                    Ok::<_, String>(StepInput { prompt, ..input })
                })
                .transpose()?;
            Ok(Step {
                id,
                title: line(&format!("{what}'s title"), &step.title, MAX_TITLE_CHARS)?,
                body: text(&format!("{what}'s text"), &step.body, MAX_BODY_CHARS)?,
                media: step.media,
                input,
                report_problem: step.report_problem,
            })
        })
        .collect::<Checked<Vec<_>>>()?;
    if serde_json::to_string(&steps).map_or(0, |s| s.len()) > MAX_STEPS_BYTES {
        return Err("The check is too long: shorten or split it".to_string());
    }
    Ok(steps)
}

fn validate_answer(step: &Step, value: AnswerValue) -> Checked<Option<AnswerValue>> {
    let title = &step.title;
    Ok(match value {
        AnswerValue::Location {
            text: words,
            position,
        } => {
            let words = words
                .as_deref()
                .map(str::trim)
                .filter(|t| !t.is_empty())
                .map(|t| text("The location", t, MAX_LOCATION_CHARS))
                .transpose()?;
            if let Some(p) = position {
                let fits = |v: f64, max: f64| v.is_finite() && v.abs() <= max;
                if !fits(p.latitude, 90.0)
                    || !fits(p.longitude, 180.0)
                    || p.accuracy.is_some_and(|a| !a.is_finite() || a < 0.0)
                {
                    return Err(format!("\"{title}\" has a position that isn't on the map"));
                }
            }
            (words.is_some() || position.is_some()).then_some(AnswerValue::Location {
                text: words,
                position,
            })
        }
        AnswerValue::Passengers { names } => {
            if names.len() > MAX_PASSENGERS {
                return Err(format!("There can be at most {MAX_PASSENGERS} passengers"));
            }
            let names = names
                .iter()
                .filter(|n| !n.trim().is_empty())
                .map(|n| line("A passenger's name", n, MAX_PASSENGER_CHARS))
                .collect::<Checked<Vec<_>>>()?;
            // No names is an answer too: nobody else is on board.
            Some(AnswerValue::Passengers { names })
        }
        fixed @ (AnswerValue::Fuel { .. } | AnswerValue::YesNo { .. }) => Some(fixed),
    })
}

/// What someone found, checked against the `steps` they saw and put in the steps' order.
/// `stays_online` must be answered when there are problems, and is dropped when not.
pub fn validate_findings(
    steps: &[Step],
    answers: Vec<Answer>,
    problems: Vec<Problem>,
    stays_online: Option<bool>,
) -> Checked<(Vec<Answer>, Vec<Problem>, Option<bool>)> {
    let position = |id: &str| steps.iter().position(|s| s.id == id);

    let mut kept: Vec<(usize, Answer)> = Vec::new();
    for answer in answers {
        let at = position(&answer.step_id)
            .ok_or_else(|| format!("This check has no step {}", answer.step_id))?;
        let step = &steps[at];
        if step.input.as_ref().map(|i| i.kind) != Some(answer.value.kind()) {
            return Err(format!("\"{}\" doesn't ask for that", step.title));
        }
        if kept.iter().any(|(i, _)| *i == at) {
            return Err(format!("\"{}\" is answered twice", step.title));
        }
        if let Some(value) = validate_answer(step, answer.value)? {
            kept.push((
                at,
                Answer {
                    step_id: answer.step_id,
                    value,
                },
            ));
        }
    }
    for (i, step) in steps.iter().enumerate() {
        if step.input.as_ref().is_some_and(|input| input.required)
            && !kept.iter().any(|(at, _)| *at == i)
        {
            return Err(format!("\"{}\" needs an answer", step.title));
        }
    }

    let mut found: Vec<(usize, Problem)> = Vec::new();
    for problem in problems {
        let at = position(&problem.step_id)
            .ok_or_else(|| format!("This check has no step {}", problem.step_id))?;
        let step = &steps[at];
        if !step.report_problem {
            return Err(format!("\"{}\" doesn't take problems", step.title));
        }
        if found.iter().any(|(i, _)| *i == at) {
            return Err(format!("\"{}\" has two problems", step.title));
        }
        let description = text("The problem", &problem.description, MAX_PROBLEM_CHARS)?;
        if description.is_empty() {
            return Err(format!("Describe the problem at \"{}\"", step.title));
        }
        validate_media("A problem", &problem.media)?;
        found.push((
            at,
            Problem {
                description,
                ..problem
            },
        ));
    }
    let mut media = HashSet::new();
    if !found
        .iter()
        .flat_map(|(_, p)| &p.media)
        .all(|m| media.insert(m))
    {
        return Err("A photo or video can only be on one problem".to_string());
    }
    if media.len() > MAX_SUBMISSION_MEDIA {
        return Err(format!(
            "There can be at most {MAX_SUBMISSION_MEDIA} photos and videos in all"
        ));
    }
    if !found.is_empty() && stays_online.is_none() {
        return Err("Say whether the equipment can stay online".to_string());
    }

    kept.sort_by_key(|(i, _)| *i);
    found.sort_by_key(|(i, _)| *i);
    let stays_online = stays_online.filter(|_| !found.is_empty());
    Ok((
        kept.into_iter().map(|(_, a)| a).collect(),
        found.into_iter().map(|(_, p)| p).collect(),
        stays_online,
    ))
}

/// The ID of the submission `person_id` makes with `key`, which their phone picks once per
/// run: sending it again after a lost reply finds the first instead of making another.
pub fn submission_id(person_id: &str, key: &str) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(format!("{person_id}\n{key}").as_bytes());
    hex::encode(&digest[..12])
}

/// A library to load with `cli import-readiness`: a class and its checks.
#[derive(Deserialize)]
pub struct ImportedClass {
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub checks: Vec<ImportedCheck>,
}

#[derive(Deserialize)]
pub struct ImportedCheck {
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub steps: Vec<Step>,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn step(id: &str, input: Option<(InputKind, bool)>) -> Step {
        Step {
            id: id.into(),
            title: format!("Step {id}"),
            body: String::new(),
            media: vec![],
            input: input.map(|(kind, required)| StepInput {
                kind,
                prompt: None,
                required,
            }),
            report_problem: true,
        }
    }

    fn problem(step_id: &str, description: &str, media: &[&str]) -> Problem {
        Problem {
            step_id: step_id.into(),
            description: description.into(),
            media: media.iter().map(|m| m.to_string()).collect(),
        }
    }

    fn yes(step_id: &str) -> Answer {
        Answer {
            step_id: step_id.into(),
            value: AnswerValue::YesNo { yes: true },
        }
    }

    #[test]
    fn steps_get_ids_and_keep_those_they_have() {
        let steps = validate_steps(vec![step("", None), step("b", None)], || "new".into());
        // A blank step's title is "Step ", which trims to "Step".
        let ids: Vec<_> = steps.unwrap().into_iter().map(|s| s.id).collect();
        assert_eq!(ids, ["new", "b"]);
        assert!(validate_steps(vec![step("a", None), step("a", None)], String::new).is_err());
        assert!(validate_steps(vec![], String::new).is_err());
    }

    #[test]
    fn required_answers_must_be_given_and_fit_the_step() {
        let steps = [
            step("a", Some((InputKind::YesNo, true))),
            step("b", Some((InputKind::Fuel, false))),
        ];
        assert!(validate_findings(&steps, vec![], vec![], None).is_err());
        assert!(validate_findings(&steps, vec![yes("a")], vec![], None).is_ok());
        assert!(validate_findings(&steps, vec![yes("a"), yes("a")], vec![], None).is_err());
        assert!(validate_findings(&steps, vec![yes("a"), yes("b")], vec![], None).is_err());
        assert!(validate_findings(&steps, vec![yes("a"), yes("gone")], vec![], None).is_err());
    }

    #[test]
    fn a_blank_location_is_no_answer_but_no_passengers_is() {
        let steps = [
            step("where", Some((InputKind::Location, true))),
            step("who", Some((InputKind::Passengers, true))),
        ];
        let who = Answer {
            step_id: "who".into(),
            value: AnswerValue::Passengers { names: vec![] },
        };
        let place = |text: &str, position| Answer {
            step_id: "where".into(),
            value: AnswerValue::Location {
                text: Some(text.into()),
                position,
            },
        };
        let check = |a| validate_findings(&steps, vec![who.clone(), a], vec![], None);
        assert!(check(place("  ", None)).is_err());
        let (answers, ..) = check(place(" KMA ", None)).unwrap();
        // In the steps' order, whatever order they came in.
        assert_eq!(answers[0], place("KMA", None));
        let at = |latitude| {
            Some(Position {
                latitude,
                longitude: 150.8,
                accuracy: Some(12.0),
            })
        };
        assert!(check(place("", at(-34.6))).is_ok());
        assert!(check(place("", at(f64::NAN))).is_err());
        assert!(check(place("", at(91.0))).is_err());
    }

    #[test]
    fn problems_need_words_and_an_online_answer() {
        let mut closed = step("c", None);
        closed.report_problem = false;
        let steps = [step("a", None), step("b", None), closed];
        let check = |problems, online| validate_findings(&steps, vec![], problems, online);
        assert!(check(vec![problem("a", " ", &[])], Some(true)).is_err());
        assert!(check(vec![problem("a", "Flat tyre", &[])], None).is_err());
        assert!(check(vec![problem("c", "Flat tyre", &[])], Some(true)).is_err());
        let two = vec![
            problem("b", "Second", &["y"]),
            problem("a", "First", &["x"]),
        ];
        let (_, found, online) = check(two, Some(false)).unwrap();
        assert_eq!(found[0].description, "First");
        assert_eq!(online, Some(false));
        let shared = vec![problem("a", "1", &["x"]), problem("b", "2", &["x"])];
        assert!(check(shared, Some(true)).is_err());
        // Nothing wrong, so nothing to say about staying online.
        assert_eq!(check(vec![], Some(false)).unwrap().2, None);
    }

    #[test]
    fn stored_json_reads_back_and_tolerates_missing_fields() {
        let step: Step = serde_json::from_str(r#"{"id":"a","title":"Tyres"}"#).unwrap();
        assert!(!step.report_problem && step.media.is_empty() && step.input.is_none());
        let answer = Answer {
            step_id: "a".into(),
            value: AnswerValue::Fuel {
                level: FuelLevel::ThreeQuarters,
            },
        };
        let json = serde_json::to_string(&answer).unwrap();
        assert_eq!(
            json,
            r#"{"step_id":"a","value":{"kind":"fuel","level":"three_quarters"}}"#
        );
        assert_eq!(serde_json::from_str::<Answer>(&json).unwrap(), answer);
    }

    #[test]
    fn a_submission_id_depends_on_who_and_which_run() {
        assert_eq!(submission_id("p1", "k"), submission_id("p1", "k"));
        assert_ne!(submission_id("p1", "k"), submission_id("p2", "k"));
        assert_ne!(submission_id("p1", "k"), submission_id("p1", "j"));
    }

    #[test]
    fn the_shipped_library_is_valid() {
        let library: ImportedClass =
            serde_json::from_str(include_str!("../readiness/hcv-gen-2.json")).unwrap();
        validate_name(&library.name).unwrap();
        for check in library.checks {
            validate_name(&check.name).unwrap();
            validate_steps(check.steps, db_id).unwrap();
        }
    }

    fn db_id() -> String {
        crate::db::new_id()
    }
}
