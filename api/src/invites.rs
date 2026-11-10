//! Joining a location: an Admin invites an email, the email links to the web app, and
//! whoever holds the link proves the inbox with a code and accepts. This is the only way
//! a user or a person is created outside the CLI.
//!
//! A link's token is never stored: the invite's ID is its hash, so the link resolves
//! with a direct read, and a leaked table can't be used to join anything. A new invite
//! for the same email and location replaces the last one, so the newest link is the one
//! that works. Invites expire through the table's TTL; [`read`] also checks the time,
//! because a TTL can run behind.

use anyhow::{Result, anyhow};
use tracing::info;

use crate::app::{HasDb, HasMail};
use crate::auth::hash_token;
use crate::db::{self, Handler as _};
use crate::graphql::error::ApiError;
use crate::mail::Handler as _;

/// How long an invite link lasts.
pub const INVITE_TTL_S: u64 = 14 * 24 * 60 * 60;
pub const MAX_NAME_CHARS: usize = 100;

/// A name someone entered for themselves: one trimmed line.
pub fn validate_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Enter your name".to_string());
    }
    if name.contains(['\n', '\r']) {
        return Err("A name must be a single line".to_string());
    }
    if name.chars().count() > MAX_NAME_CHARS {
        return Err(format!("A name can be at most {MAX_NAME_CHARS} characters"));
    }
    Ok(name.to_string())
}

/// The person `email` has in `instance_id`, if the email has an account and they do.
async fn existing_person<H: db::Handler>(
    db: &H,
    email: &str,
    instance_id: &str,
) -> db::Result<Option<db::Person>> {
    let Some(user_id) = db.get_user_id_by_email(email).await? else {
        return Ok(None);
    };
    Ok(db
        .list_persons_for_user(&user_id)
        .await?
        .into_iter()
        .find(|p| p.instance_id == instance_id))
}

/// Create the invite and email its link. `invited_by` is `None` for a super user or the
/// CLI setting up a location they don't belong to.
pub async fn send<A: HasDb + HasMail>(
    app: &A,
    location: &db::Location,
    invited_by: Option<&db::Person>,
    email: &str,
    role: db::LocationRole,
) -> Result<db::LocationInvite> {
    let email = crate::shared_contact::validate_email(email)
        .map_err(ApiError::bad_request)?
        .ok_or_else(|| ApiError::bad_request("Enter an email address"))?;
    let key = db::email_key(&email);
    if let Some(person) = existing_person(app.db(), &email, &location.instance_id).await?
        && app
            .db()
            .get_location_member(&location.id, &person.id)
            .await?
            .is_some()
    {
        return Err(ApiError::bad_request("That person is already at this location").into());
    }
    for old in app.db().list_location_invites_by_email(&key).await? {
        if old.location_id == location.id {
            app.db().delete_location_invite(&old.id).await?;
        }
    }

    let token = crate::nonce::generate_nonce(32);
    let now = crate::clock::now_sec();
    let invite = db::LocationInvite {
        id: hash_token(&token),
        location_id: location.id.clone(),
        instance_id: location.instance_id.clone(),
        email: email.clone(),
        email_key: key.clone(),
        role,
        invited_by_person_id: invited_by.map(|p| p.id.clone()),
        created_at: now,
        expires_at: now + INVITE_TTL_S,
    };
    app.db().put_location_invite(&invite).await?;

    let link = format!(
        "{}/invite#{token}",
        crate::base_url::web_base_url().trim_end_matches('/')
    );
    let inviter = invited_by.map_or("Tally", |p| p.name.as_str());
    let body = format!(
        "{inviter} has invited you to join {} on Tally.\n\nAccept the invitation: {link}\n\nThe link expires in 14 days. If you weren't expecting this, you can ignore this email.",
        location.name
    );
    // Sent after the write, and not retried: an Admin can send the invite again.
    app.mail()
        .send_plain_text(
            &key,
            &format!("Join {} on Tally", location.name),
            &body,
        )
        .await
        .map_err(|e| anyhow!("Failed to send the invite: {e:#}"))?;
    info!(location_id = %location.id, email = %key, "invites: sent");
    Ok(invite)
}

/// The live invite behind a link, if any.
pub async fn read<H: db::Handler>(db: &H, token: &str) -> db::Result<Option<db::LocationInvite>> {
    Ok(db
        .get_location_invite(&hash_token(token))
        .await?
        .filter(|i| crate::clock::now_sec() < i.expires_at))
}

