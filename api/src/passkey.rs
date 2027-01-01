//! Verifying a passkey sign-in: the second half of a discoverable (usernameless)
//! WebAuthn ceremony that `beginPasskeyLogin` started. Shared by the admin login
//! (`finishPasskeyLogin`) and Tally sign-in (`completeTallyPasskeySignIn`), which
//! differ only in what they do with the passkey once it is verified.

use anyhow::{Result, anyhow};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use tracing::info;
use webauthn_rs::prelude::{DiscoverableAuthentication, Passkey, PublicKeyCredential, Webauthn};

use crate::db;

/// The `webauthn_state` kind `beginPasskeyLogin` stores its challenge under.
pub const LOGIN_STATE_KIND: &str = "auth";

/// Check `credential_json` (the browser's assertion) against the challenge
/// `challenge_id` names, and return the stored passkey that signed it.
///
/// `Ok(None)` is a refusal, logged with its reason: a challenge that is unknown, used
/// or expired, a passkey this server doesn't know (deleted, or registered somewhere
/// else on the same relying party), or an assertion that is malformed or doesn't
/// verify. An error is a fault of ours, such as a failed database read, and says
/// nothing about the passkey.
///
/// The challenge is used up whatever the outcome, so an assertion can't be
/// replayed. A verified passkey has its `last_used_at` (and, when the
/// authenticator reports one, its signature counter) updated, best-effort.
pub async fn verify_login<H: db::Handler>(
    db: &H,
    webauthn: &Webauthn,
    challenge_id: &str,
    credential_json: &str,
) -> Result<Option<db::WebauthnCredential>> {
    let Some(state) = db.get_webauthn_state(challenge_id).await? else {
        info!("passkey login: refused, challenge not found");
        return Ok(None);
    };
    if state.kind != LOGIN_STATE_KIND {
        info!("passkey login: refused, not a login challenge");
        return Ok(None);
    }
    let _ = db.delete_webauthn_state(challenge_id).await;
    if crate::clock::now_sec() >= state.expires_at {
        info!("passkey login: refused, challenge expired");
        return Ok(None);
    }

    let auth_state: DiscoverableAuthentication = serde_json::from_str(&state.state_json)
        .map_err(|e| anyhow!("Failed to deserialize auth state: {e}"))?;
    let Ok(assertion) = serde_json::from_str::<PublicKeyCredential>(credential_json) else {
        info!("passkey login: refused, malformed assertion");
        return Ok(None);
    };

    let cred_id_bytes = match webauthn.identify_discoverable_authentication(&assertion) {
        Ok((_user_handle, cred_id_bytes)) => cred_id_bytes,
        Err(e) => {
            info!("passkey login: refused, can't identify the credential: {e}");
            return Ok(None);
        }
    };
    let cred_id = URL_SAFE_NO_PAD.encode(cred_id_bytes);
    let Some(stored) = db.get_webauthn_credential(&cred_id).await? else {
        info!("passkey login: refused, unknown credential {cred_id}");
        return Ok(None);
    };

    let mut passkey: Passkey = serde_json::from_str(&stored.passkey_json)
        .map_err(|e| anyhow!("Failed to deserialize stored passkey: {e}"))?;
    let result =
        match webauthn.finish_discoverable_authentication_v2(&assertion, auth_state, &passkey) {
            Ok(result) => result,
            Err(e) => {
                info!("passkey login: refused, credential {cred_id} doesn't verify: {e}");
                return Ok(None);
            }
        };

    // Always record last_used_at on a successful login. The counter bump is
    // conditional (needs_update() only fires when the signature counter advanced),
    // but most platform/synced passkeys keep the counter at 0 and never report
    // needs_update(), so gating the whole write on it would leave last_used_at
    // perpetually unset.
    if result.needs_update() {
        passkey.update_credential(&result);
    }
    let passkey_json = serde_json::to_string(&passkey)
        .map_err(|e| anyhow!("Failed to serialize updated passkey: {e}"))?;
    let _ = db
        .update_webauthn_credential(
            &cred_id,
            db::WebauthnCredentialUpdate::TouchLastUsed { passkey_json },
        )
        .await;

    Ok(Some(stored))
}

/// Most passkeys one owner may have.
pub const MAX_PER_OWNER: usize = 10;

