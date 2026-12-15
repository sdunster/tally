//! Joining a unit without an email invite ([`crate::invites`]), for people at a domain an
//! instance accepts ([`crate::signup`]) and for anyone holding a join code.
//!
//! - A **person** is made at the onboarding name step ([`create_my_person`]), only for an
//!   email an instance accepts. Everything below needs one in the unit's instance, so
//!   someone invited only to another instance can't use a join code or request here.
//! - A **unit** can be created by anyone with a person in the instance
//!   ([`create_my_location`]), who becomes its Admin, up to [`MAX_LOCATIONS_PER_DAY`] a
//!   day.
//! - A **join request** ([`request_to_join`]) waits for one of the unit's Admins to
//!   [`approve`] or [`decline`] it, and the requester can [`cancel`] it.
//! - A **join code** is made by an Admin ([`create_code`]) and shown as a QR code. It
//!   joins its holder as a Member at once ([`join_with_code`]), so it lasts only
//!   [`JOIN_CODE_TTL_S`]: a screenshot soon stops working. Many can be live together.
//!
//! A code's token is never stored: its row's ID is the hash, as for an invite, and a
//! reader checks the time as well as the row, because the table's TTL can run behind.
//!
//! The person each step needs is read with
//! [`get_person_for_user_in_instance`](db::Handler::get_person_for_user_in_instance), not
//! from the caller's memberships, which don't know a person who has no unit yet.

use anyhow::Result;
use tracing::{info, warn};

use crate::app::{HasDb, HasMail};
use crate::auth::hash_token;
use crate::db::{self, JoinStore, LocationStore, UserStore};
use crate::graphql::error::ApiError;
use crate::mail::Handler as _;
use crate::notifications::{self, Audience, NewNotification};

/// How long a join code works: long enough to scan it from across a room, short enough
/// that a screenshot of it is soon useless.
pub const JOIN_CODE_TTL_S: u64 = 30 * 60;
/// How many units one person may create in [`CREATE_WINDOW_S`].
pub const MAX_LOCATIONS_PER_DAY: usize = 3;
/// The window [`MAX_LOCATIONS_PER_DAY`] is counted over.
const CREATE_WINDOW_S: u64 = 24 * 60 * 60;

/// Whether a person who created units at `created_at` (Unix seconds) may create another
/// at `now`: fewer than [`MAX_LOCATIONS_PER_DAY`] in the last 24 hours.
pub fn check_location_limit(created_at: &[u64], now: u64) -> Result<(), String> {
    let recent = created_at
        .iter()
        .filter(|&&t| now.saturating_sub(t) < CREATE_WINDOW_S)
        .count();
    if recent >= MAX_LOCATIONS_PER_DAY {
        return Err(format!(
            "You can create at most {MAX_LOCATIONS_PER_DAY} units a day. Try again tomorrow, or ask a unit's admin to add you."
        ));
    }
    Ok(())
}

/// The link a join code's QR code holds. The token is in the fragment, so it stays out of
/// server logs, as an invite's does.
pub fn join_url(web_base_url: &str, token: &str) -> String {
    format!("{}/join#{token}", web_base_url.trim_end_matches('/'))
}

/// Whether a code can still be used at `now`.
fn is_live(code: &db::LocationJoinCode, now: u64) -> bool {
    now < code.expires_at
}

fn first<T>(rows: Vec<Option<T>>) -> Option<T> {
    rows.into_iter().next().flatten()
}

/// The user, or an error if they are gone or disabled.
pub async fn load_user<H: db::Handler>(db: &H, user_id: &str) -> Result<db::User> {
    first(db.get_users(&[user_id]).await?)
        .filter(|u| u.enabled)
        .ok_or_else(|| ApiError::not_found("User", user_id).into())
}

/// The caller's person in the instance, or a refusal.
pub async fn require_person<H: db::Handler>(
    db: &H,
    user_id: &str,
    instance_id: &str,
) -> Result<db::Person> {
    db.get_person_for_user_in_instance(user_id, instance_id)
        .await?
        .ok_or_else(|| ApiError::forbidden("You don't belong to that instance").into())
}

/// Body of `createMyPerson`: the user's person in the instance, made with `name` if they
/// have none. Only an email an instance accepts may make one; an existing person is
/// returned as it is, never renamed.
pub async fn create_my_person<H: db::Handler>(
    db: &H,
    user: &db::User,
    instance_id: &str,
    name: &str,
) -> Result<db::Person> {
    if let Some(person) = db
        .get_person_for_user_in_instance(&user.id, instance_id)
        .await?
    {
        return Ok(person);
    }
    let instance = first(db.get_instances(&[instance_id]).await?)
        .ok_or_else(|| ApiError::not_found("Instance", instance_id))?;
    if !crate::signup::domain_matches(&instance.signup_email_domains, &user.email) {
        info!(
            user_id = %user.id, instance_id,
            "join: refused to make a person, the email isn't at an accepted domain"
        );
        return Err(ApiError::forbidden(
            "Your email address can't join this organisation without an invitation",
        )
        .into());
    }
    let person = crate::invites::find_or_create_person(db, user, instance_id, Some(name)).await?;
    info!(user_id = %user.id, person_id = %person.id, instance_id, "join: made a person");
    Ok(person)
}

