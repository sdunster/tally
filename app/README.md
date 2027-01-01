# Tally

A mobile app for NSW SES volunteers. Tally will become a home for unit tools: qualifications, contacts, chat, events, notices, a shared unit map, equipment and vehicle management, todo lists and on-call rosters.

Tally runs on its own backend, the API in [`../api`](../api) at `tally.sdunster.com`. It is independent of NSW SES and receives no data from it: there is no member directory, no unit list and no attendance system behind it. Every user, unit and membership is created in Tally itself, and units are named by the people who create them. Earlier versions ran on SESLogin, NSW SES's attendance system; the parts of Tally that only SESLogin can serve (Sign in, WiFi, and the member and unit directories) are [instance features](#instance-features) that are off on Tally's own backend.

This first version sets up the base:

- **Sign in to Tally** with OAuth 2.0 + PKCE against Tally's API; see [Signing in](#signing-in).
- **Sign in**: sign in and out at your unit (or another unit you can use) from your phone, like the kiosk; SESLogin only (see [Sign in and out](#sign-in-and-out)).
- **Feed**: a welcome card plus a mocked feed of unit and service activity. A bell at the top left opens your notifications; see [Notifications](#notifications). Hidden for now; see [Flags](#flags).
- **Contacts**: who is on call at your unit, and contacts added by hand, such as a unit's Duty Officer phone or the statewide EAP; see [Shared contacts](#shared-contacts). On SESLogin it also holds the NSW SES member directory (about 12,000 people), stored on the device so search works offline; see [Contacts and offline sync](#contacts-and-offline-sync).
- **Tasks**: a shared to-do list for each unit; see [Tasks](#tasks).
- **Checklists** (from More): lists of things to check that a unit defines, such as a vehicle pre-start, which members start, check off and finish, with every result kept for the unit to see; see [Checklists](#checklists).
- **Search** (from More): finds members, shared contacts, on-call roles, equipment, documents, checklists and map pins in the phone's offline copy; see [Search](#search).
- **Notes** (from More): a shared notebook for each unit; see [Notes](#notes).
- **Photos** (from More): a unit's photo stream, kept for 30 days and visible to everyone at the unit, with a viewer that zooms; see [Photos](#photos).
- **On Call** (from More, and at the top of Contacts): a unit's on-call roles, such as Duty Officer, and who holds each now; see [On Call](#on-call).
- **Equipment** (from More): each unit's equipment, its status and a log of every change; see [Equipment](#equipment).
- **Reservations** (from More): book a unit's equipment, such as a vehicle, for a time, with a warning when bookings overlap; see [Reservations](#reservations).
- **Agendas** (from More): a unit's meetings, upcoming and past, with the topics members add to each agenda, and running the meeting; see [Agendas](#agendas).
- **Calendar** (from More): a unit's shared events, in coloured calendars, with its equipment reservations alongside; see [Calendar](#calendar).
- **Map** (from More): a shared map of pins for each unit; see [Map](#map).
- **Locate** (from More): share your location with your unit's members for 5 minutes to an hour; they see you on the Map. See [Locate](#locate).
- **WiFi** (from More): the unit's WiFi networks, each with its name and password to copy, a QR code to scan and a button to join it; see [WiFi](#wifi).
- **Hike tracker** (from More): count laps of a track against distance and time targets, such as 4 km in 55 minutes, and see whether you're ahead or behind; kept on the phone only. See [Hike tracker](#hike-tracker).
- **Units** (from More): a directory of every NSW SES unit, stored on the device, searchable by name or code, with each unit's address on a map, code, phone, email, rescue accreditations and members; SESLogin only (see [Units](#units)).
- **More**: a 3-column grid of unit tools. Sign in, Contacts, Tasks, Checklists, Search, Notes, Photos, On Call, Agendas, Equipment, Reservations, Calendar, Map, Locate, WiFi, Units and Settings work; the rest are placeholders, hidden for now (see [Flags](#flags)).
- **Tab bar**: Feed on the left (when shown) and More on the right, with the apps you use most (or have pinned) in between; see [Tab bar](#tab-bar).
- **Profile**: opened from the avatar in any header; shows your name, lets you choose which units the app shows (see [Choosing units](#choosing-units)), sets up your unit's SOP notes under **Unit Settings** (see [SOP notes](#sop-notes)), lists your passkeys (see [Passkeys](#passkeys)) and the devices you're signed in on (see [Signed-in devices](#signed-in-devices)), and lets you log out.
- **Light and dark mode**: follows the system setting.

Built with [Expo](https://expo.dev) SDK 58, Expo Router (native tabs) and TypeScript. iOS is the primary target for now, but nothing is iOS-only.

## Getting started

```bash
npm install
npx expo run:ios      # build and run a development build in the iOS simulator (needs Xcode)
```

Tally uses native modules (secure storage, native tabs) and a custom `tally://` URL scheme for the OAuth redirect, so use a development build, not Expo Go. `expo-device` is native too, so a build from before it was added needs rebuilding. You can also build in the cloud, from the EAS website with `/app` as the base directory, or with `npx eas-cli@latest build --profile development --platform ios`. From a Sapling checkout that command needs `EAS_NO_VCS=1` and `EAS_PROJECT_ROOT` set to the repo's root, or it leaves out `../core`.

### Signing in

OAuth settings live in `app.json` under `expo.extra.auth`; the issuer is the chosen [environment](#environments)'s site:

```json
"auth": {
  "clientId": "tally",
  "scopes": ["seslogin"]
}
```

(`seslogin` is the scope's name, kept from when Tally also ran on SESLogin.) The API lists Tally as its own client (`tally`, public, redirect `tally://oauth/callback`). Tally opens the web app's `/tally/sign-in` page (`web/`) rather than the `authorization_endpoint` the metadata advertises, and signs in with a code emailed to the person, or a passkey. An email is sent a code if it already has a Tally account, or if its domain is one an instance accepts for sign-up (`signup_email_domains`; NSW SES's are `ses.nsw.gov.au`, `one.ses.nsw.gov.au` and `member.ses.nsw.gov.au`). Such an email is sent a code whether or not it has an account, so the page doesn't reveal which emails exist, and redeeming the code makes the account. Any other email needs an invitation to a unit (see `api/src/invites.rs`) or an operator with the CLI, and a disabled user is never sent a code. See `api/src/tally_sign_in.rs` and `api/src/signup.rs`.

The token endpoint comes from the issuer's `/.well-known/oauth-authorization-server` metadata, falling back to `/.well-known/openid-configuration`. After sign-in, the person's name and email come from the `tallyViewer` query. Tokens are kept in the device keychain (`expo-secure-store`) and refreshed on launch when they have expired.

### Environments

Tally signs in to its own API (`tally.sdunster.com`, in `api/`) unless you're a developer. A user with **Dev** set (`isDev`), or anyone on a simulator or emulator, sees **Change Environment** under Developer in Profile. It explains that they'll be logged out, then turns on an **Environment** picker on the sign-in screen, listing the Tally APIs in `ENVIRONMENTS` (`src/auth/environment.ts`): Prod and Preprod (`preprod.tally.sdunster.com`, the `preprod` branch's API on prod's data; see `infra/README.md`), and on simulators Local, the API that `make dev-local` runs at `http://localhost:8000`. The issuer, the GraphQL API and the sync feed all follow it. The old SESLogin backends were removed from the list: a device still on one falls back to Prod and is signed out once at launch (`retired` from `loadEnvironment`).

- **How Tally knows:** after each sign-in it asks `tallyViewer { isDev }`, separately from the person's name, so a server without the field doesn't break sign-in (the last answer is kept).
- **Choosing:** the picker only shows while signed out, because a session belongs to one site. Once turned on it stays on, across sign-outs, until **Hide environment selector at login** in Profile turns it off. Signing out already deletes everything synced from the previous one.
- **Persisting:** the environment, the dev flag and the picker setting (`tally.environment`, `tally.environment.dev` and `tally.environment.picker` in the keychain, or `localStorage` on web) are kept apart from the session, so they survive signing out and in. Anyone on an environment other than prod sees the picker even with it turned off, so they can always get back.
- **Seeing it:** Profile shows the site under the version number when it isn't prod.
- **Simulators:** every developer option is on in an iOS simulator or Android emulator, even signed out and with no dev flag: Profile's Developer section and the sign-in screen's picker (`isSimulator` in `src/auth/simulator.ts`, which is `!Device.isDevice` from `expo-device`; on web `isDevice` is always true, so the browser doesn't count).
- **SESLogin for Sign in:** Sign in gets its token from a SESLogin site through Tally's API (see [Sign in and out](#sign-in-and-out)). Developer options in Profile choose which: **Prod** (the default; sent as no `target`, so an API without the argument still works), **Preprod**, **QA** or **Test** (`preprod.`, `qa.` and `test.seslogin.com`), or **Local**, only on simulators, a SESLogin API run with `make dev` at `http://localhost:8000` (its web UI is on :5173, but the token exchange and GraphQL are on :8000). It is remembered (`tally.seslogin.target`) across sign-outs. A stored Local on a real device counts as Prod. Changing it drops the cached token, units and status. On an Android emulator `localhost` is the emulator itself, so run `adb reverse tcp:8000 tcp:8000`; the host stays `localhost` because SESLogin works out the token's audience from it.

To run against an API on this computer, start it with `make dev-local` (see `local/README.md`), choose **Local** on a simulator's sign-in screen, and sign in with a seeded email; the code is in `local/mail-out/`. The sign-in page comes from the local web app, so that has to be running too. An Android emulator needs `adb reverse` for ports 8000 and 5173. `EXPO_PUBLIC_GRAPHQL_URL` overrides only the GraphQL URL, not where you sign in.

### Instance features

Some parts of Tally only exist for some instances: **Sign in** (`SIGN_IN`), **WiFi** (`WIFI`) and the member and unit directories (`CONTACT_SYNC`), which are in Contacts and **Units**. The member and unit directories and WiFi need data from NSW SES that only SESLogin has, so they stay off on Tally's own API. Sign in works there for the NSW SES instance: see [Sign in and out](#sign-in-and-out). The API lists the ones the user's instance turns on in `tallyViewer.instance.features` (set with `setInstanceFeatures` or `cli set-instance-features`), and `src/instance/` keeps them on the device. An app whose `feature` (in `src/apps/registry.ts`) is off is left out of More and the tab bar (Units goes with `CONTACT_SYNC`, since its list comes from the same sync), WiFi isn't downloaded, and with no directory Contacts shows on-call and shared contacts (a search also finds the people who share a unit with you). The sync itself still runs without `CONTACT_SYNC`: shared contacts come down with it, and on Tally's own API so do the people who share a unit with the member (names and unit only), for the search in Contacts. (The person picker in Tasks, On Call, Reservations and Agendas asks the server instead; see [Choosing people](#choosing-people).) No units are sent. A feature counts as off until it's known, so nothing appears and then vanishes.

### Trying the UI without a backend

In development builds you can skip the real OAuth flow and sign in as a mock member:

```bash
EXPO_PUBLIC_MOCK_AUTH=1 npx expo start --web     # or with run:ios
```

The bypass only works when `__DEV__` is true, so it can never ship in a release build. With it on, contacts sync from a mock server that generates 12,000 members and ten units, as SESLogin's directory would, so the first download and search can be tried at realistic scale, Tasks, Checklists, Notes, Photos, Notifications, On Call, Agendas, shared contacts, Equipment, Reservations, the Calendar, the Map, Locate and Units run against in-memory copies of the API (`src/mocks/tasks.ts`, `src/mocks/checklists.ts`, `src/mocks/notes.ts`, `src/mocks/photos.ts`, `src/mocks/notifications.ts`, `src/mocks/oncall.ts`, `src/mocks/agendas.ts`, `src/mocks/sharedcontacts.ts`, `src/mocks/equipment.ts`, `src/mocks/reservations.ts`, `src/mocks/calendar.ts`, `src/mocks/map.ts`, `src/mocks/locate.ts`, `src/mocks/directory.ts`, `src/mocks/uploads.ts`) with a few sample tasks, notes, photos (small generated gradients, so nothing is downloaded), roles, equipment, reservations (one pair overlapping), calendars and events (weekly and daily repeats, an all-day one), pins and two members sharing their location (one of them driving), and Sign in runs against another (`src/mocks/signin.ts`); see [Sign in and out](#sign-in-and-out).

### App Store screenshots

`scripts/app-store-screenshots.sh` makes the App Store screenshots from this mock data: Sign in, Contacts, Map, Calendar, Equipment and More, on the iPhone 6.9" (1320×2868), iPhone 6.3" (1206×2622) and iPad 13" (2064×2752) simulators, in light mode with a 9:41 status bar. They land in `screenshots/app-store/`. It builds the app for the simulator, starts its own Metro with mock mode on (so stop any bundler on port 8081 first) and launches Tally once per screen with `-screenshotRoute <route>`, which signs in as the mock member and opens that route (`src/mocks/screenshots.ts`, mock mode only). `--no-build` reuses the last build. To change the screens, edit `SCREENS` in the script.

`--website` captures the marketing website's screens instead (`WEBSITE_SCREENS` in `scripts/screenshot-screens.sh`), on the iPhone 6.3" only, into `screenshots/website/ios/<screen>.png`; `web/scripts/import-screenshots.sh` turns them into the site's images. `scripts/play-store-screenshots.sh --website` captures the same screens on Android, into `screenshots/website/android/`. `screenshots/` isn't committed, so the full-size store and website captures stay local. Both scripts take `METRO_PORT` to run their Metro on a port other than 8081, so a bundler already running there can stay up.

`scripts/play-store-screenshots.sh` does the same for Google Play on a running Android emulator: Sign in, Contacts, Map and Calendar at 1080×1920 (Play allows at most 2:1, so the script resizes the emulator's screen for the run), into `screenshots/play-store/phone/`. Android has no launch arguments JS can read, so each screen gets its own Metro with `EXPO_PUBLIC_SCREENSHOT_ROUTE` set instead. The Play icon (512×512) and feature graphic (1024×500) are in `screenshots/play-store/`.

### End-to-end tests

`e2e/run.sh` runs the iOS app in a simulator against the local API and DynamoDB Local, through XCUITest (`e2e/Tests/`). Each test signs in as someone with no unit, gets into one, and checks that onboarding closes and that Contacts, Equipment and Documents load the unit's data:

- `testCreateAUnit`: creates a unit.
- `testScanAJoinCode`: joins with a code another person makes. A simulator has no camera, so the code is opened as a link while the scanner shows; reading a QR code has to be checked on a phone.
- `testRequestToJoin`: asks to join, and is approved by another person while Tally is in the background.
- `testCheckAVehicle`: does a readiness check from a vehicle's link: location, a problem with a photo, closing Tally part way, and submitting.

The other person is the test itself, using the API. Every test is recorded, to `e2e/output/<test>.mp4`, and runs a Release build from a fresh install, so the animations are the ones people get. `--watch` shows the simulator and pauses after each step, `--slow <seconds>` sets the pause, and `--no-build` reuses the last build; a test's name runs just that one. Stop `make dev-local` first, as it uses the same ports. The database is its own, in memory. CI doesn't run these.

## Contacts and offline sync

Contacts live in a local SQLite database (`expo-sqlite`, file `tally.db`): everyone in each of the member's units, with the mobile number they chose to share, and the [shared contacts](#shared-contacts). They are part of the app's offline copy (`src/offline/`), which the API's change feed, `syncRecords`, keeps up to date; [`plans/offline-sync.md`](../plans/offline-sync.md) has the design. The statewide member and unit directories below are SESLogin's, and stay empty on Tally's API (`CONTACT_SYNC`; see [Instance features](#instance-features)).

- **Search** uses an FTS5 full-text index over name, preferred name, units, ranks and roles, capabilities, member number, email and phone numbers. Matching is by word prefix, ignores accents and punctuation (so "oconnor" finds "O’Connor"), and accepts phone numbers with or without spaces or `+61`. Results load 100 at a time in name order as you scroll. The web build of SQLite has no FTS5, so the web preview falls back to a slower `LIKE` scan.
- **Sync** fetches what changed in each unit since the last one: 15 seconds after launch or sign-in (so it doesn't compete with the first screen's requests), then when the app returns to the foreground, every minute while it's open and on reconnecting, if the last sync was more than 5 minutes ago, and straight away on pull-to-refresh or Profile → Update Now. After a failure it waits at least a minute before trying again, or until the connection comes back. Profile → Offline Data says how the copy is as a whole, then for each unit what is saved and when (`src/offline/OfflineData.tsx`). Each page is committed in its own transaction together with its cursor, so an interrupted first download resumes where it stopped. The same transaction refills the tables Contacts searches (`src/offline/contacts.ts`), so they always match the synced records.
- **Browsing** is by search only: with the search box empty the tab shows who is on call at your unit (see [On Call](#on-call)) instead of all 12,000 members. Anyone in one of the unit's roles is marked "On call: …" in search results.
- **Details:** tapping a member opens their phone numbers (with call and text buttons), email, units with membership type, ranks, roles and zone, capabilities (tap one for its description) and member number.
- **Sign-out** deletes the local copy.

## Working offline

Equipment, the Map's pins and layers, Checklists, On Call and Documents show what was last synced when there's no connection, read only. They ask the API first and use the same offline copy as Contacts when it can't be reached or takes over 5 seconds (`src/offline/reads.ts`, and `offline.ts` in each app's folder). A notice says when the copy is from, and editing is hidden until the connection is back. An equipment log and checklist runs still need a connection. [`plans/offline-sync.md`](../plans/offline-sync.md) has the design and what's planned.

**Photos and PDFs** are kept on the phone only if the member turns them on in Profile → Photos and PDFs Offline (`src/offline/OfflineFiles.tsx`), each on its own, and by default only on Wi-Fi. It shows how many there are, and the PDFs' size, before they're turned on. After each sync, `src/offline/downloads.ts` deletes the files no synced record links to any more and downloads the ones that are missing, three at a time: each PDF document's file, and the display size of each photo on equipment and map pins. One that fails is tried again after a minute, then two, up to six hours. They're in the app's document directory (`src/offline/disk.ts`), kept out of iCloud backups by a native module of our own (`modules/backup-exclusion`) as expo-file-system can't do it; `file_refs` and `files` in `tally.db` say which records link to which file and what's been downloaded (`src/offline/files.ts`). Opening a PDF uses the downloaded file if there is one, and photos use theirs when the record itself comes from the offline copy. Signing out deletes the files and the settings.

## Search

Search is one field over everything in the phone's offline copy (see [Working offline](#working-offline)), with the results grouped by type and each opening the thing itself. It only reads `tally.db`, so it works the same without a connection.

- **What it finds:** members, shared contacts, on-call roles, equipment, what's stowed on vehicles, documents (their text too), document folders, checklists, map pins and map layers, in the units chosen in Profile. Members come from Contacts' own search.
- **What it doesn't:** whatever isn't in the offline copy, such as tasks, calendar events, reservations, agendas, photos, Notes, checklist runs, equipment logs and the text inside PDFs. The screen says so before a search and when nothing matches.
- **Matching** is as in Contacts: every word has to be the start of a word in the item, ignoring case and accents. "pump" finds "pumps", but not the other way round. A phone number is found however it's written. Titles count most, and a result shows the part of its text that matched.
- **Opening a pin, layer or folder** switches the Map or Documents to its unit, the same as choosing it there. A shared contact has its call, text and email buttons on the row.

The index is the `offline_search` table, with an FTS5 index over it (`src/search/indexing.ts`). The store writes it in the same transaction as each record, and a trigger removes what's deleted. Roles and pins are indexed by the current names of their people and layer. `src/search/text.ts` says what each type is found by: changing that needs a migration that calls `rebuildSearchIndex`, for records already on phones. Without FTS5, as on the web, it falls back to `LIKE`. Mock mode fills the offline copy from the mocks at launch (`src/mocks/offline.ts`), so things added after that aren't found.

**Stowed equipment** comes from each vehicle's list, shown on its Equipment screen (`src/stowage/`) and imported on the server with `cli import-stowage`. A result says which vehicle and locker the item is in. Something the unit tracks by itself is linked to its own equipment record, which its result opens, and that record and its result say where it's stowed. What's on a deleted vehicle isn't found.

## Shared contacts

Shared contacts are contacts added by hand to Contacts, for numbers everyone should have that aren't a member: a unit's Duty Officer phone or shed landline, or statewide ones such as the SOC, the EAP or peer support. They are stored by Tally's API (`api/`) and read through its GraphQL API.

- **Where:** with the search box empty, Contacts shows the unit's contacts under its name (the same unit as On Call above it), then the **Statewide** ones. A search narrows both by name and description, alongside the members it finds.
- **Offline:** they come with the contacts sync (see [Contacts and offline sync](#contacts-and-offline-sync)): each member gets the statewide ones and those of every unit they can use, stored in `tally.db`, so they show without a connection. Adding or editing needs one; a save updates the local copy straight away, then syncs.
- **Fields:** a name, and optionally a description, a phone number, whether that number can receive text messages, and an email address. Each contact has call, text (only when the number takes messages, so a landline only offers a call) and email buttons for whatever it has.
- **Who can change them:** anyone who can use the unit can add, edit or delete its contacts: **Add a contact** at the end of its list, or tap a contact to edit it. Statewide contacts are shown to every member, but only a super user can add, edit or delete them; for anyone else they aren't tappable and there's no add button.
- **Saving:** if someone else saved the same contact after you opened it, the API refuses your save and Tally says so instead of overwriting their change.
- **Mock mode:** `src/mocks/sharedcontacts.ts` has two Kiama Unit contacts and three statewide ones, with invented numbers. The mock member isn't a super user, so the statewide ones are read only.

## Tasks

Tasks is a to-do list shared by everyone at a unit. It is stored by Tally's API (`api/`) and read through its GraphQL API (`/graphql` on the chosen [environment](#environments)).

- **On the web:** Tasks is also in the web app's member area ([`web/src/app/tasks/`](../web/src/app/tasks/)), with everything below except starting a new note from a task.
- **Who can use it:** anyone who belongs to the unit, Admin or Member. Anyone can add, edit, complete or delete a task, and manage the unit's lists.
- **Due** is the main view. It shows every task that is due today or earlier, overdue ones first. **Scheduled** shows tasks with a later start date, so they can be checked or changed before they appear.
- **Units and lists:** tap the unit name at the top to switch unit, or to narrow the view to one list. Every task belongs to its unit and shows under **All tasks**. A list, such as Vehicles or Shed, is an optional extra way to group tasks. **Manage lists** adds, renames and deletes lists. Deleting a list doesn't delete its tasks. Tally remembers which unit and list you last looked at.
- **Dates and repeats:**
  - A task with a start date stays under Scheduled until that day.
  - A repeating task comes back every N days or weeks after someone completes it.
  - A task is overdue the day after it is due. A weekly task gets a full week before it counts as overdue.
  - All dates are Sydney days.
- **Assigning:** a task can be assigned to up to 20 people under **Assigned to** when adding or editing it: **Assign someone** picks one of the unit's members or its own contacts, or takes a typed name as free text (such as "Council"), and **Assign to me** adds you. See [Choosing people](#choosing-people). Unassigned, it's for anyone at the unit. Assigning doesn't limit who can see or complete it. Each row shows who it's assigned to, with **You** first and highlighted when it's yours, and members newly assigned (not contacts or free text) get a notification that opens the task (see [Notifications](#notifications)).
- **Photos:** a task can have up to 10 photos; see [Attached photos](#attached-photos). A task with photos shows the first one, with how many there are, at the end of its row; tap it to see them.
- **Notes:** a task can link up to 10 of its unit's notes; see [Linked notes](#linked-notes). The task form's **Notes** section lists them (tap one to read it), with **Link note** and **New note**.
- **Completing** a task always asks for confirmation first. If someone else completed or edited the task in the meantime, the API refuses the change and Tally says so instead of completing the task twice.

## Checklists

Checklists are lists of things to check that a unit defines for itself, such as a vehicle pre-start or locking up the shed. They are stored by Tally's API and read through its GraphQL API. Checklists opens from More; it can't be put in the tab bar yet.

- **On the web:** Checklists is also in the web app's member area ([`web/src/app/checklists/`](../web/src/app/checklists/)), with everything below. If someone else saved a checklist while you were editing it, the web lets you keep yours or use theirs.
- **Who can use it:** anyone who belongs to the unit, Admin or Member. Anyone can add, edit or delete a checklist, start one, check items on any run in progress, finish it, and see or delete any result.
- **A checklist** has a name, an optional description (when to use it) and 1 to 100 items, each one line, in the order to check them.
- **Editing:** **+** adds a checklist, and **Edit** on a checklist changes it. Type an item and press Return to add it and start the next. Pasting a list adds every line as an item, without its bullets, numbers or tick boxes. The arrows on an item move it up or down. If someone else saved the checklist in the meantime, the API refuses the change and Tally says so.
- **Running one:** **Start** on a checklist begins a run and opens it. Tap an item to check it, or again to clear it; each check shows who made it and when. Several people can work through the same run: it is re-read every 10 seconds while it's open, and it stays under **In progress** on the Checklists screen and the checklist's own until someone finishes it. Several runs of one checklist can be in progress at once.
- **Finishing:** **Finish** asks first, and says how many items aren't checked if any are. A finished run can't be changed, only deleted.
- **Results:** finished runs are listed under **Results**, newest first, on the Checklists screen (the whole unit's) and on each checklist (its own), 20 at a time with **Show earlier**. A result shows every item, who checked it and when, and which weren't checked. A run copies the checklist's name and items when it starts, so editing or deleting the checklist later doesn't change earlier results.
- **Units:** tap the unit name at the top to switch unit. Tally remembers which unit you last looked at.

## Readiness

Checks of vehicles and other equipment, for the whole organisation rather than a unit, shown when the instance has `READINESS` on. It opens from More, or from the QR code on a vehicle (`https://tally.sdunster.com/readiness/<type>?id=<call sign>`, `src/app/readiness/[classId].tsx`), which fills in both. A code scanned while signed out is remembered until they've signed in (`src/readiness/link.ts`).

- **The check in progress** is kept in `tally.db`'s `sync_state` (`src/readiness/store.ts`), one at a time, until it's submitted or discarded. It holds the whole check, so a change made meanwhile doesn't alter it, and the submission names the version shown. Logging out deletes it.
- **Photos and videos of problems** start uploading when added. Submitting waits for them and tries the failed ones again. On iOS videos are shrunk to 720p; Android can't, so it films for 40 seconds at most rather than 60.
- **Location** waits for one position good to 50 m (`src/readiness/fix.ts`), and gives up after a minute.
- It needs a connection to start and to submit. Nothing is lost when submitting fails.

## Notes

Notes is a notebook shared by everyone at a unit. Like Tasks, it is stored by Tally's API (`api/`) and read through its GraphQL API.

- **Who can use it:** anyone who belongs to the unit, Admin or Member. Anyone can add, edit or delete a note, and manage the unit's folders.
- **Units and folders:** tap the unit name at the top to switch unit, or to narrow the list to one folder. Every note belongs to its unit and shows under **All notes**. A folder is an optional extra way to group notes. **Manage folders** adds, renames and deletes folders. Deleting a folder doesn't delete its notes. Tally remembers which unit and folder you last looked at.
- **Search:** the search bar filters the notes shown by title, ignoring case.
- **Notes** have a one-line title and plain-text content. Most recently edited notes are listed first.
- **Saving:** if someone else saved the same note after you opened it, the API refuses your save and Tally says so instead of overwriting their change. Your edits stay on screen so you can copy them.
- **Linked from elsewhere:** tasks, map pins, equipment, calendar events and on-call roles can link to notes; see [Linked notes](#linked-notes). Linking, unlinking or deleting the item never changes the note.

## Photos

Photos is a stream of photos shared by everyone at a unit, kept for 30 days. It is stored by Tally's API (`api/`) and read through its GraphQL API (`TallyLocation.photos`, `photoUploadsRemainingToday`, `createPhoto` and `hidePhoto`). The files themselves are uploaded by the library in `src/uploads/`.

- **Who can use it:** any signed-in member, at any unit they belong to. Tap the unit name at the top to switch unit; Tally remembers it.
- **The stream:** thumbnails in a grid (3 columns on phones, more on wide screens), newest first, under a heading for each day: Today, Yesterday, then e.g. Monday 2 November. Days are by the phone's own clock, from when the photo was taken, or when it was uploaded if the file doesn't say. More load as you scroll, and pulling down refreshes. Thumbnails are cached by photo (not by their URL, which changes daily).
- **Adding photos:** + at the top right offers **Take photo**, **Choose from library** (several at once) and **Choose file**. HEIC photos are converted to JPEG on the phone. Each photo shows a placeholder with its progress at the top of the stream until it is added; a failure shows why, with **Try again** (it doesn't upload the file twice if only the last step failed) and **Dismiss**.
- **Limits:** a unit can add 100 photos a day. When 20 or fewer are left Tally says how many, and at 0 the + button is off ("This unit has added 100 photos today").
- **The viewer:** tap a photo to see it full screen. Swipe left and right between photos, pinch or double-tap to zoom (the full-size image loads while zoomed), drag down or press the close button to leave. One tap hides or shows the details: when it was taken (if the file says), when it was uploaded and by whom (their name from the contacts, or "A member"), and how long until it expires.
- **Saving a photo:** the download button at the top right of the viewer saves the photo to your phone's photo library. It asks first ("Save photo?": only save it if you understand NSW SES and your unit's rules and procedures for sharing photos; if in doubt, ask unit management), with **I understand, save**, **Save, don't ask me again** and **Cancel**. Choosing **Save, don't ask me again** saves straight away from then on; it's remembered on the phone (`tally.photos.skipSaveWarning` in the keychain) until you log out, so the next member is asked again. Tally then asks for add-only access to your library (iOS: "Add Photos Only"), downloads the full-size image (2560 px on the long edge), converts it to JPEG (the photos are served as WebP, which iOS Photos may not take), saves it, and deletes its temporary files. If access is off it says so and offers **Open Settings**. The button isn't shown on the web. The code is `src/photos/savePhoto.ts` and `PhotoActions`, shared with the attached photos' viewer; the "don't ask me again" setting is `src/photos/warnings.ts`. **It needs `expo-media-library`, a native module, so a new development build (`eas build --profile development` or `npx expo run:ios|android`) is needed before it works; Expo Go and old builds don't have it.**
- **Copying a photo:** the copy button beside it puts the photo on the clipboard, to paste into another app. It asks first in the same way ("Copy photo?", with **I understand, copy**, **Copy, don't ask me again** and **Cancel**), remembered separately from saving (`tally.photos.skipCopyWarning`) and also forgotten when you log out. It downloads the full-size image, converts it to JPEG, copies it with `expo-clipboard` and deletes its temporary files; it needs no permission. The button isn't shown on the web.
- **Mark for deletion:** hides the photo for everyone at once, after a confirmation. It is deleted after 7 days and there is no undo.
- **Mock mode:** `EXPO_PUBLIC_MOCK_AUTH=1` runs Photos against `src/mocks/photos.ts`, which follows the same rules (30 days, hiding, 100 a day) with a few generated photos.
- **Attaching:** a photo in the stream can also be attached to a task, piece of equipment or map pin, and then stays there after it leaves the stream; see [Attached photos](#attached-photos).

## Attached photos

Tasks, equipment and map pins can each have up to 10 photos, shown in the order they were added. They are stored by Tally's API (`photos` and `photoAssetIds` on `Task`, `Equipment` and `MapPin`), and everyone who can see the item can see them.

- **Adding:** **Photos** on the task, equipment or pin form has an **Add** tile, which offers **Take photo**, **Choose from library** (several at once), **Choose file** and **Choose from unit Photos**. The last opens the unit's photo stream (see [Photos](#photos)) to tick one or more; photos already attached show ticked. A photo chosen from the stream stays attached after the stream's 30 days are up.
- **Uploading:** photos from the camera, library or Files upload straight away, for the item's unit, with their progress on the tile; HEIC is converted to JPEG as in Photos. Save waits until every photo is up. A failed upload shows why; tap it to try again, or × to remove it. Uploads count towards your 200 a day, but not towards the unit's 100 photos a day in Photos.
- **Removing:** × on a photo takes it off the item when you save. Leaving the form without saving changes nothing.
- **Viewing:** tap a photo, in the form or where the item shows its photos (the equipment's page, the pin's card on the map, or the thumbnail on a task's row), to see it full screen, swipe between them and zoom, as in Photos.
- **Saving to your phone:** the viewer has the same download and copy buttons as Photos, with the same "Save photo?" and "Copy photo?" questions (and the same **don't ask me again** choices, shared with Photos), and saves the full-size image to your photo library or copies it to the clipboard; see [Photos](#photos).
- **Saving:** Tally only sends the photos when they've changed, so editing the rest of an item never touches them.
- **Mock mode:** the mock tasks, equipment and pins (`src/mocks/attachments.ts`) follow the same rules, and can attach the mock unit's photos or new uploads.

The code is in `src/attachments/`: the form's photo list and its uploads (`useAttachedPhotos`), the form section (`PhotoAttachments`), the unit Photos picker, a read-only row (`PhotoGallery`) and the viewer (`attached-photo`).

## Linked notes

Tasks, map pins, equipment, calendar events and on-call roles can each link to up to 10 existing notes from the same unit. The links are stored by Tally's API (`noteIds` and `notes` on `Task`, `MapPin`, `Equipment`, `CalendarEvent` and `OnCallRole`), and everyone who can see the item can see them.

- **Linking:** **Notes** on the item's form (the task, pin, equipment, event or role form) lists the linked notes by title, in the order they were linked. **Link note** opens the unit's notes, with a search box (by title), to tick one or more; notes already linked show as linked and can't be chosen again. Ten is the most, and the buttons go when it's reached.
- **Reading and editing:** tap a linked note to read it, with an **Edit** button for changing it. Back on the form, the list shows the note's new title, or drops it if it has been deleted meanwhile.
- **Reading on a detail screen:** a piece of equipment's page and an on-call role's page list their linked notes under **Notes**, read-only: tap one to open it. The section isn't shown when there are none, and the links are changed under **Edit**. A calendar event is viewed and edited on the same screen, so it has the form's **Notes** section.
- **Repeating events:** a repeating calendar event is one event, so its notes are linked to every time it repeats.
- **Unlinking:** × on a note, after a confirmation, takes it off the item when you save. The note itself stays in Notes, and deleting a task, pin, piece of equipment, event or role never deletes its notes.
- **New note:** **New note** is available once the form has a title. It makes a note with that title straight away, so it shows in the unit's Notes, links it to the form and opens it to write in. The link is saved with the rest of the form. If you then leave the form without saving, the note stays in Notes, unlinked.
- **Deleted notes:** The API keeps a link to a note deleted since it was linked. Tally doesn't show it but sends its ID back on save, so saving never fails over it; it counts towards the 10.
- **Saving:** Tally only sends the links when they've changed, so editing the rest of an item never touches them.
- **Mock mode:** the mock tasks, pins, equipment, events and roles (`src/mocks/linkednotes.ts`) follow the same rules, and some are seeded with links to the mock notes.

The code is in `src/linkednotes/`: the form's link list (`useLinkedNotes`, with its rules in `logic.ts`), the form section (`LinkedNotes`), the picker (`NotePicker`) and the read-only list for detail screens (`LinkedNotesList`).

## SOP notes

A unit can link one of its notes to each tool, holding the unit's standard operating procedure (SOP) for it. The links are stored by Tally's API (`TallyLocation.sopNotes` and `setSopNote`, with `SopPlace`) and are shared by everyone at the unit. The places are On Call, Equipment, Borrowing equipment (when a piece of equipment is changed to Borrowed), Tasks, Calendar, Map, Reservations, Notes and Photos.

- **Setting up:** **Profile › Unit Settings** (More › Settings, or the avatar). With more than one unit shown (see [Choosing units](#choosing-units)) it lists them first; with one it opens that unit. **Standard operating procedures** lists each place with its linked note's title, or None. Tap one to choose a note from the unit's Notes (with search), make a **New Note** (titled with the unit and place, like "Kiama Unit Equipment SOP", linked and opened for writing in), **Open Linked Note** or **Remove Link**. Saving a note opened from here comes back to these settings (Profile reopens with them on top), as does cancelling a new one. Anyone who can use the unit in Tally can change them, like its notes.
- **Showing them:** each tool shows its note as a compact card (an info icon, the note's title and first line, and "Tap to read more" when the note has more than that line, or the line is likely cut short) that opens the note. It renders nothing when no note is linked. `SopNoteBanner` (`<SopNoteBanner locationId place />`) is the one component; `useSopNote(locationId, place)` reads one place and `preview(content)` makes the preview. It shows for the unit the screen is showing:
  - **On Call, Equipment, Tasks, Notes, Photos:** in the list header, under the unit picker, so it scrolls with the list and shows in empty states.
  - **Reservations and Calendar:** under the unit picker; Reservations shows it above both the List and Timeline views.
  - **Map:** overlaid under the unit picker at the top of the map, clear of the bottom controls and cards.
  - **Borrowing:** on **Change status**, once **Borrowed** is chosen, above the reason field, so the borrowing SOP is read before saving. An item that is already Borrowed also shows it on its screen, under the status.
- **Older servers:** SOP notes are read in their own request, like Profile's developer check, so a server without them never breaks a screen: the tools show nothing and Unit Settings says they aren't available yet.
- **Mock mode:** `src/mocks/sopnotes.ts` checks links against the mock notes like the API does (a live note of the same unit) and links Kiama's Equipment and On Call to two of its notes.

The code is in `src/sopnotes/`: the API (`api.ts`), the per-unit cache and hooks (`SopNotesContext`, mounted at the root so Profile can use it), the places and `preview` (`logic.ts`) and the note picker (`components/SopNotePicker`). The screens are `src/app/profile/unit-settings.tsx` and `unit-sop.tsx`.

## Notifications

Notifications are messages Tally sends you about things in the apps, such as a reservation made for you, a task assigned to you, being put on an on-call role, or a change to a piece of equipment's status. They are stored by Tally's API and read through its GraphQL API (`myNotifications`, `myUnreadNotificationCount`, `markNotificationsRead` and `markAllNotificationsRead`).

- **The bell:** at the top left of the Feed tab. A red badge shows how many are unread (99+ above 99) and disappears at zero. Tapping it opens the Notifications screen.
- **Profile › Notifications:** opens the same screen, on the More tab, with the unread count beside it. While the Feed is hidden, the unread count shows on the profile picture at the top right instead of the bell.
- **The list:** newest first, each with its app's icon and colour (the same as the Feed's), title, detail, and how long ago ("5m", "2h", "3d"). Unread ones have a dot and a bolder title. Pull down to refresh; more load as you scroll. A notification from an app Tally doesn't know yet shows with a plain bell.
- **Reading:** opening the screen marks nothing read. Tapping a notification marks that one read and opens what it is about: an equipment notification opens the piece of equipment, an on-call one the role, a reservation one the reservation, a task one the task. These screens belong to their apps, which open on top of the More tab, so going back returns you to More. A notification with no target just gets marked read. **Mark all read** at the top right marks them all, and is disabled when nothing is unread.
- **Refreshing the count:** when you sign in or open the app, whenever the app comes back to the foreground, every 2 minutes while it is open, and after any mark-read (using the count the API returns). If a refresh fails, the badge keeps its last value.
- **On your phone:** each notification is also pushed to every phone you're signed in on, through APNs on iPhones and Firebase Cloud Messaging on Android (`src/push/`; the API's side is `api/src/push/`). Nothing asks for permission at launch. The top of the Notifications screen offers **Turn on notifications** until they're on, or **Open Settings** once they've been refused. While signed in with notifications allowed, the app registers this phone's token with the API at each start and whenever the OS replaces it (`registerPushDevice`), and takes it back at sign-out (`unregisterPushDevice`). Tapping a push opens what it's about, as tapping it in the list does. A push that arrives while Tally is open shows as a banner and refreshes the list and the count. On Android, pushes show in the **Notifications** channel.
- **Android setup:** Android needs Firebase's `google-services.json` for the app (`com.sdunster.tally`) in the Firebase console. It isn't in the repo. Put it at `app/google-services.json` for local builds (git ignores it), and upload it for EAS Build as a file environment variable: `npx eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment development --environment preview --environment production --visibility secret`. Without it Android builds still work, but get no pushes.
- **Mock mode:** `EXPO_PUBLIC_MOCK_AUTH=1` runs Notifications against `src/mocks/notifications.ts`: six sample notifications from the three apps, three of them unread, with marking read updating the badge. Their targets are the first mock equipment, role and reservation, so tapping opens those if the mocks hold them.

## Choosing people

Tasks (assignees), on-call roles (primary and secondaries), equipment reservations (who it's for) and agenda topics (the presenter) all name people the same way, as "parties" (`src/parties/`, the API's `Party` and `PartyInput`):

- **Who:** one of the unit's **members**, one of the unit's own **shared contacts** (not statewide ones), or **free text**: a typed name, one line of up to 200 characters, for anyone else. A list can mix all three.
- **Picking:** the picker (`PartyPicker`) asks the server for the unit's members and contacts each time it opens (`tallyLocation { members sharedContacts }`), rather than reading the local contacts, since saving needs the server anyway. The search box filters both by name; whatever is typed is also offered as **Use “…”**, and Return picks the only match or uses the text. Offline, it says so, and a typed name still works.
- **The server checks** that each newly added member belongs to the unit and each contact is one of the unit's own. Anyone already on a record stays, even after leaving the unit or being deleted.
- **Notifications** go to members only.
- **Older app versions** still send and read members alone (`assigneeIds`, `primaryPersonId`, `reservedForMemberIds`, `presenterId`, …); member IDs sent that way to a task or a role's secondaries replace only the members, keeping contacts and text.

## On Call

On Call lists a unit's on-call roles, such as Duty Officer or Duty Incident Commander, and who holds each one now. It is stored by Tally's API (`api/`) and read through its GraphQL API. Scheduling who is on call each week will come later.

- **On the web:** On Call is also in the web app's member area ([`web/src/app/oncall/`](../web/src/app/oncall/)), with everything below. Members have call and text links but no email, which Tally's API doesn't give. **Change who is on call** there changes any number of people, then saves once.
- **Who can use it:** anyone who belongs to the unit, Admin or Member. Anyone can add, edit or delete a role and change who is in it.
- **Roles** have a name, an optional description and an optional phone number that reaches whoever is on call, such as a duty phone that diverts to them. The role's call and text buttons use that number.
- **People:** a role with anyone in it has one **primary**, the first to contact, and any number of **secondaries**. Each shows call, text and email buttons for whatever the contacts database has for them, and the role shows when its people last changed. Anyone in a role, primary included, can be one of the unit's members, one of its own contacts (whose call, text and email buttons come from the contact) or a typed name, such as a neighbouring unit's duty officer (no buttons); see [Choosing people](#choosing-people). Taking out the primary moves the first secondary up; **Make primary** swaps them.
- **Units:** tap the unit name at the top to switch unit. Tally remembers the choice and otherwise starts at the unit of the member your account is linked to. The same unit's roles show at the top of Contacts, where a search also narrows them by role name.
- **Saving:** if someone else saved the same role after you opened it, the API refuses your save and Tally says so instead of overwriting their change.
- **Notes:** a role can link up to 10 of its unit's notes, such as a handover procedure, under **Notes** when adding or editing it, and they're listed on the role's page; see [Linked notes](#linked-notes).

## Equipment

Equipment is a register of a unit's gear, shared by everyone at the unit. Like Notes, it is stored by Tally's API (`api/`) and read through its GraphQL API.

- **Who can use it:** anyone who belongs to the unit, Admin or Member. Anyone can add, edit or delete equipment, change its status and log a check.
- **On the web:** Equipment is also in the web app's member area ([`web/src/app/equipment/`](../web/src/app/equipment/)), with everything below except starting a new note from an item, plus filters by type and status. It shows what's stowed on each vehicle too.
- **The list:** one flat list per unit, by name, showing each item's type, status and when it was last checked. Tap the unit name at the top to switch unit; Tally remembers the last one. The search bar filters by name or description, ignoring case.
- **Equipment** has a type (vehicle, trailer, vessel, radio, device, bag, box or tool; the API may add more, and Tally shows one it doesn't know by name), a one-line name, a plain-text description and a status: in service, has an issue (still usable, but something needs fixing), out of service, missing or borrowed.
- **The log:** tap an item to see its status and its log, newest first. **Change status** asks for the new status and a comment saying why, both required; the change and the comment go in the log. **I've checked it** adds a log entry saying you checked it, with an optional comment, and doesn't change the status. Adding equipment logs the status it starts in, with an optional comment.
- **Getting it fixed:** after you mark an item as having an issue or out of service (or add it in one of those statuses), Tally offers to add a task to get it fixed, at the item's unit. The task's title, details (what happened, when, who by and why) and list (one named for the item's type, like "Vehicles", or a general one like "Equipment" or "Maintenance", if the unit has one) are filled in for you to change. **Skip** adds nothing.
- **Photos:** a piece of equipment can have up to 10 photos, shown on its page above the log and added or removed under **Edit**; see [Attached photos](#attached-photos).
- **Notes:** a piece of equipment can link up to 10 of its unit's notes, such as a pre-start checklist, under **Notes** when adding or editing it, and they're listed on its page; see [Linked notes](#linked-notes).
- **Editing:** **Edit** changes the type, name, description, photos and linked notes, or deletes the item. The status can only be changed through the log, so every change has a reason. If someone else saved the same item, or changed its status, after you opened it, the API refuses and Tally says so instead of overwriting their change.

## Reservations

Reservations lets anyone at a unit book one or more pieces of the unit's equipment, most often a vehicle, for a time. It is stored by Tally's API (`api/`) and read through its GraphQL API. The equipment itself comes from [Equipment](#equipment).

- **On the web:** Reservations is also in the web app's member area ([`web/src/app/reservations/`](../web/src/app/reservations/)), with everything below except managing equipment. There, a save that overlaps isn't asked about again: its button says **Reserve anyway** or **Save anyway**.
- **Who can use it:** anyone who belongs to the unit, Admin or Member. Anyone can make, change or cancel a reservation, including someone else's.
- **The list:** the unit's upcoming reservations, soonest first, in sections by day (Today, Tomorrow, then dates). One already under way shows under Today, tagged **Now**. Each shows its times, the equipment and who it's for ("you" when it's for you alone, otherwise the members' names or the text). Pull to refresh. Tap the unit name at the top to switch unit; Tally remembers the last one.
- **Timeline:** the **List** / **Timeline** switch under the unit name shows the same reservations as a grid: a column for each day from 4 weeks before today to 12 weeks after (today highlighted, weekends shaded), and a row for each piece of equipment that has a reservation in that time (equipment with none is left out). Each reservation is a bar sized and placed by its start and end time, labelled with who it's for (green while under way); a short one is kept wide enough to tap, and one reserving several pieces is in each of their rows. Overlapping reservations of the same equipment stack, so none is hidden. Tap a bar to open the reservation. The equipment names stay on the left while the days scroll sideways, and it opens with today at the left edge. Pull to refresh. Unlike the list, it includes reservations that have finished.
- **Reserving:** **+** opens a new reservation. Tick the equipment (one or more; anything not in service shows its status), set when it starts and ends (from the next hour, for two hours, to begin with; moving the start keeps the length), and say who it's for under **For**: it starts with you, and **Add someone** adds the unit's members or contacts, or a typed name for anyone else, such as someone outside SES, an organisation or "Detailing / clean" (up to 20, in any mix; see [Choosing people](#choosing-people)). With nobody left on it, it's for you. Members you choose, other than you, get a notification that equipment was reserved for them. A description is optional. The end must be after the start and in the future, though it can already have started.
- **Overlaps:** if the same equipment is already reserved for any of that time, the form says so as you fill it in, listing the other reservations, and asks "Save anyway?" when you save. Overlaps are never refused: the people involved sort it out. In the list, every reservation that overlaps another is marked **Overlaps N other reservations**.
- **Changing:** tap a reservation to change any of it or **Cancel reservation**. Who it's for stays as it was unless you change it, so editing a reservation made for other members keeps them (even any deleted since). Members added in an edit are notified; those already on it aren't told again. If someone else saved the same reservation after you opened it, the API refuses your save and Tally says so instead of overwriting their change.
- **Managing equipment:** the **Equipment** button next to the unit name, and **Manage equipment** under the equipment in the form, open the Equipment app on the same unit to add, edit or retire equipment.
- **Times** are shown in the device's time zone, the same as the date and time pickers.

## Calendar

The Calendar holds a unit's events: training nights, meetings, open days and so on. It is stored by Tally's API (`api/`) and read through its GraphQL API.

- **On the web:** the Calendar is also in the web app's member area ([`web/src/app/calendar/`](../web/src/app/calendar/)), with everything below. The calendars picked are in the page's address there, rather than remembered.
- **Who can use it:** anyone who belongs to the unit, Admin or Member. Anyone can add, change or delete any event, and manage the unit's calendars.
- **The screen:** a month at a time, Monday first, with a coloured dot on each day for what's on (up to three colours), and the picked day's events below: all-day ones first, then by start time. **‹ ›** move a month, **Today** comes back, and tapping a day shows it. Pull to refresh. Tap the unit name at the top to switch unit; Tally remembers the last one.
- **Calendars:** a unit can have named calendars (say Training, Community, Unit admin), each with one of ten colours, and every event is in one of them or in none. Events show in their calendar's colour; events in none show in SES orange. **Calendars** (next to the unit name, and **Manage calendars** in the event form) adds, renames, recolours and deletes them. Deleting a calendar keeps its events, in no calendar.
- **Picking calendars:** the chips under the unit name pick which calendars show; several can be picked. With **All** (nothing picked), everything shows: every event, in a calendar or not, and the unit's equipment reservations. Once any are picked, only those calendars' events show, so events in no calendar only show under All. **Reservations** is a calendar of its own, in the Reservations app's teal, that shows the unit's equipment reservations ([Reservations](#reservations)); pick it alongside others to see both. Tally remembers the picks, and starts again from All when you switch unit.
- **Events:** **+** adds one on the picked day (from the next hour, for an hour, when that's today; otherwise 9 am). Give it a title, a calendar (preset to the one calendar picked, if just one is), when it starts and ends, and optionally a description. **All day** switches to whole days, a first and last day with no times; those dates mean the same day wherever you are. A timed event that runs past midnight shows on each day it covers, as "From …", "All day" and "Until …".
- **Repeats:** **Daily** or **Weekly** (on the weekday it starts), either forever or, with **Stop repeating**, up to and including a last day. A repeating event can last at most one repeat (a day, or a week). Timed repeats keep their Sydney time across daylight saving. Changing or deleting a repeating event changes or deletes every time it repeats; there are no one-off exceptions yet.
- **Notes:** an event can link up to 10 of its unit's notes under **Notes**, after its description; for a repeating event they apply to every time it repeats. See [Linked notes](#linked-notes).
- **Changing:** tap an event to change any of it or **Delete event**. If someone else saved the same event after you opened it, the API refuses your save and Tally says so instead of overwriting their change. Tapping a reservation opens it in Reservations.
- **Times** are shown in the device's time zone, the same as the date and time pickers.

## Agendas

Agendas is for getting organised for a unit's meetings. It is stored by Tally's API (`api/`) and read through its GraphQL API. So far it lists and plans meetings, lets members write each agenda as a shared document with tasks, calendar items, equipment, photos and more attached to its items, and runs the meeting itself, taking notes in the same document. Its minutes can be read, shared and saved as a note.

- **Who can use it:** any member signed in to Tally who is a member of the unit (or a user with access to it). Everyone can plan, change and delete any of the unit's meetings.
- **The screen:** **Upcoming** (today and later, soonest first) and **Past** (the latest 30, newest first) for the selected unit. A meeting that is under way is always first under Upcoming, with an **In progress** badge. Pull to refresh. Tap the unit name to switch unit; Tally remembers the last one.
- **Planning:** **+** asks for a title, when it starts (the next whole hour to begin with) and optionally a description (where, and what it's for). Tap a meeting to see it, and **Edit details** in its **…** menu to change it or **Delete meeting**. If someone else saved the same meeting after you opened it, the API refuses your save, and Tally says so, keeps what you typed and loads their version's number, so saving again replaces their change.
- **Rows** show the start and, once it has any, how many topics the agenda has ("Tue 7:30 pm · 4 topics").
- **The meeting is one document:** its screen has the title, status, time and description, then the agenda as bullets, the same before, during and after the meeting. Under each item is whose it is, then what is on it: a pill for each task, calendar item and so on, and its photos. (In the code and the API an item is also called a topic, and whose it is its presenter.)
- **Writing:** tap an item's text to write in it where it is. **Return** starts the next item, and Return or Backspace in an empty one takes it away again. **Add an item** at the end starts one there. A bar above the keyboard has **Attach**, whose item it is, **New line** (within the item), the formatting buttons of Notes, and **Done**. An item is Markdown of any length, and needs some text or something on it.
- **Saving:** text saves a moment after you stop typing and when you leave it; there is no Save button. If it can't be saved (no signal, say), the item says so and Tally tries again by itself, and asks before you leave the screen. If someone else changed the same text meanwhile, yours stays and you choose **Use theirs** or **Keep mine**. A change to something else of the item is never a conflict.
- **Attach:** take a photo, choose photos, make a **New task** (created at the meeting's unit, whichever unit Tasks is showing), or tick any mix of the unit's tasks, calendar items and reservations coming up, equipment, on-call roles, photos, notes and documents in one searchable sheet. What is already on one of the meeting's items is marked **On agenda**. An item holds at most 10 of each (notes and documents count together). Things attached to an empty item name it ("Weekly vehicle check", or "Calendar items and tasks" for several), until you write over the name. Anything deleted since is left out.
- **Pills:** tap one for what can be done with it: mark a task done or assign it, change equipment's status or log a check, change who is on call, or open its own screen. **Move to…** puts it on another item, or a new one, and **Take off this item** removes it from the agenda without changing the thing itself.
- **Moving and deleting:** hold an item and drag it, or let go for its menu: Attach, whose item it is, **Move up** and **Move down** (also there for VoiceOver and TalkBack), **History** and **Delete**. Deleting offers **Undo** for six seconds, and only then deletes it.
- **Whose item it is:** a new item is yours. Tap the name to choose another of the unit's members or contacts, or type a name for a guest; see [Choosing people](#choosing-people). Only a member is notified.
- **Running a meeting:** the **…** menu in the header has **Start meeting**, **Finish meeting** (after a confirmation) and **Reopen meeting**, with **Minutes**, **Edit details** and **View photos**. While a meeting is under way, the header shows how long it has been going (minutes and seconds, then hours and minutes from an hour) and the screen stays on. Anyone at the unit can start, finish or reopen. A finished meeting is read-only until you tap **Edit**.
- **Staying current:** until it is finished, a meeting is re-read every 15 seconds while its screen is in front and Tally is open, when you come back to the screen, and on pull to refresh. Text you haven't saved is never replaced.
- **Minutes:** a finished meeting has **Minutes** in its **…** menu (and a meeting under way has **Minutes so far**); **Finish** opens the minutes straight away. The API writes them from the agenda as Markdown (title, unit and date, then each topic in agenda order as a numbered heading with "Presented by", its text and its linked items), shown as in Notes, with pull to refresh. Tally reads them only on this screen, because the API looks up every linked item to write them. **Share** (also the icon in the header) opens the share sheet with the text, with the meeting's title as the subject; **Copy** puts it on the clipboard; **Save as note** makes a note called "Minutes: Monthly unit meeting (18 Nov 2026)" at the **meeting's unit** (whichever unit Notes is showing), outside any folder, and offers to open it.
- **Notifications:** when someone makes you the presenter of a topic, the notification opens the meeting at that item (target `agenda_item`).
- **Times** are shown in the device's time zone, the same as the date and time pickers.
- **Mock mode:** `src/mocks/agendas.ts` has four meetings at Kiama, the first with three topics (one for another presenter and added by someone else), linked to the mock tasks, equipment, roles, notes and photos, and follows the API's link rules (at most 10 of each, each once, from the meeting's unit); start, finish, writing in a topic, linking a created task and the written-up minutes (with Save as note) all work.

## Map

The Map shows places shared by everyone at a unit: staging areas, hazards, sandbag pick-ups and so on. Like Notes, it is stored by Tally's API (`api/`) and read through its GraphQL API.

- **On the web:** the Map is also in the web app's member area ([`web/src/app/map/`](../web/src/app/map/)), drawn with Leaflet and OpenStreetMap's tiles, which need no key. It has the pins, layers and members sharing their location, but not unit HQs, as the unit directory is only in the app.
- **Who can use it:** anyone who belongs to the unit, Admin or Member. Anyone can add, edit or delete a pin, and manage the unit's layers.
- **Units and layers:** the bar at the top of the map shows the unit and how many pins are showing; tap it to switch unit, or to narrow the map to one of the unit's layers. Every pin belongs to its unit and shows under **All pins**. A layer, such as Hazards or Resources, is an optional extra way to group pins, and each layer's pins have their own colour. **Manage layers** adds, renames and deletes layers. Deleting a layer doesn't delete its pins. Tally remembers which unit and layer you last looked at. When they change, the map moves to fit their pins. Opened with a `pin` parameter, it starts on that pin instead, with its details showing.
- **Pins** have a position, a one-line title, an optional address (free text; Tally doesn't look it up) and an optional longer note.
- **Pin types:** a pin can have a type, which shows as its icon on the map and on the pin's details: **Access** (a lock: gates, padlocks, key safes), **Entry** (a door: the way into a site), **Flood** (water) or **Hazard** (a warning sign). The icon sits in a circle of the pin's layer colour. A pin with no type (**Plain**) is an ordinary map pin. Choose the type under **Type** when adding or editing a pin.
- **Photos:** a pin can have up to 10 photos, such as the gate or the hazard itself, added under **Photos** when adding or editing it; see [Attached photos](#attached-photos).
- **Notes:** a pin can link up to 10 of its unit's notes, such as the gate code, under **Notes** when adding or editing it; see [Linked notes](#linked-notes).
- **Tapping a pin** shows its details and photos with **Edit** and **Directions** (opens Apple Maps or Google Maps).
- **Adding a pin:** **+** opens a new pin where the map is centred, on the layer being shown. Tap the small map to move the pin to the right spot, then fill in the title. Editing a pin works the same way.
- **Saving:** if someone else saved the same pin after you opened it, the API refuses your save and Tally says so instead of overwriting their change.
- **Your position:** the first time a map opens, Tally asks to use your location so the map can show where you are. Saying no just leaves it off.
- **Members sharing their location** with the unit (see [Locate](#locate)) show as purple circles with their initials, with a shaded circle for how accurate the position is; tap one for its details and directions. The bar at the top counts them, and the map refreshes them every 30 seconds.

The map is drawn by `react-native-maps`: Apple Maps on iOS, which needs no key, and Google Maps on Android. Expo Go includes `react-native-maps`, so the Map works there. A development build needs a new build after pulling this change (`npx expo run:ios`, or an EAS development build), and an Android build needs a Google Maps API key before its map will show. The key isn't in the repo: `app.config.ts` reads it from `GOOGLE_MAPS_API_KEY`. For local builds, put `GOOGLE_MAPS_API_KEY=<your key>` in `.env.local` (git ignores it). EAS Build gets it from the project's EAS environment variable of the same name (`npx eas-cli@latest env:set --name GOOGLE_MAPS_API_KEY --value <key> --environment development --environment preview --environment production --visibility sensitive`). In Google Cloud, limit the key to the Maps SDK for Android and to package `com.sdunster.tally` with your signing certificates' SHA-1 fingerprints. The web preview has no map: it lists the pins instead.

## Locate

Locate lets a member share where they are with their unit's members for a while, say on the way to a job or out on a search. It is stored by Tally's API (`api/`) and read through its GraphQL API.

- **Who can use it:** anyone who belongs to the unit, Admin or Member. You share with one unit at a time; the screen says so before you start ("Your location will be shared with members of …"). It starts on the unit you last shared with, else your primary unit; tap the unit to change it.
- **For how long:** 5 minutes, 15 minutes, 30 minutes or 1 hour. Starting another share replaces the one you have.
- **How often:** every minute, 2 minutes or 5 minutes, each marked with its battery cost (higher, moderate, lower). On Android the phone only gets a fix that often. iOS keeps the GPS on for the whole share, so there the interval mostly changes how often Tally sends it.
- **What others see:** you on the Map, as a purple circle with your initials and a shaded circle showing how accurate the position is, until 7 minutes after your last update. That covers a missed update or two; after that you drop off the map. Tapping you (or your row in Locate) shows when you last updated (and how long ago), how accurate it is, how often you update, until when you're sharing, and your speed, direction and altitude when the phone reported them. Someone who has missed an update is marked late; someone who has stopped but still shows is grey.
- **While sharing:** Locate shows who you're sharing with, how long is left, and when Tally last sent your position, with **Stop sharing**. Stopping takes you off the map straight away. Locate also lists everyone sharing at the unit; tap one to see them on the map. The Map's bar counts how many are sharing.
- **In the background:** in a development or store build, Tally keeps sending with the app in the background, using a background location task (`expo-location` with `expo-task-manager`). It only needs "while using" location permission, because you start it yourself: iOS shows the blue location indicator, and Android shows a "Sharing your location" notification. Expo Go can't run background tasks, so there Tally sends only while it's open, and catches up when you come back to it; Locate says to keep Tally open. Force-quitting Tally stops sending (you fade off the map 7 minutes later); opening it again before the share ends picks it up again.
- **When it stops:** Tally shows a system notification, "Stopped sharing your location". The one for the time running out is scheduled when you start, so it appears on time even if Tally is suspended. Stopping yourself, signing out, or the share being stopped from another device shows one straight away. Tally asks for notification permission when you first share; saying no only means no notification.
- **Privacy:** Tally only keeps your latest position, never a history, and deletes it 7 minutes after your last update or as soon as you stop. Positions are never logged.

`expo-location`, `expo-task-manager` and `expo-notifications` are all in Expo Go, so nothing here needs a custom native module. A development build needs a new build after pulling this change, for the background location mode (`UIBackgroundModes: location` on iOS, a location foreground service on Android, both set by the `expo-location` config plugin in `app.json`).

## WiFi

WiFi is SESLogin only (`WIFI`; see [Instance features](#instance-features)): Tally's own API has no WiFi networks.

WiFi lists networks by title. Tapping one shows its network name (SSID) and password, either of which copies when tapped, a QR code that another phone's camera joins the network from, and **Connect this device**:

- **iOS** asks to join, then joins, and remembers the network like one joined in Settings (`NEHotspotConfiguration`).
- **Android 10 and later** only let an app _suggest_ a network: it's saved and Android joins it whenever it's in range, after the user allows Tally's suggestions the first time. Older Android joins it directly. Either needs location permission, which Tally asks for. Android can't take a WEP network, or from 10 a hidden one, from an app; those say to use the QR code or Settings.
- **Web** has no button.

Connecting uses [`react-native-wifi-reborn`](https://github.com/JuanSeBestia/react-native-wifi-reborn), whose config plugin (in `app.json`) adds the iOS Hotspot Configuration and Access WiFi Information entitlements, so it needs a development build, and those capabilities on the App ID (EAS turns them on when it manages the credentials). Copying uses `expo-clipboard`.

The networks hold passwords, so they are **never in this repo or the app bundle**: SESLogin's `wifiNetworks` query gives them only to signed-in members, and SESLogin keeps them out of its repo too (its `WIFI_NETWORKS` secret; see "WiFi networks" in its `api/README.md`). `src/wifi/WifiContext.tsx` downloads them after sign-in and keeps them in the local database (the `wifi` table in `tally.db`) so they show offline. Each list has a version, a hash of its content; Tally sends the one it has at most once a day (10 seconds after launch or sign-in, when it comes back to the foreground or when WiFi opens, whichever comes first after a day has passed) and on every pull to refresh, and SESLogin sends the networks again only when they have changed. Sign-out deletes them from the device.

With `EXPO_PUBLIC_MOCK_AUTH=1` the networks come from `src/mocks/wifi.ts` (invented).

## Hike tracker

Hike tracker counts laps of a track, such as a 400 m oval, against distance and time targets, for walking or running a set distance in a set time. It runs entirely on the phone: there's no unit and nothing is sent to the API. It opens from More and can't be put in the tab bar yet.

- **Setup** (the sliders button at the top right): the lap length in metres, and any number of targets, each a distance in metres and an optional time, typed as minutes (`55`) or hours and minutes (`1:15`). The presets, which **Restore presets** brings back, are 400 m laps with targets of 2 km (no time), 4 km in 55:00 and 6 km in 1:15:00.
- **Running:** **START** starts the clock, then **LAP** marks each lap as you pass the line. **Undo** takes the last lap off. **Finish hike** stops the clock, and **New hike** (or **Clear hike** in Setup) clears the laps. The screen stays on while a hike is running (`expo-keep-awake`).
- **Each target** shows its laps done and needed and a bar on a shared distance scale. A timed target also shows:
  - **Ahead / Behind / On pace** (within 5 s), in seconds. It's where you'd stand if you marked a lap right now, or at your last lap if that's worse, so it falls while a slow lap drags on. When behind, it says the lap time needed from here.
  - When the next lap is due, the time a lap the target works out to, and the finish time at your average pace.
  - A yellow circle on the bar where the target's pace would have you by now.
  - Once reached, the time to spare or how far over.
- **Reached targets fold down** to one line (a tick, the target and its result), so the ones still to go stay in view; tap one to open its details again.
- **Laps:** every lap's time, running total and distance, newest first.
- **Storage:** the setup and the hike (its start and each lap as a timestamp) are kept in the keychain (`tally.hike.config`, `tally.hike.run`), so closing the app or locking the phone loses nothing. Both are forgotten on logout.

The code is in `src/hike/`: the rules (`logic.ts`, tested) and the stored state (`store.ts`).

## Units

Units is a directory of every NSW SES unit, for looking up a unit that isn't yours: where it is and how to reach it. It is SESLogin only (`CONTACT_SYNC`; see [Instance features](#instance-features)): the list is NSW SES's, which Tally's own API doesn't have. It comes in the same sync feed as the contacts (see [Contacts and offline sync](#contacts-and-offline-sync)), so it works offline. Zones and State Headquarters are listed too.

- **Who can use it:** anyone signed in. It lists every unit in the state, not just the ones you have access to, and isn't narrowed by **Profile › Units**.
- **The list:** every unit by name, with its code and suburb. The search box matches part of the name, ignoring case and punctuation (so "kuring" finds Ku-ring-gai), or the whole code (such as KMA). Pull to refresh.
- **A unit:** tap one for its code, its location on a map with the street address and **Directions** (opens Apple Maps or Google Maps), its postal address, phone and email, its rescue accreditations (rows marked "Not Applicable" are hidden) and how many members it has. Tap the call or email button beside a number or address to use it; the text can be selected to copy it. Anything SESLogin doesn't have, such as State Headquarters' address or the position of the few units without one, is left out.
- **Members:** opens everyone at the unit in name order, including members whose primary unit is elsewhere (they show their primary unit). It searches like Contacts. Tap a member for their details.
- **Mock mode:** `EXPO_PUBLIC_MOCK_AUTH=1` uses `src/mocks/directory.ts`, served by the mock sync server: ten units, including Kiama and Ku-ring-gai, near their real towns, plus a zone and State Headquarters.
- The map uses the same `react-native-maps` view as the Map, so the web preview lists the unit's pin instead of a map.

## Joining a unit

Someone signed in who belongs to no unit isn't shown the apps. The root layout (`src/app/_layout.tsx`) withholds them and shows the onboarding screens (`src/app/onboarding/`) instead; once a unit appears (after joining or creating one, or a request being approved) it opens the app. The same screens open as a modal from **Profile › Join or create a unit** (also at the top of **Profile › Units**) for people who already have units. The code is in `src/join/` (the API, pure decisions in `onboarding.ts`, join-link parsing in `token.ts`, countdowns in `countdown.ts`) and the API is `tallyViewer.onboarding`, `createMyPerson`, `createMyLocation`, `instanceLocations`, `requestToJoinLocation`, `cancelJoinRequest`, `locationJoinCode` and `joinLocationWithCode` (`api/src/join.rs`).

- **Who can:** `tallyViewer.onboarding` lists the organisations the user's email is accepted at, plus any they already have a person in. `AuthContext` loads it separately from the viewer, as it does `isDev`, so a server that can't answer just gives none. With several, the first screen asks which; with one it is skipped. An email no organisation accepts, and with no person, is told to ask an admin for an invitation.
- **Name:** someone with no person in the organisation (`person` is null) is asked their name first (`createMyPerson`); that is what lets a new user scan a code.
- **Create a unit:** a name field, then `createMyLocation`. They become its Admin. The API allows three a day per person; names needn't be unique.
- **Request to join:** a searchable list of the organisation's units (`instanceLocations`, which lists no members) with **Request**, **Requested** or **Member** on each. The unit's admins get an in-app notification and an email. **Waiting for approval** lists the pending requests with **Cancel**. Both screens refresh on focus, on returning to the foreground and every 30 seconds while shown, so an approval opens the app.
- **Scan a QR code:** the camera (`expo-camera`) reads a unit's join code. It accepts `https://tally.sdunster.com/join#<token>` and `tally://join?token=<token>`, and goes to the join screen.
- **Join screen** (`src/app/join.tsx`): "Join _unit_?" with the time left on the code, then `joinLocationWithCode`, which joins as a Member at once with no approval. A code only works for someone with a person in the unit's organisation, so a new user gives their name on this screen first. An expired or unknown code says so. It can be opened signed out: the token is kept in memory, the person signs in, and the app returns to the screen (after the name step).
- **The token and the fragment:** the web link keeps the token in the URL fragment, which Expo Router's search params never include. The join screen reads the `token` param, and otherwise the token in the link from `Linking.useLinkingURL()` (`tokenFromParams`).
- **Links:** `app.json` has the iOS associated domain `applinks:tally.sdunster.com` and an Android intent filter (auto-verified, `https`, `tally.sdunster.com`, path prefix `/join`). Both need the API to serve `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json`, which it builds from `APPLE_APP_IDS` and `ANDROID_APP_CERT_SHA256` (see `infra/README.md`). Until those are set, or on a phone without the app, a scanned code opens the web page (`web/src/tally/TallyJoin.tsx`), which has the install links, the organisation's instructions and an **Open in Tally** button.
- **New native code:** `expo-camera` and the associated domain are native changes, so the app needs a new development build (or release build) before scanning and universal links work. A JavaScript update alone isn't enough.
- **Mock mode:** `EXPO_PUBLIC_MOCK_AUTH=1` uses `src/mocks/join.ts`: the mock member already has units, so open Profile › Join or create a unit. It lists three more units to request, and `tally://join?token=mock-join-code` opens a join screen for the Wollongong Unit.

## Members

Admins manage their unit's people in **Profile › Unit Settings › (unit) › Members**, shown when the API says `tallyLocation { viewerIsAdmin }` is true. The row has a red count of join requests waiting. The code is in `src/members/` and the screens are `src/app/profile/members.tsx` and `join-code.tsx`.

- **Join requests** are at the top, oldest first, each with **Approve** (adds them as a Member and notifies them) or **Decline** (silent).
- **Members** are listed admins first, then by name. Tap one to change their role or remove them (with a confirmation). The API refuses to remove or demote a unit's last admin, and its message is shown.
- **Pending invitations** have **Revoke**. **Invite by email** sends an invitation (`inviteToLocation`) with a role of Member or Admin; the emailed link lasts 14 days.
- **Show join QR code** opens a full-screen QR code with the unit's name, a countdown and a **Share link** button. Each code (`createLocationJoinCode`) works for 30 minutes; while the screen is open a new one is fetched when 2 minutes are left, and the old one stays up until the new arrives. Many codes can be live at once.
- **Notifications:** a new request notifies the unit's admins (`join_request.new`, target type `location_members`), which opens this screen; an approval notifies the person (`join_request.approved`, target type `location`), which opens the unit's settings.
- **Mock mode:** `src/mocks/members.ts` makes the mock member an Admin of Kiama Unit only, with two requests waiting.

## Choosing units

Someone who belongs to many units can narrow the app to the units they work with. **Profile › Units** (shown when you have more than one unit; its first row, **Join or create a unit**, is also in Profile for everyone) lists every unit you belong to, from `tallyViewer { locations }`. (On SESLogin that is your primary unit plus any your SESLogin user can see, which for a super user is every unit in the state.)

- **All units** is on to begin with, except for a super user (`tallyViewer { isSuper }`), who starts with just their primary unit (`primaryLocationId`: the first of their units, or on SESLogin the unit on their member record). Tap a unit to show only that one, then tap others to add them. Unticking a unit removes it; the last one stays until you turn **All units** back on. Ticking every unit is the same as All units, so units you gain later show up too. A search box appears once you have 8 or more units.
- **Tasks, Notes, Photos, On Call, Agendas, Equipment, Reservations, the Calendar, the Map and Locate** (and the on-call roles at the top of Contacts) only offer the chosen units in their unit pickers. If the unit a feature last showed isn't chosen any more, it switches to the first chosen one. If none of the chosen units are left (say, your access was removed), they show all your units again.
- **Sign in** offers the chosen units in its unit picker too, but always keeps your primary unit in the list. Contact search covers every member, so it isn't filtered.
- The choice is stored on the device only (`tally.units.selected` in the keychain, or `localStorage` on web) and is cleared on sign-out, so a super user starts on their primary unit again at their next sign-in.

## Passkeys

**Profile › Passkeys** lists the passkeys that sign you in to Tally, from `tallyViewer { passkeys }`, most recently added first, with when each was added and last used. (On SESLogin, a passkey of the SESLogin user signed in alongside you also signs in to the SESLogin site, and says so: `signsInToSeslogin`, always false on Tally's own API.)

- **Rename** a passkey by tapping its name and typing (1–100 characters); it saves when you finish editing (`renameTallyPasskey`).
- **Delete** one with the bin, after confirming (`deleteTallyPasskey`). You can still sign in with a code sent to your email.
- **Add a passkey** opens the web app's `/tally/passkey` page in the in-app browser, on the same site as sign-in. Tally first asks the API for a single-use setup ticket (`startTallyPasskeySetup`), which goes in the URL fragment. The page asks for an email and sends it a code (only if that email signs in as you), then saves a passkey on the device. It then returns to the app at the OAuth redirect with `passkey=saved` (on Android that deep link lands on `oauth/callback`, which goes back to Passkeys). The list reloads whether or not one was saved.
- **Mock mode:** `src/mocks/passkeys.ts` has two, one of them the user's. Add saves one straight away, with no browser.

## Signed-in devices

**Profile › Signed-in Devices** lists every device you're signed in to Tally on, from `tallyViewer { signIns }`: this one first, then the most recently used. Each sign-in counts as a device, with when it signed in and was last active. A device you don't use for 30 days signs out by itself.

- **Sign out** a device to make it sign in again (`revokeTallySignIn`). Its session stops working straight away.
- **Sign out all other devices** does that for every device but this one.
- **Log out** on this device's row logs out here, the same as Log out in Profile.
- The API can't tell what each device is (no device names yet), so rows show dates only.
- **Mock mode:** `src/mocks/signins.ts` has this device and two others.

## Sign in and out

Sign in (`SIGN_IN`; see [Instance features](#instance-features)) records attendance in SESLogin, NSW SES's attendance system, which Tally's own API has no part in. There is no SESLogin session, so the app asks Tally's API for a short-lived signed assertion (`sesLoginAssertion`), exchanges it at SESLogin's token endpoint (JWT bearer grant, scope `tally_sign_in`) for an access token that can only sign in and out and list the member's units, and calls SESLogin directly with it (`src/signin/seslogin.ts`). The token is kept in memory only, with no refresh token: a new one is exchanged for when it nears expiry, and it is dropped on sign-out. A person whose Tally email isn't on an SES member record is told so, and a Tally account without an SES email is asked to sign in with one.

The Sign in app (a tab by default, and on More) lets a member sign in and out at their primary unit, or at another unit they can use, the same as typing their member number on that unit's kiosk. It uses SESLogin's self sign-in API (`selfSignInStatus`, `selfSignIn`, `selfSignOut`, with an optional `locationId` for a unit other than home) through the same GraphQL endpoint as Tasks, and it needs the signed-in account to be linked to a member in SESLogin. Without a link the tab says to ask your SESLogin administrator.

- **Which unit:** a member who can use more than one unit (their primary unit plus the units of the SESLogin user signed in alongside them; see [Choosing units](#choosing-units)) gets a unit picker at the top. On prod the units come from SESLogin (`tallyViewer { locations primaryLocationId }`), not Tally, since Tally's unit IDs mean nothing there. Tap it to choose where to sign in, as if at that unit's kiosk. Everything on the screen (the sign-in, the timer and Who's here) is for the chosen unit, and Tally remembers the choice. The list follows the units chosen in Profile (on prod, every unit SESLogin gives the member), but always includes the primary unit. Being signed in at one unit doesn't show at another, just as on the kiosks, so you can be signed in at two units at once. Members with only their primary unit see no picker.
- **Signed out:** shows the unit and one large **Sign in** button. Signing in twice is harmless; SESLogin returns the entry that is already open.
- **Signed in:** shows "Signed in at <unit> since <time>" and a live HH:MM:SS timer. The timer counts from the start time SESLogin holds, not from when the app noticed. Tally checks again when the tab is shown, when the app returns to the foreground and on pull-to-refresh. Times are in the device's time zone.
- **Who's here:** below the sign-in card, everyone signed in at your unit, oldest first, with a count. Guests are tagged "Guest" and your own row says "(you)". Each row shows how long they have been signed in ("45m", "3h 05m", "1d 2h"), coloured as on the kiosk: green up to 6 hours, then yellow, orange and red up to 12, dark red beyond. It shows whenever your account is linked to a member, signed in or not. It comes from the same `selfSignInStatus` query (`whosHere`), so it refreshes with the status (tab shown, app returns to the foreground, pull-to-refresh), every minute while the tab is open, and after you sign in or out. If that query fails, the card stays as it was and the error shows above it.
- **Sign out** takes three steps, with the kiosk's rules:
  1. Pick a category. There is a search box (short name, name and group, ignoring case and accents), a **Recent** section from the member's and the unit's recent sign-outs (up to 6), then the categories in sections by group. If any category has a group only those are offered, as on the kiosk; if none do (SESLogin hasn't filled the groups in yet) every enabled category is listed by name with no icons.
  2. Check the start and end times and the category. The end must be after the start and can't be in the future. An entry over 12 hours asks "is that right?" before it is sent. If the entry has been open more than 12 hours, Tally first asks "Did you forget to sign out?": "Yeah, I forgot" ends it an hour after the start, "No, this is a long entry" ends it now.
  3. Confirm. If the entry was changed elsewhere in the meantime (a `CONFLICT`), Tally shows SESLogin's message and refreshes. Other errors are shown and you stay on the screen.
- **Categories** are fetched once per app session. The recent list is only asked for when the picker opens, because it costs SESLogin extra reads.

### Category icons

The 72 category icons are SESLogin's SVGs, bundled in the app and drawn with `react-native-svg` (`src/signin/icons.ts` maps each icon name to its markup). The SVGs are navy (`#1f3d79`) with an orange accent; in dark mode Tally swaps the navy for the text colour. An unknown icon name shows a plain tag icon. When SESLogin adds or changes icons, regenerate the file from a SESLogin checkout and commit it:

```bash
node scripts/import-category-icons.mjs /path/to/seslogin
```

`react-native-svg` has native code, so after pulling this change you need a new development build (`npx expo run:ios`, or an EAS development build). An existing build will fail on the Sign in tab.

### Trying it without SESLogin

`EXPO_PUBLIC_MOCK_AUTH=1` runs Sign in against `src/mocks/signin.ts`: a linked member at Kiama Unit who can also sign in at Ku-ring-gai Unit (two people signed in there), starting signed out, with about 25 categories in three groups, a recent list, six other people signed in at the unit (two guests, one for over 12 hours; your own row appears and disappears as you sign in and out), and the server's checks (including a `CONFLICT` for a stale version). Two more variables change where it starts:

```bash
EXPO_PUBLIC_MOCK_SIGNED_IN_HOURS_AGO=13 EXPO_PUBLIC_MOCK_AUTH=1 npx expo start   # signed in 13 hours ago, for "Did you forget to sign out?"
EXPO_PUBLIC_MOCK_UNLINKED=1 EXPO_PUBLIC_MOCK_AUTH=1 npx expo start               # an account with no linked member
```

## Tab bar

Feed is always the first tab (unless hidden; see [Flags](#flags)) and More the last. The slots between them, 3 on phones and 4 on wider iPad and web windows (5 tabs is the most iOS shows before adding its own "More", and the most Android's bottom navigation allows), or one more of each with the Feed hidden, hold apps that can be tabs: Sign in, Contacts, Tasks, Calendar, Map, Locate, Equipment, Reservations, Notes, Photos, On Call and Agendas. Any of them that isn't in the tab bar opens from More.

- **Automatic (the default):** each slot goes to an app you open often. Opening an app, from its tab or from More, counts as a visit; opening it again within 30 minutes is the same visit. Visits fade with a 10-day half-life, so the tabs follow what you use these days. With no visits yet the tabs are Sign in, Contacts, Map and Equipment (the first three when there are only three slots).
- **Steady on purpose:** automatic tabs are only reconsidered at launch and when Tally comes back after 4 hours or more in the background, never while you use it. An app takes over an automatic slot only after about 3 recent visits and 1.5 times the use of the app it replaces, one slot at a time, in place, and never the tab you're on.
- **Manual:** **Edit** on More opens the Tab Bar screen, where you can pin a tab to keep it, choose a different app for it (that pins it) or move it. Changes apply when you leave the screen. **Make All Tabs Automatic** unpins everything. Long-pressing a tile on More adds it to the tab bar (pinned, in place of the least used automatic tab) or removes it, which also forgets its visits so it doesn't come straight back.

Visits and slots are kept in the local database (`app_usage` and `tab_slots` in `tally.db`), on this device only, and cleared on sign-out.

The tabs are chosen once the instance's features are known (`src/instance/`), since Sign in and Units depend on them. If that takes more than 2 seconds after signing in, the other apps stand in, without being saved, until they are.

Every tab-able app's screens live in one shared route group, `src/app/(tabs)/(more,signin,contacts,…)/`, so each app gets a stack of its own when it's a tab and opens on top of More when it isn't. The tab bar only declares triggers for the groups in use, which hides the rest. To make another app tab-able, add its id to that folder's name and give it a `screen` and `tab` icons in `src/apps/registry.ts`.

## Flags

`src/flags.ts` hides parts of Tally that aren't ready to show:

- **`HIDE_UNBUILT_APPS`** (on): More shows only the apps that work, not the placeholders that say "Coming soon".
- **`HIDE_FEED`** (on): no Feed tab. Tally opens on the first app tab instead (`src/app/index.tsx` picks it), the tab bar gets the Feed's slot for another app, and Notifications open from Profile.

## Keyboard and header handling

Screens with text inputs use [`react-native-keyboard-controller`](https://kirillzyusko.github.io/react-native-keyboard-controller/), the library Expo's keyboard-handling guide recommends (it's in Expo Go from SDK 58). `KeyboardProvider` wraps the app in `src/app/_layout.tsx`, and forms use the shared `KeyboardAwareScrollView` in `src/components/`, which scrolls the focused field into view above the keyboard on iOS and Android alike. A `FlatList` or `SectionList` with inputs gets the same with `renderScrollComponent={renderKeyboardAwareScrollView}`. New screens with text inputs should do the same, rather than set `automaticallyAdjustKeyboardInsets`, which fights the library. Its `KeyboardToolbar` is worth a look for longer forms such as Reservations and Calendar events.

From iOS 26, stack headers are see-through and a screen's content runs up under them. Every screen's root scroll view or list needs `contentInsetAdjustmentBehavior="automatic"` so it starts below the header (the shared `KeyboardAwareScrollView` sets it). Anything floating at the top of a screen that doesn't scroll, like the Map's unit picker, has to be placed below `useHeaderHeight()` itself.

## Project layout

```
src/app/                 Expo Router routes
  _layout.tsx            Theme + auth providers; guards signed-in vs signed-out screens
  sign-in.tsx            Splash / "Login to get started"
  join.tsx               A unit's join code, signed in or out
  onboarding/            Create, request to join or scan a code to join a unit
  (tabs)/_layout.tsx     Native tab bar: Feed, the apps chosen for the middle slots, More; every app's provider, shared by its tab and More
  (tabs)/(feed)/         Feed tab (own stack for its header): the feed and notifications
  (tabs)/(more,signin,…)/ Every app's screens, shared by the More tab and each app's own tab group: More (more, tab-bar),
                         Sign in (signin, signout-forgot, signout-category, signout-confirm), Contacts (contacts),
                         Tasks (tasks, task, task-select, task-lists),
                         Checklists (checklists, checklist, checklist-edit, checklist-run, checklists-select), Search (search), Notes (notes, note, note-select, note-folders),
                         Photos (photos, photos-select, photo), attached photos' viewer (attached-photo),
                         On Call (oncall, oncall-role, oncall-select),
                         Equipment (equipment, equipment-item, equipment-edit, equipment-log, equipment-select),
                         Reservations (reservations, reservation, reservation-select),
                         Calendar (calendar, calendar-event, calendar-select, calendar-calendars),
                         Agendas (agendas, agendas-select, meeting, meeting-edit, meeting-minutes, topic-task),
                         the Map (map, map-pin, map-select, map-layers), Locate (locate, locate-select),
                         WiFi (wifi, wifi-network), Contacts' member details (contact) and shared contacts (shared-contact),
                         Hike tracker (hike, hike-setup) and Units (units, unit, unit-members)
  profile/               Profile modal (own stack): index (name, Units, Unit Settings, Passkeys, Signed-in Devices, logout), units (choose which units the app shows), passkeys and devices, unit-settings and unit-sop (SOP notes)
  oauth/callback.tsx     Catches the OAuth redirect if it arrives as a deep link (back to Passkeys after adding one)
src/auth/                OAuth flow, token storage, the signed-in member
src/contacts/            Local contacts and units database, search and the offline sync
src/api/                 Minimal typed GraphQL client for the API
src/signin/              Sign in: API operations, category rules, times, bundled category icons, date and time field
src/tasks/               Tasks: API operations, selected unit/list, date rules, form fields
src/readiness/           Readiness: API operations, the check in progress, its questions, problems and uploads, and the QR code link
src/checklists/          Checklists: API operations, selected unit and its checklists, the rules for editing items, runs and their lists, progress and time text
src/search/              Search: what each type is found by, its index, the query and the screen
src/notes/               Notes: API operations, selected unit/folder, title search
src/photos/              Photos: API operations, the selected unit's stream and the photos being added, day grouping, the zoomable viewer
src/uploads/             Picking, checking, converting and uploading photos (used by Photos and attached photos)
src/attachments/         Photos attached to tasks, equipment and pins: the form section and its uploads, the unit Photos picker, the gallery and viewer
src/sopnotes/            SOP notes: API operations, per-unit cache and hooks, the places, first-line preview, note picker
src/linkednotes/         Notes linked from tasks, pins, equipment, events and roles: the form section, the unit Notes picker, the link list and the read-only list
src/notifications/       Notifications: API operations, the unread count and list provider, row styles, tap targets, relative times
src/map/                 Map: API operations, selected unit/layer, the map view (native and web stand-in), camera and colour rules
src/locate/              Locate: API operations, the sharer that sends this device's position (foreground and background task), stop notifications, share details
src/oncall/              On Call: API operations, selected unit and its roles, role card
src/parties/             Choosing people for tasks, roles, reservations and topics: the picker, the list rows, party helpers
src/sharedcontacts/      Shared contacts: API operations, the selected unit's and statewide contacts, search, contact row
src/equipment/           Equipment: API operations, selected unit, types and statuses, search
src/reservations/        Reservations: API operations, selected unit, overlap rules and time formatting
src/agendas/             Agendas: API operations, selected unit and its meetings, Upcoming/Past split and date text, what items link (links.ts) and the Attach sheet (components/), and the meeting's document (doc/): its change queue (session.ts), drafts, bullets, dragging and menus
src/calendar/            Calendar: API operations, selected unit and picked calendars, colours, day and month rules
src/wifi/                WiFi: API operations, the downloaded networks and their local copy, QR codes and joining one
src/hike/                Hike tracker: lap and target rules, the setup and hike kept on the phone
src/units/               The units chosen in Profile, and the filter every feature's unit list goes through
src/passkeys/            Passkeys in Profile: API operations and row text
src/signins/             Signed-in devices in Profile: API operations and row text
src/directory/           Units (the statewide unit directory): types, the directory read from the synced database, search
src/apps/                Every app on More, and which can be tabs (registry), and its icon
src/tabs/                Tab bar: choosing the middle slots from pins and usage, stored in the local database
src/components/          Shared UI (Avatar, ContactActions, TallyLogo, ProfileButton, NotificationsButton, KeyboardAwareScrollView)
src/mocks/               Mock feed, a mock sync server (contacts and units) and mock Tasks, Checklists, Notes, SOP notes, Photos, Notifications, On Call, shared contacts, Equipment, Reservations, Calendar, Map, Locate, WiFi, unit directory, units, passkeys, signed-in devices and sign-in APIs
src/theme/               Light/dark palettes
../core/                 @tally/core, the code shared with the web app: Tally's Markdown and the rules for changing a meeting's agenda
modules/                 Native modules of our own: backup-exclusion (iOS) keeps downloaded files out of backups
scripts/                 import-category-icons.mjs regenerates src/signin/icons.ts; graphql-types.mjs checks the GraphQL operations and writes their types
docs/                    The offline sync feed's contract
.github/workflows/       CI
```

## Checks

```bash
npm run format        # format everything with Prettier (format:check only checks)
npm run lint          # ESLint (Expo's config), which also fails on unformatted code; lint:fix fixes what it can
npm run graphql       # check the GraphQL operations against ../api/schema.graphql and write their types; lint and typecheck run it first
npm run typecheck
npm test              # Jest (jest-expo); test:watch reruns on change
```

CI (`.github/workflows/ci.yml`) runs all four on every pull request and push to `main`, with lint warnings treated as errors, and bundles the app for web, iOS and Android with `npx expo export` to catch anything that only breaks Metro.

`npm install` sets up a pre-commit hook (husky and lint-staged) that formats and lint-fixes the files you commit, and the checked-in VS Code settings format on save with the Prettier extension. `src/signin/icons.ts` is generated, so Prettier skips it.

### Tests

Tests live in a `__tests__` folder beside the code they cover (never in `src/app/`, where every file is a route), named `*.test.ts` or `*.test.tsx`. There are two kinds so far:

- plain logic, such as `src/signin/__tests__/time.test.ts` and `src/tasks/__tests__/dates.test.ts`
- components rendered with React Native Testing Library, such as `src/equipment/__tests__/StatusBadge.test.tsx`: `await render(...)`, then query with `screen`
