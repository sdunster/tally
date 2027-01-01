//! Readiness: an instance's library of equipment checks, and the submissions people make
//! with them. The rules are in [`crate::readiness`] and storage in SCHEMA.md; this module
//! holds the GraphQL types and the bodies of the fields, which `query.rs` and
//! `mutations.rs` call through thin resolvers.
//!
//! Anyone with a unit in the instance may read the library, upload photos and videos for a
//! problem, and submit. Only its super users may change the library or read submissions.
//! Steps show photos and videos at [`ReadinessMedia`]'s links, which work for an hour or
//! more, so a client refetches rather than keeping them.

use anyhow::{Result, anyhow};
use async_graphql::dataloader::DataLoader;
use async_graphql::{Context, ID, InputObject, Object, SimpleObject};
use std::sync::Arc;

use super::AssetId;
use super::assets::{self, AssetUpload};
use super::dataloader::DatabaseLoader;
use super::error::{ApiError, ErrorCode};
use crate::app::{App, HasDb, HasStorage};
use crate::auth::AuthInfo;
use crate::db::{self, AssetStore, ReadinessStore, UserStore, instance_scope};
use crate::media::{self, ImageVariant};
use crate::readiness::{
    self, Answer, AnswerValue, FuelLevel, InputKind, Position, Problem, Step, StepInput,
};
use crate::storage::{self, Handler as _};

fn bad_request(message: impl Into<String>) -> anyhow::Error {
    ApiError::bad_request(message).into()
}

fn first<T>(found: Vec<Option<T>>) -> Option<T> {
    found.into_iter().next().flatten()
}

/// The caller's person in the instance, for anyone with a unit there.
fn require_reader<'a>(ctx: &'a Context<'_>, instance_id: &str) -> Result<&'a str> {
    ctx.data_opt::<AuthInfo>()
        .and_then(|auth| auth.person_in_instance(instance_id))
        .ok_or_else(|| ApiError::forbidden("Not authorized for this instance").into())
}

/// The same, for a super user.
fn require_editor<'a>(ctx: &'a Context<'_>, instance_id: &str) -> Result<&'a str> {
    let person_id = require_reader(ctx, instance_id)?;
    match ctx.data_opt::<AuthInfo>() {
        Some(AuthInfo::Member { is_super: true, .. }) => Ok(person_id),
        _ => Err(ApiError::forbidden("Only a super user can do that").into()),
    }
}

/// A failed write at a version, as the client sees it.
fn write_error(e: db::Error) -> anyhow::Error {
    match e {
        db::Error::NotFound(_) => ApiError::new(
            ErrorCode::Conflict,
            "It has changed since you read it: read it again",
        )
        .into(),
        e => e.into(),
    }
}

// ── Types ────────────────────────────────────────────────────────────────────

/// A photo or video on a step or a reported problem.
pub struct ReadinessMedia<A: App + HasDb + HasStorage + 'static> {
    _marker: std::marker::PhantomData<A>,
    rec: db::Asset,
}

impl<A: App + HasDb + HasStorage + Send + Sync + 'static> ReadinessMedia<A> {
    fn new(rec: db::Asset) -> Self {
        Self {
            _marker: Default::default(),
            rec,
        }
    }

    /// The ready assets with these IDs, in their order.
    async fn load(ctx: &Context<'_>, ids: &[String]) -> Result<Vec<Self>> {
        let loader = ctx.data_unchecked::<DataLoader<DatabaseLoader<A>>>();
        let mut found = loader
            .load_many(ids.iter().map(|id| AssetId(id.clone())))
            .await
            .map_err(|e| anyhow!("{e:#}"))?;
        Ok(ids
            .iter()
            .filter_map(|id| found.remove(&AssetId(id.clone())))
            .filter(|a| a.status == db::AssetStatus::Ready)
            .map(Self::new)
            .collect())
    }
}

#[Object]
impl<A: App + HasDb + HasStorage + Send + Sync + 'static> ReadinessMedia<A> {
    /// The asset's ID.
    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    async fn is_video(&self) -> bool {
        self.rec.kind == db::AssetKind::Video
    }

    async fn content_type(&self) -> &str {
        &self.rec.content_type
    }

    async fn byte_size(&self) -> i64 {
        self.rec.byte_size as i64
    }

    /// The file's name as it was picked.
    async fn file_name(&self) -> Option<&str> {
        self.rec.original_filename.as_deref()
    }

    async fn width(&self) -> Option<i64> {
        self.rec.width.map(i64::from)
    }

    async fn height(&self) -> Option<i64> {
        self.rec.height.map(i64::from)
    }

    /// Unix seconds.
    async fn created_at(&self) -> i64 {
        self.rec.created_at as i64
    }

    /// A relative `/media/...` URL for a photo at `variant`; null for a video.
    async fn image_url(&self, ctx: &Context<'_>, variant: ImageVariant) -> Option<String> {
        (self.rec.kind == db::AssetKind::Image).then(|| {
            media::media_path(
                &self.rec.id,
                variant,
                crate::clock::now_sec(),
                ctx.data_unchecked::<Arc<A>>().server_secret(),
            )
        })
    }

    /// A link to play or download a video, good for an hour; null for a photo. May be
    /// relative: resolve it against the API origin.
    async fn video_url(&self, ctx: &Context<'_>) -> Result<Option<String>> {
        if self.rec.kind != db::AssetKind::Video {
            return Ok(None);
        }
        let app = ctx.data_unchecked::<Arc<A>>();
        let name = self.rec.original_filename.as_deref();
        app.storage()
            .presign_get(
                &storage::original_key(&self.rec.id),
                &self.rec.content_type,
                name.unwrap_or("video.mp4"),
                std::time::Duration::from_secs(crate::documents::DOWNLOAD_URL_TTL_SECS),
            )
            .await
            .map(Some)
            .map_err(assets::storage_error)
    }
}

