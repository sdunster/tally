import type { TaskList } from '@/tasks/types';

import { statusLabel, typeInfo, type EquipmentWithLog } from './types';
import { formatLogTime } from './time';

// Matches SESLogin's limit on a task title.
const MAX_TITLE = 200;

// What to pre-fill the "get it fixed" task with, from the equipment and the log entry
// that just put it in a status needing a fix (the newest one).
export function fixTaskTitle(item: EquipmentWithLog): string {
  const title = item.status === 'OUT_OF_SERVICE' ? `Get ${item.name} back in service` : `Fix issue with ${item.name}`;
  return title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title;
}

export function fixTaskDetails(item: EquipmentWithLog): string {
  const entry = item.log[0];
  const when = entry ? ` on ${formatLogTime(entry.createdAt)}` : '';
  const by = entry?.createdBy ? ` by ${entry.createdBy}` : '';
  const lines = [
    `${item.name} (${typeInfo(item.type).label.toLowerCase()}) was marked ${statusLabel(item.status).toLowerCase()}${when}${by}.`,
  ];
  if (entry?.comment) lines.push('', `Reason: ${entry.comment}`);
  return lines.join('\n');
}

// A list the task probably belongs on: one named for the equipment's type ("Vehicles"),
// else a general one such as "Equipment" or "Maintenance". Null when none fits.
export function suggestList(lists: TaskList[], type: string): TaskList | null {
  const label = typeInfo(type).label.toLowerCase();
  const plural = /(x|s|ch|sh)$/.test(label) ? `${label}es` : `${label}s`;
  const names = [plural, label, 'equipment', 'maintenance', 'repairs', 'repair', 'fixes'];
  for (const name of names) {
    const found = lists.find((l) => l.name.trim().toLowerCase() === name);
    if (found) return found;
  }
  return null;
}
