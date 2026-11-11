//! Who may sign up without an invite: an instance lists the email domains its people
//! use (`signup_email_domains`, set with `cli set-instance-signup-domains`), and anyone
//! with an email at one of them may sign in, make their person there ([`crate::join`])
//! and then create or join a unit.
//!
//! The email is only proven by the sign-in code, so a domain is only as trustworthy as
//! its inbox: list only domains whose mail the organisation controls.

use std::collections::BTreeSet;

use crate::db;

/// The domain of `email`: what follows the last `@`, trimmed and lowercased. `None` when
/// there is no `@` or nothing after it.
pub fn email_domain(email: &str) -> Option<String> {
    let (_, domain) = email.trim().rsplit_once('@')?;
    let domain = domain.trim().to_lowercase();
    (!domain.is_empty()).then_some(domain)
}

/// Whether `email`'s domain is exactly one of `domains`. A subdomain
/// (`x.ses.nsw.gov.au`) or a longer name that merely starts or ends like one
/// (`ses.nsw.gov.au.evil.com`) is not.
pub fn domain_matches(domains: &BTreeSet<String>, email: &str) -> bool {
    email_domain(email).is_some_and(|d| domains.iter().any(|allowed| allowed.to_lowercase() == d))
}

/// The instances `email` may sign up to, by name.
pub async fn eligible_instances<H: db::Handler>(
    db: &H,
    email: &str,
) -> db::Result<Vec<db::Instance>> {
    let mut instances: Vec<db::Instance> = db
        .list_instances()
        .await?
        .into_iter()
        .filter(|i| domain_matches(&i.signup_email_domains, email))
        .collect();
    instances.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.id.cmp(&b.id)));
    Ok(instances)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn nsw() -> BTreeSet<String> {
        [
            "ses.nsw.gov.au",
            "one.ses.nsw.gov.au",
            "member.ses.nsw.gov.au",
        ]
        .into_iter()
        .map(String::from)
        .collect()
    }

    #[test]
    fn matches_each_listed_domain() {
        for email in [
            "sam@ses.nsw.gov.au",
            "sam@one.ses.nsw.gov.au",
            "sam@member.ses.nsw.gov.au",
        ] {
            assert!(domain_matches(&nsw(), email), "{email}");
        }
    }

    #[test]
    fn ignores_case_and_surrounding_space() {
        assert!(domain_matches(&nsw(), "  Sam.Smith@MEMBER.SES.NSW.GOV.AU "));
    }

    #[test]
    fn uses_the_part_after_the_last_at() {
        assert!(domain_matches(&nsw(), "\"a@evil.com\"@ses.nsw.gov.au"));
        assert!(!domain_matches(&nsw(), "sam@ses.nsw.gov.au@evil.com"));
    }

    #[test]
    fn rejects_lookalikes() {
        for email in [
            "sam@x.ses.nsw.gov.au",
            "sam@ses.nsw.gov.au.evil.com",
            "sam@evilses.nsw.gov.au",
            "sam@nsw.gov.au",
            "sam@gmail.com",
            "sam@",
            "sam",
            "",
        ] {
            assert!(!domain_matches(&nsw(), email), "{email}");
        }
    }

    #[test]
    fn no_domains_matches_nobody() {
        assert!(!domain_matches(&BTreeSet::new(), "sam@ses.nsw.gov.au"));
    }
}