/// Something a step asks for.
#[derive(SimpleObject)]
pub struct ReadinessStepQuestion {
    pub kind: InputKind,
    /// The question, where the step's title doesn't already ask it.
    pub prompt: Option<String>,
    pub required: bool,
}

/// One screen of a check.
pub struct ReadinessStep<A: App + HasDb + HasStorage + 'static> {
    _marker: std::marker::PhantomData<A>,
    step: Step,
}

fn step_objects<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    steps: &[Step],
) -> Vec<ReadinessStep<A>> {
    steps
        .iter()
        .map(|step| ReadinessStep {
            _marker: Default::default(),
            step: step.clone(),
        })
        .collect()
}

#[Object]
impl<A: App + HasDb + HasStorage + Send + Sync + 'static> ReadinessStep<A> {
    /// Unique within its check, and kept across versions.
    async fn id(&self) -> ID {
        ID(self.step.id.clone())
    }

    async fn title(&self) -> &str {
        &self.step.title
    }

    /// Plain text with line breaks; empty when there is none.
    async fn body(&self) -> &str {
        &self.step.body
    }

    /// Photos and videos showing how, in order.
    async fn media(&self, ctx: &Context<'_>) -> Result<Vec<ReadinessMedia<A>>> {
        ReadinessMedia::load(ctx, &self.step.media).await
    }

    async fn question(&self) -> Option<ReadinessStepQuestion> {
        let input = self.step.input.as_ref()?;
        Some(ReadinessStepQuestion {
            kind: input.kind,
            prompt: input.prompt.clone(),
            required: input.required,
        })
    }

    /// Whether the step offers "Report a problem".
    async fn report_problem(&self) -> bool {
        self.step.report_problem
    }
}

/// A type of equipment with checks of its own, e.g. "HCV Gen 2".
pub struct ReadinessClass<A: App + HasDb + HasStorage + 'static> {
    _marker: std::marker::PhantomData<A>,
    rec: db::ReadinessClass,
}

impl<A: App + HasDb + HasStorage + Send + Sync + 'static> ReadinessClass<A> {
    fn new(rec: db::ReadinessClass) -> Self {
        Self {
            _marker: Default::default(),
            rec,
        }
    }
}

#[Object]
impl<A: App + HasDb + HasStorage + Send + Sync + 'static> ReadinessClass<A> {
    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    async fn instance_id(&self) -> ID {
        ID(self.rec.instance_id.clone())
    }

    async fn name(&self) -> &str {
        &self.rec.name
    }

    async fn description(&self) -> &str {
        &self.rec.description
    }

    async fn version(&self) -> i64 {
        self.rec.version as i64
    }

    /// Its checks, in the order they are offered.
    async fn checks(&self, ctx: &Context<'_>) -> Result<Vec<ReadinessCheck<A>>> {
        let app = ctx.data_unchecked::<Arc<A>>();
        let mut checks = app.db().list_readiness_checks(&self.rec.id).await?;
        checks.sort_by(|a, b| {
            (a.position, a.created_at, &a.id).cmp(&(b.position, b.created_at, &b.id))
        });
        Ok(checks.into_iter().map(ReadinessCheck::new).collect())
    }
}

/// A check, as last saved.
pub struct ReadinessCheck<A: App + HasDb + HasStorage + 'static> {
    _marker: std::marker::PhantomData<A>,
    rec: db::ReadinessCheck,
}

impl<A: App + HasDb + HasStorage + Send + Sync + 'static> ReadinessCheck<A> {
    fn new(rec: db::ReadinessCheck) -> Self {
        Self {
            _marker: Default::default(),
            rec,
        }
    }
}

#[Object]
impl<A: App + HasDb + HasStorage + Send + Sync + 'static> ReadinessCheck<A> {
    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    async fn class_id(&self) -> ID {
        ID(self.rec.class_id.clone())
    }

    async fn name(&self) -> &str {
        &self.rec.name
    }

    async fn description(&self) -> &str {
        &self.rec.description
    }

    /// Orders a class's checks, lowest first.
    async fn position(&self) -> i64 {
        self.rec.position
    }

    /// Goes up by one each save. Submit with the version that was shown.
    async fn version(&self) -> i64 {
        self.rec.version as i64
    }

    /// Unix seconds.
    async fn updated_at(&self) -> i64 {
        self.rec.updated_at as i64
    }

    async fn steps(&self) -> Vec<ReadinessStep<A>> {
        step_objects(&self.rec.steps)
    }

    async fn step_count(&self) -> i32 {
        self.rec.steps.len() as i32
    }
}

/// The answer to a step's question. Only the fields for its `kind` are set.
#[derive(SimpleObject)]
pub struct ReadinessAnswer {
    pub step_id: ID,
    pub kind: InputKind,
    pub fuel_level: Option<FuelLevel>,
    pub location_text: Option<String>,
    pub position: Option<Position>,
    pub passengers: Option<Vec<String>>,
    pub yes: Option<bool>,
}

impl From<&Answer> for ReadinessAnswer {
    fn from(answer: &Answer) -> Self {
        let mut out = Self {
            step_id: ID(answer.step_id.clone()),
            kind: answer.value.kind(),
            fuel_level: None,
            location_text: None,
            position: None,
            passengers: None,
            yes: None,
        };
        match answer.value.clone() {
            AnswerValue::Fuel { level } => out.fuel_level = Some(level),
            AnswerValue::Location { text, position } => {
                out.location_text = text;
                out.position = position;
            }
            AnswerValue::Passengers { names } => out.passengers = Some(names),
            AnswerValue::YesNo { yes } => out.yes = Some(yes),
        }
        out
    }
}

