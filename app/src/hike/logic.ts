// Hike tracker's rules: how far you've gone from the laps you've marked, and where that
// leaves you against each target. Pure, so it's easy to test; times are in seconds.

export type Target = {
  // Metres.
  distance: number;
  // Seconds to cover it in, or null for a distance-only target.
  time: number | null;
};

export type HikeConfig = {
  // Metres in one lap.
  lap: number;
  targets: Target[];
};

export type HikeRun = {
  // When START was pressed, in epoch milliseconds, or null before then.
  start: number | null;
  // When each lap was marked, in epoch milliseconds.
  laps: number[];
  // When Finish was pressed, which stops the clock.
  end: number | null;
};

export const PRESET: HikeConfig = {
  lap: 400,
  targets: [
    { distance: 2000, time: null },
    { distance: 4000, time: 55 * 60 },
    { distance: 6000, time: 75 * 60 },
  ],
};

export const EMPTY_RUN: HikeRun = { start: null, laps: [], end: null };

// Within this many seconds either way counts as on pace.
export const ON_PACE = 5;

export type TargetProgress = {
  lapsNeeded: number;
  lapsDone: number;
  // Metres covered towards this target, capped at its distance.
  covered: number;
  // Seconds from the start at which the target was reached.
  reachedAt: number | null;
  // Finish time at your average lap pace so far, while not yet reached.
  projected: number | null;
  // Timed targets only:
  // seconds per lap the target works out to.
  targetPerLap: number | null;
  // Positive when ahead of the target's pace, negative when behind. Once reached, the
  // seconds to spare (or over). Before that, it's where you'd stand if you marked a lap
  // right now, or at your last lap if that's worse, so it falls as a slow lap drags on.
  diff: number | null;
  // Seconds until the next lap is due to stay on pace; negative when it's overdue.
  nextLapIn: number | null;
  // Seconds per lap needed from here to make the target time.
  neededPerLap: number | null;
  // Metres the target's pace would have you at by now.
  pacePosition: number | null;
};

// Seconds from the start to each lap, and to now (or to the finish).
export function elapsed(run: HikeRun, now: number): { seconds: number; laps: number[] } {
  if (run.start === null) return { seconds: 0, laps: [] };
  const start = run.start;
  return { seconds: Math.max(0, ((run.end ?? now) - start) / 1000), laps: run.laps.map((t) => (t - start) / 1000) };
}

export function progress(target: Target, lap: number, laps: number[], seconds: number): TargetProgress {
  const n = laps.length;
  const lapsNeeded = Math.max(1, Math.ceil(target.distance / lap));
  const reached = n >= lapsNeeded;
  const reachedAt = reached ? laps[lapsNeeded - 1] : null;
  const covered = Math.min(n * lap, target.distance);
  const lastLap = n ? laps[n - 1] : 0;
  const projected = !reached && n ? (lastLap / (n * lap)) * target.distance : null;
  const base = { lapsNeeded, lapsDone: Math.min(n, lapsNeeded), covered, reachedAt, projected };
  const none = { targetPerLap: null, diff: null, nextLapIn: null, neededPerLap: null, pacePosition: null };
  if (target.time === null) return { ...base, ...none };

  const T = target.time;
  const pace = T / target.distance; // seconds per metre
  const targetPerLap = lap * pace;
  if (reachedAt !== null) return { ...base, ...none, targetPerLap, diff: T - reachedAt };

  const diffAtLap = n * lap * pace - lastLap;
  const due = Math.min(T, (n + 1) * lap * pace);
  const nextLapIn = due - seconds;
  const lapsLeft = (target.distance - n * lap) / lap;
  return {
    ...base,
    targetPerLap,
    diff: Math.min(diffAtLap, nextLapIn),
    nextLapIn,
    neededPerLap: (T - seconds) / lapsLeft,
    pacePosition: Math.min(target.distance, seconds / pace),
  };
}

// 0:42, 5:30, 1:02:05
export function formatDuration(seconds: number): string {
  const s = Math.round(Math.abs(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`;
}

// 42 s under a minute, then m:ss.
export function formatGap(seconds: number): string {
  const s = Math.round(Math.abs(seconds));
  return s < 60 ? `${s} s` : formatDuration(s);
}

// 400 m, 2 km, 4.4 km
export function formatDistance(metres: number): string {
  return metres < 1000 ? `${Math.round(metres)} m` : `${Number((metres / 1000).toFixed(2))} km`;
}

// A target time as typed: minutes ("55", "7.5") or h:mm ("1:15"). Blank is no time;
// undefined when it can't be read.
export function parseTargetTime(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const parts = t.split(':');
  if (parts.length === 2 && /^\d+$/.test(parts[0]) && /^\d{1,2}$/.test(parts[1]) && Number(parts[1]) < 60) {
    const s = Number(parts[0]) * 3600 + Number(parts[1]) * 60;
    return s > 0 ? s : undefined;
  }
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  const s = Math.round(Number(t) * 60);
  return s > 0 ? s : undefined;
}

// The reverse, for the setup form: whole minutes under an hour, h:mm from an hour.
export function targetTimeText(seconds: number | null): string {
  if (seconds === null) return '';
  const minutes = seconds / 60;
  if (minutes < 60 || !Number.isInteger(minutes)) return String(Number(minutes.toFixed(2)));
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

export function describeTarget(target: Target): string {
  return target.time === null
    ? formatDistance(target.distance)
    : `${formatDistance(target.distance)} in ${formatDuration(target.time)}`;
}

// Reads stored JSON back, falling back when it's missing or not the right shape.
export function parseConfig(json: string | null): HikeConfig {
  try {
    const c = JSON.parse(json ?? 'null');
    if (
      c &&
      c.lap > 0 &&
      Array.isArray(c.targets) &&
      c.targets.length &&
      c.targets.every(
        (t: Target) => t && t.distance > 0 && (t.time === null || (typeof t.time === 'number' && t.time > 0)),
      )
    ) {
      return { lap: c.lap, targets: c.targets.map((t: Target) => ({ distance: t.distance, time: t.time })) };
    }
  } catch {}
  return PRESET;
}

export function parseRun(json: string | null): HikeRun {
  try {
    const r = JSON.parse(json ?? 'null');
    if (r && Array.isArray(r.laps) && r.laps.every((t: unknown) => typeof t === 'number')) {
      const start = typeof r.start === 'number' ? r.start : null;
      if (start !== null || r.laps.length === 0) {
        return { start, laps: r.laps, end: typeof r.end === 'number' && start !== null ? r.end : null };
      }
    }
  } catch {}
  return EMPTY_RUN;
}

export type TargetDraft = { distance: string; time: string };

// Checks the setup form. Rows left blank are dropped; targets come back shortest first.
export function readSetup(lapText: string, rows: TargetDraft[]): { config: HikeConfig } | { error: string } {
  const lap = Number(lapText.trim());
  if (!lapText.trim() || !(lap > 0)) return { error: 'Enter a lap length in metres, such as 400.' };
  const targets: Target[] = [];
  for (const row of rows) {
    if (!row.distance.trim() && !row.time.trim()) continue;
    const distance = Number(row.distance.trim());
    if (!row.distance.trim() || !(distance > 0)) return { error: 'Each target needs a distance in metres.' };
    const time = parseTargetTime(row.time);
    if (time === undefined) {
      return { error: `Can’t read the time “${row.time.trim()}”. Use minutes (55) or hours and minutes (1:15).` };
    }
    targets.push({ distance, time });
  }
  if (!targets.length) return { error: 'Add at least one target.' };
  targets.sort((a, b) => a.distance - b.distance);
  return { config: { lap, targets } };
}
