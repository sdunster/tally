import { router } from 'expo-router';

import type { LinkRow } from '../links';

const SCREEN = {
  event: '/calendar-event',
  reservation: '/reservation',
  task: '/task',
  equipment: '/equipment-item',
  role: '/oncall-item',
  note: '/note-item',
  document: '/document-item',
} as const;

// Opens something on an item on its own screen. Photos open in the photo viewer instead.
export function openLink(row: Pick<LinkRow, 'kind' | 'id'>) {
  if (row.kind !== 'photo') router.push({ pathname: SCREEN[row.kind], params: { id: row.id } });
}
