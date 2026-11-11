//! The assertion Tally signs so the app can sign a member in to SESLogin
//! (https://seslogin.com), NSW SES's attendance system, without Tally ever seeing
//! attendance data.
//!
//! The trust model: SESLogin pins Tally's public key. Tally vouches for a member by
//! signing a short-lived ES256 JWT (the "assertion") with an AWS KMS key whose private
//! half never leaves KMS. The app posts it to SESLogin's `/oauth/token`
//! (`grant_type=jwt-bearer`) and gets back a narrow SESLogin member token; everything
//! after that is between the app and SESLogin. SESLogin is built against this exact
//! shape, so changing a claim means changing it there too:
//!
//! - header `{"alg":"ES256","typ":"JWT","kid":"<KMS key id>"}`;
//! - claims `iss` ([`ISSUER`], a constant, not the request host), `aud` (the SESLogin base
//!   URL it is for), `sub` (the Tally user ID), `email` (trimmed and lowercased), `instance`
//!   ([`NSW_SES_INSTANCE_ID`]), `iat`, `exp` (`iat` + [`TTL_S`]) and `jti` (a fresh
//!   nonce, so SESLogin can refuse a replay);
//! - base64url without padding, signature over `header.claims`.
//!
//! KMS signs through the [`AssertionSigner`] trait, a boxed future rather than a type
//! parameter on [`crate::app::MyApp`], so the app doesn't grow another generic for a
//! feature most deployments can leave off. KMS returns an ASN.1 DER signature, but JWS
//! wants the raw 64-byte `r || s` ([`der_to_raw`]).
//!
//! The feature is off unless both `SESLOGIN_ASSERTION_KEY_ID` and `SESLOGIN_BASE_URL`
//! are set ([`SesLoginAssertions::from_env`]). Who may be issued one is decided in
//! [`authorize`]; `graphql::seslogin_assertion` calls both and logs each outcome
//! (`seslogin assertion: ...`), never the assertion itself.

use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;

use anyhow::{Context, Result, anyhow};
use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use p256::ecdsa::Signature;
use serde_json::json;

use crate::db;
use crate::nonce::generate_nonce;
use crate::signup::domain_matches;

/// The fixed ID of the NSW SES instance, which later migrations refer to.
pub const NSW_SES_INSTANCE_ID: &str = "nsw-ses";
/// `iss`: who signed the assertion. Constant so it can't drift with the host serving
/// the request (the Function URL, CloudFront and a dev server all differ).
pub const ISSUER: &str = "https://tally.sdunster.com";
/// How long an assertion is valid. Long enough for the app to make one request.
pub const TTL_S: u64 = 120;
/// The KMS key (ID or ARN) that signs assertions. Unset or blank turns the feature off.
pub const KEY_ID_VAR: &str = "SESLOGIN_ASSERTION_KEY_ID";
/// SESLogin's base URL, e.g. `https://seslogin.com`. It is the audience of an assertion
/// unless the caller picks another site (`graphql::seslogin_assertion::SesLoginTarget`).
/// Unset or blank turns the feature off.
pub const BASE_URL_VAR: &str = "SESLOGIN_BASE_URL";

/// Something that can produce an ES256 signature: KMS in production, a local key in tests.
pub trait AssertionSigner: Send + Sync {
    /// The `kid` to put in the header, so SESLogin can pick the right pinned key.
    fn key_id(&self) -> &str;
    /// Sign `message` with ECDSA P-256 over SHA-256. Returns the ASN.1 DER signature,
    /// which is what KMS produces; see [`der_to_raw`].
    fn sign<'a>(
        &'a self,
        message: &'a [u8],
    ) -> Pin<Box<dyn Future<Output = Result<Vec<u8>>> + Send + 'a>>;
}

/// Signs with an asymmetric AWS KMS key (`ECC_NIST_P256`, `SIGN_VERIFY`).
pub struct KmsSigner {
    client: aws_sdk_kms::Client,
    key_id: String,
}