/// A problem found at a step.
pub struct ReadinessProblem<A: App + HasDb + HasStorage + 'static> {
    _marker: std::marker::PhantomData<A>,
    problem: Problem,
}

#[Object]
impl<A: App + HasDb + HasStorage + Send + Sync + 'static> ReadinessProblem<A> {
    async fn step_id(&self) -> ID {
        ID(self.problem.step_id.clone())
    }

    async fn description(&self) -> &str {
        &self.problem.description
    }

    async fn media(&self, ctx: &Context<'_>) -> Result<Vec<ReadinessMedia<A>>> {
        ReadinessMedia::load(ctx, &self.problem.media).await
    }
}

/// Someone having worked through a check. Never changes: names are as they were.
pub struct ReadinessSubmission<A: App + HasDb + HasStorage + 'static> {
    _marker: std::marker::PhantomData<A>,
    rec: db::ReadinessSubmission,
}

impl<A: App + HasDb + HasStorage + Send + Sync + 'static> ReadinessSubmission<A> {
    fn new(rec: db::ReadinessSubmission) -> Self {
        Self {
            _marker: Default::default(),
            rec,
        }
    }
}

#[Object]
impl<A: App + HasDb + HasStorage + Send + Sync + 'static> ReadinessSubmission<A> {
    async fn id(&self) -> ID {
        ID(self.rec.id.clone())
    }

    async fn instance_id(&self) -> ID {
        ID(self.rec.instance_id.clone())
    }

    async fn class_id(&self) -> ID {
        ID(self.rec.class_id.clone())
    }

    async fn class_name(&self) -> &str {
        &self.rec.class_name
    }

    async fn check_id(&self) -> ID {
        ID(self.rec.check_id.clone())
    }

    async fn check_name(&self) -> &str {
        &self.rec.check_name
    }

    async fn check_version(&self) -> i64 {
        self.rec.check_version as i64
    }

    /// The call sign, or whatever else names the equipment.
    async fn equipment_identifier(&self) -> &str {
        &self.rec.equipment_identifier
    }

    async fn person_name(&self) -> &str {
        &self.rec.person_name
    }

    async fn person_email(&self) -> &str {
        &self.rec.person_email
    }

    /// Unix seconds.
    async fn created_at(&self) -> i64 {
        self.rec.created_at as i64
    }

    /// Whether the equipment can stay in use; null when no problems were found.
    async fn stays_online(&self) -> Option<bool> {
        self.rec.stays_online
    }

    async fn problem_count(&self) -> i32 {
        self.rec.problems.len() as i32
    }

    async fn answers(&self) -> Vec<ReadinessAnswer> {
        self.rec.answers.iter().map(Into::into).collect()
    }

    async fn problems(&self) -> Vec<ReadinessProblem<A>> {
        self.rec
            .problems
            .iter()
            .map(|problem| ReadinessProblem {
                _marker: Default::default(),
                problem: problem.clone(),
            })
            .collect()
    }

    /// The steps as the person saw them.
    async fn steps(&self, ctx: &Context<'_>) -> Result<Vec<ReadinessStep<A>>> {
        let app = ctx.data_unchecked::<Arc<A>>();
        let version = app
            .db()
            .get_readiness_check_version(&self.rec.check_id, self.rec.check_version)
            .await?
            .ok_or_else(|| anyhow!("Submission {} has no check version", self.rec.id))?;
        Ok(step_objects(&version.steps))
    }
}

/// One page of submissions, newest first.
pub struct ReadinessSubmissionPage<A: App + HasDb + HasStorage + 'static> {
    submissions: Vec<db::ReadinessSubmission>,
    has_more: bool,
    _marker: std::marker::PhantomData<A>,
}

#[Object]
impl<A: App + HasDb + HasStorage + Send + Sync + 'static> ReadinessSubmissionPage<A> {
    async fn submissions(&self) -> Vec<ReadinessSubmission<A>> {
        self.submissions
            .iter()
            .cloned()
            .map(ReadinessSubmission::new)
            .collect()
    }

    /// Pass as `after` for the next page; null when this is the last.
    async fn next_cursor(&self) -> Option<String> {
        let last = self.submissions.last().filter(|_| self.has_more)?;
        Some(format!("{}:{}", last.created_at, last.id))
    }
}

fn parse_cursor(cursor: &str) -> Result<(u64, &str)> {
    cursor
        .split_once(':')
        .and_then(|(at, id)| Some((at.parse().ok()?, id)))
        .filter(|(_, id)| !id.is_empty())
        .ok_or_else(|| bad_request("Invalid cursor"))
}

// ── Inputs ───────────────────────────────────────────────────────────────────

#[derive(InputObject)]
pub struct ReadinessStepQuestionInput {
    pub kind: InputKind,
    pub prompt: Option<String>,
    #[graphql(default = true)]
    pub required: bool,
}

#[derive(InputObject)]
pub struct ReadinessStepInput {
    /// The step's ID when it is already in the check; omit for a new one.
    pub id: Option<ID>,
    pub title: String,
    pub body: Option<String>,
    /// IDs of uploaded photos and videos, in order.
    #[graphql(default)]
    pub media_ids: Vec<ID>,
    pub question: Option<ReadinessStepQuestionInput>,
    #[graphql(default = true)]
    pub report_problem: bool,
}

impl From<ReadinessStepInput> for Step {
    fn from(s: ReadinessStepInput) -> Self {
        Step {
            id: s.id.map(|id| id.0).unwrap_or_default(),
            title: s.title,
            body: s.body.unwrap_or_default(),
            media: s.media_ids.into_iter().map(|id| id.0).collect(),
            input: s.question.map(|q| StepInput {
                kind: q.kind,
                prompt: q.prompt,
                required: q.required,
            }),
            report_problem: s.report_problem,
        }
    }
}

