import type { AnswerValue_answer$data } from "./__generated__/AnswerValue_answer.graphql";

export type Answer = Omit<AnswerValue_answer$data, " $fragmentType">;

const FUEL: Record<string, string> = {
  FULL: "Full",
  THREE_QUARTERS: "3/4",
  HALF: "1/2",
  QUARTER: "1/4 or below",
};

/** What a step's question asks for, for someone reading the library. */
export const ASKS: Record<string, string> = {
  FUEL: "Asks for the fuel level",
  LOCATION: "Asks for the location, typed or from the phone",
  PASSENGERS: "Asks who is on board",
  YES_NO: "Asks for yes or no",
};

/** Someone's answer, in words. A position is left to `mapUrl`. */
export function answerText(answer: Answer): string {
  switch (answer.kind) {
    case "FUEL":
      return FUEL[answer.fuelLevel ?? ""] ?? "Unknown";
    case "LOCATION":
      return answer.locationText ?? "";
    case "PASSENGERS":
      return answer.passengers?.length
        ? answer.passengers.join(", ")
        : "Nobody else";
    case "YES_NO":
      return answer.yes ? "Yes" : "No";
    default:
      return "";
  }
}

export function positionText(p: NonNullable<Answer["position"]>): string {
  const point = `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`;
  return p.accuracy == null
    ? point
    : `${point} (within ${Math.ceil(p.accuracy)} m)`;
}

export function mapUrl(p: NonNullable<Answer["position"]>): string {
  return `https://www.google.com/maps/search/?api=1&query=${p.latitude},${p.longitude}`;
}

/** Where a vehicle's QR code leads: only this site's links open the app. */
export function checkLink(classId: string, identifier: string): string {
  const link = `https://tally.sdunster.com/readiness/${encodeURIComponent(classId)}`;
  const id = identifier.trim();
  return id ? `${link}?id=${encodeURIComponent(id)}` : link;
}

export function problemsText(count: number): string {
  if (count === 0) return "No problems";
  return count === 1 ? "1 problem" : `${count} problems`;
}
