pub mod agenda_text;
pub mod agendas;
pub mod app;
pub mod assets;
pub mod auth;
pub mod base_url;
pub mod calendar;
pub mod checklists;
pub mod client_info;
pub mod clock;
pub mod db;
pub mod documents;
pub mod dynamodb;
pub mod environment;
pub mod equipment;
pub mod expire;
pub mod graphql;
pub mod invites;
pub mod join;
pub mod local_dev;
pub mod location_share;
pub mod mail;
pub mod map;
pub mod mcp;
pub mod media;
pub mod mockmail;
pub mod mockstorage;
pub mod nonce;
pub mod notes;
pub mod notifications;
pub mod oauth;
pub mod oauth_clients;
pub mod oauth_http;
pub mod offline_sync;
pub mod on_call;
pub mod parties;
pub mod passkey;
pub mod photos;
pub mod push;
pub mod readiness;
pub mod record_sync;
pub mod request_context;
pub mod request_metrics;
pub mod reservations;
pub mod s3;
pub mod search;
pub mod server;
pub mod server_secret;
pub mod seslogin_assertion;
pub mod sesmail;
pub mod shared_contact;
pub mod signup;
pub mod storage;
pub mod stowage;
pub mod tally_sign_in;
pub mod tasks;
pub mod telemetry;
pub mod turnstile;
pub mod universal_links;
/// Load local `.env`/`.env.secret` for CLI / dev binaries. The Lambda binaries
/// don't call this. AWS profile defaulting is handled natively by
/// [`aws_config_loader`], not by mutating the environment.
pub fn load_cli_env() {
    dotenvy::from_filename(".env").ok();
    dotenvy::from_filename(".env.secret").ok();
}

/// AWS SDK config loader with the project's default profile applied. Defaults to
/// the `tally` SSO profile for local/CLI use, but only when
/// `AWS_PROFILE` is unset *and* no credentials are already present in the
/// environment — so an explicit `AWS_PROFILE`, the Lambda execution role, and
/// CI's OIDC credentials (all of which set `AWS_ACCESS_KEY_ID`) take precedence.
/// Callers `.load().await`, optionally adding region/credential overrides first.
pub fn aws_config_loader() -> aws_config::ConfigLoader {
    let mut loader = aws_config::defaults(aws_config::BehaviorVersion::latest());
    if std::env::var_os("AWS_PROFILE").is_none() && std::env::var_os("AWS_ACCESS_KEY_ID").is_none()
    {
        loader = loader.profile_name("tally");
    }
    loader
}