#[derive(InputObject)]
pub struct ReadinessPositionInput {
    pub latitude: f64,
    pub longitude: f64,
    /// Metres.
    pub accuracy: Option<f64>,
}

/// The answer to a step's question: set the one field for its kind (for a location,
/// `locationText`, `position` or both).
#[derive(InputObject)]
pub struct ReadinessAnswerInput {
    pub step_id: ID,
    pub fuel_level: Option<FuelLevel>,
    pub location_text: Option<String>,
    pub position: Option<ReadinessPositionInput>,
    pub passengers: Option<Vec<String>>,
    pub yes: Option<bool>,
}

impl ReadinessAnswerInput {
    fn into_answer(self) -> Result<Answer> {
        let location = self.location_text.is_some() || self.position.is_some();
        let mut values: Vec<AnswerValue> = [
            self.fuel_level.map(|level| AnswerValue::Fuel { level }),
            self.passengers
                .map(|names| AnswerValue::Passengers { names }),
            self.yes.map(|yes| AnswerValue::YesNo { yes }),
            location.then(|| AnswerValue::Location {
                text: self.location_text,
                position: self.position.map(|p| Position {
                    latitude: p.latitude,
                    longitude: p.longitude,
                    accuracy: p.accuracy,
                }),
            }),
        ]
        .into_iter()
        .flatten()
        .collect();
        match (values.pop(), values.is_empty()) {
            (Some(value), true) => Ok(Answer {
                step_id: self.step_id.0,
                value,
            }),
            _ => Err(bad_request("Each answer must have exactly one value")),
        }
    }
}

#[derive(InputObject)]
pub struct ReadinessProblemInput {
    pub step_id: ID,
    pub description: String,
    /// Photos and videos the caller uploaded with `createReadinessUpload`.
    #[graphql(default)]
    pub media_ids: Vec<ID>,
}

#[derive(InputObject)]
pub struct SubmitReadinessCheckInput {
    /// Made up once per run of a check, so that sending it again after a lost reply
    /// returns the first submission.
    pub key: String,
    pub check_id: ID,
    /// The version that was shown.
    pub check_version: i64,
    pub equipment_identifier: String,
    #[graphql(default)]
    pub answers: Vec<ReadinessAnswerInput>,
    #[graphql(default)]
    pub problems: Vec<ReadinessProblemInput>,
    /// Required when there are problems.
    pub stays_online: Option<bool>,
}

#[derive(InputObject)]
pub struct CreateReadinessUploadInput {
    pub instance_id: ID,
    /// For use in checks rather than on a problem. Super users only.
    #[graphql(default)]
    pub library: bool,
    /// `image/jpeg`, `image/webp`, `video/mp4` or `video/quicktime`.
    pub content_type: String,
    /// Exactly the size of the file to be posted, in bytes (at most 30 MiB for a photo
    /// and 100 MiB for a video).
    pub byte_size: i64,
    pub filename: Option<String>,
    pub width: Option<i64>,
    pub height: Option<i64>,
}

// ── Reads ────────────────────────────────────────────────────────────────────

pub(super) async fn classes<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    ctx: &Context<'_>,
    instance_id: &str,
) -> Result<Vec<ReadinessClass<A>>> {
    require_reader(ctx, instance_id)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let mut classes = app.db().list_readiness_classes(instance_id).await?;
    classes.sort_by(|a, b| (a.name.to_lowercase(), &a.id).cmp(&(b.name.to_lowercase(), &b.id)));
    Ok(classes.into_iter().map(ReadinessClass::new).collect())
}

pub(super) async fn class<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    ctx: &Context<'_>,
    id: &str,
) -> Result<Option<ReadinessClass<A>>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let Some(rec) = first(app.db().get_readiness_classes(&[id]).await?) else {
        return Ok(None);
    };
    require_reader(ctx, &rec.instance_id)?;
    Ok(rec.deleted.is_none().then(|| ReadinessClass::new(rec)))
}

pub(super) async fn check<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    ctx: &Context<'_>,
    id: &str,
) -> Result<Option<ReadinessCheck<A>>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let Some(rec) = first(app.db().get_readiness_checks(&[id]).await?) else {
        return Ok(None);
    };
    require_reader(ctx, &rec.instance_id)?;
    Ok(rec.deleted.is_none().then(|| ReadinessCheck::new(rec)))
}

pub(super) struct SubmissionsArgs {
    pub class_id: Option<ID>,
    pub equipment_identifier: Option<String>,
    pub with_problems: Option<bool>,
    pub first: Option<i32>,
    pub after: Option<String>,
}

pub(super) async fn submissions<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    ctx: &Context<'_>,
    instance_id: &str,
    args: SubmissionsArgs,
) -> Result<ReadinessSubmissionPage<A>> {
    require_editor(ctx, instance_id)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let limit = args.first.unwrap_or(readiness::DEFAULT_PAGE_SIZE);
    if !(1..=readiness::MAX_PAGE_SIZE).contains(&limit) {
        return Err(bad_request(format!(
            "first must be from 1 to {}",
            readiness::MAX_PAGE_SIZE
        )));
    }
    let after = args.after.as_deref().map(parse_cursor).transpose()?;
    let filter = db::ReadinessSubmissionFilter {
        class_id: args.class_id.as_ref().map(|id| id.as_str()),
        equipment_identifier: args
            .equipment_identifier
            .as_deref()
            .filter(|i| !i.trim().is_empty()),
        with_problems: args.with_problems.unwrap_or(false),
    };
    let (submissions, has_more) = app
        .db()
        .list_readiness_submissions(instance_id, filter, after, limit as usize)
        .await?;
    Ok(ReadinessSubmissionPage {
        submissions,
        has_more,
        _marker: Default::default(),
    })
}

