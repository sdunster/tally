// A join code works for 30 minutes. The admin's QR screen asks for a fresh one this long
// before the current one runs out.
export const REFRESH_BEFORE_S = 120;

// Whole seconds left until `expiresAt` (Unix seconds), never below 0.
export function secondsLeft(expiresAt: number, nowMs: number): number {
  return Math.max(0, Math.ceil(expiresAt - nowMs / 1000));
}

// "29:05" for a countdown of `seconds`.
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// How a join code's remaining time reads: "Expires in 29:05", or "Expired".
export function expiryText(expiresAt: number, nowMs: number): string {
  const left = secondsLeft(expiresAt, nowMs);
  return left === 0 ? 'Expired' : `Expires in ${formatCountdown(left)}`;
}

// Whether the screen showing a code should ask for a new one now.
export function needsNewCode(expiresAt: number | null, nowMs: number): boolean {
  return expiresAt === null || secondsLeft(expiresAt, nowMs) <= REFRESH_BEFORE_S;
}
