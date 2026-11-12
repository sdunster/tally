// The landing page's words, from web/MARKETING.md. `shot` names a screenshot in
// ./screenshots/ (see scripts/import-screenshots.sh); `color` is the app's colour in
// app/src/apps/registry.ts.

export const HERO = {
  eyebrow: "For emergency service volunteers",
  title: "Everything your unit needs, in your pocket and ready to go.",
  body: "Tasks, equipment, the calendar, who's on call, meeting agendas and the unit map, all in one app on your phone, shared with everyone at your unit. Sign in with a code sent to your email or a passkey: no passwords, no forms, no waiting for an account. Built by volunteers who'd rather be out helping than chasing spreadsheets.",
};

export const MESSAGES = [
  {
    title: "Easy to use",
    body: "One app, one tool per tile. The tools you use most sit in the tab bar, and it follows your phone's light or dark mode.",
  },
  {
    title: "On the go",
    body: "Built for phones first. Take photos straight into a task or an equipment fault, and drop a pin where you're standing.",
  },
  {
    title: "Get organised",
    body: "Tasks with due dates and repeats, a shared calendar, meeting agendas that become minutes, and one equipment register.",
  },
  {
    title: "Win back your time",
    body: "Mark a vehicle out of service and Tally offers to create the task to fix it. Book equipment in seconds, with a warning when bookings overlap.",
  },
  {
    title: "Avoid paperwork",
    body: "Equipment checks, status changes and meeting minutes are recorded as you go. No clipboards, forms or typing it up afterwards.",
  },
  {
    title: "Collaborate",
    body: "Everything is shared with your unit. Tally tells you when a task is assigned to you, a reservation is made for you or you're put on call.",
  },
  {
    title: "Self-managed",
    body: "Your unit runs itself: unit admins approve who joins and choose who else is an admin. An audit log records every change, which keeps everyone honest.",
  },
  {
    title: "No complicated sign-in",
    body: "Sign in with an emailed code or a passkey. Join your unit by scanning its QR code or accepting an email invite.",
  },
  {
    title: "Built by volunteers, for volunteers",
    body: "Made by a volunteer, around how units actually run.",
  },
];

export type Feature = {
  title: string;
  body: string;
  color: string;
  shot?: string;
};

export const FEATURES: Feature[] = [
  {
    title: "Tasks",
    body: "A shared to-do list with lists like Vehicles and Shed, start and due dates, repeats, assignees and photos.",
    color: "#C2255C",
    shot: "tasks",
  },
  {
    title: "Equipment",
    body: "A register of vehicles, trailers, vessels, radios and gear, with each item's status, a full change log and a one-tap “I've checked it”.",
    color: "#6B6B73",
    shot: "equipment",
  },
  {
    title: "Reservations",
    body: "Book vehicles and gear for a time, as a list or a timeline, with a warning when bookings overlap.",
    color: "#0B7285",
    shot: "reservations",
  },
  {
    title: "Calendar",
    body: "Training nights, meetings and open days in colour-coded calendars, with reservations alongside.",
    color: "#2B6CD4",
    shot: "calendar",
  },
  {
    title: "Agendas",
    body: "Plan meetings, let members add topics, run the meeting and share the minutes.",
    color: "#F47B20",
    shot: "agendas",
  },
  {
    title: "On Call",
    body: "Who holds each duty role right now, like Duty Officer, with one-tap call, text and email.",
    color: "#E8590C",
    shot: "oncall",
  },
  {
    title: "Map",
    body: "Shared pins for staging areas, hazards, gates and access points, in layers, with photos.",
    color: "#2E9E4F",
    shot: "map",
  },
  {
    title: "Locate",
    body: "Share your location with your unit for 5 minutes to an hour, for example on the way to a job. It stops by itself.",
    color: "#7048E8",
    shot: "locate",
  },
  {
    title: "Notes",
    body: "A shared unit notebook. Link notes to tasks, equipment, events, pins and roles.",
    color: "#F59F00",
    shot: "notes",
  },
  {
    title: "Photos",
    body: "A shared photo stream for your unit, kept for 30 days.",
    color: "#0CA678",
    shot: "photos",
  },
];

export const MORE_FEATURES: Feature[] = [
  {
    title: "Unit SOPs",
    body: "Pin your unit's standard operating procedure to each tool, so it's right there when someone needs it.",
    color: "#495057",
  },
  {
    title: "Contacts",
    body: "On-call roles and your unit's key numbers in one place.",
    color: "#1971C2",
  },
  {
    title: "Members and joining",
    body: "Create a unit, invite by email or show a join QR code. Admins approve requests.",
    color: "#862E9C",
  },
];

export const BUILT_RIGHT = [
  {
    title: "Private",
    body: "Only you and your unit can see your unit's information.",
  },
  {
    title: "Secure",
    body: "Sign in with passkeys, no passwords to leak. Built with security first, and open source so anyone can check the code.",
  },
  {
    title: "Stable",
    body: "Solid cloud infrastructure with high uptime, so your unit's information is there whenever you need it.",
  },
  {
    title: "Mobile-first",
    body: "Designed for your phone, and easy to use on the go.",
  },
];

export const ORGANISATION = {
  title: "Bring Tally to your organisation",
  body: "With your organisation's support, Tally can do even more for your members.",
  shots: ["signin", "units", "wifi"],
  features: [
    {
      title: "Attendance sign-in and out",
      body: "Sign in at your unit from your phone, the same as the kiosk, with a live list of who's at the unit.",
    },
    {
      title: "Member directory",
      body: "The whole organisation's directory, searchable offline on your phone.",
    },
    {
      title: "Unit directory",
      body: "Every unit's address, phone, email and capabilities, on a map.",
    },
    {
      title: "Unit WiFi",
      body: "Join your unit's network with one tap or by scanning a QR code.",
    },
    {
      title: "Sign-up by work email",
      body: "Anyone with an organisation email address can sign up and join a unit without an invitation.",
    },
    {
      title: "Live vehicle and radio locations",
      body: "See where your unit's vehicles and radios are, on the map, as they move.",
    },
    {
      title: "Qualifications",
      body: "Your current qualifications, and a reminder before one expires, such as first aid or a fitness test. See who at the unit holds a skill.",
    },
    {
      title: "Training pathways",
      body: "See where you are in your training and what you still need to be awarded a capability.",
    },
    {
      title: "Notices",
      body: "Organisation and unit announcements, pushed to members.",
    },
    {
      title: "Activity feed",
      body: "One feed of what's happening at your unit and across the organisation.",
    },
  ],
};