pub(super) async fn submission<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    ctx: &Context<'_>,
    id: &str,
) -> Result<Option<ReadinessSubmission<A>>> {
    let app = ctx.data_unchecked::<Arc<A>>();
    let Some(rec) = first(app.db().get_readiness_submissions(&[id]).await?) else {
        return Ok(None);
    };
    require_editor(ctx, &rec.instance_id)?;
    Ok(Some(ReadinessSubmission::new(rec)))
}

pub(super) async fn library_media<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    ctx: &Context<'_>,
    instance_id: &str,
    limit: Option<i32>,
) -> Result<Vec<ReadinessMedia<A>>> {
    require_editor(ctx, instance_id)?;
    let limit = limit.unwrap_or(readiness::DEFAULT_PAGE_SIZE);
    if !(1..=100).contains(&limit) {
        return Err(bad_request("first must be from 1 to 100"));
    }
    let app = ctx.data_unchecked::<Arc<A>>();
    let ids: Vec<String> = app
        .db()
        .list_readiness_media(instance_id, limit as usize)
        .await?
        .into_iter()
        .map(|m| m.id)
        .collect();
    ReadinessMedia::load(ctx, &ids).await
}

// ── Library writes ───────────────────────────────────────────────────────────

async fn load_class<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
) -> Result<(db::ReadinessClass, String)> {
    let rec = first(app.db().get_readiness_classes(&[id]).await?)
        .filter(|c| c.deleted.is_none())
        .ok_or_else(|| ApiError::not_found("Readiness class", id))?;
    let by = require_editor(ctx, &rec.instance_id)?.to_string();
    Ok((rec, by))
}

async fn load_check<A: HasDb>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
) -> Result<(db::ReadinessCheck, String)> {
    let rec = first(app.db().get_readiness_checks(&[id]).await?)
        .filter(|c| c.deleted.is_none())
        .ok_or_else(|| ApiError::not_found("Readiness check", id))?;
    let by = require_editor(ctx, &rec.instance_id)?.to_string();
    Ok((rec, by))
}

pub(super) async fn create_class<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    instance_id: &str,
    name: &str,
    description: &str,
) -> Result<ReadinessClass<A>> {
    let by = require_editor(ctx, instance_id)?;
    let name = readiness::validate_name(name).map_err(bad_request)?;
    let description = readiness::validate_description(description).map_err(bad_request)?;
    Ok(ReadinessClass::new(
        app.db()
            .create_readiness_class(instance_id, &name, &description, Some(by))
            .await?,
    ))
}

pub(super) async fn update_class<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
    expected_version: i64,
    name: Option<String>,
    description: Option<String>,
) -> Result<ReadinessClass<A>> {
    let (rec, by) = load_class(ctx, app, id).await?;
    let name = readiness::validate_name(&name.unwrap_or(rec.name)).map_err(bad_request)?;
    let description = readiness::validate_description(&description.unwrap_or(rec.description))
        .map_err(bad_request)?;
    app.db()
        .update_readiness_class(
            id,
            &name,
            &description,
            Some(&by),
            u64::try_from(expected_version).unwrap_or(0),
        )
        .await
        .map(ReadinessClass::new)
        .map_err(write_error)
}

pub(super) async fn delete_class<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
) -> Result<ID> {
    let (rec, by) = load_class(ctx, app, id).await?;
    if !app.db().list_readiness_checks(&rec.id).await?.is_empty() {
        return Err(bad_request("Delete its checks first"));
    }
    app.db().delete_readiness_class(id, Some(&by)).await?;
    Ok(ID(rec.id))
}

/// Refuse a step's photo or video that isn't a ready one of the instance's, and keep those
/// that are for good: every version of a check stays readable.
async fn keep_media<A: HasDb>(
    app: &A,
    instance_id: &str,
    check_id: &str,
    steps: &[Step],
) -> Result<()> {
    let mut ids: Vec<&str> = steps
        .iter()
        .flat_map(|s| &s.media)
        .map(String::as_str)
        .collect();
    ids.sort_unstable();
    ids.dedup();
    if ids.is_empty() {
        return Ok(());
    }
    let scope = instance_scope(instance_id);
    let owner = db::asset_owner("readiness_check", check_id);
    let found = app.db().get_assets(&ids).await?;
    for (id, asset) in ids.iter().zip(found) {
        let missing = || bad_request(format!("There is no uploaded photo or video {id}"));
        let asset = asset
            .filter(|a| a.location_id == scope && a.kind != db::AssetKind::File)
            .ok_or_else(missing)?;
        match app.db().put_asset_ref(id, &owner, &scope, asset.kind).await {
            Ok(()) => {}
            Err(db::Error::NotFound(_)) => return Err(missing()),
            Err(e) => return Err(e.into()),
        }
    }
    Ok(())
}

pub(super) struct CheckArgs {
    pub name: Option<String>,
    pub description: Option<String>,
    pub position: Option<i64>,
    pub steps: Option<Vec<ReadinessStepInput>>,
}

fn checked_steps(steps: Vec<ReadinessStepInput>) -> Result<Vec<Step>> {
    readiness::validate_steps(steps.into_iter().map(Into::into).collect(), db::new_id)
        .map_err(bad_request)
}

