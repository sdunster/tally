//! Availability: members saying when their unit can call on them, by day and by night,
//! used by the Tally app. The rules are in [`crate::availability`]; storage is described
//! in SCHEMA.md. This module holds the GraphQL types and the bodies of the
//! `TallyLocation.availability` field and the `setMyAvailability` and
//! `requestAvailability` mutations, which `tally.rs` and `mutations.rs` call through
//! thin resolvers.
//!
//! Access is [`require_availability_access`] on the location: any member who can use
//! the unit in Tally sees everyone's answers there. A member only ever changes their
//! own. Asking the unit for its availability is for its Admins.

use anyhow::Result;
use async_graphql::{Context, Enum, ID, SimpleObject};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use super::auth::{require_availability_access, require_location_admin};
use super::error::ApiError;
use crate::app::{App, HasDb};
use crate::availability;
use crate::db::{self, Handler};
use crate::notifications::{Audience, NewNotification, notify};

/// What a member says about a day or a night.
#[derive(Enum, Copy, Clone, Debug, Eq, PartialEq)]
pub enum AvailabilityStatus {
    Available,
    /// Can come if the unit is short.
    IfNeeded,
    Unavailable,
}

impl From<db::AvailabilityStatus> for AvailabilityStatus {
    fn from(s: db::AvailabilityStatus) -> Self {
        match s {
            db::AvailabilityStatus::Available => Self::Available,
            db::AvailabilityStatus::IfNeeded => Self::IfNeeded,
            db::AvailabilityStatus::Unavailable => Self::Unavailable,
        }
    }
}

impl From<AvailabilityStatus> for db::AvailabilityStatus {
    fn from(s: AvailabilityStatus) -> Self {
        match s {
            AvailabilityStatus::Available => Self::Available,
            AvailabilityStatus::IfNeeded => Self::IfNeeded,
            AvailabilityStatus::Unavailable => Self::Unavailable,
        }
    }
}

/// A member's answer for one date at a unit.
#[derive(SimpleObject, Clone, Debug)]
pub struct Availability {
    /// Whose answer it is; `TallyLocation.members` has the same IDs.
    pub person_id: ID,
    pub name: String,
    /// Whether it is the caller's own.
    pub is_mine: bool,
    /// The date, `YYYY-MM-DD`.
    pub date: String,
    /// Null for no answer.
    pub day: Option<AvailabilityStatus>,
    pub night: Option<AvailabilityStatus>,
    /// One line, e.g. "after 2pm"; empty when there is none.
    pub note: String,
    /// When they last changed it (Unix seconds).
    pub updated_at: i64,
}

fn present(rec: db::Availability, name: String, caller: Option<&str>) -> Availability {
    Availability {
        is_mine: caller == Some(rec.person_id.as_str()),
        person_id: ID(rec.person_id),
        name,
        date: availability::format_date(rec.date),
        day: rec.day.map(Into::into),
        night: rec.night.map(Into::into),
        note: rec.note,
        updated_at: rec.updated_at as i64,
    }
}

fn bad_request(message: String) -> anyhow::Error {
    ApiError::bad_request(message).into()
}

/// The names of a location's current members who are not deleted, by person ID.
async fn member_names(db: &impl Handler, location_id: &str) -> Result<HashMap<String, String>> {
    let members = db.list_location_members(location_id).await?;
    let ids: Vec<&str> = members.iter().map(|m| m.person_id.as_str()).collect();
    Ok(db
        .get_persons(&ids)
        .await?
        .into_iter()
        .flatten()
        .filter(|p| p.deleted.is_none())
        .map(|p| (p.id, p.name.trim().to_string()))
        .collect())
}

