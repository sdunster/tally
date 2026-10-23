# Tally

A mobile app for NSW SES volunteers. Tally will become a home for unit tools: qualifications, contacts, chat, events, notices, a shared unit map, equipment and vehicle management, todo lists and on-call rosters.

This first version sets up the base:

- **Sign in** with OAuth 2.0 + PKCE against [SESLogin](https://seslogin.com).
- **Feed**: a welcome card plus a mocked feed of unit and service activity.
- **Contacts**: the member directory (about 12,000 people), stored on the device so browsing and search work offline. You can call, SMS or email from the list. It syncs from SESLogin; see [Contacts and offline sync](#contacts-and-offline-sync).
- **Tasks**: a shared to-do list for each unit, from SESLogin; see [Tasks](#tasks).
- **Notes** (from More): a shared notebook for each unit, from SESLogin; see [Notes](#notes).
- **More**: a 3-column grid of unit tools. Notes and Settings work; the rest are placeholders.
- **Profile**: opened from the avatar in any header; shows your name and lets you log out.
- **Light and dark mode**: follows the system setting.

Built with [Expo](https://expo.dev) SDK 58, Expo Router (native tabs) and TypeScript. iOS is the primary target for now, but nothing is iOS-only.

## Getting started

```bash
npm install
npx expo run:ios      # build and run a development build in the iOS simulator (needs Xcode)
```

Tally uses native modules (secure storage, native tabs) and a custom `tally://` URL scheme for the OAuth redirect, so use a development build, not Expo Go. You can also build in the cloud with `npx eas-cli@latest build --profile development --platform ios`.

### Configuring SESLogin

OAuth settings live in `app.json` under `expo.extra.auth`:

```json
"auth": {
  "issuer": "https://test.seslogin.com",
  "clientId": "tally",
  "scopes": ["seslogin"]
}
```

1. Register a **public** client (no secret) for Tally on SESLogin with the redirect URI `tally://oauth/callback`.
2. The client ID is `tally`; change it here if SESLogin issues a different one.
3. Adjust `scopes` to match what SESLogin supports.

Endpoints come from the issuer's `/.well-known/oauth-authorization-server` metadata, falling back to `/.well-known/openid-configuration`. After sign-in, the member's name comes from the `userinfo` endpoint when there is one, otherwise from the `id_token` claims. Tokens are kept in the device keychain (`expo-secure-store`) and refreshed on launch when they have expired.

### Trying the UI without SESLogin

In development builds you can skip the real OAuth flow and sign in as a mock member:

```bash
EXPO_PUBLIC_MOCK_AUTH=1 npx expo start --web     # or with run:ios
```

The bypass only works when `__DEV__` is true, so it can never ship in a release build. With it on, contacts sync from a mock server that generates 12,000 members, so the first download and search can be tried at realistic scale, and Tasks and Notes run against in-memory copies of the SESLogin API (`src/mocks/tasks.ts`, `src/mocks/notes.ts`) with a few sample tasks and notes.

## Contacts and offline sync

Contacts live in a local SQLite database (`expo-sqlite`, file `tally.db`):

- **Search** uses an FTS5 full-text index over name, preferred name, unit, role, member number, email and mobile number. Matching is by word prefix, ignores accents and punctuation (so "oconnor" finds "O’Connor"), and accepts phone numbers with or without spaces or `+61`. Results load 100 at a time in name order as you scroll. The web build of SQLite has no FTS5, so the web preview falls back to a slower `LIKE` scan.
- **Sync** pulls a cursor-based change feed from SESLogin (`expo.extra.contacts.syncUrl` in `app.json`) on sign-in, when the app returns to the foreground, every 15 minutes while it's open, and on pull-to-refresh. Each page is committed in its own transaction together with the cursor, so an interrupted first download resumes where it stopped. If the server expires the cursor, Tally downloads everything again and then removes contacts it didn't receive.
- **Sign-out** deletes the local copy.

The SESLogin endpoint isn't built yet. Its contract is in [`docs/contacts-sync-api.md`](docs/contacts-sync-api.md). Until it exists, a real sign-in shows "Couldn’t download contacts"; use `EXPO_PUBLIC_MOCK_AUTH=1` to try the feature.

## Tasks

Tasks is a to-do list shared by everyone at a unit. It is stored in SESLogin and read through its GraphQL API (`expo.extra.api.graphqlUrl` in `app.json`; SESLogin's `api/README.md` has a "Tasks" section that describes the API).

- **Who can use it:** anyone with access to a unit in SESLogin, Admin or Read only. Anyone can add, edit, complete or delete a task, and manage the unit's lists.
- **Due** is the main view. It shows every task that is due today or earlier, overdue ones first. **Scheduled** shows tasks with a later start date, so they can be checked or changed before they appear.
- **Units and lists:** tap the unit name at the top to switch unit, or to narrow the view to one list. Every task belongs to its unit and shows under **All tasks**. A list, such as Vehicles or Shed, is an optional extra way to group tasks. **Manage lists** adds, renames and deletes lists. Deleting a list doesn't delete its tasks. Tally remembers which unit and list you last looked at.
- **Dates and repeats:**
  - A task with a start date stays under Scheduled until that day.
  - A repeating task comes back every N days or weeks after someone completes it.
  - A task is overdue the day after it is due. A weekly task gets a full week before it counts as overdue.
  - All dates are Sydney days.
- **Completing** a task always asks for confirmation first. If someone else completed or edited the task in the meantime, SESLogin refuses the change and Tally says so instead of completing the task twice.

When running SESLogin locally (`make dev-local` serves GraphQL at the root, not `/graphql`), point Tally at it with `EXPO_PUBLIC_GRAPHQL_URL=http://localhost:8000/`.

## Notes

Notes is a notebook shared by everyone at a unit. Like Tasks, it is stored in SESLogin and read through its GraphQL API (SESLogin's `api/README.md` has a "Notes" section).

- **Who can use it:** anyone with access to a unit in SESLogin, Admin or Read only. Anyone can add, edit or delete a note, and manage the unit's folders.
- **Units and folders:** tap the unit name at the top to switch unit, or to narrow the list to one folder. Every note belongs to its unit and shows under **All notes**. A folder is an optional extra way to group notes. **Manage folders** adds, renames and deletes folders. Deleting a folder doesn't delete its notes. Tally remembers which unit and folder you last looked at.
- **Search:** the search bar filters the notes shown by title, ignoring case.
- **Notes** have a one-line title and plain-text content. Most recently edited notes are listed first.
- **Saving:** if someone else saved the same note after you opened it, SESLogin refuses your save and Tally says so instead of overwriting their change. Your edits stay on screen so you can copy them.
- SESLogin only has the Notes tables in its test environment so far, so Notes works against `test.seslogin.com` (the default) and a local SESLogin.

## Project layout

```
src/app/                 Expo Router routes
  _layout.tsx            Theme + auth providers; guards signed-in vs signed-out screens
  sign-in.tsx            Splash / "Login to get started"
  (tabs)/_layout.tsx     Native tab bar: Feed, Contacts, Tasks, More
  (tabs)/(feed)/         Feed tab (own stack for its header)
  (tabs)/(contacts)/     Contacts tab
  (tabs)/(tasks)/        Tasks tab (tasks, task, task-select, task-lists)
  (tabs)/(more)/         More tab, plus Notes (notes, note, note-select, note-folders)
  profile.tsx            Profile modal with logout
  oauth/callback.tsx     Catches the OAuth redirect if it arrives as a deep link
src/auth/                OAuth flow, token storage, user claims
src/contacts/            Local contacts database, search and SESLogin sync
src/api/                 Minimal typed GraphQL client for SESLogin
src/tasks/               Tasks: API operations, selected unit/list, date rules, form fields
src/notes/               Notes: API operations, selected unit/folder, title search
src/components/          Shared UI (Avatar, TallyLogo, ProfileButton)
src/mocks/               Mock feed, mini-app data, a mock contacts sync server and mock Tasks and Notes APIs
src/theme/               Light/dark palettes
docs/                    Specs for the SESLogin APIs Tally needs
```

## Checks

```bash
npm run typecheck
npm run lint
```
