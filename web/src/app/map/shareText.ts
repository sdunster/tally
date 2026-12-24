/** What to say of a shared position, as the app's Locate does. */

/** "SL" for Sam Lee. */
export function initials(name: string): string {
  return name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0])
    .join("")
    .toUpperCase();
}

/** "just now", "3 min ago", "1 h 5 min ago". */
export function agoText(at: number, now: number): string {
  const seconds = Math.max(0, now - at);
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ""} ago`;
}

/** "±8 m" or "±1.2 km". */
export function accuracyText(metres: number): string {
  return metres < 1000
    ? `±${Math.round(metres)} m`
    : `±${(metres / 1000).toFixed(1)} km`;
}

const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

/** "Moving NE at 40 km/h"; null when still, or the phone didn't say. */
export function movingText(
  speed: number | null | undefined,
  heading: number | null | undefined,
): string | null {
  if (speed == null || speed < 0.5) return null;
  const way =
    heading == null || heading < 0
      ? ""
      : ` ${POINTS[Math.round(heading / 45) % 8]}`;
  return `Moving${way} at ${Math.round(speed * 3.6)} km/h`;
}

/** Whether an update is overdue: it may have lost signal. */
export function isLate(
  updatedAt: number,
  intervalSeconds: number,
  now: number,
): boolean {
  return now - updatedAt > intervalSeconds + 30;
}
