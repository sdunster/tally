# Database schema

DynamoDB, one table per entity, named `{DB_PREFIX}_{name}`. `src/bin/local-tables.rs` is the list of tables and indexes. Optional attributes are omitted rather than stored as Null.

Tool tables (`task`, `task_list`, `note`, `note_folder`, `map_pin`, `map_layer`, `calendar`, `calendar_event`, `meeting`, `agenda_item`, `equipment`, `equipment_log`, `equipment_reservation`, `on_call_role`, `shared_contact`, `location_share`, `notification`, `photo`, `asset`, `asset_ref`, `note_ref`) keep the shapes they had in SESLogin, Tally's original backend, so data could be copied across. See `SCHEMA.md` in that repo. Every person ID in them is a `person` row here.

Nothing here comes from NSW SES: there is no member directory, member number or official unit list. A person is someone who signed in, with the name they typed; a location is a unit someone created, with the name they gave it.

## Who can use what

```
instance 1─* location 1─* location_member *─1 person *─1 user
                instance 1─* person
```

A user has at most one person per instance, and a person belongs to locations only in that instance. A location is in exactly one instance, so a request naming a location names its instance too. OAuth tokens belong to the user and span instances.

### `instance`

`id` (PK), `name`, `features`, `signup_email_domains`, `join_instructions`, `created_at`, `updated_at`. NSW SES has the fixed ID `nsw-ses` (`cli seed-nsw-ses`). The demo instance, `demo`, is made by `seed-demo` (see `demo/README.md`).

`features` is a list of the optional parts of Tally the instance turns on: `SIGN_IN`, `WIFI` and `CONTACT_SYNC`. Absent means none, which is how a new instance starts. Set with `setInstanceFeatures` or `cli set-instance-features`. Names the API doesn't know are ignored when read.

`signup_email_domains` is a list of lowercased email domains whose owners may sign in and make a person here without an invite (`src/signup.rs`). A domain matches only exactly, so `x.ses.nsw.gov.au` doesn't match `ses.nsw.gov.au`. Absent means none. Set with `cli set-instance-signup-domains`. `join_instructions` is the text the web join page shows (`TallyInstance.joinInstructions`); absent shows a generic line. Set with `cli set-instance-join-instructions`.

### `user`

The sign-in account. Passkeys and OAuth grants are bound to it.

`id` (PK), `email`, `email_key` (normalised; GSI `email_key-index`), `enabled`, `super`, `is_dev`, `created_at`, `updated_at`.

Rows with an `id` of `email#<email_key>` have no other attributes. They exist only to reserve an email: `create_user` writes one in the same transaction as the user.

### `person`

A user within an instance: the name they entered, and later any other contact details they add. Everything recorded as done by someone (`created_by`, assignees, notification inboxes) is a person ID.

`id` (PK), `user_id` (GSI `user_id-index`), `instance_id`, `name`, `created_at`, `updated_at`, `deleted`.

Rows with an `id` of `user_instance#<user_id>#<instance_id>` reserve the user's one person in that instance, as the `email#` rows do. They also hold that person's `person_id` (older ones don't), and are read consistently by `get_person_for_user_in_instance`: a person with no unit isn't in anyone's memberships, and the `user_id-index` can lag a person made a moment ago.

### `location`

A unit: a name typed in by a person, and its settings.

`id` (PK), `instance_id` (GSI `instance_id-index`), `name`, `enabled`, `created_by_person_id` (only for a unit someone made with `createMyLocation`, which limits them to three a day), `created_at`, `updated_at`, and `sop_note_*`, the note linked as the unit's SOP for each Tally screen.

### `location_member`

Who belongs to a location. `user_id` and `instance_id` are copied from the person, so one query finds everything a user can use; this is read on every request.

`location_id` (PK), `person_id` (SK), `user_id` (GSI `user_id-index`, SK `location_id`), `instance_id`, `role` (`ADMIN` or `MEMBER`), `created_at`, `updated_at`.

### `location_invite`

An emailed invitation. `id` is the SHA-256 of the token in the link, so the token is never stored. See `src/invites.rs`.

`id` (PK), `location_id` (GSI `location_id-index`), `instance_id`, `email`, `email_key` (GSI `email_key-index`), `role`, `invited_by_person_id`, `created_at`, `expires_at` (TTL).

### `location_join_code`

A join code, shown by a unit's Admin as a QR code. Anyone with a person in the unit's instance who holds it joins as a Member. `id` is the SHA-256 of the token in the link, so the token is never stored. Each lasts 30 minutes and many can be live at once. See `src/join.rs`.

`id` (PK), `location_id` (GSI `location_id-index`), `instance_id`, `created_by_person_id`, `created_at`, `expires_at` (TTL). The TTL lags, so readers check `expires_at` too.

### `location_join_request`

Someone's request to join a location, until an Admin approves or declines it, or they cancel. `user_id` and `instance_id` are copied from the person, as in `location_member`.

`location_id` (PK), `person_id` (SK), `user_id` (GSI `user_id-index`, SK `location_id`), `instance_id`, `created_at`.

## Sign-in state

`login_code`, `webauthn_credential` (owner is always `user_id`), `ephemeral_state` and `oauth_grant` (`user_id`, GSI `user_id-index`) with the same shapes as in SESLogin.

## Tools new in Tally

### `availability`

A member's answer to "can the unit call on you?" for one date at one location, for its day and its night. A member who hasn't answered has no row, and taking an answer back deletes it. See `src/availability.rs`.

`location_id` (PK), `sk` (SK: `<date>#<person_id>`, so one query reads a location's answers for a range of dates), `person_id`, `date` (`YYYY-MM-DD`, as the member's phone sees it), `day` and `night` (`AVAILABLE`, `IF_NEEDED` or `UNAVAILABLE`; absent for no answer), `note` (one line), `updated_at`, `expires_at` (TTL: 30 days after the date).

Rows of someone who has left the location stay until the TTL takes them; readers leave them out.
