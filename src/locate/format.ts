// Plain-language descriptions of a share's details, shared by Locate and the Unit Map.

// "just now", "3 min ago", "1 h 5 min ago".
export function formatAgo(at: number, now: number): string {
  const seconds = Math.max(0, now - at);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min ago` : `${hours} h ago`;
}

// "14 min left", "under a minute left", or "ended".
export function formatRemaining(endsAt: number, now: number): string {
  const seconds = endsAt - now;
  if (seconds <= 0) return 'ended';
  if (seconds < 60) return 'under a minute left';
  const minutes = Math.ceil(seconds / 60);
  return minutes < 60 ? `${minutes} min left` : `${Math.floor(minutes / 60)} h ${minutes % 60} min left`;
}

// "±8 m" or "±1.2 km"; null when the phone didn't say.
export function formatAccuracy(metres: number | null): string | null {
  if (metres === null) return null;
  if (metres < 1000) return `±${Math.round(metres)} m`;
  return `±${(metres / 1000).toFixed(1)} km`;
}

// "every minute", "every 2 minutes", "every 90 seconds".
export function formatInterval(seconds: number): string {
  if (seconds % 60 !== 0) return `every ${seconds} seconds`;
  const minutes = seconds / 60;
  return minutes === 1 ? 'every minute' : `every ${minutes} minutes`;
}

// "40 km/h"; null when the phone didn't say or isn't moving.
export function formatSpeed(metresPerSecond: number | null): string | null {
  if (metresPerSecond === null || metresPerSecond < 0.5) return null;
  return `${Math.round(metresPerSecond * 3.6)} km/h`;
}

// "N", "NE", …: the direction of travel, from degrees clockwise from north.
export function formatHeading(degrees: number | null): string | null {
  if (degrees === null || degrees < 0) return null;
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round(degrees / 45) % 8];
}

// A phone that has missed an update (plus a little slack for the network) is late:
// it may have lost signal, or Tally may have been closed.
export function isLate(updatedAt: number, intervalSeconds: number, now: number): boolean {
  return now - updatedAt > intervalSeconds + 30;
}

// "3:45 pm", in the device's time zone.
export function formatTime(at: number): string {
  return new Date(at * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

// The initials shown in a share's map marker: "SL" for Sam Lee, "A" for alex@….
export function initials(name: string): string {
  const words = name
    .split('@')[0]
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (name.includes('@')) return (words[0]?.[0] ?? '?').toUpperCase();
  return words
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}