/// The WebAuthn user handle for an owner's passkeys. A user's stays the UUIDv5 of
/// their (immutable) user ID, as it always was, so their passkeys keep working if
/// their email changes; a member's is the same over `member:<person ID>`, so the
/// two can never be the same handle. An authenticator keeps one passkey per
/// relying party and handle, so a user and a member are separate accounts to it.
pub fn user_handle(owner: &db::PasskeyOwner) -> uuid::Uuid {
    let name = match owner {
        db::PasskeyOwner::User(id) => id.clone(),
    };
    uuid::Uuid::new_v5(&uuid::Uuid::NAMESPACE_OID, name.as_bytes())
}

/// A registration challenge for the browser: its ID, and the options to hand to
/// `navigator.credentials.create`.
pub struct RegistrationChallenge {
    pub challenge_id: String,
    pub options_json: String,
}

/// The key types a new passkey may use, by COSE number, the preferred first: ES384, ES256
/// and RS256. Phones make ES256 keys; some security keys can make ES384.
const KEY_TYPES: [i64; 3] = [-35, -7, -257];

/// webauthn-rs's registration options, adjusted for the browser.
///
/// - The credential must be discoverable (a resident key), as our usernameless login
///   can't use any other. webauthn-rs asks for the opposite, which platform authenticators
///   ignore but security keys may not. (finish_* doesn't validate residency, so there's no
///   verification mismatch.)
/// - Only [`KEY_TYPES`] are offered, whatever webauthn-rs's own list becomes. Environments
///   share their passkeys, so a type can be added only once every version that might run,
///   after a rollback too, can verify it.
fn browser_options(mut options: serde_json::Value) -> serde_json::Value {
    if let Some(sel) = options
        .get_mut("authenticatorSelection")
        .and_then(|v| v.as_object_mut())
    {
        sel.insert("residentKey".to_string(), serde_json::json!("required"));
        sel.insert("requireResidentKey".to_string(), serde_json::json!(true));
    }
    options["pubKeyCredParams"] = KEY_TYPES
        .iter()
        .map(|alg| serde_json::json!({ "type": "public-key", "alg": alg }))
        .collect();
    options
}

/// Start registering a passkey for `owner`, shown to them (by their password
/// manager) as `display_name`. The challenge is stored under `state_kind`, bound
/// to `bound_to`, which [`finish_registration`] must be given back: the user ID for
/// the admin site, a sign-in ticket for Tally. Refused once the owner has
/// [`MAX_PER_OWNER`].
pub async fn start_registration<H: db::Handler>(
    db: &H,
    webauthn: &Webauthn,
    owner: &db::PasskeyOwner,
    display_name: &str,
    state_kind: &str,
    bound_to: &str,
) -> Result<RegistrationChallenge> {
    let existing = db.list_webauthn_credentials_by_owner(owner).await?;
    if existing.len() >= MAX_PER_OWNER {
        return Err(anyhow!("Maximum of {MAX_PER_OWNER} passkeys allowed"));
    }
    let exclude: Vec<_> = existing
        .iter()
        .filter_map(|c| {
            serde_json::from_str::<Passkey>(&c.passkey_json)
                .ok()
                .map(|pk| pk.cred_id().clone())
        })
        .collect();

    let (ccr, reg_state) = webauthn.start_passkey_registration(
        user_handle(owner),
        display_name,
        display_name,
        (!exclude.is_empty()).then_some(exclude),
    )?;

    let options = serde_json::to_value(&ccr.public_key)
        .map(browser_options)
        .map_err(|e| anyhow!("Failed to serialize registration options: {e}"))?;
    let options_json = serde_json::to_string(&options)
        .map_err(|e| anyhow!("Failed to serialize registration options: {e}"))?;
    let state_json = serde_json::to_string(&reg_state)
        .map_err(|e| anyhow!("Failed to serialize registration state: {e}"))?;

    let challenge_id = nanoid::nanoid!(32);
    db.put_webauthn_state(
        &challenge_id,
        state_kind,
        Some(bound_to),
        &state_json,
        crate::clock::now_sec() + 5 * 60,
    )
    .await?;
    Ok(RegistrationChallenge {
        challenge_id,
        options_json,
    })
}

