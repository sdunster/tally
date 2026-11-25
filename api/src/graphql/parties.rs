//! Parties in the API: who a task, reservation, on-call role or agenda topic names. A
//! party is one of the unit's members, one of the unit's own shared contacts, or free
//! text (see [`crate::parties`] for the rules). Each of those records takes a list (or
//! one) of [`PartyInput`] and shows them as [`Party`], beside its older member-only
//! fields, which still work and show only the members.

use anyhow::Result;
use async_graphql::{Context, Enum, ID, OneofObject, SimpleObject};
use std::sync::Arc;

use super::error::ApiError;
use super::on_call::{check_people, load_people};
use crate::app::{App, HasDb};
use crate::db::{self, Handler, Party as DbParty, SharedContactStore};
use crate::parties as rules;

/// Someone to name on a task, reservation, on-call role or agenda topic: exactly one of
/// a member of the unit (`personId`), one of the unit's own shared contacts
/// (`contactId`), or free text (`text`: one line, such as "Council", at most 200
/// characters).
#[derive(OneofObject, Clone, Debug)]
pub enum PartyInput {
    PersonId(ID),
    ContactId(ID),
    Text(String),
}

/// What kind of party it is.
#[derive(Enum, Copy, Clone, Debug, PartialEq, Eq)]
pub enum PartyKind {
    /// One of the unit's members; `id` is their person ID.
    Member,
    /// One of the unit's shared contacts; `id` is the contact's ID.
    Contact,
    /// Free text; `id` is null.
    Text,
}

/// Someone a task, reservation, on-call role or agenda topic names, as shown. Members
/// and contacts deleted since are left out of lists (and a single one reads as null).
#[derive(SimpleObject, Clone, Debug)]
pub struct Party {
    pub kind: PartyKind,
    /// The member's person ID or the contact's ID; null for text.
    pub id: Option<ID>,
    /// The member's or contact's name, or the text.
    pub name: String,
}

/// The inputs as stored parties, each text checked. Repeats are dropped later.
pub fn from_inputs(inputs: &[PartyInput]) -> Result<Vec<DbParty>> {
    inputs
        .iter()
        .map(|i| {
            Ok(match i {
                PartyInput::PersonId(id) => DbParty::Person(id.0.clone()),
                PartyInput::ContactId(id) => DbParty::Contact(id.0.clone()),
                PartyInput::Text(t) => {
                    DbParty::Text(rules::validate_text(t).map_err(ApiError::bad_request)?)
                }
            })
        })
        .collect()
}

/// Check that the parties being named on something at `location_id` exist: each member
/// must belong to the location (as [`check_people`] checks) and each contact must be
/// one of its own live shared contacts. Those in `already`, named before this write,
/// may stay even if they have since been deleted or left.
pub async fn check(
    db: &impl Handler,
    location_id: &str,
    parties: &[DbParty],
    already: &[DbParty],
) -> Result<()> {
    let new: Vec<&DbParty> = parties.iter().filter(|p| !already.contains(p)).collect();
    let people: Vec<&str> = new.iter().filter_map(|p| p.person_id()).collect();
    check_people(db, location_id, &people, &[]).await?;
    let contacts: Vec<&str> = new
        .iter()
        .filter_map(|p| match p {
            DbParty::Contact(id) => Some(id.as_str()),
            _ => None,
        })
        .collect();
    if contacts.is_empty() {
        return Ok(());
    }
    let found = db.get_shared_contacts(&contacts).await?;
    for (id, contact) in contacts.iter().zip(found) {
        if !contact
            .is_some_and(|c| c.deleted.is_none() && c.location_id.as_deref() == Some(location_id))
        {
            return Err(ApiError::not_found("Contact", id).into());
        }
    }
    Ok(())
}

/// The parties stored as `people` and `others`, to show: members by name, then contacts
/// by name, then texts as written. Deleted members and contacts are left out.
pub async fn load<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    people: &[String],
    others: &db::Others,
) -> Result<Vec<Party>> {
    let mut members = load_people::<A>(ctx, people).await?;
    members.sort_by_cached_key(|p| (p.rec.name.to_lowercase(), p.rec.id.clone()));
    let mut contacts: Vec<db::SharedContact> = if others.contact_ids.is_empty() {
        vec![]
    } else {
        let app = ctx.data_unchecked::<Arc<A>>();
        app.db()
            .get_shared_contacts(&others.contact_ids)
            .await?
            .into_iter()
            .flatten()
            .filter(|c| c.deleted.is_none())
            .collect()
    };
    contacts.sort_by_cached_key(|c| (c.name.to_lowercase(), c.id.clone()));
    Ok(members
        .into_iter()
        .map(|p| Party {
            kind: PartyKind::Member,
            id: Some(ID(p.rec.id.clone())),
            name: p.rec.name.clone(),
        })
        .chain(contacts.into_iter().map(|c| Party {
            kind: PartyKind::Contact,
            id: Some(ID(c.id)),
            name: c.name,
        }))
        .chain(others.texts.iter().map(|t| Party {
            kind: PartyKind::Text,
            id: None,
            name: t.clone(),
        }))
        .collect())
}

/// One stored party, to show; null if it is a member or contact deleted since.
pub async fn load_one<A: App + HasDb + Send + Sync + 'static>(
    ctx: &Context<'_>,
    party: &DbParty,
) -> Result<Option<Party>> {
    let (people, others) = rules::split(std::slice::from_ref(party));
    Ok(load::<A>(ctx, &people, &others).await?.into_iter().next())
}

/// The names of the parties, joined with ", " for one line of text.
pub fn names(parties: &[Party]) -> String {
    parties
        .iter()
        .map(|p| p.name.as_str())
        .filter(|n| !n.is_empty())
        .collect::<Vec<_>>()
        .join(", ")
}

/// A request that names parties both the old way (by person ID) and the new way.
pub fn both_given(old: &str, new: &str) -> anyhow::Error {
    ApiError::bad_request(format!("Give `{old}` or `{new}`, not both")).into()
}
