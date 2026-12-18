# Server search

Status (18 December 2026): proposed, not started. Follows `plans/search.md`, which built Search over the phone's offline copy.

## Goal

Search also finds tasks (open and completed), calendar events, equipment reservations, meetings and agenda topics. These aren't kept on the phone, and they won't be: syncing every past task and set of minutes to every phone costs more than it's worth. The API searches them instead, and the app shows its results below the phone's own.

## Decisions

- **Asked for:** search these on the server, not by adding them to the offline copy.
- **Proposed:**
  - PDF contents are left out for now. The server would need to extract and store each PDF's text first. The same query can return them later.
  - Checklist runs, photos and old Notes are left out. Runs have little text, photos have none, and Documents is replacing Notes.
  - Results need a connection, and so does opening one. Those screens already do.

## What it finds

| Type           | Matches                                    | Title shown            | Detail shown                                  | Opens                      |
| -------------- | ------------------------------------------ | ---------------------- | --------------------------------------------- | -------------------------- |
| Task           | title, description, list name, assignees   | title                  | due date, or "Completed 3 Dec"                | `/task?id=`                |
| Calendar event | title, description, calendar name          | title                  | next occurrence, or the last for a past event | `/calendar-event?id=&day=` |
| Reservation    | equipment names, who it's for, description | equipment names        | when, and who it's for                        | `/reservation?id=`         |
| Meeting        | title, description                         | title                  | when, and its status                          | `/meeting?id=`             |
| Agenda topic   | text, presenter                            | the topic's first line | the meeting's title and date                  | `/meeting?id=&itemId=`     |

The excerpt is the matching part of the description or text, as on the phone, shown only when the match isn't in the title.

## Design

### API: `Query.search`

```graphql
search(locationIds: [ID!]!, text: String!, types: [SearchType!], limit: Int): SearchResults!
# SearchResults { groups: [SearchGroup!]! }
# SearchGroup   { type: SearchType!, results: [SearchResult!]!, more: Boolean!, truncated: Boolean! }
# SearchResult  { type, id, locationId, title, detail, excerpt, at, open, meetingId }
```

- **Who can see what:** `require_member_location` for each unit (`api/src/graphql/auth.rs`). A unit the caller isn't in is an error, not an empty group, so the app can tell.
- **Matching:** each word must match the start of a word, ignoring case and accents, as `searchTerms` in `app/src/contacts/db.ts` does on the phone. A phone number is one run of digits. Fewer than two characters in all returns nothing. Put this in one module (`api/src/search.rs`) with its own tests, as `equipment::matches` only checks whether the whole text appears.
- **Ranking:** title matches first, then open or upcoming before done or past, then the nearest date. `limit` is per type, 5 by default and at most 50, with `more` saying there are others.
- **Reading:** each type's rows for each unit, from the indexes below, newest first, at most 2,000 per type and unit. `truncated` says the cap was hit, and the app then says older ones weren't searched. Names (lists, calendars, assignees, equipment, presenters) come from the dataloaders the screens' queries already use.
- **Deleted records** are left out, and so are agenda topics whose meeting has been deleted.
- **Logs** say how many rows each search read and how long it took, without the search text.

### Indexes

Two new GSIs, added in `infra/dynamodb.tf`:

| Table         | Index                          | Why                                                      |
| ------------- | ------------------------------ | -------------------------------------------------------- |
| `task`        | `location_id-created_at-index` | `open_location_id-show_date-index` lists only open tasks |
| `agenda_item` | `location_id-created_at-index` | `meeting_id-index` needs one query per meeting           |

Both tables already store `location_id` and `created_at` on every row, so DynamoDB fills the indexes itself. Events (`location_id-last_end-index`), reservations (`location_id-end_time-index`) and meetings (`location_id-starts_at-index`) need nothing new.

**Preprod and prod share these tables.** Applying adds the indexes for both at once. That's safe, as nothing old reads them and they change no rows, but apply it before deploying the API that uses them, and wait until both show `ACTIVE`. Add the second only once the first is `ACTIVE`.

### App

In `app/src/search/`:

- `serverSearch.ts`: the query, and a hook that sends it 400 ms after typing stops, with the units chosen in Profile, and drops answers to an old query. The phone's results still show at once.
- On screen, the server's groups go below the phone's, under the same kind of headings, with each type's app icon.
  - **While waiting:** "Searching tasks, events and meetings…" below the phone's results, without moving them.
  - **Offline or failed:** "Tasks, events and meetings can't be searched offline" (or "couldn't be searched"), with Try Again.
  - **Capped:** "Only the most recent were searched."
- "Show all" asks for that type again with a limit of 50.
- **Completed tasks:** `/task` is the edit form, and today only open tasks reach it, so it never says a task is done. Show "Completed 3 Dec by Sam" at the top for a completed task (the query already has `open`, and needs `completedAt` and `completedBy`), and check that saving one doesn't reopen it.
- The empty screen's list of what's searched gains these types, saying they need a connection.
- Mock mode: `src/mocks/` answers `search` from its mock tasks, events and meetings.

## Steps

One commit each:

1. **Indexes:** Terraform, then apply. Check `terraform plan` shows only the two GSIs (and the known `max_delivery_seconds` noise in `AGENTS.md`).
2. **Matching:** `api/src/search.rs`, with tests.
3. **Query:** `Query.search`, its schema in `api/schema.graphql`, tests against DynamoDB Local (`make test-local-db`). Deploy to preprod, then prod.
4. **App:** the hook, the screen's server groups, mock data, `app/README.md`. Release it only once the API is on prod.

## Checks

- API: each type found by each matched field; completed tasks found; deleted records and topics of deleted meetings not found; another unit refused; the cap and `truncated`; ranking; accents, apostrophes, phone numbers, quotes and punctuation-only text.
- App: format, lint, typecheck and `npm test` in `app/`. Tests for slow, failed and out-of-date answers, offline, and each result's link.
- **Before building step 3, count each unit's tasks, events, reservations, meetings and topics on prod,** and time a search of the largest unit once it's on preprod. If it's slow, lower the cap or read the types at the same time.
- On a phone: search with a slow connection and in airplane mode, and open a result of each type, including one in a unit the app isn't showing.

## Later

- **PDF contents:** extract each PDF's text when it's uploaded, store it, and return matching PDFs as `DOCUMENT` results.
- **A real search index,** if a unit outgrows reading its rows on each search. The query can stay the same.
- **Recently opened results,** shown on the empty screen.
