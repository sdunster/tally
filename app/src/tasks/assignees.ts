import { isMember } from '@/parties/logic';

import type { Task } from './types';

export const MAX_ASSIGNEES = 20;

// Who a task is assigned to, for its row: "You", "You, Sam Lee", "Sam Lee +2". Null when
// it's nobody's in particular (or everyone it was assigned to has been deleted).
export function assigneeLabel(task: Pick<Task, 'assignees' | 'assignedToViewer'>, myId: string | null): string | null {
  const others = task.assignees.filter((p) => !isMember(p, myId)).map((p) => p.name);
  const names = task.assignedToViewer ? ['You', ...others] : others;
  if (names.length === 0) return null;
  return names.length <= 2 ? names.join(', ') : `${names[0]} +${names.length - 1}`;
}
