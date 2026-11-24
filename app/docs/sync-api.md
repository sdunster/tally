# Offline sync API

Tally keeps the member's shared contacts in an on-device SQLite database, and on SESLogin also the NSW SES member directory (about 12,000 people) and unit directory, so Contacts and Units work offline. All of it comes from one endpoint, which Tally's own API (`api/src/offline_sync.rs`) and SESLogin both serve. This is SESLogin's contract as published, with notes on how Tally uses it.

**On Tally's own API** it receives no data from NSW SES, so it has no member or unit directory and `units` is never sent. `contacts` holds only the people who share a unit with the member (`id` is their person ID; `firstName`, `lastName`, and `locationId`/`unit` for the first such unit by name; no phone or email), so the member search in Tasks, On Call, Reservations and Agendas can find them. They come whole, in one page, on a full sync only; `total` is how many. The cursor remembers a hash of each list as last delivered, and when the member list has changed it answers `410 cursor_expired`, so the app syncs in full and drops anyone who has left. A delta sync's `contacts` is always empty. Everything below about contacts and units describes SESLogin. The client is `src/contacts/api.ts` (HTTP), `src/contacts/sync.ts` (sync loop), `src/contacts/db.ts` (storage) and `src/mocks/contacts.ts` (a mock server that follows this contract).

There is no separate units query: `Query.unitDirectory` and `/api/v1/contacts/sync` no longer exist.

## Request

```
GET /api/v1/sync?cursor=<opaque>&limit=<n>
Authorization: Bearer <Tally access token>
Accept-Encoding: gzip
```

- `limit` defaults to 1000 and is clamped to 1–2000. Tally sends 1000.
- The token is the same one Tally uses for `/graphql`.
- A full sync is several MB of JSON; gzip cuts it about tenfold. Tally doesn't set `Accept-Encoding` itself: the platform HTTP stacks already send it, and setting it by hand on Android turns off OkHttp's transparent decompression.

## Response

```json
{
  "contacts": [/* Contact or Tombstone, oldest change first */],
  "units": [/* Unit, by name; only when the list changed */],
  "sharedContacts": [/* SharedContact, by name; only when the list changed */],
  "nextCursor": "…",
  "hasMore": false,
  "total": 12034
}
```

- `nextCursor` is always present, including on the last page.
- `total` (live contacts) is only on a full sync's first page. Tally shows it as progress.

## Sync loop