/// Body of `createMyLocation`: a new unit in the instance, with the caller its Admin.
pub async fn create_my_location<H: db::Handler>(
    db: &H,
    user_id: &str,
    instance_id: &str,
    name: &str,
) -> Result<db::Location> {
    let person = require_person(db, user_id, instance_id).await?;
    let name = crate::invites::validate_name(name).map_err(ApiError::bad_request)?;
    let made_by_them: Vec<u64> = db
        .list_locations_for_instance(instance_id)
        .await?
        .into_iter()
        .filter(|l| l.created_by_person_id.as_deref() == Some(person.id.as_str()))
        .map(|l| l.created_at)
        .collect();
    check_location_limit(&made_by_them, crate::clock::now_sec()).map_err(ApiError::bad_request)?;
    let location = db
        .create_location(instance_id, &name, Some(&person.id))
        .await?;
    let now = crate::clock::now_sec();
    db.add_location_member(
        &db::LocationMember {
            location_id: location.id.clone(),
            person_id: person.id.clone(),
            user_id: user_id.to_string(),
            instance_id: instance_id.to_string(),
            role: db::LocationRole::Admin,
            created_at: now,
            updated_at: now,
        },
        Some(&person.id),
    )
    .await?;
    info!(location_id = %location.id, person_id = %person.id, "join: unit created by its first admin");
    Ok(location)
}

/// A unit that exists and is enabled.
async fn load_enabled_location<H: db::Handler>(db: &H, id: &str) -> Result<db::Location> {
    first(db.get_locations(&[id]).await?)
        .filter(|l| l.enabled)
        .ok_or_else(|| ApiError::not_found("Location", id).into())
}

/// The names of a location's Admins' people and emails, for telling them of a request.
async fn admin_contacts<H: db::Handler>(
    db: &H,
    location_id: &str,
) -> Result<Vec<(String, String)>> {
    let admins: Vec<db::LocationMember> = db
        .list_location_members(location_id)
        .await?
        .into_iter()
        .filter(|m| m.role == db::LocationRole::Admin)
        .collect();
    let user_ids: Vec<&str> = admins.iter().map(|m| m.user_id.as_str()).collect();
    let users = db.get_users(&user_ids).await?;
    Ok(admins
        .iter()
        .zip(users)
        .filter_map(|(m, u)| {
            let u = u.filter(|u| u.enabled)?;
            Some((m.person_id.clone(), u.email))
        })
        .collect())
}

/// Body of `requestToJoinLocation`. Idempotent: a request already waiting is returned
/// without telling the Admins again.
pub async fn request_to_join<A: HasDb + HasMail + Sync>(
    app: &A,
    user_id: &str,
    location_id: &str,
) -> Result<(db::LocationJoinRequest, db::Location)> {
    let db = app.db();
    let location = load_enabled_location(db, location_id).await?;
    let person = require_person(db, user_id, &location.instance_id).await?;
    if db
        .get_location_member(location_id, &person.id)
        .await?
        .is_some()
    {
        return Err(ApiError::bad_request("You're already a member of this unit").into());
    }
    if let Some(existing) = db
        .get_location_join_request(location_id, &person.id)
        .await?
    {
        return Ok((existing, location));
    }
    let request = db::LocationJoinRequest {
        location_id: location_id.to_string(),
        person_id: person.id.clone(),
        user_id: user_id.to_string(),
        instance_id: location.instance_id.clone(),
        created_at: crate::clock::now_sec(),
    };
    db.put_location_join_request(&request).await?;
    info!(location_id, person_id = %person.id, "join: requested to join");

    let title = format!("{} asked to join {}", person.name, location.name);
    let admins = admin_contacts(db, location_id).await?;
    notifications::notify(
        app,
        NewNotification::new("members", "join_request.new", &title)
            .location(location_id)
            .target("location_members", location_id),
        Audience::Members(
            admins
                .iter()
                .map(|(person_id, _)| person_id.clone())
                .collect(),
        ),
    )
    .await;
    let body = format!(
        "{} asked to join {} on Tally.\n\nOpen Tally, then Profile, Unit Settings, {} and Members to approve or decline.",
        person.name, location.name, location.name
    );
    for (_, email) in admins {
        // Best-effort: the in-app notification is the record, and the request stands.
        if let Err(e) = app.mail().send_plain_text(&email, &title, &body).await {
            warn!(
                location_id,
                "Failed to email an admin a join request: {e:#}"
            );
        }
    }
    Ok((request, location))
}