pub(super) async fn create_check<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    class_id: &str,
    args: CheckArgs,
) -> Result<ReadinessCheck<A>> {
    let (class, by) = load_class(ctx, app, class_id).await?;
    let name = readiness::validate_name(&args.name.unwrap_or_default()).map_err(bad_request)?;
    let description = readiness::validate_description(&args.description.unwrap_or_default())
        .map_err(bad_request)?;
    let steps = checked_steps(args.steps.unwrap_or_default())?;
    let position = match args.position {
        Some(position) => position,
        // After the others.
        None => app
            .db()
            .list_readiness_checks(class_id)
            .await?
            .iter()
            .map(|c| c.position + 1)
            .max()
            .unwrap_or(0),
    };
    let id = db::new_id();
    keep_media(app, &class.instance_id, &id, &steps).await?;
    let fields = db::ReadinessCheckFields {
        name: &name,
        description: &description,
        position,
        steps: &steps,
    };
    Ok(ReadinessCheck::new(
        app.db()
            .create_readiness_check(&id, &class, fields, Some(&by))
            .await?,
    ))
}

pub(super) async fn update_check<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
    expected_version: i64,
    args: CheckArgs,
) -> Result<ReadinessCheck<A>> {
    let (rec, by) = load_check(ctx, app, id).await?;
    let name = readiness::validate_name(&args.name.unwrap_or(rec.name)).map_err(bad_request)?;
    let description = readiness::validate_description(&args.description.unwrap_or(rec.description))
        .map_err(bad_request)?;
    let steps = match args.steps {
        Some(steps) => checked_steps(steps)?,
        None => rec.steps,
    };
    keep_media(app, &rec.instance_id, id, &steps).await?;
    let fields = db::ReadinessCheckFields {
        name: &name,
        description: &description,
        position: args.position.unwrap_or(rec.position),
        steps: &steps,
    };
    app.db()
        .update_readiness_check(
            id,
            fields,
            Some(&by),
            u64::try_from(expected_version).unwrap_or(0),
        )
        .await
        .map(ReadinessCheck::new)
        .map_err(write_error)
}

pub(super) async fn delete_check<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    id: &str,
) -> Result<ID> {
    let (rec, by) = load_check(ctx, app, id).await?;
    app.db().delete_readiness_check(id, Some(&by)).await?;
    Ok(ID(rec.id))
}

// ── Uploading and submitting ─────────────────────────────────────────────────

pub(super) async fn create_upload<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    input: CreateReadinessUploadInput,
) -> Result<AssetUpload<A>> {
    let person_id = if input.library {
        require_editor(ctx, &input.instance_id)?
    } else {
        require_reader(ctx, &input.instance_id)?
    };
    let (content_type, byte_size) =
        crate::assets::validate_readiness_media(&input.content_type, input.byte_size)
            .map_err(bad_request)?;
    let filename = input
        .filename
        .as_deref()
        .and_then(crate::assets::sanitize_filename);
    let upload = assets::start_upload(
        app,
        db::NewAsset {
            location_id: &instance_scope(&input.instance_id),
            kind: crate::assets::kind_of(content_type),
            content_type,
            byte_size,
            original_filename: filename.as_deref(),
            width: input.width.and_then(crate::assets::clean_dimension),
            height: input.height.and_then(crate::assets::clean_dimension),
            taken_at: None,
            camera_make: None,
            camera_model: None,
            created_by: person_id,
        },
    )
    .await?;
    if input.library {
        // Listed from now, and shown once it is complete.
        app.db()
            .put_readiness_media(&input.instance_id, upload.asset.id_str())
            .await?;
    }
    Ok(upload)
}

