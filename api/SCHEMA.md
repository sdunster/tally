# Database schema

DynamoDB, one table per entity, named `{DB_PREFIX}_{name}`. `src/bin/local-tables.rs` is the list of tables and indexes. Optional attributes are omitted rather than stored as Null.

Tool tables (`task`, `task_list`, `note`, `note_folder`, `map_pin`, `map_layer`, `calendar`, `calendar_event`, `meeting`, `agenda_item`, `equipment`, `equipment_reservation`, `on_call_role`, `shared_contact`, `location_share`, `notification`, `photo`, `asset`, `asset_ref`, `note_ref`) keep the shapes they had in SESLogin, Tally's original backend, so data could be copied across. See `SCHEMA.md` in that repo. Every person ID in them is a `person` row here.

Since then, tasks, equipment reservations, on-call roles and agenda items can also name the location's own shared contacts and free-text names ("parties"; see `src/parties.rs`), beside the members they always held by person ID:

- `task`: `assignee_contact_ids` (SS) and `assignee_texts` (L of S), beside `assignee_ids`.
- `equipment_reservation`: `reserved_for_contact_ids` (SS) and `reserved_for_texts` (L of S), beside `reserved_for_person_ids`. Older rows keep their one text in `reserved_for_text`, read as a one-item `reserved_for_texts` and removed by the next save.
- `on_call_role`: the primary is one of `primary_person_id`, `primary_contact_id` or `primary_text`; `secondary_contact_ids` (SS) and `secondary_texts` (L of S) sit beside `secondary_person_ids`.
- `agenda_item`: the presenter is one of `presenter_id` (a person), `presenter_contact_id` or `presenter_text`. One with no presenter has an empty `presenter_text`, since versions from before presenters were optional can't read an item with none of them.

An `agenda_item` also links calendar events and equipment reservations: `calendar_event_ids` and `reservation_ids` (lists in the order shown, at most 10 of each), kept as `task_ids`, `equipment_ids` and `on_call_role_ids` are: with no reverse index, so one may name something deleted since. An event is linked as a whole; which occurrence of a repeating one to show is worked out from when the meeting starts.

Search (`Query.search`, `src/graphql/search.rs`) reads a unit's records newest first. `task` and `agenda_item` have a `location_id-created_at-index` for it, as their other indexes hold only open tasks, or one meeting's topics.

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

`id` (PK), `user_id` (GSI `user_id-index`), `instance_id`, `name`, `mobile` (the number they share with the members of their units; absent when none), `v`, `created_at`, `updated_at`, `deleted`.

A change to `name` or `mobile` (`update_person`) writes a `member` event in each unit the person belongs to, in the same transaction and conditional on `v`, with the values hidden (see `audit_event`). Rows from before `v` are read as version 1.

When a user deletes their account (`deleteMyAccount`, `src/graphql/account.rs`), each of their persons is kept with `deleted` set and `name` and `mobile` removed, and its guard row below is deleted, so records naming the person ID show a deleted member. The `user` row and its `email#` row are deleted.