/// Body of `cancelJoinRequest`: withdraw the caller's own request. Nothing to withdraw is
/// not an error.
pub async fn cancel<H: db::Handler>(db: &H, user_id: &str, location_id: &str) -> Result<()> {
    let location = first(db.get_locations(&[location_id]).await?)
        .ok_or_else(|| ApiError::not_found("Location", location_id))?;
    let person = require_person(db, user_id, &location.instance_id).await?;
    db.delete_location_join_request(location_id, &person.id)
        .await?;
    Ok(())
}

/// Someone waiting to join a location, as its Admins see them.
pub struct PendingRequest {
    pub request: db::LocationJoinRequest,
    pub name: String,
    pub email: String,
}

/// Body of `TallyLocation.joinRequests`: oldest first. Requests whose person or user has
/// gone are left out.
pub async fn list_requests<H: db::Handler>(
    db: &H,
    location_id: &str,
) -> Result<Vec<PendingRequest>> {
    let mut requests = db.list_location_join_requests(location_id).await?;
    requests.sort_by(|a, b| {
        a.created_at
            .cmp(&b.created_at)
            .then_with(|| a.person_id.cmp(&b.person_id))
    });
    let person_ids: Vec<&str> = requests.iter().map(|r| r.person_id.as_str()).collect();
    let user_ids: Vec<&str> = requests.iter().map(|r| r.user_id.as_str()).collect();
    let people = db.get_persons(&person_ids).await?;
    let users = db.get_users(&user_ids).await?;
    Ok(requests
        .into_iter()
        .zip(people)
        .zip(users)
        .filter_map(|((request, person), user)| {
            let person = person.filter(|p| p.deleted.is_none())?;
            let user = user?;
            Some(PendingRequest {
                request,
                name: person.name,
                email: user.email,
            })
        })
        .collect())
}

/// Body of `approveJoinRequest`: make the requester a Member and tell them. The caller
/// has been checked to be an Admin.
pub async fn approve<A: HasDb + Sync>(app: &A, location_id: &str, person_id: &str) -> Result<()> {
    let db = app.db();
    let request = db
        .get_location_join_request(location_id, person_id)
        .await?
        .ok_or_else(|| ApiError::not_found("Join request", person_id))?;
    let location = load_enabled_location(db, location_id).await?;
    let person = first(db.get_persons(&[person_id]).await?)
        .filter(|p| p.deleted.is_none() && p.instance_id == location.instance_id)
        .ok_or_else(|| ApiError::not_found("Person", person_id))?;
    if db
        .get_location_member(location_id, person_id)
        .await?
        .is_none()
    {
        let now = crate::clock::now_sec();
        db.add_location_member(
            &db::LocationMember {
                location_id: location_id.to_string(),
                person_id: person.id.clone(),
                user_id: person.user_id.clone(),
                instance_id: person.instance_id.clone(),
                role: db::LocationRole::Member,
                created_at: now,
                updated_at: now,
            },
            None,
        )
        .await?;
    }
    db.delete_location_join_request(location_id, &request.person_id)
        .await?;
    info!(location_id, person_id, "join: request approved");
    notifications::notify(
        app,
        NewNotification::new(
            "members",
            "join_request.approved",
            &format!("You can now use {}", location.name),
        )
        .location(location_id)
        .target("location", location_id),
        Audience::Members(vec![person.id]),
    )
    .await;
    Ok(())
}

/// Body of `declineJoinRequest`: delete the request, telling nobody.
pub async fn decline<H: db::Handler>(db: &H, location_id: &str, person_id: &str) -> Result<()> {
    db.delete_location_join_request(location_id, person_id)
        .await?;
    Ok(())
}

/// Body of `createLocationJoinCode`: a new code for the location, as `(token,
/// expires_at)`. The caller has been checked to be an Admin.
pub async fn create_code<H: db::Handler>(
    db: &H,
    location: &db::Location,
    created_by: &str,
) -> Result<(String, u64)> {
    let token = crate::nonce::generate_nonce(32);
    let now = crate::clock::now_sec();
    let code = db::LocationJoinCode {
        id: hash_token(&token),
        location_id: location.id.clone(),
        instance_id: location.instance_id.clone(),
        created_by_person_id: created_by.to_string(),
        created_at: now,
        expires_at: now + JOIN_CODE_TTL_S,
    };
    db.put_location_join_code(&code).await?;
    info!(location_id = %location.id, "join: code created");
    Ok((token, code.expires_at))
}