/// Finish registering a passkey: check `credential_json` (the browser's response)
/// against the challenge [`start_registration`] stored under `state_kind` and bound
/// to `bound_to`, and store the passkey for `owner` as `name`. The challenge is
/// used up whatever the outcome.
#[allow(clippy::too_many_arguments)]
pub async fn finish_registration<H: db::Handler>(
    db: &H,
    webauthn: &Webauthn,
    challenge_id: &str,
    state_kind: &str,
    bound_to: &str,
    credential_json: &str,
    owner: &db::PasskeyOwner,
    name: &str,
) -> Result<db::WebauthnCredential> {
    use webauthn_rs::prelude::{PasskeyRegistration, RegisterPublicKeyCredential};

    let state = db
        .get_webauthn_state(challenge_id)
        .await?
        .ok_or_else(|| anyhow!("Registration challenge not found or expired"))?;
    if state.kind != state_kind {
        return Err(anyhow!("Invalid challenge kind"));
    }
    if state.user_id.as_deref() != Some(bound_to) {
        return Err(anyhow!("Challenge belongs to someone else"));
    }
    let _ = db.delete_webauthn_state(challenge_id).await;
    if crate::clock::now_sec() >= state.expires_at {
        return Err(anyhow!("Registration challenge expired"));
    }

    let reg_state: PasskeyRegistration = serde_json::from_str(&state.state_json)
        .map_err(|e| anyhow!("Failed to deserialize registration state: {e}"))?;
    let reg_credential: RegisterPublicKeyCredential = serde_json::from_str(credential_json)
        .map_err(|e| anyhow!("Failed to parse credential: {e}"))?;
    let passkey = webauthn
        .finish_passkey_registration(&reg_credential, &reg_state)
        .map_err(|e| anyhow!("Passkey registration failed: {e}"))?;

    // Re-check the cap, in case another registration finished in the meantime.
    if db.count_webauthn_credentials_by_owner(owner).await? >= MAX_PER_OWNER {
        return Err(anyhow!("Maximum of {MAX_PER_OWNER} passkeys allowed"));
    }

    let cred_id = URL_SAFE_NO_PAD.encode(passkey.cred_id());
    let passkey_json =
        serde_json::to_string(&passkey).map_err(|e| anyhow!("Failed to serialize passkey: {e}"))?;
    let credential = db
        .create_webauthn_credential(&cred_id, owner, name, &passkey_json)
        .await?;
    info!("Passkey registered for {owner:?} cred_id={cred_id}");
    Ok(credential)
}

#[cfg(test)]
mod tests {
    use super::*;
    use webauthn_rs::prelude::{Url, WebauthnBuilder};

    // Made by webauthn-rs 0.5.5 with a throwaway key: a stored passkey, a sign-in challenge's
    // state, and the browser's answer to it. Passkeys in the database look like this, so a
    // newer version has to accept it, and write it back the same for an older one to read.
    const PASSKEY: &str = r#"{"cred":{"cred_id":"OzUH1bFAIYjAtb8x5X02a1Pg0Ag","cred":{"type_":"ES256","key":{"EC_EC2":{"curve":"SECP256R1","x":"g2XcBBvOj__XJ0fJP00LFYjCyLXkmSdCxh7MTXsy89k","y":"5X8O_Mp-p4ewdEgtFDojGKgFJoHPBEnmt5Jf1LkCln4"}}},"counter":1,"transports":null,"user_verified":true,"backup_eligible":true,"backup_state":true,"registration_policy":"required","extensions":{"cred_protect":"Ignored","hmac_create_secret":"NotRequested","appid":"NotRequested","cred_props":"Ignored"},"attestation":{"data":"None","metadata":"None"},"attestation_format":"none"}}"#;
    const LOGIN_STATE: &str = r#"{"ast":{"credentials":[],"policy":"required","challenge":"Ugu_aNOaWZdjgJQoLR16KNuMhoPdJGN32KxoOos9Bd4","appid":null,"allow_backup_eligible_upgrade":false}}"#;
    const ASSERTION: &str = r#"{"extensions":{},"id":"OzUH1bFAIYjAtb8x5X02a1Pg0Ag","rawId":"OzUH1bFAIYjAtb8x5X02a1Pg0Ag","response":{"authenticatorData":"_HUc_rKA807fZfwRlWlLYaNYumNKaybb9wVz7Gt6tHYdAAAAAg","clientDataJSON":"eyJjaGFsbGVuZ2UiOiJVZ3VfYU5PYVdaZGpnSlFvTFIxNktOdU1ob1BkSkdOMzJLeG9Pb3M5QmQ0IiwiY3Jvc3NPcmlnaW4iOmZhbHNlLCJvcmlnaW4iOiJodHRwczovL3ByZXByb2QudGFsbHkuc2R1bnN0ZXIuY29tIiwidHlwZSI6IndlYmF1dGhuLmdldCJ9","signature":"MEUCIEAoz3aDck5dHosSCQ7M2nS6UjwgZ7SCGhWICOXNcZQzAiEAoWA5oSBAlYAMMWv6Au4s2D2g64PL1HcB1S54ZynRZEs","userHandle":"lWBC8FDvTHSAMW7cftmmTw"},"type":"public-key"}"#;