/// `TallyLocation.availability`: the answers of the unit's current members for the
/// dates `from` to `to`, by date, then name.
pub(super) async fn location_availability<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    location_id: &str,
    from: &str,
    to: &str,
) -> Result<Vec<Availability>> {
    require_availability_access(ctx, location_id)?;
    let (from, to) = availability::validate_range(from, to).map_err(bad_request)?;
    let app = ctx.data_unchecked::<Arc<A>>();
    let (rows, names) = tokio::try_join!(
        async { Ok(app.db().list_availability(location_id, from, to).await?) },
        member_names(app.db(), location_id),
    )?;
    let caller = super::tally::member_id(ctx, location_id);
    // Someone who has left the unit keeps their rows until they lapse; leave them out.
    let mut answers: Vec<Availability> = rows
        .into_iter()
        .filter_map(|rec| {
            let name = names.get(&rec.person_id)?.clone();
            Some(present(rec, name, caller))
        })
        .collect();
    answers.sort_by(|a, b| {
        (&a.date, a.name.to_lowercase(), &a.person_id.0).cmp(&(
            &b.date,
            b.name.to_lowercase(),
            &b.person_id.0,
        ))
    });
    Ok(answers)
}

pub(super) struct SetMyAvailabilityArgs {
    pub location_id: ID,
    pub date: String,
    pub day: Option<AvailabilityStatus>,
    pub night: Option<AvailabilityStatus>,
    pub note: Option<String>,
}

/// `setMyAvailability`: replace the caller's answer for a date. With no day, night or
/// note it is removed, and comes back with all three empty.
pub(super) async fn set_my_availability<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    args: SetMyAvailabilityArgs,
) -> Result<Availability> {
    require_availability_access(ctx, &args.location_id)?;
    let person_id = super::tally::member_id(ctx, &args.location_id)
        .ok_or_else(|| ApiError::forbidden("Availability is only available in Tally"))?;
    let now = crate::clock::now_sec();
    let date = availability::validate_date(&args.date, now).map_err(bad_request)?;
    let note =
        availability::validate_note(args.note.as_deref().unwrap_or("")).map_err(bad_request)?;
    let rec = db::Availability {
        location_id: args.location_id.to_string(),
        person_id: person_id.to_string(),
        date,
        day: args.day.map(Into::into),
        night: args.night.map(Into::into),
        note,
        updated_at: now,
        expires_at: availability::expires_at(date),
    };
    if availability::is_blank(rec.day, rec.night, &rec.note) {
        app.db()
            .delete_availability(&rec.location_id, date, person_id)
            .await?;
    } else {
        app.db().put_availability(&rec).await?;
    }
    let name = super::tally::member_name::<A>(ctx, Some(person_id))
        .await?
        .unwrap_or_default();
    Ok(present(rec, name, Some(person_id)))
}

/// `requestAvailability`: notify every member of the unit who has not answered for
/// `date`, day or night, asking them to. Admins only. Returns how many were asked.
pub(super) async fn request_availability<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    app: &A,
    location_id: &str,
    date: &str,
) -> Result<i32> {
    require_location_admin(ctx, location_id)?;
    let caller = super::tally::member_id(ctx, location_id)
        .ok_or_else(|| ApiError::forbidden("Only a location admin can do that"))?;
    let date = availability::validate_date(date, crate::clock::now_sec()).map_err(bad_request)?;
    let (rows, names) = tokio::try_join!(
        async { Ok(app.db().list_availability(location_id, date, date).await?) },
        member_names(app.db(), location_id),
    )?;
    let answered: HashSet<&str> = rows
        .iter()
        .filter(|r| r.day.is_some() || r.night.is_some())
        .map(|r| r.person_id.as_str())
        .collect();
    let mut to_ask: Vec<String> = names
        .keys()
        .filter(|id| id.as_str() != caller && !answered.contains(id.as_str()))
        .cloned()
        .collect();
    to_ask.sort();
    if to_ask.is_empty() {
        return Ok(0);
    }
    let asked = to_ask.len() as i32;
    let asker = names.get(caller).filter(|n| !n.is_empty());
    let title = format!("Are you available {}?", availability::describe_date(date));
    let body = match asker {
        Some(name) => format!("{name} asked the unit to say who is available."),
        None => "Your unit asked who is available.".to_string(),
    };
    notify(
        app,
        NewNotification::new("availability", "availability.requested", &title)
            .location(location_id)
            .body(&body)
            .target(
                "availability",
                &format!("{location_id}:{}", availability::format_date(date)),
            ),
        Audience::Members(to_ask),
    )
    .await;
    Ok(asked)
}
