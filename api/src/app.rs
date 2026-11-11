use crate::db;
use crate::mail;
use crate::server_secret::ServerSecret;
use crate::seslogin_assertion::SesLoginAssertions;
use crate::storage;
use std::sync::Arc;
use webauthn_rs::prelude::{Webauthn, WebauthnBuilder};

pub trait App {
    fn server_secret(&self) -> &ServerSecret;
    fn response_lag(&self) -> u64;
}

/// Build the WebAuthn relying-party instance from environment configuration.
///
/// `WEBAUTHN_RP_ID` is the relying-party ID (defaults to `localhost`).
/// `WEBAUTHN_RP_ORIGIN` is a comma-separated list of allowed origins; the first
/// is the primary (defaults to `http://localhost:5173`). Multiple origins let a
/// single deployment serve both e.g. two domains during a move.
pub fn build_webauthn() -> anyhow::Result<Webauthn> {
    let rp_id = std::env::var("WEBAUTHN_RP_ID").unwrap_or_else(|_| "localhost".to_string());
    let origins_raw =
        std::env::var("WEBAUTHN_RP_ORIGIN").unwrap_or_else(|_| "http://localhost:5173".to_string());
    let mut origins = origins_raw
        .split(',')
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(url::Url::parse)
        .collect::<Result<Vec<_>, _>>()?;
    if origins.is_empty() {
        return Err(anyhow::anyhow!(
            "WEBAUTHN_RP_ORIGIN must contain at least one origin"
        ));
    }
    let primary = origins.remove(0);
    let mut builder = WebauthnBuilder::new(&rp_id, &primary)?.rp_name("Tally");
    for extra in &origins {
        builder = builder.append_allowed_origin(extra);
    }
    Ok(builder.build()?)
}

pub trait HasDb {
    fn db(&self) -> &impl db::Handler;
}

pub trait HasMail {
    fn mail(&self) -> &impl mail::Handler;
}

pub trait HasStorage {
    fn storage(&self) -> &impl storage::Handler;
}

pub trait HasSesLoginAssertions {
    /// The signer for SESLogin sign-in assertions, or `None` where it isn't configured.
    fn seslogin_assertions(&self) -> Option<&SesLoginAssertions>;
}

/// struct for holding our global singletons
///
/// Every backend is a type parameter, so each binary compiles exactly the
/// implementations it uses: `bin/poem.rs` gets DynamoDB + SQS + SES + Ably + S3, and
/// `bin/poem-local.rs` gets DynamoDB + the mocks (queue, mail, and realtime all
/// record/log instead of dispatching, and storage keeps files in a local directory). There is deliberately no runtime switch
/// — a server that could be talked into mocking its own email by an
/// environment variable is a worse thing to deploy than two binaries.
pub struct MyApp<DBH: db::Handler, M: mail::Handler, S: storage::Handler> {
    pub db: DBH,
    pub server_secret: ServerSecret,
    pub response_lag: u64,
    pub mail: M,
    pub storage: S,
    /// Not a type parameter: it is a signing key, not a backend, and tests give it a
    /// local one. `None` turns SESLogin sign-in off.
    pub seslogin_assertions: Option<Arc<SesLoginAssertions>>,
}

pub fn new<DBH: db::Handler, M: mail::Handler, S: storage::Handler>(
    db: DBH,
    server_secret: ServerSecret,
    response_lag: u64,
    mail: M,
    storage: S,
    seslogin_assertions: Option<Arc<SesLoginAssertions>>,
) -> MyApp<DBH, M, S> {
    MyApp {
        db,
        server_secret,
        response_lag,
        mail,
        storage,
        seslogin_assertions,
    }
}

impl<DBH: db::Handler, M: mail::Handler, S: storage::Handler> App for MyApp<DBH, M, S> {
    fn server_secret(&self) -> &ServerSecret {
        &self.server_secret
    }
    fn response_lag(&self) -> u64 {
        self.response_lag
    }
}

impl<DBH: db::Handler, M: mail::Handler, S: storage::Handler> HasDb for MyApp<DBH, M, S> {
    fn db(&self) -> &impl db::Handler {
        &self.db
    }
}

impl<DBH: db::Handler, M: mail::Handler, S: storage::Handler> HasMail for MyApp<DBH, M, S> {
    fn mail(&self) -> &impl mail::Handler {
        &self.mail
    }
}

impl<DBH: db::Handler, M: mail::Handler, S: storage::Handler> HasStorage for MyApp<DBH, M, S> {
    fn storage(&self) -> &impl storage::Handler {
        &self.storage
    }
}

impl<DBH: db::Handler, M: mail::Handler, S: storage::Handler> HasSesLoginAssertions
    for MyApp<DBH, M, S>
{
    fn seslogin_assertions(&self) -> Option<&SesLoginAssertions> {
        self.seslogin_assertions.as_deref()
    }
}