/// The live join code behind `token`, if any.
pub async fn read_code<H: db::Handler>(
    db: &H,
    token: &str,
) -> db::Result<Option<db::LocationJoinCode>> {
    Ok(db
        .get_location_join_code(&hash_token(token))
        .await?
        .filter(|c| is_live(c, crate::clock::now_sec())))
}

/// The answer to a code that is unknown or has expired.
pub fn expired_code() -> ApiError {
    ApiError::bad_request("That join code has expired. Ask the unit's admin to show it again.")
}

/// Body of `joinLocationWithCode`: join the code's unit as a Member, straight away. A
/// member already there is left as they are.
pub async fn join_with_code<H: db::Handler>(
    db: &H,
    user_id: &str,
    token: &str,
) -> Result<db::Location> {
    let code = read_code(db, token).await?.ok_or_else(expired_code)?;
    let person = db
        .get_person_for_user_in_instance(user_id, &code.instance_id)
        .await?
        .ok_or_else(|| {
            info!(user_id, location_id = %code.location_id, "join: code refused, no person in the instance");
            ApiError::bad_request(
                "You can't join this unit with this code. Sign in with the email address you use for this organisation.",
            )
        })?;
    let location = first(db.get_locations(&[&code.location_id]).await?)
        .filter(|l| l.enabled)
        .ok_or_else(|| ApiError::bad_request("That unit is no longer available"))?;
    if db
        .get_location_member(&location.id, &person.id)
        .await?
        .is_some()
    {
        return Ok(location);
    }
    let now = crate::clock::now_sec();
    db.add_location_member(
        &db::LocationMember {
            location_id: location.id.clone(),
            person_id: person.id.clone(),
            user_id: user_id.to_string(),
            instance_id: location.instance_id.clone(),
            role: db::LocationRole::Member,
            created_at: now,
            updated_at: now,
        },
        Some(&person.id),
    )
    .await?;
    db.delete_location_join_request(&location.id, &person.id)
        .await?;
    info!(location_id = %location.id, person_id = %person.id, "join: joined with a code");
    Ok(location)
}

/// The instances the user can onboard to, by name, each with their person there if they
/// have one: the instances accepting their email's domain, and those they already have a
/// person in.
pub async fn onboarding<H: db::Handler>(
    db: &H,
    user_id: &str,
    email: &str,
) -> Result<Vec<(db::Instance, Option<db::Person>)>> {
    let mut instances = crate::signup::eligible_instances(db, email).await?;
    let known: Vec<String> = db
        .list_persons_for_user(user_id)
        .await?
        .into_iter()
        .map(|p| p.instance_id)
        .filter(|id| !instances.iter().any(|i| &i.id == id))
        .collect();
    instances.extend(db.get_instances(&known).await?.into_iter().flatten());
    instances.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.id.cmp(&b.id)));
    let mut out = Vec::with_capacity(instances.len());
    for instance in instances {
        let person = db
            .get_person_for_user_in_instance(user_id, &instance.id)
            .await?;
        out.push((instance, person));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    const DAY: u64 = 24 * 60 * 60;

    #[test]
    fn allows_up_to_the_limit_in_a_day() {
        let now = 10 * DAY;
        assert!(check_location_limit(&[], now).is_ok());
        assert!(check_location_limit(&[now - 10, now - 20], now).is_ok());
    }

    #[test]
    fn refuses_the_next_one() {
        let now = 10 * DAY;
        let err = check_location_limit(&[now - 10, now - 20, now - 30], now).unwrap_err();
        assert!(err.contains("at most 3 units a day"), "{err}");
    }

    #[test]
    fn older_creations_stop_counting() {
        let now = 10 * DAY;
        let old = now - DAY;
        assert!(check_location_limit(&[old, old - 5, now - 100], now).is_ok());
        assert!(check_location_limit(&[old + 1, old + 2, old + 3], now).is_err());
    }

    #[test]
    fn join_url_puts_the_token_in_the_fragment() {
        assert_eq!(
            join_url("https://tally.sdunster.com/", "abc"),
            "https://tally.sdunster.com/join#abc"
        );
        assert_eq!(
            join_url("http://localhost:5173", "abc"),
            "http://localhost:5173/join#abc"
        );
    }

    #[test]
    fn a_code_is_live_only_before_it_expires() {
        let code = db::LocationJoinCode {
            id: "x".into(),
            location_id: "l".into(),
            instance_id: "i".into(),
            created_by_person_id: "p".into(),
            created_at: 100,
            expires_at: 100 + JOIN_CODE_TTL_S,
        };
        assert!(is_live(&code, 100));
        assert!(is_live(&code, 100 + JOIN_CODE_TTL_S - 1));
        assert!(!is_live(&code, 100 + JOIN_CODE_TTL_S));
    }

    #[test]
    fn a_code_lasts_thirty_minutes() {
        assert_eq!(JOIN_CODE_TTL_S, 1800);
    }
}
