//! What a request's code needs to know about who is calling but can't take as an argument,
//! such as a notification producer far below a resolver, or the data layer recording who
//! made a change (`crate::dynamodb::audit`).

use crate::auth::{AuthInfo, Membership};

#[derive(Clone, Debug, Default)]
pub struct RequestContext {
    pub memberships: Vec<Membership>,
    pub ip: Option<String>,
    /// The signed-in user, if any.
    pub user_id: Option<String>,
    /// How they are connected: a first-party OAuth client's ID (`tally-app`, `tally-web`),
    /// `mcp` for any connected app (an MCP client registered dynamically), or `dev` for
    /// the local server's auth override.
    pub via: Option<String>,
}

impl RequestContext {
    pub fn for_request(auth: Option<&AuthInfo>, ip: Option<&str>) -> Self {
        match auth {
            Some(AuthInfo::Member {
                memberships,
                user_id,
                client_id,
                ..
            }) => Self {
                memberships: memberships.clone(),
                ip: ip.map(str::to_owned),
                user_id: Some(user_id.clone()),
                via: Some(via_label(client_id)),
            },
            None => Self {
                ip: ip.map(str::to_owned),
                ..Self::default()
            },
        }
    }
}

/// A short, stable name for the client a grant was made to. A dynamically registered
/// client's ID is a long self-verifying blob, so those are all `mcp`.
fn via_label(client_id: &str) -> String {
    let first_party = crate::oauth_clients::STATIC_CLIENTS
        .iter()
        .any(|c| c.client_id == client_id);
    if first_party || client_id == "dev" {
        client_id.to_string()
    } else {
        "mcp".to_string()
    }
}

tokio::task_local! {
    static CONTEXT: RequestContext;
}

/// Run `future` with `context` in scope.
pub async fn scope<F: std::future::Future>(context: RequestContext, future: F) -> F::Output {
    CONTEXT.scope(context, future).await
}

/// The person acting at `location_id` in the context in scope, if a member is. Used to
/// keep members from being notified of their own actions.
pub fn current_person_at(location_id: &str) -> Option<String> {
    CONTEXT
        .try_with(|c| {
            c.memberships
                .iter()
                .find(|m| m.location_id == location_id)
                .map(|m| m.person_id.clone())
        })
        .ok()
        .flatten()
}

/// Just the client IP of the context in scope.
pub fn current_ip() -> Option<String> {
    CONTEXT.try_with(|c| c.ip.clone()).ok().flatten()
}

/// Who is making a change, for the change history.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Actor {
    /// The member acting, at the location the change is at.
    pub person_id: Option<String>,
    /// The signed-in user, also set when they act somewhere they have no person (a
    /// super user).
    pub user_id: Option<String>,
    /// See [`RequestContext::via`].
    pub via: Option<String>,
    pub ip: Option<String>,
}

impl Actor {
    /// Nobody signed in: an operator command, a background job, a test.
    pub fn is_system(&self) -> bool {
        self.person_id.is_none() && self.user_id.is_none()
    }
}

/// Who is acting on `location_id` (if the change belongs to one) in the context in scope.
/// Outside any request, the system.
pub fn current_actor(location_id: Option<&str>) -> Actor {
    CONTEXT
        .try_with(|c| Actor {
            person_id: location_id.and_then(|loc| {
                c.memberships
                    .iter()
                    .find(|m| m.location_id == loc)
                    .map(|m| m.person_id.clone())
            }),
            user_id: c.user_id.clone(),
            via: c.via.clone(),
            ip: c.ip.clone(),
        })
        .unwrap_or_default()
}