impl KmsSigner {
    pub async fn new(key_id: String) -> Self {
        let config = crate::aws_config_loader()
            .region(aws_sdk_kms::config::Region::new(crate::s3::REGION))
            .load()
            .await;
        Self {
            client: aws_sdk_kms::Client::new(&config),
            key_id,
        }
    }
}

impl AssertionSigner for KmsSigner {
    fn key_id(&self) -> &str {
        &self.key_id
    }

    fn sign<'a>(
        &'a self,
        message: &'a [u8],
    ) -> Pin<Box<dyn Future<Output = Result<Vec<u8>>> + Send + 'a>> {
        Box::pin(async move {
            let out = self
                .client
                .sign()
                .key_id(&self.key_id)
                .message(aws_sdk_kms::primitives::Blob::new(message))
                .message_type(aws_sdk_kms::types::MessageType::Raw)
                .signing_algorithm(aws_sdk_kms::types::SigningAlgorithmSpec::EcdsaSha256)
                .send()
                .await
                .map_err(|e| anyhow!("KMS Sign failed: {e:?}"))?;
            Ok(out
                .signature
                .context("KMS Sign returned no signature")?
                .into_inner())
        })
    }
}

/// Convert a DER ECDSA signature to the raw 64-byte `r || s` JWS ES256 uses, with `s`
/// in the low half of the range (a verifier may insist on it; both forms are valid).
pub fn der_to_raw(der: &[u8]) -> Result<[u8; 64]> {
    let sig = Signature::from_der(der).context("signature isn't DER ECDSA")?;
    let sig = sig.normalize_s().unwrap_or(sig);
    Ok(sig.to_bytes().into())
}

/// An issued assertion, and what the app needs to use it.
#[derive(Clone, Debug)]
pub struct Assertion {
    pub jwt: String,
    pub jti: String,
    pub expires_at: u64,
}

/// The signer and the default SESLogin. Built once at startup.
pub struct SesLoginAssertions {
    signer: Arc<dyn AssertionSigner>,
    base_url: String,
}

impl SesLoginAssertions {
    pub fn new(signer: Arc<dyn AssertionSigner>, base_url: &str) -> Self {
        Self {
            signer,
            base_url: base_url.trim().trim_end_matches('/').to_string(),
        }
    }

    /// Build from the environment, or `None` (the feature is off) if the key or the
    /// SESLogin URL isn't set.
    pub async fn from_env() -> Option<Arc<Self>> {
        let var = |name: &str| {
            std::env::var(name)
                .ok()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        };
        let (Some(key_id), Some(base_url)) = (var(KEY_ID_VAR), var(BASE_URL_VAR)) else {
            tracing::info!(
                "{KEY_ID_VAR} or {BASE_URL_VAR} is not set: SESLogin sign-in is disabled on this server"
            );
            return None;
        };
        let signer = KmsSigner::new(key_id).await;
        Some(Arc::new(Self::new(Arc::new(signer), &base_url)))
    }

    /// The SESLogin used when the caller doesn't choose one: `SESLOGIN_BASE_URL`.
    pub fn default_base_url(&self) -> &str {
        &self.base_url
    }

    /// SESLogin's `/oauth/token` at `base_url`, where the app exchanges the assertion.
    pub fn token_url(base_url: &str) -> String {
        format!("{}/oauth/token", base_url.trim_end_matches('/'))
    }

    /// SESLogin's GraphQL endpoint at `base_url`, which the token it issues is good for.
    pub fn graphql_url(base_url: &str) -> String {
        format!("{}/graphql", base_url.trim_end_matches('/'))
    }