    fn webauthn() -> Webauthn {
        let prod = Url::parse("https://tally.sdunster.com").unwrap();
        let preprod = Url::parse("https://preprod.tally.sdunster.com").unwrap();
        WebauthnBuilder::new("tally.sdunster.com", &prod)
            .unwrap()
            .append_allowed_origin(&preprod)
            .build()
            .unwrap()
    }

    fn sign_in(assertion: &str) -> Result<bool> {
        let passkey: Passkey = serde_json::from_str(PASSKEY)?;
        let state: DiscoverableAuthentication = serde_json::from_str(LOGIN_STATE)?;
        let assertion: PublicKeyCredential = serde_json::from_str(assertion)?;
        let result =
            webauthn().finish_discoverable_authentication_v2(&assertion, state, &passkey)?;
        Ok(result.needs_update())
    }

    #[test]
    fn a_stored_passkey_is_written_back_unchanged() {
        let passkey: Passkey = serde_json::from_str(PASSKEY).unwrap();
        let before: serde_json::Value = serde_json::from_str(PASSKEY).unwrap();
        assert_eq!(serde_json::to_value(&passkey).unwrap(), before);
    }

    #[test]
    fn a_stored_passkey_still_signs_in() {
        assert!(sign_in(ASSERTION).unwrap(), "the counter went up");
        let mut tampered: serde_json::Value = serde_json::from_str(ASSERTION).unwrap();
        let data = tampered["response"]["authenticatorData"].as_str().unwrap();
        let mut data = URL_SAFE_NO_PAD.decode(data).unwrap();
        *data.last_mut().unwrap() += 1;
        tampered["response"]["authenticatorData"] = URL_SAFE_NO_PAD.encode(data).into();
        assert!(sign_in(&tampered.to_string()).is_err());
    }

    /// Sign in to the `tally` app with `assertion`, against DynamoDB Local's tables under
    /// `prefix`, or `None` if that isn't being tested. `stored` is the passkey the
    /// database has, and `kind` and `state` the challenge's (no `kind` for no challenge).
    async fn complete_with(
        prefix: &str,
        kind: &str,
        state: &str,
        expires_in: u64,
        stored: Option<&str>,
        assertion: &str,
    ) -> Option<Result<String>> {
        use crate::db::AuthStore;

        if std::env::var("TALLY_LOCAL_DDB").as_deref() != Ok("1") {
            return None;
        }
        crate::local_dev::require_local_dynamodb_endpoint().unwrap();
        let db = crate::dynamodb::Handler::new("tally_local", false).await;
        let id = serde_json::from_str::<serde_json::Value>(ASSERTION).unwrap()["id"].clone();
        let id = id.as_str().unwrap();
        db.delete_webauthn_credential(id).await.unwrap();
        if let Some(stored) = stored {
            // No such user, so a passkey that verifies gets as far as its owner.
            let owner = db::PasskeyOwner::User("test-no-such-user".into());
            db.create_webauthn_credential(id, &owner, "Test", stored)
                .await
                .unwrap();
        }
        let challenge = format!("test-{}", nanoid::nanoid!(16));
        let expires_at = crate::clock::now_sec() + expires_in;
        if !kind.is_empty() {
            db.put_webauthn_state(&challenge, kind, None, state, expires_at)
                .await
                .unwrap();
        }

        let app = crate::app::new(
            crate::dynamodb::Handler::new(prefix, false).await,
            crate::server_secret::ServerSecret::new("test-secret"),
            0,
            crate::mockmail::Handler::new(),
            crate::mockstorage::Handler::in_memory(),
            None,
        );
        let request = crate::tally_sign_in::AuthorizationRequest {
            client_id: "tally".into(),
            redirect_uri: "tally://oauth/callback".into(),
            code_challenge: "a".repeat(43),
            code_challenge_method: "S256".into(),
            scope: None,
            resource: None,
            state: None,
            approved: false,
        };
        let result = crate::tally_sign_in::complete_with_passkey(
            &app,
            &webauthn(),
            &challenge,
            assertion,
            request,
        )
        .await;
        db.delete_webauthn_state(&challenge).await.unwrap();
        db.delete_webauthn_credential(id).await.unwrap();
        Some(result)
    }

