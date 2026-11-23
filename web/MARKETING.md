# Tally marketing site: key points

The content plan for the landing page at `https://tally.sdunster.com/`. It drives the copy,
the screenshots we collect and the page layout.

## Positioning

**One-liner:** Tally is the app for running your unit, built by volunteers for volunteers.

**Hero:** _Everything your unit needs, in your pocket and ready to go._

**Supporting paragraph:**

> Tasks, equipment, the calendar, who's on call, meeting agendas and the unit map, all in one
> app on your phone, shared with everyone at your unit. Sign in with a code sent to your
> email or a passkey: no passwords, no forms, no waiting for an account. Built by volunteers
> who'd rather be out helping than chasing spreadsheets.

**Audience:** emergency service volunteers. The site doesn't name any one organisation.

### Key messages

Each one becomes a short headline and a sentence or two on the page.

| Message                                 | What backs it up                                                                                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Easy to use**                         | One app, one tool per tile; the tools you use most sit in the tab bar. Follows your phone's light or dark mode.                                       |
| **On the go**                           | Built for phones first. Take photos straight into a task or an equipment fault; drop a pin where you're standing.                                     |
| **Get organised**                       | Tasks with due dates and repeats, a shared calendar, meeting agendas that become minutes, one equipment register.                                     |
| **Win back your time**                  | Mark a vehicle out of service and Tally offers to create the task to fix it. Book equipment in seconds, with a warning when bookings overlap.         |
| **Avoid paperwork**                     | Equipment checks, status changes and meeting minutes are recorded as you go. No clipboards, forms or typing it up afterwards.                         |
| **Collaborate**                         | Everything is shared with your unit. Notifications tell you when a task is assigned to you, a reservation is made for you or you're put on call.      |
| **Self-managed**                        | Your unit runs itself: unit admins approve who joins and choose who else is an admin. An audit log records every change, which keeps everyone honest. |
| **No complicated sign-in**              | Sign in with an emailed code or a passkey. Join your unit by scanning its QR code or accepting an email invite.                                       |
| **Built by volunteers, for volunteers** | Made by a volunteer, around how units actually run.                                                                                                   |

## Core features

These work today for any unit, with no organisation involved. The first 10 get large
screenshots; the last 3 go in a compact grid. Screenshots come from mock data (no real
people or units).

**Large screenshots:**

1. **Tasks:** a shared to-do list with lists (Vehicles, Shed…), start and due dates, repeats, assignees and photos.
2. **Equipment:** a register of vehicles, trailers, vessels, radios and gear, with status (in service, has an issue, out of service, missing, borrowed), a full change log and "I've checked it".
3. **Reservations:** book vehicles and gear for a time, as a list or a timeline, with overlap warnings.
4. **Calendar:** training nights, meetings and open days in colour-coded calendars, with reservations alongside.
5. **Agendas:** plan meetings, let members add topics, run the meeting and share the minutes.
6. **On Call:** who holds each duty role right now (Duty Officer and so on), with one-tap call, text and email.
7. **Map:** shared pins for staging areas, hazards, gates and access points, in layers, with photos.
8. **Locate:** share your location with your unit for 5 minutes to an hour, for example on the way to a job. It stops automatically.
9. **Notes:** a shared unit notebook; link notes to tasks, equipment, events, pins and roles.
10. **Photos:** a shared unit photo stream, kept for 30 days.

**Compact grid:**

11. **Unit SOPs:** pin your unit's standard operating procedure to each tool, so it's right there when someone needs it.
12. **Contacts:** on-call roles and your unit's key numbers in one place.
13. **Members and joining:** create a unit, invite by email or show a join QR code; admins approve requests.

### Built right

A strip of four points under the features:

- **Private:** only you and your unit can see your unit's information.
- **Secure:** sign in with passkeys, no passwords to leak. Built with security first, and open source so anyone can check the code.
- **Stable:** solid cloud infrastructure with high uptime, so your unit's information is there whenever you need it.
- **Mobile-first:** designed for your phone, easy to use on the go.

## With your organisation's support

A "Bring Tally to your organisation" section aimed at people who make decisions, ending with
the "Talk to us" link. Some of these are built and some aren't; the site doesn't distinguish.
Screenshots come from in-app mocks, which will also be available in the app for anyone who
wants to see them.

- **Attendance sign-in and out:** sign in at your unit from your phone, the same as the kiosk, with a live list of who's at the unit.
- **Member directory:** the whole organisation's directory, searchable offline on your phone.
- **Unit directory:** every unit's address, phone, email and capabilities, on a map.
- **Unit WiFi:** join your unit's network with one tap or by scanning a QR code.
- **Sign-up by work email:** anyone with an organisation email address can sign up and join a unit without an invitation.
- **Live vehicle and radio locations:** see where your unit's vehicles and radios are, on the map, as they move.
- **Qualifications:** your current qualifications, and a reminder before one expires, such as first aid or a fitness test. See who at the unit holds a skill.
- **Training pathways:** see where you are in your training and what you still need to be awarded a capability.
- **Notices:** organisation and unit announcements, pushed to members.
- **Activity feed:** one feed of what's happening at your unit and across the organisation.

## Calls to action

- **App stores:** "Download on the App Store" and "Get it on Google Play" badges, in the hero
  and again at the bottom of the page. The App Store badge links to Tally's listing. Google
  Play shows but is disabled (greyed out, not clickable), labelled "Coming soon", until
  `PLAY_STORE_OPEN` in `src/lib/stores.ts` is switched on.
- **Talk to us:** "Talk to us about your organisation" →
  `mailto:support@tally.sdunster.com`, at the end of the organisation section.

## Footer

- **Privacy policy** → `/privacy` (exists).
- **Support** → `/support` (exists).
- **GitHub**: disabled for now (greyed out, no link), enabled later with the repo URL.
- "Built by volunteers" and © year, Tally.

## Tone and guardrails

- Plain, warm, Australian English ("organise", "unit", "colour"). Short sentences.
- Tally is independent: no organisation's name, logo, colours or uniform imagery, and
  nothing that suggests endorsement.
- Screenshots use made-up units and people (mock mode), never real member data.
