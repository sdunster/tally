//! Deleting your own account: `deleteMyAccount`.
//!
//! What goes: the user and the row reserving their email (so the email can sign up
//! again from scratch), every passkey and signed-in device, their memberships and
//! pending join requests, any location they are sharing, and the name on each of their
//! persons. The person rows stay, marked deleted and nameless, because the units' shared
//! records (tasks they made, reservations, meeting minutes) name them by person ID and
//! already show a deleted member as gone. Those records belong to the unit, not to the
//! user, so they stay. Notifications lapse by themselves (TTL).
//!
//! It refuses while the user is the only Admin of a unit that still has other members:
//! the unit would be left with nobody to run it, which `removeLocationMember` refuses
//! too. A unit with no other members is simply left empty.
//!
//! Each step can be repeated, and the user row goes last, so a failure part way leaves
//! the user signed in to try again.

use anyhow::Result;
use async_graphql::Context;
use std::collections::BTreeSet;

use super::error::ApiError;
use crate::app::HasDb;
use crate::auth::AuthInfo;
use crate::db::{self, AuthStore, JoinStore, LocateStore, LocationStore, PasskeyOwner, UserStore};

/// Body of `deleteMyAccount`.
pub(super) async fn delete_my_account<A: HasDb>(ctx: &Context<'_>, app: &A) -> Result<bool> {
    let user_id = match ctx.data_opt::<AuthInfo>() {
        Some(AuthInfo::Member { user_id, .. }) => user_id.clone(),
        None => return Err(ApiError::forbidden("Only available in Tally").into()),
    };
    let db = app.db();
    let user = db
        .get_users(&[&user_id])
        .await?
        .into_iter()
        .next()
        .flatten()
        .ok_or_else(|| ApiError::not_found("User", &user_id))?;

    // Read memberships fresh rather than from the token, which may be a moment stale.
    let memberships = db.list_memberships_for_user(&user_id).await?;
    refuse_if_only_admin(app, &memberships).await?;

    for m in &memberships {
        db.delete_location_member(&m.location_id, &m.person_id)
            .await?;
    }
    for r in db.list_join_requests_for_user(&user_id).await? {
        db.delete_location_join_request(&r.location_id, &r.person_id)
            .await?;
    }

    // The person index can lag, so take person IDs from the memberships as well.
    let mut person_ids: BTreeSet<String> = db
        .list_persons_for_user(&user_id)
        .await?
        .into_iter()
        .map(|p| p.id)
        .collect();
    person_ids.extend(memberships.iter().map(|m| m.person_id.clone()));
    let person_ids: Vec<String> = person_ids.into_iter().collect();
    for person in db.get_persons(&person_ids).await?.into_iter().flatten() {
        if person.user_id != user_id {
            continue;
        }
        db.delete_location_share(&person.id).await?;
        db.erase_person(&person).await?;
    }

    for passkey in db
        .list_webauthn_credentials_by_owner(&PasskeyOwner::User(user_id.clone()))
        .await?
    {
        db.delete_webauthn_credential(&passkey.id).await?;
    }
    // Every device, this one included: its access token stops working at its next use.
    for grant in db.list_oauth_grants_by_user(&user_id).await? {
        db.delete_oauth_grant(&grant.id).await?;
    }
    // And no more pushes to any of them.
    crate::push::forget_user(db, &user_id).await?;

    db.delete_user(&user).await?;
    tracing::info!(
        user_id = %user_id,
        persons = person_ids.len(),
        memberships = memberships.len(),
        "tally: account deleted"
    );
    Ok(true)
}

/// Refuse while the user is the only Admin of a unit that has anyone else in it, naming
/// those units so they know whom to hand over.
async fn refuse_if_only_admin<A: HasDb>(app: &A, memberships: &[db::LocationMember]) -> Result<()> {
    let mut stranded = Vec::new();
    for m in memberships
        .iter()
        .filter(|m| m.role == db::LocationRole::Admin)
    {
        let members = app.db().list_location_members(&m.location_id).await?;
        let others = members.iter().filter(|o| o.person_id != m.person_id);
        let mut others = others.peekable();
        if others.peek().is_none() {
            continue;
        }
        if !others.any(|o| o.role == db::LocationRole::Admin) {
            stranded.push(m.location_id.clone());
        }
    }
    if stranded.is_empty() {
        return Ok(());
    }
    let mut names: Vec<String> = app
        .db()
        .get_locations(&stranded)
        .await?
        .into_iter()
        .flatten()
        .map(|l| l.name)
        .collect();
    names.sort();
    Err(ApiError::bad_request(only_admin_message(&names)).into())
}

fn only_admin_message(names: &[String]) -> String {
    let units = match names {
        [] => "a unit".to_string(),
        [one] => one.clone(),
        [init @ .., last] => format!("{} and {last}", init.join(", ")),
    };
    format!(
        "You're the only admin of {units}. Make someone else an admin, or remove the \
         other members, before deleting your account."
    )
}

#[cfg(test)]
mod tests {
    use super::only_admin_message;

    #[test]
    fn names_the_units() {
        let s = |v: &[&str]| v.iter().map(|x| x.to_string()).collect::<Vec<_>>();
        assert!(
            only_admin_message(&s(&["Hornsby"])).starts_with("You're the only admin of Hornsby.")
        );
        assert!(
            only_admin_message(&s(&["A", "B", "C"]))
                .starts_with("You're the only admin of A, B and C.")
        );
        assert!(only_admin_message(&[]).starts_with("You're the only admin of a unit."));
    }
}