    #[tokio::test]
    async fn local_only_a_refused_passkey_is_called_unrecognised() {
        use crate::graphql::error::ApiError;
        use crate::tally_sign_in::{PASSKEY_NO_MEMBER, PASSKEY_NOT_RECOGNISED};

        const DB: &str = "tally_local";
        const KIND: &str = LOGIN_STATE_KIND;
        let ok = Some(PASSKEY);
        let refused = Some(PASSKEY_NOT_RECOGNISED);
        let mut forged: serde_json::Value = serde_json::from_str(ASSERTION).unwrap();
        forged["response"]["signature"] = URL_SAFE_NO_PAD.encode([0; 70]).into();
        let forged = forged.to_string();
        let mut no_handle: serde_json::Value = serde_json::from_str(ASSERTION).unwrap();
        no_handle["response"]["userHandle"] = serde_json::Value::Null;
        let no_handle = no_handle.to_string();

        // The last column is what the page is told; `None` is a fault, whose own message
        // the page doesn't show.
        for (case, prefix, kind, state, expires_in, stored, assertion, told) in [
            (
                "verifies",
                DB,
                KIND,
                LOGIN_STATE,
                300,
                ok,
                ASSERTION,
                Some(PASSKEY_NO_MEMBER),
            ),
            (
                "no challenge",
                DB,
                "",
                LOGIN_STATE,
                300,
                ok,
                ASSERTION,
                refused,
            ),
            (
                "wrong kind",
                DB,
                "reg",
                LOGIN_STATE,
                300,
                ok,
                ASSERTION,
                refused,
            ),
            ("expired", DB, KIND, LOGIN_STATE, 0, ok, ASSERTION, refused),
            ("malformed", DB, KIND, LOGIN_STATE, 300, ok, "{}", refused),
            (
                "no user handle",
                DB,
                KIND,
                LOGIN_STATE,
                300,
                ok,
                no_handle.as_str(),
                refused,
            ),
            (
                "unknown passkey",
                DB,
                KIND,
                LOGIN_STATE,
                300,
                None,
                ASSERTION,
                refused,
            ),
            (
                "bad signature",
                DB,
                KIND,
                LOGIN_STATE,
                300,
                ok,
                forged.as_str(),
                refused,
            ),
            (
                "no tables",
                "tally_missing",
                KIND,
                LOGIN_STATE,
                300,
                ok,
                ASSERTION,
                None,
            ),
            (
                "unreadable challenge",
                DB,
                KIND,
                "{}",
                300,
                ok,
                ASSERTION,
                None,
            ),
            (
                "unreadable passkey",
                DB,
                KIND,
                LOGIN_STATE,
                300,
                Some("{}"),
                ASSERTION,
                None,
            ),
        ] {
            let Some(result) =
                complete_with(prefix, kind, state, expires_in, stored, assertion).await
            else {
                return;
            };
            let err = result.unwrap_err();
            let message = err.downcast_ref::<ApiError>().map(|e| e.message.as_str());
            assert_eq!(message, told, "{case}: {err:#}");
        }
    }

    #[test]
    fn browsers_are_asked_for_a_discoverable_key_of_our_types() {
        let (ccr, _) = webauthn()
            .start_passkey_registration(uuid::Uuid::nil(), "a", "a", None)
            .unwrap();
        let options = browser_options(serde_json::to_value(&ccr.public_key).unwrap());
        assert_eq!(
            options["pubKeyCredParams"],
            serde_json::json!([
                { "type": "public-key", "alg": -35 },
                { "type": "public-key", "alg": -7 },
                { "type": "public-key", "alg": -257 }
            ])
        );
        let selection = &options["authenticatorSelection"];
        assert_eq!(selection["residentKey"], "required");
        assert_eq!(selection["requireResidentKey"], true);
        assert_eq!(selection["userVerification"], "required");
    }

