import { formatAgo } from '@/locate/format';

import type { OfflineStatus } from './OfflineContext';
import type { SavedCounts } from './store';
import type { ScopeState, SyncType } from './types';

// When something was saved, in milliseconds: "3 min ago", or from a day on, "Mon 14 Dec".
export function formatSaved(at: number, now: number = Date.now()): string {
  if (now - at < 24 * 60 * 60 * 1000) return formatAgo(Math.floor(at / 1000), Math.floor(now / 1000));
  return new Date(at).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
}

export type Summary = { tone: 'ok' | 'busy' | 'offline' | 'problem' | 'empty'; title: string; detail: string };

// How the offline copy as a whole is, in a line and a detail.
export function summary(status: OfflineStatus, online: boolean, now: number): Summary {
  const { syncing, current, scopes, lastSyncedAt, error } = status;
  const saved = scopes.some((s) => s.lastSyncedAt != null);
  if (syncing) {
    const at = scopes.findIndex((s) => s.scope === current);
    return {
      tone: 'busy',
      title: lastSyncedAt ? 'Updating…' : 'Downloading…',
      detail: at < 0 ? 'Checking for changes' : scopes[at].name,
    };
  }
  const last = lastSyncedAt
    ? `Last updated ${formatSaved(lastSyncedAt, now)}`
    : saved
      ? 'Some of it hasn’t been downloaded yet'
      : 'Nothing is saved on this phone yet';
  if (!online) return { tone: 'offline', title: 'You’re offline', detail: last };
  if (error) return { tone: 'problem', title: 'Couldn’t update', detail: last };
  if (lastSyncedAt) return { tone: 'ok', title: 'Up to date', detail: last };
  return {
    tone: 'empty',
    title: saved ? 'Not finished' : 'Nothing saved yet',
    detail: 'It downloads by itself while Tally is open',
  };
}

// How one unit's copy is: when it was saved, or what's happening to it.
export function scopeState(scope: ScopeState, status: OfflineStatus, now: number): string {
  if (status.syncing && status.current === scope.scope) return scope.lastSyncedAt ? 'Updating…' : 'Downloading…';
  if (status.failed.includes(scope.scope)) return 'Couldn’t update';
  if (scope.lastSyncedAt) return formatSaved(scope.lastSyncedAt, now);
  return status.syncing ? 'Waiting' : 'Not finished';
}

// What's worth counting, in the order shown. Layers and folders only arrange the others.
const COUNTED: [SyncType, string, string][] = [
  ['MEMBER', 'member', 'members'],
  ['SHARED_CONTACT', 'shared contact', 'shared contacts'],
  ['EQUIPMENT', 'piece of equipment', 'pieces of equipment'],
  ['CHECKLIST', 'checklist', 'checklists'],
  ['MAP_PIN', 'map pin', 'map pins'],
  ['ON_CALL_ROLE', 'on-call role', 'on-call roles'],
  ['DOCUMENT', 'document', 'documents'],
];

// "42 members, 1 checklist, 12 documents"; null with nothing saved.
export function savedText(counts: SavedCounts[string] | undefined): string | null {
  const parts = COUNTED.flatMap(([type, one, many]) => {
    const n = counts?.[type] ?? 0;
    return n ? [`${n.toLocaleString('en-AU')} ${n === 1 ? one : many}`] : [];
  });
  return parts.join(', ') || null;
}
