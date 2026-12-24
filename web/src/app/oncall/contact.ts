import type { Party } from "../meetings/parties";
import { todaySydney } from "../tasks/dates";

/** How to reach someone. */
export interface Contact {
  readonly phone?: string | null;
  /** Whether the phone takes text messages. */
  readonly sms?: boolean;
  readonly email?: string | null;
}

interface UnitContact {
  readonly id: string;
  readonly phone?: string | null;
  readonly phoneCanSms: boolean;
  readonly email?: string | null;
}

/**
 * How to reach someone in a role: a member by the mobile they share with their unit, one
 * of the unit's contacts by what is on it. There is no way to reach a typed name.
 */
export function contactFor(
  p: Party,
  mobiles: ReadonlyMap<string, string>,
  unitContacts: readonly UnitContact[],
): Contact {
  if (p.kind === "MEMBER" && p.id)
    return { phone: mobiles.get(p.id), sms: true };
  const contact =
    p.kind === "CONTACT" && unitContacts.find((c) => c.id === p.id);
  return contact
    ? {
        phone: contact.phone,
        sms: contact.phoneCanSms,
        email: contact.email,
      }
    : {};
}

/** A phone number as `tel:` and `sms:` links take it. */
export function dialable(phone: string): string {
  return phone.replace(/[^\d+]/g, "");
}

const TIME_ZONE = "Australia/Sydney";

const time = new Intl.DateTimeFormat("en-AU", {
  timeZone: TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
});
const date = new Intl.DateTimeFormat("en-AU", {
  timeZone: TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
});

/**
 * "Since 2:05 pm" today, otherwise "Since Mon 3 Nov", with the year when it isn't this
 * one. In Sydney's time, wherever this browser is, as in the app.
 */
export function sinceText(unixSeconds: number, now: Date = new Date()): string {
  const at = new Date(unixSeconds * 1000);
  const day = todaySydney(at);
  const today = todaySydney(now);
  if (day === today) return `Since ${time.format(at)}`;
  const text = `Since ${date.format(at).replace(",", "")}`;
  return day.slice(0, 4) === today.slice(0, 4)
    ? text
    : `${text} ${day.slice(0, 4)}`;
}
