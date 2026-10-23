# SESLogin contacts sync API

Tally keeps a full copy of the member directory (about 12,000 people) in an on-device SQLite database, so contacts and search work offline. This document describes the endpoint SESLogin needs to provide for Tally to keep that copy up to date. The client side is already built: see `src/contacts/api.ts` (HTTP), `src/contacts/sync.ts` (sync loop) and `src/mocks/contacts.ts` (a mock server that follows this contract).

## Summary

One endpoint, a **cursor-based change feed**:

```
GET /api/v1/contacts/sync?cursor=<opaque>&limit=1000
Authorization: Bearer <access token from Tally's OAuth client>
```

- **No cursor**: a full download, page by page, of every contact the caller may see.
- **With a cursor**: only what changed since that cursor (upserts and deletions), page by page.
- Every response returns a `nextCursor`, **including the last page**. Tally stores it and sends it on the next sync.
- When a cursor is too old to serve, return `410 Gone`. Tally then starts a full download again.

Tally syncs on sign-in, when the app returns to the foreground, every 15 minutes while it is open, and on pull-to-refresh. A sync with nothing new should be a single cheap request returning an empty page.

## Request

| Parameter | Notes                                                                                                |
| --------- | ---------------------------------------------------------------------------------------------------- |
| `cursor`  | Optional, opaque string from a previous response's `nextCursor`. Absent = full sync.                 |
| `limit`   | Optional page size. Tally sends 1000. Suggested default 1000, max 2000. The server may return fewer. |

Auth: a bearer access token issued to the `tally` OAuth client (public client, PKCE). On `401` Tally refreshes its token once and retries, then gives up until the next sync.

## Response (`200 OK`)

```json
{
  "contacts": [
    {
      "id": "EgwROVcY77iE",
      "firstName": "Nate",
      "lastName": "Adams",
      "preferredName": null,
      "memberNumber": "40064936",
      "locationId": "j2LhoZrjvEqW",
      "unit": "Shellharbour City Unit",
      "role": "Team Leader",
      "mobile": "+61412345678",
      "email": "nate.adams@example.com",
      "updatedAt": 1783655893
    },
    { "id": "Z12Lqupe0VrI", "deleted": true }
  ],
  "nextCursor": "eyJ2IjoxLCJzIjoxMjM0NX0",
  "hasMore": true,
  "total": 12034
}
```