Rows with an `id` of `user_instance#<user_id>#<instance_id>` reserve the user's one person in that instance, as the `email#` rows do. They also hold that person's `person_id` (older ones don't), and are read consistently by `get_person_for_user_in_instance`: a person with no unit isn't in anyone's memberships, and the `user_id-index` can lag a person made a moment ago.

### `location`

A unit: a name typed in by a person, and its settings.

`id` (PK), `instance_id` (GSI `instance_id-index`), `name`, `enabled`, `created_by_person_id` (only for a unit someone made with `createMyLocation`, which limits them to three a day), `created_at`, `updated_at`, and `sop_note_*`, the note linked as the unit's SOP for each Tally screen.

### `location_member`

Who belongs to a location. `user_id` and `instance_id` are copied from the person, so one query finds everything a user can use; this is read on every request.

`location_id` (PK), `person_id` (SK), `user_id` (GSI `user_id-index`, SK `location_id`), `instance_id`, `role` (`ADMIN` or `MEMBER`), `v`, `created_at`, `updated_at`.

Every change is recorded in `audit_event` as a `member` event: `joined`, `role_changed` and `removed` (an Admin removing someone, someone leaving, or an account being deleted). Rows from before `v` are read as version 1.

### `location_invite`

An emailed invitation. `id` is the SHA-256 of the token in the link, so the token is never stored. See `src/invites.rs`.

`id` (PK), `location_id` (GSI `location_id-index`), `instance_id`, `email`, `email_key` (GSI `email_key-index`), `role`, `invited_by_person_id`, `created_at`, `expires_at` (TTL).

### `location_join_code`

A join code, shown by a unit's Admin as a QR code. Anyone with a person in the unit's instance who holds it joins as a Member. `id` is the SHA-256 of the token in the link, so the token is never stored. Each lasts 30 minutes and many can be live at once. See `src/join.rs`.

`id` (PK), `location_id` (GSI `location_id-index`), `instance_id`, `created_by_person_id`, `created_at`, `expires_at` (TTL). The TTL lags, so readers check `expires_at` too.

### `location_join_request`

Someone's request to join a location, until an Admin approves or declines it, or they cancel. `user_id` and `instance_id` are copied from the person, as in `location_member`.

`location_id` (PK), `person_id` (SK), `user_id` (GSI `user_id-index`, SK `location_id`), `instance_id`, `created_at`.

## Change history

### `audit_event`

Every change to a location's data, one row per change of one record, written in the same transaction as the change itself (`src/dynamodb/audit.rs`). It backs the unit's audit log, each record's history and equipment's status log. Kept forever; nothing edits or deletes a row.

A write that is recorded reads the row first, checks its preconditions against it, and makes the change conditional on the version it read (`v`, which every recorded write bumps, adding it to rows that predate it), so the diff is exact and nothing changes without an event. A write that records nothing must be listed, with a reason, in `NOT_RECORDED` in that file; a test fails otherwise. Sign-in, passkeys, push devices, notifications, live position sharing, checklist runs (their own record), invitations, join codes and join requests (the membership they lead to is recorded), a unit's own name and SOP links, and operator configuration are not recorded.

`id` (PK), `sk` (`<at_us, 17 digits>#<id>`, the sort key of every index), `location_id` (GSI `location_id-sk-index`; absent for a record outside any location), `scope` (whose list the record is on: its location's ID, or `instance#<id>` for an instance-wide record such as a statewide shared contact; the row's own `scope` where it has one, else its `location_id`; GSI `scope-sk-index`, the offline change feed (`Query.syncRecords`, `src/record_sync.rs`) for every scope; `cli backfill-audit-scope` filled it in for records from before it), `entity_id` (GSI `entity_id-sk-index`; a person ID for `member`), `actor_id` (the acting member's person ID; GSI `actor_id-sk-index`; absent for the system), `at` (Unix seconds), `at_us` (Unix microseconds), `entity_type` (e.g. `task`, `equipment`), `entity_version` (the record's `v` after the change; 0 for imported equipment log entries), `action`, `label` (the record's name or title then), `changes`, `comment`, `actor_user_id`, `via`, `ip`.

- `entity_type`: `task`, `task_list`, `note`, `note_folder`, `map_pin`, `map_layer`, `calendar`, `calendar_event`, `meeting`, `agenda_item`, `checklist`, `equipment`, `equipment_reservation`, `on_call_role`, `shared_contact`, `photo`, `document`, `document_folder`, `stowed_item` or `member`.
- `member` is one person in one unit: their membership (`location_member`) and their own details (`person`), so an event of it means "this member changed; read them again". `entity_id` is the person ID and `location_id` the unit. It has no `label`, as the history is kept forever and a name goes when its account does: readers show the member's current name.
- `action`: `created`, `updated`, `deleted` (a soft delete sets `deleted`; a hard delete has no row after), `restored`, or one a record type names: a task's `completed` (or one occurrence of a repeating task), a meeting's `started` and `finished`, equipment's `status_changed` and `checked`, a photo's `hidden`, a member's `joined`, `removed` and `role_changed`. A member's `updated` is a change to their `name` or `mobile`, listed with both values as `"[redacted]"` (absent when the attribute was).
- `changes`: JSON, `[{"f": field, "b": before, "a": after}]`, one per attribute that differs, `b`/`a` absent when the attribute was. A creation lists every attribute it was created with. Bookkeeping (`id`, `v`, `location_id`, timestamps, `created_by`, `updated_by`, `deleted`) and each type's derived attributes are left out; secrets show as `"[redacted]"`. Absent when nothing but the action changed (a check).
- `comment`: why, in the member's words, where the change asks for one (an equipment status change).
- `actor_user_id`: the signed-in user; with no `actor_id`, a user acting where they have no person (a super user). Neither means the system: an operator command or a job.
- `via`: how they were connected: `tally-app`, `tally-web`, `mcp` (any connected app) or `dev`.
- `ip`: kept for investigations, never returned by the API.

## Documents (beta)

The successor to Notes: a unit's notes and PDFs in one list, in folders, linkable from other records. It runs beside Notes until a one-time migration copies every note and folder across (keeping each note's ID, so its history and links carry over, and merging folders with the same name) and retires Notes.

Every document and folder has a `scope`, as shared contacts do: a location's ID, or later `instance#<id>` for an instance-wide one, which a member picks to view as they pick a unit. Only location scopes are written for now. `instance_id` is always set and `location_id` only for a location's. Every write is recorded in `audit_event` (`document`, `document_folder`).

### `document`

`id` (PK), `scope` (GSI `scope-index`), `instance_id`, `location_id`, `folder_id` (a `document_folder` in the same scope; absent when unfiled), `kind` (`note` or `pdf`), `title`, `content` (Markdown: a note's text, or a PDF's optional description; absent when empty), `v`, `created_at`, `created_by`, `updated_at`, `updated_by`, `deleted` (Unix seconds when it was deleted; it shows in Recently deleted and can be restored until `purge_at`), `purge_at` (when a deleted document's file may be removed for good: 30 days after deletion).

A `pdf` document also has its file: `asset_id` (an `asset` of kind `file`, referenced by an `asset_ref` owned by `document#<id>`), `file_name` (as picked), `byte_size`. Replacing the file changes all three; the old asset's reference is dropped.

### `document_folder`

`id` (PK), `scope` (GSI `scope-index`), `instance_id`, `location_id`, `name`, `v`, `created_at`, `created_by`, `updated_at`, `deleted`. One level only. Deleting a folder leaves its documents unfiled.

Tasks, map pins, equipment, calendar events, on-call roles and agenda items link documents as they link notes: `document_ids` (a list in the order shown) beside `note_ids`, at most 10 of the two together, each with a `document_ref`.

### `document_ref`

`document_id` (PK), `owner` (SK: `<owner_type>#<owner_id>`, e.g. `task#abc`), `location_id`. Which records link a document: the reverse index of their `document_ids`, kept by the same protocol as `note_ref` (written before the owner names the document, removed after it stops).

### `document_usage`

`scope` (PK), `bytes`: the bytes of the live PDFs on that scope's list, against its quota (2 GB for a location). Adjusted atomically with each upload, replacement, delete and restore.

## Stowed equipment

### `stowed_item`

Something stowed on a vehicle, and which lockers it's in. These aren't in the equipment register (`equipment`): a truck carries hundreds. Imported with `cli import-stowage` (see `src/stowage.rs` for its CSV); nothing in the API edits them yet.

`id` (PK), `location_id` (GSI `location_id-index`), `vehicle_id` (the `equipment` row it's on; GSI `vehicle_id-index`), `name`, `category` (as the vehicle's list words it), `notes`, `places` (L of M, in the order shown: `locker`, `shelf` and `quantity` (N), each absent when unknown), `equipment_id`, `created_by`, `updated_by` (absent after an import), `v`, `deleted`, `created_at`, `updated_at`.

- `locker` is the vehicle's own label ("Locker 6", "Cabin"), and `shelf` the shelf or box inside it. An item in two lockers has two places, each with its own quantity.
- `equipment_id` links something the unit also tracks by itself to its row in the register, which holds its status, log and reservations. Nothing is cleaned up when that row or the vehicle is deleted: readers ignore a link to a deleted row, and hide what's on a deleted vehicle.

## Checklists

Tables made for Tally, so they have no counterpart in SESLogin.

### `checklist`

A list of things to check that a location's members define, such as a vehicle pre-start. See `src/checklists.rs`.

`id` (PK), `location_id` (GSI `location_id-index`), `name`, `description`, `items` (a list of strings: what to check, in order, 1 to 100), `v` (the version, bumped by every write and checked by an edit), `created_by`, `updated_by`, `deleted`, `created_at`, `updated_at`.

### `checklist_run`

One time through a checklist: which items were checked, by whom and when. `name` and `items` are copied from the checklist when the run starts, so editing or deleting the checklist doesn't change what a run recorded.

`id` (PK), `location_id` (GSI `location_id-created_at-index`, SK `created_at`), `open_location_id` (the location again, only while the run is in progress; GSI `open_location_id-index`), `checklist_id`, `name`, `items`, `checks` (a map from an item's index in `items`, as a string, to `{at, by}`; always present, empty when nothing is checked), `created_by` (who started it), `finished_at`, `finished_by`, `deleted`, `created_at` (when it started), `updated_at`.

## Readiness

Checks of equipment such as vehicles, for a whole instance rather than a location. The rules are in `src/readiness.rs`. Super users change the library, through MCP (`src/mcp/`); anyone with a location in the instance can submit. Every `scope` here is `instance#<id>`. `instance_id` comes from it.

### `readiness_class`

A type of equipment, such as "HCV Gen 2". Key `id`; `scope-index` lists an instance's. `name`, `description`, `version`, `deleted` (a time, when deleted). There is no list of the equipment itself: people type its call sign, or the QR code on it carries it.

### `readiness_check`

A check of a class, as it is now. Key `id`; `class_id-index` lists a class's. `name`, `description`, `position` (orders them), `steps` (JSON), `version` (up by one each save) and `deleted`. A step's `id` stays the same across versions.

### `readiness_check_version`

Every version of every check, written in the same transaction as the check and never changed or deleted. Key `id` = `<check id>#<version>`. A submission names the version the person saw, so what they were shown can always be read.

### `readiness_submission`

One completed check. Key `id`, made from the person and the app's key for that run, so sending it twice stores it once; `scope-created_at-index` lists an instance's, newest first. The class and check names, `check_version`, `equipment_identifier`, `answers` and `problems` (JSON), and `stays_online` (absent when there were no problems). `person_name` and `person_email` are copies, **kept when the person deletes their account**: it is an audit record. Nothing edits or deletes one.

### `readiness_media`

Lists the photos and videos uploaded for checks (not those of problems), newest first. Key `id` is the asset's; `scope-created_at-index`. The `asset` rows of both hold `instance#<id>` as their `location_id`, and have `kind` `image` or `video`. Videos (MP4 or QuickTime, 100 MiB at most) are served straight from S3 by a link good for an hour. Media is never deleted, since old versions and submissions show it.

## Sign-in state

`login_code`, `webauthn_credential` (owner is always `user_id`), `ephemeral_state` and `oauth_grant` (`user_id`, GSI `user_id-index`) with the same shapes as in SESLogin.

### `push_device`

A phone that the user's notifications are pushed to (`src/push/`), registered by the app with `registerPushDevice` while signed in.

`id` (PK: hex SHA-256 of `<platform>#<token>`), `platform` (`APNS` or `FCM`), `token`, `apns_environment` (`PRODUCTION` or `SANDBOX`; APNs only), `user_id` (GSI `user_id-index`), `grant_id` (the `oauth_grant` that registered it), `app_version`, `created_at`, `updated_at`, `expires_at` (the grant's own `expires_at`; TTL).

Because the key comes from the token, registering a token again, or from another account on a shared phone, replaces its row. A grant is one app install, so registering also deletes any other device on the same grant, which handles a token the OS replaced. A user keeps at most 20 devices. A device is deleted when its grant is revoked (`revokeTallySignIn`, refresh-token reuse), when its account is deleted, when the app calls `unregisterPushDevice` at sign-out, and when APNs or FCM says its token is dead.

The `notification` table has a DynamoDB Stream (new images). Its INSERTs trigger the push Lambda (`src/bin/push-lambda.rs`), which sends each new row to the recipient user's devices.
