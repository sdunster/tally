import type { CalendarOccurrence } from '@/calendar/types';
import { repeatText } from '@/calendar/time';
import type { Equipment, EquipmentStatus } from '@/equipment/types';
import { statusLabel } from '@/equipment/types';
import type { Document } from '@/documents/types';
import type { Note } from '@/notes/types';
import type { OnCallRole } from '@/oncall/types';
import { personName } from '@/oncall/types';
import type { Reservation } from '@/reservations/types';
import type { Task } from '@/tasks/types';

import { documentRow, equipmentRow, eventRow, noteRow, reservationRow, roleRow, taskRow, type LinkRow } from './links';

// One choice in the task, equipment and on-call role pickers. Equipment also has its `status`,
// shown as a badge in place of the `detail`, which still names it for search.
export type PickOption = { id: string; title: string; detail: string | null; status?: EquipmentStatus; row: LinkRow };

export function taskOptions(tasks: Task[]): PickOption[] {
  // Open tasks only, soonest due first (an undated one last), then by title.
  return tasks
    .filter((t) => t.open)
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.title.localeCompare(b.title))
    .map((t) => {
      const row = taskRow({
        id: t.id,
        title: t.title,
        open: t.open,
        dueDate: t.dueDate,
        assignees: t.assignees,
      });
      return { id: t.id, title: t.title, detail: row.detail, row };
    });
}

// Each event once, at its next time, soonest first (as the API lists them).
export function eventOptions(occurrences: CalendarOccurrence[], now: Date = new Date()): PickOption[] {
  const seen = new Set<string>();
  return occurrences.flatMap((o) => {
    if (seen.has(o.event.id)) return [];
    seen.add(o.event.id);
    const row = eventRow(o, now);
    const repeats = o.event.repeat ? repeatText(o.event.repeat, o.event.repeatUntil) : null;
    return [{ id: row.id, title: row.title, detail: [row.detail, repeats].filter(Boolean).join(' · ') || null, row }];
  });
}

export function reservationOptions(reservations: Reservation[], now: Date = new Date()): PickOption[] {
  return [...reservations]
    .sort((a, b) => a.startTime - b.startTime)
    .map((r) => {
      const row = reservationRow(r, now);
      return { id: r.id, title: row.title, detail: row.detail, row };
    });
}

export function equipmentOptions(items: Equipment[]): PickOption[] {
  return [...items]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => ({
      id: e.id,
      title: e.name,
      detail: statusLabel(e.status),
      status: e.status,
      row: equipmentRow({ id: e.id, name: e.name, status: e.status }),
    }));
}

export function roleOptions(roles: OnCallRole[]): PickOption[] {
  return [...roles]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((r) => ({
      id: r.id,
      title: r.name,
      detail: r.primary ? personName(r.primary) || 'A member' : 'Nobody on call',
      row: roleRow({ id: r.id, name: r.name, primary: r.primary }),
    }));
}

export function noteOptions(notes: Note[]): PickOption[] {
  return [...notes]
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((n) => ({ id: n.id, title: n.title, detail: n.folder?.name ?? null, row: noteRow(n) }));
}

// Options matching what was typed in the picker's search box, by title or detail, ignoring case.
export function matchingOptions(options: PickOption[], query: string): PickOption[] {
  const q = query.trim().toLowerCase();
  return q
    ? options.filter((o) => o.title.toLowerCase().includes(q) || (o.detail ?? '').toLowerCase().includes(q))
    : options;
}

export function documentOptions(documents: Document[]): PickOption[] {
  return [...documents]
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((d) => ({
      id: d.id,
      title: d.title,
      detail: [d.kind === 'PDF' ? 'PDF' : null, d.folder?.name].filter(Boolean).join(' · ') || null,
      row: documentRow(d),
    }));
}
