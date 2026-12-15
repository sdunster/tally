//! Users (a sign-in identity) and people (a user within one instance).

use super::*;

/// An account: the email someone signs in with, and what their passkeys are bound to.
/// A user acts through a [`Person`] in each instance they have access to.
#[derive(Clone, Debug, PartialEq)]
pub struct User {
    pub id: String,
    pub email: String,
    pub enabled: bool,
    /// May manage instances and locations, and write instance-wide contacts.
    pub is_super: bool,
    /// Offered the app's environment picker.
    pub is_dev: bool,
    pub created_at: u64,
    pub updated_at: u64,
}

impl HasID for User {
    fn id(&self) -> &str {
        &self.id
    }
}

/// What can change on a [`User`]. `None` leaves a flag alone.
#[derive(Clone, Copy, Debug, Default)]
pub struct UserUpdate {
    pub enabled: Option<bool>,
    pub is_super: Option<bool>,
    pub is_dev: Option<bool>,
}

/// What can change in a person's own details. `None` leaves a field alone; a mobile of
/// `Some(None)` removes it.
#[derive(Clone, Copy, Debug, Default)]
pub struct PersonUpdate<'a> {
    pub name: Option<&'a str>,
    pub mobile: Option<Option<&'a str>>,
}

/// A user within one instance, with the name they entered there. A user has at most one
/// per instance (enforced by [`Handler::create_person`]). Everything a member does
/// records this ID.
#[derive(Clone, Debug, PartialEq)]
pub struct Person {
    pub id: String,
    pub user_id: String,
    pub instance_id: String,
    pub name: String,
    /// Their mobile number, as they entered it, shared with the members of their units.
    pub mobile: Option<String>,
    pub created_at: u64,
    pub updated_at: u64,
    pub deleted: Option<u64>,
}

impl HasID for Person {
    fn id(&self) -> &str {
        &self.id
    }
}

pub trait UserStore: Sync {
    fn get_users<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<User>>>> + Send;

    /// The ID of the user with this email (compared as [`email_key`]), if any.
    fn get_user_id_by_email(
        &self,
        email: &str,
    ) -> impl Future<Output = Result<Option<String>>> + Send;

    /// Fails with [`Error::Conflict`] if a user already has this email.
    fn create_user(&self, email: &str, is_super: bool)
    -> impl Future<Output = Result<User>> + Send;

    fn update_user(&self, id: &str, change: UserUpdate) -> impl Future<Output = Result<()>> + Send;

    fn get_persons<T: AsRef<str> + Sync>(
        &self,
        ids: &[T],
    ) -> impl Future<Output = Result<Vec<Option<Person>>>> + Send;

    /// Fails with [`Error::Conflict`] if the user already has a person in the instance.
    fn create_person(
        &self,
        user_id: &str,
        instance_id: &str,
        name: &str,
    ) -> impl Future<Output = Result<Person>> + Send;

    /// The user's live person in the instance, read consistently: one made a moment ago
    /// is found, which [`list_persons_for_user`](Self::list_persons_for_user) (an index)
    /// may not show yet.
    fn get_person_for_user_in_instance(
        &self,
        user_id: &str,
        instance_id: &str,
    ) -> impl Future<Output = Result<Option<Person>>> + Send;

    /// Every live person the user has, one per instance.
    fn list_persons_for_user(
        &self,
        user_id: &str,
    ) -> impl Future<Output = Result<Vec<Person>>> + Send;

    /// Change a person's own details, recording a `member` event in each unit they
    /// belong to, with the values left out (the history is kept forever, and these go
    /// when the account does). Returns false when nothing changed.
    fn update_person(
        &self,
        id: &str,
        change: PersonUpdate<'_>,
    ) -> impl Future<Output = Result<bool>> + Send;

    /// Mark the person deleted and forget their name, for a user deleting their account.
    /// The row stays, so what they did still names a person ID (shown as a deleted
    /// member); its guard row goes. Doing it twice is harmless.
    fn erase_person(&self, person: &Person) -> impl Future<Output = Result<()>> + Send;

    /// Delete the user and the row reserving their email, so the email can sign up
    /// afresh. Their persons, memberships and credentials are the caller's to remove
    /// first. A user already gone is not an error.
    fn delete_user(&self, user: &User) -> impl Future<Output = Result<()>> + Send;
}