| Field                       | Notes                                                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contacts`                  | Upserts and tombstones, in change order. May be empty.                                                                                                               |
| `contacts[].id`             | Stable, opaque, never reused. One entry per person (see open questions on people in several units).                                                                  |
| `firstName`, `lastName`     | Required strings.                                                                                                                                                    |
| `preferredName`             | Optional; shown instead of the first name when set.                                                                                                                  |
| `memberNumber`              | Optional string. Searchable.                                                                                                                                         |
| `locationId`, `unit`        | The person's unit: SESLogin location id and display name.                                                                                                            |
| `role`                      | Optional position title, such as "Unit Commander". Shown under the name and searchable.                                                                              |
| `mobile`                    | Optional. E.164 (`+61412345678`) preferred; Tally strips formatting and indexes both `04…` and `614…` forms. Omit or null when the member hasn't agreed to share it. |
| `email`                     | Optional.                                                                                                                                                            |
| `updatedAt`                 | Unix seconds of the last change to this contact. Informational only; ordering comes from the cursor, not this.                                                       |
| `{ "id", "deleted": true }` | Tombstone: remove this contact. Tally ignores tombstones for ids it doesn't have, so it is fine to send them during a full sync.                                     |
| `nextCursor`                | Always present, even when `hasMore` is false.                                                                                                                        |
| `hasMore`                   | `true` → Tally immediately requests the next page with `nextCursor`. `false` → caught up.                                                                            |
| `total`                     | Optional, full syncs only: roughly how many contacts the full sync will deliver. Used for the progress bar ("3,000 of 12,000").                                      |

Unknown extra fields are ignored, so fields can be added later without breaking older app builds.

## Errors

| Status                             | When                                                                                                                               | Tally does                                                                                          |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `401`                              | Missing, expired or revoked token                                                                                                  | Refresh the token once and retry                                                                    |
| `403`                              | Signed in but not allowed to see the directory                                                                                     | Shows the error; keeps whatever it has locally                                                      |
| `410` `{"error":"cursor_expired"}` | Cursor older than the retained change history, malformed, from another environment, or the caller's visibility changed (see below) | Discards the cursor and does a full sync. Rows not re-sent are removed once the full sync finishes. |
| `429` + `Retry-After`              | Rate limited                                                                                                                       | Fails this attempt; retries at the next trigger (at least a minute later)                           |
| `5xx`                              | Anything else                                                                                                                      | Same as 429                                                                                         |

Responses should be gzip-compressed (`Content-Encoding: gzip`). A full sync is roughly 3 MB of JSON before compression.

## How to implement it server-side

### Change sequence, not timestamps

Give every contact row a `change_seq` (64-bit integer) taken from a single monotonic counter. Assign the next value whenever a contact is **created, changed in a field the API returns, or removed**. The cursor encodes the highest `change_seq` the client has received:

```
SELECT ... FROM contact_feed
WHERE change_seq > :cursorSeq
ORDER BY change_seq
LIMIT :limit + 1        -- the extra row tells you whether hasMore is true
```

`nextCursor` encodes the `change_seq` of the last row returned, or, if no rows came back, the cursor the client sent (or the current maximum for an empty full sync).

Don't use `updatedAt` as the cursor. Timestamps collide (the nightly import stamps thousands of rows with the same second), clocks skew, and paging on a non-unique column skips or repeats rows.

**Commit order matters.** If two transactions take sequence numbers 100 and 101 and 101 commits first, a client can read 101, store it as the cursor, and never see 100. Avoid this by taking the sequence from a single counter row updated inside the same transaction as the change (the row lock serialises writers), or by only serving rows up to the lowest still-uncommitted sequence. Writes here are mostly the nightly member sync and occasional admin edits, so serialising them costs nothing noticeable.

### Only bump the sequence when something visible changed

SESLogin's member sync from SES HQ appears to touch `updatedAt` on every member each run. If that bumped `change_seq`, every device would re-download all 12,000 contacts after every import. Compare the API-visible fields (or a hash of them) and only assign a new `change_seq` when they actually differ.

### Deletions and tombstones

When a contact disappears from the feed, keep a tombstone row (`id`, `change_seq`, `deleted = true`) instead of deleting it outright. Disappearing includes: the member is deleted, they leave the SES (for example `missingSince` set by the HQ sync), they opt out of the directory, or they otherwise stop being visible. Purge tombstones after a retention window (suggest 90 days) and remember the highest purged sequence. A cursor at or below that value gets `410`, which makes the client do a full sync and clean up through its own sweep.

### Full sync consistency

A full sync is the same query starting from sequence 0, so it needs no snapshot. A contact that changes while the client is paging gets a new, higher `change_seq` and is delivered again later in the same pass. Tombstones can be included or skipped when there is no cursor. Skipping them makes the first download smaller, and the client removes anything it didn't receive once the last page arrives.

### Cursor format

Opaque to the client. Suggest base64url JSON such as `{"v":1,"s":12345,"scope":"<hash>"}`, ideally HMAC-signed so clients can't forge one. Include a version so the format can change later; an unrecognised version → `410`.

### Visibility and per-user scope

The simplest model is one directory that every authenticated member sees, giving a single global feed. If visibility differs per user (for example only your zone, or extra fields for unit leaders), put a hash of the caller's scope in the cursor. Return `410` when the hash no longer matches the caller's current scope: a user who gains access to a unit needs rows whose `change_seq` is older than their cursor, and a full sync is the simplest correct way to deliver them.

## Privacy and security

- This puts names, mobiles and emails for the whole membership on every device. Decide who may call it: any member with a linked SESLogin account, or only some roles. Respect any opt-out or "don't share my number" flag by omitting the field (or the whole contact) and bumping `change_seq` when that preference changes.
- Tally wipes its local copy on sign-out and stores tokens in the device keychain. The SQLite file itself isn't encrypted beyond the OS's file protection.
- Audit-log each **full** sync (user, time, count). Logging every 15-minute delta is probably noise.
- Consider a dedicated OAuth scope (for example `contacts:read`) instead of the general `seslogin` scope Tally requests today. If one is added, update `expo.extra.auth.scopes` in Tally's `app.json`.
- Rate limit per user. Normal use is at most a few small requests per user every 15 minutes, plus one full download per install.

## Open questions for SESLogin

1. **Where do mobile, email and role come from?** SESLogin's member records currently have names, member number, location and `sesApiPersonId`, but no contact details. They probably need to be pulled in by the existing HQ member sync.
2. **People in more than one unit.** SESLogin stores a member record per location. Tally currently shows one row per `id` with a single `unit`. Either pick a home unit and send one entry per person (keyed by `sesApiPersonId`), or send one entry per membership and accept duplicates in search. If people should be listed under several units, add a `units: [{ locationId, unit, role }]` array later; Tally will need a schema change for it.
3. **Who is the OAuth user?** Tally signs volunteers in through SESLogin. Confirm that volunteers (not just admin users) can get tokens, and how a token maps to a member for visibility rules.
4. **Directory scope.** Statewide for everyone, or limited?

## Acceptance checklist

- [ ] `GET` with no cursor pages through every visible contact; the last page has `hasMore: false` and a `nextCursor`.
- [ ] Calling again with that cursor immediately returns `contacts: []`, `hasMore: false`.
- [ ] Editing a member's name, phone, role or unit makes exactly that contact appear in the next delta.
- [ ] Re-running the HQ import with no real changes produces an empty delta.
- [ ] Deleting a member, or marking them as having left, produces a tombstone in the next delta.
- [ ] A cursor older than the tombstone retention window, malformed, or with a changed scope returns `410`.
- [ ] A contact edited while a client is mid-way through a full sync ends up in its latest state on the client.
- [ ] No sequence numbers are skipped under concurrent writes (see "commit order").
- [ ] Expired or invalid token → `401`; token without directory access → `403`.
- [ ] Responses are gzip-compressed; a 1000-item page responds in well under a second.
