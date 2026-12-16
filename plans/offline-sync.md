# Offline sync

Status (16 December 2026): phases 1 to 5 are built and on `preprod`. None of it is on `main` or `prod`. It's been tried on a phone and looked good, but which of the phone checks below that covered isn't recorded, so they're still listed.

## Picking this up again

1. **Finish the phone checks against preprod.** It needs a new native build, as `expo-network` and our `backup-exclusion` module are native code. The lists are under [phase 4's](#phase-4-move-the-apps-over) and [phase 5's](#phase-5-downloading-files) checks. Also try saving a mobile number, adding and removing a member, and the audit log's member events on the web.
2. **Fix what that finds,** then push to `main`. Until then `preprod` is ahead of `main`, so base other work for preprod on it or leave preprod alone.
3. **Deploy to prod soon after `preprod`.** `EPOCH` in `api/src/record_sync.rs` is now 2, so phones that synced from preprod take a fresh snapshot, as they may have missed membership changes made through prod. Prod doesn't record those until it has phase 1, so any made after a phone's fresh snapshot are missed again. If that matters, raise `EPOCH` once more after prod has it.
4. **Deploy the API and web to prod before releasing the app.** The new app's contacts come only from `syncRecords`, and saving a mobile number needs `updateMyMobile`.
5. **Release the app.**

Known and left as is:

- Reconnecting skips the one-minute wait after a failed sync, so patchy signal can retry often. Decided not to add a back-off.
- A unit's first sync fetches every type, documents' text included.
- A statewide contact's change shows only after the sync that follows it, as it has no unit to be stored under.
- Any edit to a PDF document, its title included, makes a new version, so its file is downloaded again. The API doesn't say whether the file itself changed.

## Goal

These apps work offline, read only:

- Contacts: every member of each of your units, with their mobile number, plus shared contacts
- Checklists (the checklists themselves; starting a run is a write)
- Map (pins and layers)
- Equipment
- Documents: notes by default, PDFs only if the member turns it on
- On call
- Photos, only those linked from the records above, if the member turns it on

Writes still need a connection. A sync fetches only what changed since the last one. Old Notes are left out, as Documents replaces them.

Everything comes through one change feed in the API and one store and sync loop in the app, contacts and unit membership included. Adding an app later means adding an entry to a registry, not writing another sync.

## What exists

- **Contacts already sync.** `GET /api/v1/sync` (`api/src/offline_sync.rs`) and `app/src/contacts/sync.ts` write into SQLite (`tally.db`, `app/src/contacts/db.ts`). It's SESLogin's shape. The sync hashes each whole list, and any change to the member list makes the app sync in full. Each member is sent with only the first of the caller's units, with no role, and no unit list. This plan replaces it.
- **Every other app fetches on every visit** (for example `useEquipment`) and keeps nothing between visits.
- **`audit_event` already records changes to a unit's data,** written in the same transaction as the change (SCHEMA.md, "Change history"). `location_id-sk-index` orders a location's events by `sk` (`<at_us>#<id>`), and `scope-sk-index` does the same for instance-wide records. These are already recorded: `checklist`, `map_pin`, `map_layer`, `equipment`, `on_call_role`, `document`, `document_folder` and `shared_contact` (statewide ones under `instance#<id>`). A hard delete is recorded as a `deleted` event.
- **Membership and people are not recorded.** `put_location_member`, `delete_location_member` and `update_location` are on `NOT_RECORDED` as "not yet recorded", because `location_member` is keyed by location and person, not `id`, and the audited helpers only handle `id`. `update_person_name` is listed as account settings.
- **Records link photos by asset ID** (`photo_asset_ids` on map pins and equipment). Images are served only as derived WebP files, from `/media/{asset_id}/{variant}` links that last one to two days (`api/src/media.rs`). Asset IDs never change.
- **A PDF is downloaded from a one-hour link** (`document_download`). `openPdf` (`app/src/documents/files.ts`) saves it as `{id}-{version}-{name}`.

## Phase 1: record unit membership and member details

API only, deployed to prod before any app relies on it. Once it's on prod, every membership change has an event, so the feed can be trusted with membership from then on.

### One audited type: `member`

An event of type `member` in a unit means "member P of unit L has changed; read them again". It covers joining, leaving, role changes and changes to a person's own details.

- `entity_type` `member`, `entity_id` the person ID, `location_id` the unit. A person's own history, across units, is then one query on `entity_id-sk-index`.
- Actions:
  - `joined`: by join code, invitation, an approved join request, making a unit (as its Admin), or the CLI
  - `removed`: an Admin removing them, leaving, or deleting their account
  - `role_changed`: Admin and Member
  - `updated`: a change to their name or mobile number
- `changes` holds the role before and after. Name and mobile are listed as changed with both values as `"[redacted]"` (absent when the attribute was), as secrets already are, and no `label` is set. `audit_event` is kept forever and nothing edits it, so storing names and numbers there would keep them after an account is deleted. The API's `ChangeEvent.label` gives a `member` event the person's current name, or nothing once they've deleted their account.

### Schema changes

- **`location_member`:** add `v`. The audited helpers learn composite keys, `(location_id, person_id)`, for read, check and conditional write. That's the main piece of work. The rest of the helpers' protocol stays the same.
- **`person`:** add `v` and an optional `mobile`. The version on prod ignores attributes it doesn't know, and `update_person_name` uses `SET`, so both survive it. A row from before `v` reads as version 0, which is how other tables were brought in.
- **No new tables or indexes.** The membership events use the existing `location_id-sk-index`.

### Writes to convert (each removed from `NOT_RECORDED`)

| Where | Change | Event |
|---|---|---|
| `join.rs` (3 places: join code, approved request, making a unit) | add member | `joined` |
| `invites.rs` | add member on accepting | `joined` |
| `graphql/membership.rs` `put_location_member` | role change | `role_changed` |
| `graphql/membership.rs` `delete_location_member` | remove or leave | `removed` |
| `graphql/account.rs` (account deletion) | each membership | `removed`, one per unit |
| `bin/cli.rs` | add member | `joined`, with no actor (the system) |
| `bin/seed-demo.rs` | demo data | recorded as the system, or listed with a reason |
| `update_person_name`, and the new mobile mutation | person's details | `updated`, in every unit they belong to |

A change to a person's details writes the person and one event for each of their units in one transaction, conditional on the person's `v`. A transaction is limited to 100 items. Nobody is near 99 units, but the write should refuse past that rather than skip events. Account deletion already removes each membership, and with this each removal gets an event. `erase_person` also removes `mobile`.

### Mobile number

- Every member of a unit sees the mobile numbers of the unit's other members, if they've entered one.
- A mutation next to `updateMyName`, validated as on-call phone numbers are (3 to 15 digits, `api/src/on_call.rs`).
- Update the privacy text (`app/src/legal.ts` and the web's).
- App: a field on Profile > My Details (`app/src/account/MyMobile.tsx`).
- Today's contact sync (`/api/v1/sync`) sends each member's `mobile` too, so cards show numbers before phase 4. A new number changes the member list's hash, so the app does a full sync to pick it up.

### Who sees the new events

Membership events show in the unit's audit log, which members can read. The web's audit log words them ("Sam joined the unit", "Alex made Sam an Admin", "Sam updated their details") and has a Members filter. The app only shows one record's history, which never includes them.

### Rollout

- Preprod and prod share data, so while only preprod has this code, changes made through prod create no events. That only matters for testing, because no app uses the feed until phase 3.
- The same is true after a rollback to a version without this phase. The feed's cursor holds an epoch (phase 2). Raise it after any period in which membership could change without events, so every app takes a fresh snapshot.

### Checks
- Tests for each write in the table: the event it writes, its actor, and that its `changes` holds no name or number.
- A change to a person's details writes one event per unit, and none for units they've left.
- A conditional write fails when the version doesn't match.
- The `NOT_RECORDED` test passes with the membership entries removed.

## Phase 2: change feed in the API

Built: `api/src/record_sync.rs` (the feed), `api/src/graphql/record_sync.rs` (the query) and `AuditStore::audit_feed`, which reads `audit_event`'s `scope-sk-index` in order.

A GraphQL query that returns what changed in one scope since a cursor. The scope is a location ID, or `instance#<id>` for statewide shared contacts and, later, instance-wide documents.

```graphql
syncRecords(scope: ID!, types: [SyncType!]!, cursor: String, limit: Int): RecordSyncPage!
# RecordSyncPage { members: [SyncMember], sharedContacts, checklists, mapLayers, mapPins,
#                  equipment, onCallRoles, documents, documentFolders   current state
#                  removed: [{ type, id }]
#                  nextCursor, hasMore, snapshotComplete }
```

- **Types reuse the API's own objects:** a synced pin is the `MapPin` the app already reads. `SyncMember` is new: `{ id, personId, locationId, name, firstName, lastName, mobile, role, joinedAt }`.
- **`member`:** one person in this unit. Its record ID is `{location_id}#{person_id}`, so someone in two of your units is two records. It's live while the `location_member` row exists and the person isn't deleted, and in `removed` otherwise.
- **Snapshot (no cursor):** every live record of the requested types, a type at a time and by ID within it, using the existing list queries (members from `list_location_members` plus `get_persons`). Its feed position is the time it started, so anything that changes during the snapshot is fetched again by the next read, and the overlap covers a list that lagged. The last snapshot page has `snapshotComplete` (the app then drops the scope's records of those types that the snapshot didn't send) and `hasMore`, so the app goes straight on to read what changed while it ran.
- **Incremental:** the feed after the cursor, keeping the requested types. Each distinct `(type, id)` is read as it is now: live means it's returned, and deleted, soft-deleted, gone or in another scope means it goes in `removed`. A record changed many times is sent once.
- **Overlap:** a fresh incremental read starts 60 seconds before the cursor. GSIs are eventually consistent, and Lambdas' clocks differ slightly, so an event can show up late with an earlier `sk`. Applying a record twice is harmless. A read that continues a page (`hasMore`) starts exactly where the last stopped, so a burst of changes can't keep it re-reading the same window.
- **Paging:** a page holds up to `limit` records (500 by default, at most 1,000). One read goes through at most 5,000 events, so a long history of other types' changes is read over several requests.
- **Cursor:** HMAC-signed with its own key (`record_sync_cursor_key`), holding the epoch, environment, scope, types and position. If any of those don't match, the reply is a `CURSOR_EXPIRED` error, and the app takes a new snapshot of that scope. Raising `EPOCH` sends every app back for one.
- **Auth:** the caller must be a member of the scope's location, or have a person in the instance for an instance scope. Otherwise the reply is `FORBIDDEN`, which the app reads as "you're no longer in this unit". An instance scope has only shared contacts; other types are ignored there.
- **Links:** the existing types already carry photo links, which are good for a day or more. PDF links aren't included, as they last only an hour.
- **Checklist runs** aren't recorded, and aren't synced. Read-only offline use needs only the checklists.

It only reads, so preprod sharing prod's data is no risk. Membership changes made through the version on prod (before phase 1 reaches it) aren't recorded, so raise `EPOCH` once phase 1 is on prod if any app synced before then.

### Checks

Done, against DynamoDB Local (`make test-local-db`):
- A snapshot paging one record at a time across types, then edits, a delete, a member leaving and a new mobile number, each sent once, with nothing removed also sent as live.
- Another unit's records left out.
- Continued pages of one record.
- An event that appears late inside the overlap, and one outside it that isn't.
- Cursors with the wrong scope, types or environment, and forged cursors.

Not yet: restore and hard delete, account deletion through the feed, an instance scope, and the GraphQL layer's auth (a caller who isn't a member) beyond the shared `require_member_location`.

## Phase 3: offline store and sync loop in the app

Built: `app/src/offline/`, mounted as `OfflineProvider` in the root layout. Nothing reads from it yet: phase 4 moves each app over.

- **Store** (`store.ts`): two new tables in `tally.db`, migration step 7:
  - `offline_records (type, id, scope, data JSON, generation, PRIMARY KEY (type, id))`, indexed on `(scope, type)`. `data` is the object the API returned.
  - `offline_scopes (scope PRIMARY KEY, name, types, cursor, generation, snapshotting, last_synced_at)`.
  - Side tables a screen needs (pins by layer, contacts' search) come with phase 4, as each app moves over.
- **Registry** (`registry.ts`): for each type, the `RecordSyncPage` field and the fields to ask for. These are the field lists the app's own queries already use (`EQUIPMENT_FIELDS`, `PIN_FIELDS` and so on, now exported), so a synced record is the object a screen already reads. A test-time check confirmed the generated query is valid against `api/schema.graphql`.
- **Which scopes** (`api.ts`): each sync asks `tallyViewer` for the units you belong to and their instances. Each unit is synced with every type, and each instance (`instance#<id>`, named "Statewide") with shared contacts. A stored scope that's no longer listed, or whose feed replies `FORBIDDEN`, has its records and state deleted. Files come with phase 5.
- **Sync loop** (`sync.ts`): plain functions, `syncScope` and `syncAll`, free of React so background sync can call them later. Each page is written in one transaction with its cursor. A snapshot writes the next generation, and once its last page is in, the scope's records left at an older generation are deleted. `CURSOR_EXPIRED` starts one new snapshot. A change in the set of types starts a snapshot without asking the server. One that replaces an unfinished snapshot writes a generation later than it did, so what that one stored is dropped too if the server no longer has it. One scope failing doesn't stop the others.
- **When it runs:** 15 seconds after launch, on returning to the app once 5 minutes have passed, on reconnecting, and on `syncNow()` (for pull to refresh). After a failure, it waits a minute before trying again by itself.
- **Reading:** `useOfflineRecords(type, scope)` and `useOfflineRecord(type, id)` read from SQLite and re-read whenever a sync writes. `putRecord(type, scope, data)` stores what a mutation returned, so a write shows before the next sync.
- **Being offline:** `useOffline().online`, from `expo-network`'s `useNetworkState()`. It's a new native module, so the app needs a new build. Disabling edit buttons and showing "Last synced …" come with each app in phase 4.
- **Signing out** deletes everything.
- **Mock sign-in** doesn't sync: the mock API has no change feed.

### Checks

Done (`src/offline/__tests__/sync.test.ts`, with a fake feed and an in-memory store): a snapshot then changes and removals, resuming an interrupted snapshot, a new snapshot after `CURSOR_EXPIRED` dropping what it didn't send (and only once complete), a second expired cursor, `FORBIDDEN`, a change of types, an abort during a page, a feed that makes no progress, `syncAll` dropping a unit you left and carrying on past a failure, and the query and response mapping.

The SQLite store has tests too, since phase 4 (`store.test.ts`). Not yet: a sync against a real API, which needs phase 2 deployed or the local API.

## Phase 4: move the apps over

One commit per app, each adding its registry entry and switching its screens to the store:

1. **Contacts. Built.** `src/offline/contacts.ts` refills `contacts`, `contact_locations` and `shared_contacts` from the `MEMBER` and `SHARED_CONTACT` records, in the transaction that changed them. A person in several of your units becomes one contact, linked to each unit, with Admin or Member shown for each. Search, member pickers and cards are unchanged.
   - Nothing is deleted from those tables until every unit has synced once, so contacts saved by an older version stay until they're replaced.
   - The app no longer calls `/api/v1/sync`. The endpoint stays for app versions that still use it. **This means the API with `syncRecords` has to be on prod before this app version is released**, or contacts won't update.
   - My Details, with the mobile number, now shows in Profile for everyone. It was hidden where `CONTACT_SYNC` is off.
   - Mock mode fills the tables itself (`src/mocks/MockContactsProvider.tsx`).
   - `src/testing/sqlite.ts` runs the app's SQL on Node's own SQLite, so the store and the migrations are now tested.
2. **Equipment, map, checklists, on call and documents. Built,** together, as they share one layer: `src/offline/reads.ts`. Each app's `offline.ts` wraps its API with it, so the screens and their hooks didn't change how they load.
   - **Reading:** the server first. Without a connection, or when it can't be reached, answers with a 5xx or takes over 5 seconds, what's stored is shown instead. A real refusal (`FORBIDDEN`, say) is still shown. A unit that hasn't finished its first sync isn't shown in part.
   - **Writing:** straight to the server, then the record it returns is stored. Without a connection it fails at once with a message.
   - **Names that live on other records** are filled in from those when reading the copy, as renaming one doesn't change the records that point to it: a pin's layer, a document's folder, linked documents' titles and the people in an on-call role. Linked old Notes keep the title they had.
   - **On screen:** `OfflineNotice` says you're offline and when the copy is from. Add, Edit, status, Start and History are hidden while offline. Screens load again when the connection comes back.
   - **Not kept offline:** equipment's log, checklist runs, recently deleted documents and PDFs' files.

Two things had to change for the app to start without signal:

- **Signing in** (`AuthContext`): an expired access token used to be refreshed at launch, and any failure signed you out, which also deleted the offline copy. Now the first request that needs the token refreshes it, and only the server ending the session signs you out.
- **Units** (`UnitsContext`): the last ones loaded are remembered in `tally.db`, so the apps know which unit to show.

### Checks

Done: `src/offline/__tests__/reads.test.ts` and `store.test.ts` on Node's SQLite, and `src/auth/__tests__/restore.test.tsx`.

Not yet, and needing a phone with a new build and the API deployed:

- Sync, then turn on flight mode, close Tally and open it again: each app shows its records, and nothing can be edited.
- The same more than an hour later, once the access token has expired: still signed in.
- Turn flight mode off: the notice goes, and the screens load again.
- Upgrade from the current release: contacts stay until the first sync replaces them.
- Sign out: nothing is left.

## Phase 5: downloading files

Built, in the app only: the API didn't need to change. `files.ts`, `downloads.ts`, `disk.ts`, `useFiles.ts` and `OfflineFiles.tsx` in `app/src/offline/`.

- **Which records need a file:** `file_refs (record_type, record_id, key, kind, bytes)`, rewritten for a record in the transaction that stores it. A trigger on `offline_records` deletes a record's links with it, however it's deleted. The key is `photo:{asset_id}:display` or `pdf:{document_id}:{version}`, so a photo on both a map pin and an equipment item is one file.
- **Downloaded files:** `files (key, kind, state, bytes, path, error, attempts, retry_at)`, with a row only once a file is stored or has failed. Migration step 8 adds both tables and has each unit take a new snapshot, as records already stored have no links noted.
- **Queue** (`FileQueue`): after each sync, and when the settings or connection change, it deletes files with no links left, then downloads the missing ones, three at a time. Tidying up happens even when downloading isn't allowed, so leaving a unit deletes its files. Losing the connection or Wi-Fi, or turning a setting off, cancels downloads without counting them as failures. Another sync finishing doesn't. Failures wait a minute, doubling up to six hours, and five in a row end the pass.
- **Photos:** the display size, which stands in for the thumbnail as well. The synced link is used while it lasts, and after that the record is read again for a new one.
- **PDFs:** `documentDownload` gives a link just before each download. `openPdf` copies the downloaded file to the cache under its own name and opens that, and no longer asks for a link to a PDF it already has.
- **Reading:** photos point at the downloaded files only when the record came from the offline copy (`withStoredPhotos`). Otherwise the server's links are used, as before.
- **Writes to `tally.db`** now wait for each other (`writeTransaction`). SQLite refuses a second writer, so a download finishing as a sync wrote a page would have failed the sync.
- **Settings** (Profile > Photos and PDFs Offline): Download PDFs and Download Photos, both off by default, and Only on Wi-Fi, on by default. The PDFs' total size comes from the synced documents, so it shows before turning them on. Photos show only a count, as the API doesn't know the served images' sizes. Remove Downloaded Files also turns both off, or they'd download again.
- **Backups:** the files are kept out of them, as they can be downloaded again and a unit's PDFs can reach 2 GB.
  - **iOS** backs up the document directory, so the folder is marked `isExcludedFromBackup`, by a small native module of our own (`app/modules/backup-exclusion`, used by `backups.ts`). Apple says iOS can drop the mark, so it's set again at each tidy-up and download.
  - There's no way to do that without native code (checked 16 December 2026): nothing in expo-file-system up to 59.0.0 sets it, and `updates.excludeFromBackup` covers only expo-updates' own folder. `Library/Caches` is never backed up, but iOS empties it when space is short, and Apple says not to use it for files an app needs offline. If expo-file-system gains a way, use that and delete the module.
  - **Android** needs nothing: expo-secure-store's config plugin sets backup rules that include only shared preferences, so no files are backed up, `tally.db` among them. Adding backup rules of our own would replace those, so they'd have to leave `files/offline` out.
- **Signing out** deletes the files, the settings, and PDFs opened before (these used to stay in the cache).

### Checks

Done: `src/offline/__tests__/downloads.test.ts` and `OfflineFiles.test.tsx`, additions to `reads.test.ts` and `savePhoto.test.ts`, `src/documents/__tests__/openPdf.test.ts` and `src/offline/__tests__/disk.test.ts`. The queries are valid against `api/schema.graphql`.

Not yet, and needing a phone with a new build:

- Turn on both, wait for them to be saved, then turn on flight mode: photos on equipment and pins show and zoom, and PDFs open. Include a photo and a PDF never opened before.
- With Only on Wi-Fi on, switch to mobile data partway through: it stops, and carries on back on Wi-Fi.
- Close and reopen Tally, and install an update over it: the files are still found and not downloaded again.
- Replace a PDF, and remove a photo from a pin, on the web: after a sync the new file is there and the old one isn't counted.
- Remove Downloaded Files, and signing out: the space used goes.
- On an iPhone with files downloaded, Settings > your name > iCloud > iCloud Backup: Tally's size for the next backup doesn't include them.

## Later: background sync, about once a day

Not in this work. When it's added, `expo-background-task` runs `syncAll`, and file downloads if the settings allow it, with a minimum interval of about 24 hours. The OS decides the actual timing, especially iOS. It needs a token refresh that works without the UI. Phase 3's plain-function sync loop and phase 5's queue, which is free of React too, are what make this easy to add.

## Decided

- Old Notes aren't synced.
- Unit membership comes through the change feed, as `member` events (phase 1), and contacts move onto it (phase 4).
- Every member of a unit can see the other members' mobile numbers.
- Writes need a connection: there's no offline queue.

## Open questions

- How big is a typical unit's first snapshot? Count each unit's records on prod before choosing page sizes.
- When can `/api/v1/sync` be removed? That needs a minimum app version, or usage logs showing no old versions left.
