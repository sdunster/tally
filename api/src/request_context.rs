//! What a request's code needs to know about who is calling but can't take as an argument,
//! such as a notification producer far below a resolver.

use crate::auth::{AuthInfo, Membership};

#[derive(Clone, Debug, Default)]
pub struct RequestContext {
    pub memberships: Vec<Membership>,
    pub ip: Option<String>,
}

impl RequestContext {
    pub fn for_request(auth: Option<&AuthInfo>, ip: Option<&str>) -> Self {
        Self {
            memberships: match auth {
                Some(AuthInfo::Member { memberships, .. }) => memberships.clone(),
                None => Vec::new(),
            },
            ip: ip.map(str::to_owned),
        }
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
