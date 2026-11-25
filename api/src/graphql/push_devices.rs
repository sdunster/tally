//! `registerPushDevice` and `unregisterPushDevice`: the app telling Tally where to push
//! the signed-in user's notifications. What happens to a registered device is in
//! [`crate::push`]; the table is SCHEMA.md's `push_device`.
//!
//! A device is registered to the caller's user and their current sign-in (OAuth grant),
//! so signing out, or being signed out from another device, stops its pushes.

use anyhow::Result;
use async_graphql::{Context, Enum, InputObject};

use super::error::ApiError;
use crate::app::{App, HasDb};
use crate::auth::AuthInfo;
use crate::db::{self, AuthStore, PushDeviceStore};
use crate::push::{self, Registration};

/// The push service a device's token is for.
#[derive(Enum, Copy, Clone, Debug, Eq, PartialEq)]
pub enum PushPlatform {
    /// Apple Push Notification service (iPhone, iPad).
    Apns,
    /// Firebase Cloud Messaging (Android). Accepted and kept, though not yet sent to.
    Fcm,
}

impl From<PushPlatform> for db::PushPlatform {
    fn from(p: PushPlatform) -> Self {
        match p {
            PushPlatform::Apns => db::PushPlatform::Apns,
            PushPlatform::Fcm => db::PushPlatform::Fcm,
        }
    }
}

/// Which APNs an iOS build's tokens are for: `SANDBOX` for a build signed for
/// development, `PRODUCTION` for App Store, TestFlight and ad hoc builds.
#[derive(Enum, Copy, Clone, Debug, Eq, PartialEq)]
pub enum ApnsEnvironment {
    Production,
    Sandbox,
}

impl From<ApnsEnvironment> for db::ApnsEnvironment {
    fn from(e: ApnsEnvironment) -> Self {
        match e {
            ApnsEnvironment::Production => db::ApnsEnvironment::Production,
            ApnsEnvironment::Sandbox => db::ApnsEnvironment::Sandbox,
        }
    }
}

#[derive(InputObject, Clone, Debug)]
pub struct RegisterPushDeviceInput {
    pub platform: PushPlatform,
    /// The device token from the OS: hex for APNs.
    pub token: String,
    /// Required for `APNS`; ignored for `FCM`.
    pub apns_environment: Option<ApnsEnvironment>,
    /// The app's version, for support.
    pub app_version: Option<String>,
}

/// The caller's user ID and grant ID.
fn caller<'a>(ctx: &'a Context<'_>) -> Result<(&'a str, &'a str)> {
    match ctx.data_opt::<AuthInfo>() {
        Some(AuthInfo::Member {
            user_id, grant_id, ..
        }) => Ok((user_id, grant_id)),
        None => Err(ApiError::forbidden("Only available in Tally").into()),
    }
}

/// Body of `registerPushDevice`.
pub(super) async fn register<A: App + HasDb>(
    ctx: &Context<'_>,
    app: &A,
    input: RegisterPushDeviceInput,
) -> Result<bool> {
    let (user_id, grant_id) = caller(ctx)?;
    let registration = Registration {
        platform: input.platform.into(),
        token: input.token.trim().to_string(),
        apns_environment: input.apns_environment.map(Into::into),
        app_version: input.app_version.map(|v| v.trim().to_string()),
    }
    .validated()
    .map_err(|e| ApiError::bad_request(e.to_string()))?;
    let now = crate::clock::now_sec();
    // The grant is read for its expiry, which the device takes as its own. One that has
    // gone was revoked a moment ago, so the request is as good as signed out.
    let grant = app
        .db()
        .get_oauth_grant(grant_id)
        .await?
        .filter(|g| g.user_id == user_id && g.expires_at > now)
        .ok_or_else(|| ApiError::forbidden("Signed out"))?;
    let device = push::register(app.db(), &grant, registration, now).await?;
    tracing::info!(
        user_id = %user_id,
        device_id = %device.id,
        platform = device.platform.as_str(),
        "push: device registered"
    );
    Ok(true)
}

/// Body of `unregisterPushDevice`. True if the caller had the device registered.
pub(super) async fn unregister<A: App + HasDb>(
    ctx: &Context<'_>,
    app: &A,
    platform: PushPlatform,
    token: &str,
) -> Result<bool> {
    let (user_id, _) = caller(ctx)?;
    let platform: db::PushPlatform = platform.into();
    let token = match platform {
        db::PushPlatform::Apns => token.trim().to_ascii_lowercase(),
        db::PushPlatform::Fcm => token.trim().to_string(),
    };
    let id = db::push_device_id(platform, &token);
    match app.db().get_push_device(&id).await? {
        Some(device) if device.user_id == user_id => {
            app.db().delete_push_device(&id).await?;
            Ok(true)
        }
        _ => Ok(false),
    }
}