    /// Sign an assertion for `user_id` at Unix time `now`, for the SESLogin at
    /// `base_url` (its `aud`). Callers must pass a trusted URL, not user input.
    pub async fn issue(
        &self,
        base_url: &str,
        user_id: &str,
        email: &str,
        now: u64,
    ) -> Result<Assertion> {
        let jti = generate_nonce(16);
        let expires_at = now + TTL_S;
        let header = json!({"alg": "ES256", "typ": "JWT", "kid": self.signer.key_id()});
        let claims = json!({
            "iss": ISSUER,
            "aud": base_url.trim_end_matches('/'),
            "sub": user_id,
            "email": email.trim().to_lowercase(),
            "instance": NSW_SES_INSTANCE_ID,
            "iat": now,
            "exp": expires_at,
            "jti": jti,
        });
        let b64 = |v: &serde_json::Value| BASE64_URL_SAFE_NO_PAD.encode(v.to_string());
        let signing_input = format!("{}.{}", b64(&header), b64(&claims));
        let der = self.signer.sign(signing_input.as_bytes()).await?;
        let raw = der_to_raw(&der)?;
        Ok(Assertion {
            jwt: format!("{signing_input}.{}", BASE64_URL_SAFE_NO_PAD.encode(raw)),
            jti,
            expires_at,
        })
    }
}

/// Why someone can't be issued an assertion. Each message is shown to the member.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refusal {
    UserDisabled,
    NoPerson,
    FeatureOff,
    EmailDomain,
}

impl Refusal {
    pub fn message(self) -> &'static str {
        match self {
            Refusal::UserDisabled => "Your account can't sign in to SESLogin",
            Refusal::NoPerson => "Only NSW SES members can sign in to SESLogin from Tally",
            Refusal::FeatureOff => "Signing in and out isn't turned on for NSW SES",
            Refusal::EmailDomain => "Sign in to Tally with your SES email to sign in and out",
        }
    }

    /// For the `seslogin assertion:` log line.
    pub fn reason(self) -> &'static str {
        match self {
            Refusal::UserDisabled => "the user is missing or disabled",
            Refusal::NoPerson => "the user has no person in nsw-ses",
            Refusal::FeatureOff => "nsw-ses doesn't have SIGN_IN",
            Refusal::EmailDomain => "the email isn't at a signup domain of nsw-ses",
        }
    }
}