- **Full sync:** no cursor. Keep calling with `nextCursor` while `hasMore` is true. When it finishes, drop any stored contact not received: a full sync sends no tombstones. Tally does this with a generation number on each row.
- **Delta:** call with the stored `nextCursor`, repeating while `hasMore`. Tally syncs automatically when its copy is over 24 hours old, checking 12 seconds after launch or sign-in (out of the way of the first screen's requests), on returning to the foreground and every minute while open. Pull-to-refresh and Profile → Update Now sync straight away.
- **Timing:** a change can take about 30 seconds to appear, because the server holds back the most recent 30 seconds of writes.
- Each page is committed in one transaction with its cursor, so an interrupted sync resumes where it stopped.

| Status                             | Tally does                                      |
| ---------------------------------- | ----------------------------------------------- |
| `410` `{"error":"cursor_expired"}` | Discards the cursor and runs a full sync        |
| `401`                              | Refreshes the token once and retries            |
| `503`                              | Fails this attempt; retries at the next trigger |

There is never a `403`.

**After upgrading:** contacts stored before this API lack the new fields, and old cursors get `410`. Schema version 4 forgets the cursor, so the first sync after upgrading is a full one. Schema version 5 adds the shared contacts table and keeps the cursor: SESLogin sends shared contacts with the next response to any cursor that hasn't had them.

## Contacts

Each entry is a tombstone `{ "id": "…", "deleted": true }` (delete that contact) or a whole contact. An upsert replaces the stored contact; a missing optional field or list means it's empty.

```jsonc
{
  "id": "…", // stable member id
  "firstName": "Ann",
  "lastName": "Smith",
  "preferredName": "Annie", // optional
  "memberNumber": "40064936", // optional
  "locationId": "…", // primary unit id; matches units[].id
  "unit": "Alpha Unit", // primary unit name, optional
  "email": "…", // optional
  "mobile": "+61400000000", // optional, E.164, first Australian mobile
  "phones": [
    // optional; every distinct number, mobile first, no faxes
    { "number": "+61400000000", "types": ["Primary Telephone", "SMS"] },
  ],
  "capabilityTags": [
    // optional; SES qualifications, sorted by id
    { "id": 12, "name": "Chainsaw", "description": "…" }, // name and description optional
  ],
  "units": [
    // optional; directory assignments, primary first, then by name
    {
      "entityId": "…", // always present
      "name": "Alpha Unit",
      "code": "ALP", // optional
      "locationId": "…", // optional: only for SESLogin units
      "zone": "Metro Zone", // optional
      "membershipType": "Member", // optional: Member, Probationary, Life, …
      "ranks": ["Unit Commander"], // optional
      "roles": ["Storm Team Leader"], // optional
      "positions": ["…"], // optional; paid-staff positions
      "isPrimary": true, // always present
    },
  ],
  "updatedAt": 1783655893, // optional; Unix seconds
}
```

- `phones[].types` are the SES directory's contact types. Only `mobile` is guaranteed to be E.164; the others come as the directory stores them.
- `units` can include clusters, Community Action Teams, zone capability units and staff sections. These have no `locationId`.
- **Unit membership:** a unit's members are the contacts whose `locationId` or any `units[].locationId` matches it. Tally indexes this in `contact_locations`.
- **Capability tags:** `id` is SES's numeric id and the stable key; `name` is for display.
- Tally shows the first rank, else role, else position (primary unit first) under each name, and searches names, units, ranks, roles, capabilities, member number, email and every phone number.

## Units

- When `units` is present, it is the complete list of enabled units, sorted by name. Tally replaces its whole stored list; a unit missing from it has closed.
- When `units` is absent, the list hasn't changed since the cursor's last delivery.
- A full sync's first page always includes `units`; later pages don't.
- Zones and State Headquarters are listed too.

```jsonc
{
  "id": "…", // location id; matches contacts' locationId
  "name": "Hornsby Unit",
  "code": "HOR", // optional
  "address": {
    // optional; every part optional
    "line1": "…",
    "line2": "…",
    "suburb": "Hornsby",
    "state": "NSW",
    "postcode": "2077",
    "formatted": "…", // whole address on one line, for display
  },
  "postalAddress": {/* same shape */}, // optional
  "latitude": -33.7,
  "longitude": 151.1, // optional (about 29 units have none)
  "phone": "…", // optional, as the directory writes it
  "email": "…", // optional
  "accreditations": [
    // optional; sorted by type
    { "type": "Flood Rescue", "status": "Accredited", "number": "…", "note": "…" },
  ],
}
```

- Any field except `id` and `name` may be missing. State Headquarters and a few pseudo-units have no address, phone or email. Zones and State Headquarters have no accreditations.
- Accreditations include rows with status "Not Applicable". Tally hides those.
- There is no parent-zone field yet.

## Shared contacts

Contacts added by hand in Tally: a unit's own, such as its Duty Officer phone, or statewide ones, such as the SOC, the EAP or peer support (see "Shared contacts" in the app README).

- They come like units: when `sharedContacts` is present it is the member's complete list, by name, and Tally replaces what it stored; a contact missing from it was deleted. When absent, nothing changed since the cursor's last delivery. A full sync's first page always includes it.
- The list is the member's own, not statewide: every statewide contact plus the contacts of each unit they can use in Tally (their primary unit and their user's units, or every unit for a super user). A member who gains or loses a unit gets the new list on their next sync.
- If SESLogin can't read them, it leaves `sharedContacts` out and sends it on a later sync; members and units still sync.
- Adding, editing and deleting go through GraphQL (`createSharedContact`, …). After a save Tally syncs straight away. Unlike contacts, the list isn't held back by the 30-second settle window and is read strongly consistently, so that sync already has the change. Other people's changes arrive with their next sync.

```jsonc
{
  "id": "…",
  "locationId": "…", // the unit; absent for a statewide contact
  "name": "Duty Officer phone",
  "description": "…", // optional
  "phone": "0400 000 000", // optional, as written
  "phoneCanSms": true, // always false without a phone
  "email": "…", // optional
  "updatedAt": 1783655893,
}
```

- Whether the member may edit one isn't sent: a unit's always, a statewide one only for a super user (`tallyViewer.isSuper`).