    /// Few authenticators make ES384 keys, and no phone does, so this plays one.
    #[test]
    fn an_es384_passkey_registers_and_signs_in() {
        use p384::ecdsa::{Signature, SigningKey, signature::Signer};
        use p384::elliptic_curve::Generate;
        use sha2::{Digest, Sha256};
        use webauthn_rs::prelude::{PasskeyRegistration, RegisterPublicKeyCredential};

        let b64 = |bytes: &[u8]| URL_SAFE_NO_PAD.encode(bytes);
        let client_data = |kind: &str, challenge: &serde_json::Value| {
            serde_json::json!({
                "type": kind, "challenge": challenge, "origin": "https://tally.sdunster.com",
            })
            .to_string()
        };
        // Flags: present and verified, plus `extra`; then a signature counter.
        let authenticator_data = |extra: u8, counter: u8| {
            let mut data = Sha256::digest(b"tally.sdunster.com").to_vec();
            data.extend([0x05 | extra, 0, 0, 0, counter]);
            data
        };
        let key = SigningKey::generate();
        let id = [7u8; 16];

        // Register it.
        let (ccr, state) = webauthn()
            .start_passkey_registration(uuid::Uuid::nil(), "a", "a", None)
            .unwrap();
        let options = serde_json::to_value(&ccr.public_key).unwrap();
        let mut data = authenticator_data(0x40, 1);
        data.extend([0; 16]);
        data.extend([0, id.len() as u8]);
        data.extend(id);
        // The public key in COSE: {1: 2 (EC2), 3: -35 (ES384), -1: 2 (P-384), -2: x, -3: y}.
        let point = key.verifying_key().to_sec1_point(false);
        data.extend([0xa5, 0x01, 0x02, 0x03, 0x38, 0x22, 0x20, 0x02]);
        data.extend([0x21, 0x58, 48]);
        data.extend(&point.as_bytes()[1..49]);
        data.extend([0x22, 0x58, 48]);
        data.extend(&point.as_bytes()[49..97]);
        // CBOR: {"fmt": "none", "attStmt": {}, "authData": data}.
        let mut attestation = b"\xa3\x63fmt\x64none\x67attStmt\xa0\x68authData\x58".to_vec();
        attestation.push(u8::try_from(data.len()).unwrap());
        attestation.extend(&data);
        let credential: RegisterPublicKeyCredential = serde_json::from_value(serde_json::json!({
            "id": b64(&id), "rawId": b64(&id), "type": "public-key", "extensions": {},
            "response": {
                "attestationObject": b64(&attestation),
                "clientDataJSON": b64(client_data("webauthn.create", &options["challenge"]).as_bytes()),
            },
        }))
        .unwrap();
        // Through JSON, as the state and the passkey are stored.
        let state: PasskeyRegistration =
            serde_json::from_str(&serde_json::to_string(&state).unwrap()).unwrap();
        let passkey = webauthn()
            .finish_passkey_registration(&credential, &state)
            .unwrap();
        let stored = serde_json::to_string(&passkey).unwrap();
        assert!(stored.contains("ES384"), "{stored}");
        let passkey: Passkey = serde_json::from_str(&stored).unwrap();

        // Sign in with it, and not with another key's signature.
        let sign_in = |key: &SigningKey| {
            let (rcr, state) = webauthn().start_discoverable_authentication().unwrap();
            let options = serde_json::to_value(&rcr.public_key).unwrap();
            let client = client_data("webauthn.get", &options["challenge"]);
            let data = authenticator_data(0, 2);
            let signed = [&data[..], &Sha256::digest(&client)[..]].concat();
            let signature: Signature = key.sign(&signed);
            let assertion: PublicKeyCredential = serde_json::from_value(serde_json::json!({
                "id": b64(&id), "rawId": b64(&id), "type": "public-key", "extensions": {},
                "response": {
                    "authenticatorData": b64(&data),
                    "clientDataJSON": b64(client.as_bytes()),
                    "signature": b64(signature.to_der().as_bytes()),
                    "userHandle": b64(&[0; 16]),
                },
            }))
            .unwrap();
            webauthn().finish_discoverable_authentication_v2(&assertion, state, &passkey)
        };
        assert!(sign_in(&key).is_ok());
        assert!(sign_in(&SigningKey::generate()).is_err());
    }
}
