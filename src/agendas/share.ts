// What the minutes screen hands to the share sheet and the Notes app.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// The longest title a note gets here (the same limit as a meeting's own title).
const MAX_NOTE_TITLE = 200;

// "18 Nov 2026" in the device's time zone, like the rest of Agendas.
export function minutesDate(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

// The title of the note "Save as note" makes: "Minutes: Monthly unit meeting (18 Nov 2026)". A long
// meeting title is cut (with …) so the whole fits.
export function minutesNoteTitle(meetingTitle: string, startsAt: number): string {
  const prefix = 'Minutes: ';
  const suffix = ` (${minutesDate(startsAt)})`;
  const room = MAX_NOTE_TITLE - prefix.length - suffix.length;
  const title = meetingTitle.trim();
  const shown = title.length > room ? `${title.slice(0, Math.max(0, room - 1)).trimEnd()}…` : title;
  return `${prefix}${shown}${suffix}`;
}

// The share sheet's content: the Markdown as the message and the meeting's title as the subject
// (Android's subject, iOS's activity title).
export function sharePayload(meetingTitle: string, markdown: string): { message: string; title: string } {
  return { message: markdown, title: meetingTitle.trim() || 'Meeting minutes' };
}