pub(super) async fn submit<A: App + HasDb + HasStorage + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    input: SubmitReadinessCheckInput,
) -> Result<ReadinessSubmission<A>> {
    let Some(AuthInfo::Member { user_id, .. }) = ctx.data_opt::<AuthInfo>() else {
        return Err(ApiError::forbidden("Only available in Tally").into());
    };
    if input.key.trim().is_empty() || input.key.len() > readiness::MAX_KEY_CHARS {
        return Err(bad_request("Invalid key"));
    }
    // A check deleted while someone was working through it can still be submitted.
    let check = first(
        app.db()
            .get_readiness_checks(&[input.check_id.as_str()])
            .await?,
    )
    .ok_or_else(|| ApiError::not_found("Readiness check", input.check_id.as_str()))?;
    let person_id = require_reader(ctx, &check.instance_id)?;

    let id = readiness::submission_id(person_id, &input.key);
    if let Some(sent) = first(app.db().get_readiness_submissions(&[&id]).await?) {
        return Ok(ReadinessSubmission::new(sent));
    }

    let version = app
        .db()
        .get_readiness_check_version(&check.id, u64::try_from(input.check_version).unwrap_or(0))
        .await?
        .ok_or_else(|| bad_request("There is no such version of this check"))?;
    let equipment_identifier =
        readiness::validate_identifier(&input.equipment_identifier).map_err(bad_request)?;
    let answers = input
        .answers
        .into_iter()
        .map(ReadinessAnswerInput::into_answer)
        .collect::<Result<Vec<_>>>()?;
    let problems = input
        .problems
        .into_iter()
        .map(|p| Problem {
            step_id: p.step_id.0,
            description: p.description,
            media: p.media_ids.into_iter().map(|id| id.0).collect(),
        })
        .collect();
    let (answers, problems, stays_online) =
        readiness::validate_findings(&version.steps, answers, problems, input.stays_online)
            .map_err(bad_request)?;

    let media: Vec<&str> = problems
        .iter()
        .flat_map(|p| &p.media)
        .map(String::as_str)
        .collect();
    let scope = instance_scope(&check.instance_id);
    if !media.is_empty() {
        let assets = app.db().get_assets(&media).await?;
        let usable = assets.iter().all(|a| {
            a.as_ref().is_some_and(|a| {
                a.location_id == scope
                    && a.created_by == person_id
                    && a.status == db::AssetStatus::Ready
                    && a.kind != db::AssetKind::File
            })
        });
        if !usable {
            return Err(bad_request(
                "A photo or video isn't available: remove it and add it again",
            ));
        }
    }

    let class = first(app.db().get_readiness_classes(&[&check.class_id]).await?)
        .ok_or_else(|| anyhow!("Check {} has no class", check.id))?;
    let person = first(app.db().get_persons(&[person_id]).await?)
        .ok_or_else(|| ApiError::not_found("Person", person_id))?;
    let user = first(app.db().get_users(&[user_id]).await?)
        .ok_or_else(|| ApiError::not_found("User", user_id))?;

    let submission = db::ReadinessSubmission {
        id,
        instance_id: check.instance_id,
        class_id: class.id,
        class_name: class.name,
        check_id: check.id,
        check_name: version.name,
        check_version: version.version,
        equipment_identifier,
        person_id: person.id,
        person_name: person.name,
        person_email: user.email,
        answers,
        problems,
        stays_online,
        created_at: crate::clock::now_sec(),
    };
    match app.db().create_readiness_submission(&submission).await {
        Ok(()) => Ok(ReadinessSubmission::new(submission)),
        // Sent twice at once: the other one was saved.
        Err(db::Error::Conflict(_)) => first(
            app.db()
                .get_readiness_submissions(&[&submission.id])
                .await?,
        )
        .map(ReadinessSubmission::new)
        .ok_or_else(|| anyhow!("Submission {} vanished", submission.id)),
        Err(db::Error::NotFound(m)) => Err(bad_request(m)),
        Err(e) => Err(e.into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::auth::Membership;
    use crate::db::{InstanceStore, LocationRole};
    use async_graphql::{Request, Response, Variables};
    use serde_json::{Value, json};

    #[test]
    fn an_answer_has_exactly_one_value() {
        let blank = || ReadinessAnswerInput {
            step_id: ID("a".into()),
            fuel_level: None,
            location_text: None,
            position: None,
            passengers: None,
            yes: None,
        };
        assert!(blank().into_answer().is_err());
        let mut one = blank();
        one.yes = Some(false);
        assert!(one.into_answer().is_ok());
        let mut two = blank();
        two.yes = Some(true);
        two.fuel_level = Some(FuelLevel::Full);
        assert!(two.into_answer().is_err());
    }

    #[test]
    fn cursors_are_a_time_and_an_id() {
        assert_eq!(parse_cursor("12:abc").unwrap(), (12, "abc"));
        for bad in ["", "abc", "x:abc", "12:"] {
            assert!(parse_cursor(bad).is_err(), "{bad}");
        }
    }

    /// Against DynamoDB Local (see `dynamodb::audit::local_handler`): a check is written,
    /// submitted, changed, and its submission still shows what was submitted.
    /// On a thread of its own, as debug builds need more stack than a test's for this (see
    /// `server::runtime`).
    #[test]
    fn checks_are_versioned_and_submitted_in_dynamodb_local() {
        std::thread::Builder::new()
            .stack_size(8 * 1024 * 1024)
            .spawn(|| {
                tokio::runtime::Builder::new_current_thread()
                    .enable_all()
                    .build()
                    .unwrap()
                    .block_on(check_versions_and_submissions())
            })
            .unwrap()
            .join()
            .unwrap();
    }

    async fn check_versions_and_submissions() {
        if std::env::var("TALLY_LOCAL_DDB").as_deref() != Ok("1") {
            return;
        }
        crate::local_dev::require_local_dynamodb_endpoint().unwrap();
        let app = Arc::new(crate::app::new(
            crate::dynamodb::Handler::new("tally_local", false).await,
            crate::server_secret::ServerSecret::new("test-secret"),
            0,
            crate::mockmail::Handler::new(),
            crate::mockstorage::Handler::in_memory(),
            None,
        ));
        let instance = app
            .db()
            .create_instance(None, "Readiness test")
            .await
            .unwrap()
            .id;
        let email = format!("{}@example.com", db::new_id());
        let user = app.db().create_user(&email, false).await.unwrap();
        let person = app
            .db()
            .create_person(&user.id, &instance, "Sam Lee")
            .await
            .unwrap();

        let webauthn = Arc::new(crate::app::build_webauthn().unwrap());
        let schema = super::super::build_schema(app.clone(), webauthn);
        let run = async |is_super: bool, in_instance: &str, query: &str, vars: Value| -> Response {
            let caller = AuthInfo::Member {
                user_id: user.id.clone(),
                is_super,
                memberships: vec![Membership {
                    location_id: "l1".into(),
                    instance_id: in_instance.into(),
                    person_id: person.id.clone(),
                    role: LocationRole::Member,
                }],
                grant_id: "g1".into(),
                client_id: "tally-app".into(),
            };
            let request = Request::new(query)
                .variables(Variables::from_json(vars))
                .data(caller)
                .data(app.clone())
                .data(super::super::get_dataloader(app.clone()));
            schema.execute(request).await
        };
        let ok = async |is_super: bool, query: &str, vars: Value| -> Value {
            let response = run(is_super, &instance, query, vars).await;
            assert!(response.errors.is_empty(), "{query}: {:?}", response.errors);
            response.data.into_json().unwrap()
        };

        const CREATE_CLASS: &str = "mutation($i: ID!) { createReadinessClass(instanceId: $i, name: \"HCV Gen 2\") { id } }";
        let refused = run(false, &instance, CREATE_CLASS, json!({ "i": instance })).await;
        assert!(!refused.errors.is_empty(), "only a super user may write");
        let class = ok(true, CREATE_CLASS, json!({ "i": instance })).await;
        let class = class["createReadinessClass"]["id"].clone();

        const CREATE_CHECK: &str = "mutation($c: ID!, $s: [ReadinessStepInput!]!) {
            createReadinessCheck(classId: $c, name: \"Check\", steps: $s) {
                id version steps { id title }
            } }";
        let steps = json!([
            { "title": "Fuel", "question": { "kind": "FUEL" } },
            { "title": "Tyres", "body": "Look" },
        ]);
        let check =
            ok(true, CREATE_CHECK, json!({ "c": class, "s": steps })).await["createReadinessCheck"]
                .clone();
        assert_eq!(check["version"], 1);
        let (fuel, tyres) = (&check["steps"][0]["id"], &check["steps"][1]["id"]);

        const UPDATE: &str = "mutation($id: ID!, $v: Int!, $s: [ReadinessStepInput!]) {
            updateReadinessCheck(id: $id, expectedVersion: $v, steps: $s) { version } }";
        let only_tyres = json!([{ "id": tyres, "title": "Wheels" }]);
        let edit = json!({ "id": check["id"], "v": 1, "s": only_tyres });
        assert_eq!(
            ok(true, UPDATE, edit.clone()).await["updateReadinessCheck"]["version"],
            2
        );
        let stale = run(true, &instance, UPDATE, edit).await;
        assert!(format!("{:?}", stale.errors).contains("CONFLICT"));

        // Submitted with the version that was open, not the newer one.
        const SUBMIT: &str = "mutation($in: SubmitReadinessCheckInput!) {
            submitReadinessCheck(input: $in) { id } }";
        let mut input = json!({
            "key": "run-1", "checkId": check["id"], "checkVersion": 1,
            "equipmentIdentifier": " SES59S ",
            "answers": [{ "stepId": fuel, "fuelLevel": "HALF" }],
            "problems": [{ "stepId": tyres, "description": "Flat" }],
        });
        let unsaid = run(false, &instance, SUBMIT, json!({ "in": input })).await;
        assert!(unsaid.errors[0].message.contains("stay online"));
        input["staysOnline"] = json!(false);
        let sent = ok(false, SUBMIT, json!({ "in": input })).await;
        let again = ok(false, SUBMIT, json!({ "in": input })).await;
        assert_eq!(sent, again);
        let id = sent["submitReadinessCheck"]["id"].clone();
        input["key"] = json!("run-2");
        input["problems"] = json!([]);
        ok(false, SUBMIT, json!({ "in": input })).await;
        input["key"] = json!("run-3");
        input["problems"] = json!([{ "stepId": tyres, "description": "x", "mediaIds": ["nope"] }]);
        let no_photo = run(false, &instance, SUBMIT, json!({ "in": input })).await;
        assert!(!no_photo.errors.is_empty());
        let outsider = run(false, "elsewhere", SUBMIT, json!({ "in": input })).await;
        assert!(format!("{:?}", outsider.errors).contains("FORBIDDEN"));

        const READ: &str = "query($id: ID!) { readinessSubmission(id: $id) {
            equipmentIdentifier personName personEmail staysOnline checkVersion
            answers { fuelLevel } problems { description } steps { title }
        } }";
        let read = ok(true, READ, json!({ "id": id })).await;
        assert_eq!(
            read["readinessSubmission"],
            json!({
                "equipmentIdentifier": "SES59S", "personName": "Sam Lee", "personEmail": email,
                "staysOnline": false, "checkVersion": 1,
                "answers": [{ "fuelLevel": "HALF" }], "problems": [{ "description": "Flat" }],
                "steps": [{ "title": "Fuel" }, { "title": "Tyres" }],
            })
        );
        let hidden = run(false, &instance, READ, json!({ "id": id })).await;
        assert!(!hidden.errors.is_empty(), "submissions are for super users");

        const LIST: &str = "query($i: ID!, $p: Boolean, $e: String, $n: Int, $after: String) {
            readinessSubmissions(instanceId: $i, withProblems: $p, equipmentIdentifier: $e,
                first: $n, after: $after) { submissions { id } nextCursor } }";
        let count = async |vars: Value| {
            ok(true, LIST, vars).await["readinessSubmissions"]["submissions"]
                .as_array()
                .unwrap()
                .len()
        };
        assert_eq!(count(json!({ "i": instance })).await, 2);
        assert_eq!(count(json!({ "i": instance, "p": true })).await, 1);
        assert_eq!(count(json!({ "i": instance, "e": "ses59s" })).await, 2);
        assert_eq!(count(json!({ "i": instance, "e": "other" })).await, 0);
        let page = ok(true, LIST, json!({ "i": instance, "n": 1 })).await;
        let cursor = &page["readinessSubmissions"]["nextCursor"];
        assert!(cursor.is_string());
        let rest = ok(
            true,
            LIST,
            json!({ "i": instance, "n": 1, "after": cursor }),
        )
        .await;
        assert_eq!(rest["readinessSubmissions"]["nextCursor"], Value::Null);
        assert_ne!(
            rest["readinessSubmissions"]["submissions"],
            page["readinessSubmissions"]["submissions"]
        );

        const DELETE_CLASS: &str = "mutation($id: ID!) { deleteReadinessClass(id: $id) }";
        let full = run(true, &instance, DELETE_CLASS, json!({ "id": class })).await;
        assert!(!full.errors.is_empty(), "it still has a check");
        ok(
            true,
            "mutation($id: ID!) { deleteReadinessCheck(id: $id) }",
            json!({ "id": check["id"] }),
        )
        .await;
        ok(true, DELETE_CLASS, json!({ "id": class })).await;
        assert_eq!(ok(true, READ, json!({ "id": id })).await, read);
    }
}