/// Whether accepting `invite` will need a name: the email has no person in the instance.
pub async fn needs_name<H: db::Handler>(db: &H, invite: &db::LocationInvite) -> db::Result<bool> {
    Ok(existing_person(db, &invite.email, &invite.instance_id)
        .await?
        .is_none())
}

fn invalid_link() -> ApiError {
    ApiError::bad_request("That invitation has expired or was withdrawn")
}

/// Email a code to the invite's address, to prove the inbox before accepting.
pub async fn send_code<A: HasDb + HasMail>(app: &A, token: &str) -> Result<()> {
    let invite = read(app.db(), token).await?.ok_or_else(invalid_link)?;
    crate::tally_sign_in::deliver_code(app, &invite.email).await
}

/// The user with `email`, creating them if this is their first invite.
async fn find_or_create_user<H: db::Handler>(db: &H, email: &str) -> Result<db::User> {
    let id = match db.get_user_id_by_email(email).await? {
        Some(id) => id,
        None => match db.create_user(email, false).await {
            Ok(user) => return Ok(user),
            // Lost a race with another accept for the same email.
            Err(db::Error::Conflict(_)) => db
                .get_user_id_by_email(email)
                .await?
                .ok_or_else(|| anyhow!("User for {email} not found after conflict"))?,
            Err(e) => return Err(e.into()),
        },
    };
    db.get_users(&[&id])
        .await?
        .into_iter()
        .next()
        .flatten()
        .ok_or_else(|| anyhow!("User {id} not found"))
}

/// The user's person in the instance, creating it if `name` is given.
async fn find_or_create_person<H: db::Handler>(
    db: &H,
    user: &db::User,
    instance_id: &str,
    name: Option<&str>,
) -> Result<db::Person> {
    let existing = |persons: Vec<db::Person>| {
        persons.into_iter().find(|p| p.instance_id == instance_id)
    };
    if let Some(person) = existing(db.list_persons_for_user(&user.id).await?) {
        return Ok(person);
    }
    let name = validate_name(name.unwrap_or("")).map_err(ApiError::bad_request)?;
    match db.create_person(&user.id, instance_id, &name).await {
        Ok(person) => Ok(person),
        // Lost a race with another accept by the same user. The index behind the list
        // above is eventually consistent, so a person just made may not show yet.
        Err(db::Error::Conflict(_)) => existing(db.list_persons_for_user(&user.id).await?)
            .ok_or_else(|| anyhow!("Person for user {} not found after conflict", user.id)),
        Err(e) => Err(e.into()),
    }
}

/// Accept the invite behind `token`: check `code` proves the invited inbox, make the user
/// and person if they don't exist, and add the membership. An existing member keeps the
/// role they have. Returns the location joined.
pub async fn accept<H: db::Handler>(
    db: &H,
    token: &str,
    code: &str,
    name: Option<&str>,
) -> Result<db::Location> {
    let invite = read(db, token).await?.ok_or_else(invalid_link)?;
    // Before the code is used up, so a missing name doesn't cost them the code.
    if needs_name(db, &invite).await? {
        validate_name(name.unwrap_or("")).map_err(ApiError::bad_request)?;
    }
    if !crate::tally_sign_in::check_code(db, &invite.email, code).await? {
        return Err(ApiError::bad_request("That code is wrong or has expired").into());
    }
    let user = find_or_create_user(db, &invite.email).await?;
    if !user.enabled {
        return Err(invalid_link().into());
    }
    let person = find_or_create_person(db, &user, &invite.instance_id, name).await?;
    let location = db
        .get_locations(&[&invite.location_id])
        .await?
        .into_iter()
        .next()
        .flatten()
        .ok_or_else(invalid_link)?;
    if db
        .get_location_member(&location.id, &person.id)
        .await?
        .is_none()
    {
        let now = crate::clock::now_sec();
        db.put_location_member(&db::LocationMember {
            location_id: location.id.clone(),
            person_id: person.id.clone(),
            user_id: user.id.clone(),
            instance_id: invite.instance_id.clone(),
            role: invite.role,
            created_at: now,
            updated_at: now,
        })
        .await?;
    }
    db.delete_location_invite(&invite.id).await?;
    info!(location_id = %location.id, user_id = %user.id, person_id = %person.id, "invites: accepted");
    Ok(location)
}