/// Whether `user` may be issued an assertion, given their person in the NSW SES
/// instance (not their units: a member may not have one) and that instance. The email
/// domain is checked against the instance's signup domains so an account made some
/// other way (an invite to a personal address) can't claim to be SES staff.
pub fn authorize(
    user: Option<&db::User>,
    person: Option<&db::Person>,
    instance: Option<&db::Instance>,
) -> Result<(), Refusal> {
    let user = user.filter(|u| u.enabled).ok_or(Refusal::UserDisabled)?;
    person.ok_or(Refusal::NoPerson)?;
    let instance = instance
        .filter(|i| i.features.contains(&db::InstanceFeature::SignIn))
        .ok_or(Refusal::FeatureOff)?;
    if !domain_matches(&instance.signup_email_domains, &user.email) {
        return Err(Refusal::EmailDomain);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use p256::ecdsa::signature::Signer as _;
    use p256::ecdsa::signature::Verifier as _;
    use p256::ecdsa::{SigningKey, VerifyingKey};

    /// A local P-256 key standing in for KMS: signs the same bytes, answers in DER.
    struct LocalSigner {
        key: SigningKey,
    }

    impl AssertionSigner for LocalSigner {
        fn key_id(&self) -> &str {
            "test-key"
        }
        fn sign<'a>(
            &'a self,
            message: &'a [u8],
        ) -> Pin<Box<dyn Future<Output = Result<Vec<u8>>> + Send + 'a>> {
            Box::pin(async move {
                let sig: Signature = self.key.sign(message);
                Ok(sig.to_der().as_bytes().to_vec())
            })
        }
    }

    fn assertions() -> (SesLoginAssertions, VerifyingKey) {
        let key = SigningKey::random(&mut p256::elliptic_curve::rand_core::OsRng);
        let verifying = *key.verifying_key();
        (
            SesLoginAssertions::new(Arc::new(LocalSigner { key }), "https://seslogin.com/"),
            verifying,
        )
    }

    fn decode(part: &str) -> serde_json::Value {
        serde_json::from_slice(&BASE64_URL_SAFE_NO_PAD.decode(part).unwrap()).unwrap()
    }

    #[tokio::test]
    async fn header_and_claims_follow_the_contract() {
        let (a, _) = assertions();
        let out = a
            .issue(
                a.default_base_url(),
                "user-1",
                "  Sam.Smith@SES.NSW.GOV.AU ",
                1_000,
            )
            .await
            .unwrap();
        let parts: Vec<&str> = out.jwt.split('.').collect();
        assert_eq!(parts.len(), 3);
        assert_eq!(
            decode(parts[0]),
            json!({"alg": "ES256", "typ": "JWT", "kid": "test-key"})
        );
        let claims = decode(parts[1]);
        assert_eq!(claims["iss"], "https://tally.sdunster.com");
        assert_eq!(claims["aud"], "https://seslogin.com");
        assert_eq!(claims["sub"], "user-1");
        assert_eq!(claims["email"], "sam.smith@ses.nsw.gov.au");
        assert_eq!(claims["instance"], "nsw-ses");
        assert_eq!(claims["iat"], 1_000);
        assert_eq!(claims["exp"], 1_120);
        assert_eq!(
            claims["exp"].as_u64().unwrap() - claims["iat"].as_u64().unwrap(),
            120
        );
        assert_eq!(claims["jti"], out.jti.as_str());
        assert!(!out.jti.is_empty());
        assert_eq!(out.expires_at, 1_120);
        assert!(!out.jwt.contains('='), "base64url without padding");
    }

    #[tokio::test]
    async fn each_assertion_has_its_own_jti() {
        let (a, _) = assertions();
        let one = a
            .issue(a.default_base_url(), "u", "a@b.c", 1)
            .await
            .unwrap();
        let two = a
            .issue(a.default_base_url(), "u", "a@b.c", 1)
            .await
            .unwrap();
        assert_ne!(one.jti, two.jti);
    }

    #[tokio::test]
    async fn the_signature_verifies_as_raw_es256() {
        let (a, verifying) = assertions();
        let out = a
            .issue(a.default_base_url(), "user-1", "a@b.c", 5)
            .await
            .unwrap();
        let (signing_input, sig) = out.jwt.rsplit_once('.').unwrap();
        let raw = BASE64_URL_SAFE_NO_PAD.decode(sig).unwrap();
        assert_eq!(raw.len(), 64);
        let sig = Signature::from_slice(&raw).unwrap();
        assert!(sig.normalize_s().is_none(), "low-S");
        verifying.verify(signing_input.as_bytes(), &sig).unwrap();
        // A different message must not verify.
        assert!(verifying.verify(b"other", &sig).is_err());
    }

    #[test]
    fn der_converts_to_raw_r_then_s() {
        let key = SigningKey::random(&mut p256::elliptic_curve::rand_core::OsRng);
        let sig: Signature = key.sign(b"hello");
        let der = sig.to_der();
        let raw = der_to_raw(der.as_bytes()).unwrap();
        let sig = sig.normalize_s().unwrap_or(sig);
        assert_eq!(&raw[..], &sig.to_bytes()[..]);
        key.verifying_key()
            .verify(b"hello", &Signature::from_slice(&raw).unwrap())
            .unwrap();
    }

    #[test]
    fn a_high_s_signature_is_made_low() {
        let key = SigningKey::random(&mut p256::elliptic_curve::rand_core::OsRng);
        let sig: Signature = key.sign(b"hello");
        let low = sig.normalize_s().unwrap_or(sig);
        // Flip to the high-S twin: (r, n - s) is equally valid.
        let (r, s) = low.split_scalars();
        let high = Signature::from_scalars(r, -*s).unwrap();
        assert!(high.normalize_s().is_some());
        let raw = der_to_raw(high.to_der().as_bytes()).unwrap();
        assert_eq!(&raw[..], &low.to_bytes()[..]);
    }

    #[test]
    fn junk_isnt_a_signature() {
        assert!(der_to_raw(b"not der").is_err());
        assert!(der_to_raw(&[]).is_err());
    }

    #[test]
    fn urls_trim_the_trailing_slash() {
        let (a, _) = assertions();
        assert_eq!(a.default_base_url(), "https://seslogin.com");
        let base = a.default_base_url();
        assert_eq!(
            SesLoginAssertions::token_url(base),
            "https://seslogin.com/oauth/token"
        );
        assert_eq!(
            SesLoginAssertions::graphql_url("https://seslogin.com/"),
            "https://seslogin.com/graphql"
        );
    }

    #[tokio::test]
    async fn the_audience_follows_the_base_url_given() {
        let (a, _) = assertions();
        let out = a
            .issue("http://localhost:8000", "user-1", "a@b.c", 1)
            .await
            .unwrap();
        let claims = decode(out.jwt.split('.').nth(1).unwrap());
        assert_eq!(claims["aud"], "http://localhost:8000");
        assert_eq!(
            SesLoginAssertions::token_url("http://localhost:8000"),
            "http://localhost:8000/oauth/token"
        );
        assert_eq!(
            SesLoginAssertions::graphql_url("http://localhost:8000"),
            "http://localhost:8000/graphql"
        );
    }

    fn user(email: &str, enabled: bool) -> db::User {
        db::User {
            id: "u".into(),
            email: email.into(),
            enabled,
            is_super: false,
            is_dev: false,
            created_at: 0,
            updated_at: 0,
        }
    }

    fn person() -> db::Person {
        db::Person {
            id: "p".into(),
            user_id: "u".into(),
            instance_id: NSW_SES_INSTANCE_ID.into(),
            name: "Sam".into(),
            created_at: 0,
            updated_at: 0,
            deleted: None,
        }
    }

    fn instance(features: &[db::InstanceFeature], domains: &[&str]) -> db::Instance {
        db::Instance {
            id: NSW_SES_INSTANCE_ID.into(),
            name: "NSW SES".into(),
            features: features.iter().copied().collect(),
            signup_email_domains: domains.iter().map(|d| d.to_string()).collect(),
            join_instructions: None,
            created_at: 0,
            updated_at: 0,
        }
    }

    #[test]
    fn an_eligible_member_is_authorized() {
        let i = instance(&[db::InstanceFeature::SignIn], &["ses.nsw.gov.au"]);
        let u = user("Sam@SES.nsw.gov.au", true);
        assert_eq!(authorize(Some(&u), Some(&person()), Some(&i)), Ok(()));
    }

    #[test]
    fn each_refusal() {
        let i = instance(&[db::InstanceFeature::SignIn], &["ses.nsw.gov.au"]);
        let ok = user("sam@ses.nsw.gov.au", true);
        let p = person();
        assert_eq!(
            authorize(None, Some(&p), Some(&i)),
            Err(Refusal::UserDisabled)
        );
        assert_eq!(
            authorize(Some(&user("sam@ses.nsw.gov.au", false)), Some(&p), Some(&i)),
            Err(Refusal::UserDisabled)
        );
        assert_eq!(authorize(Some(&ok), None, Some(&i)), Err(Refusal::NoPerson));
        let off = instance(&[db::InstanceFeature::Wifi], &["ses.nsw.gov.au"]);
        assert_eq!(
            authorize(Some(&ok), Some(&p), Some(&off)),
            Err(Refusal::FeatureOff)
        );
        assert_eq!(
            authorize(Some(&ok), Some(&p), None),
            Err(Refusal::FeatureOff)
        );
        assert_eq!(
            authorize(Some(&user("sam@gmail.com", true)), Some(&p), Some(&i)),
            Err(Refusal::EmailDomain)
        );
        let no_domains = instance(&[db::InstanceFeature::SignIn], &[]);
        assert_eq!(
            authorize(Some(&ok), Some(&p), Some(&no_domains)),
            Err(Refusal::EmailDomain)
        );
    }
}
