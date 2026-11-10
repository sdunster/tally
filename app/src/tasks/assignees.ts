import type { Task, TaskMember } from './types';

export const MAX_ASSIGNEES = 20;

export const memberName = (m: TaskMember) => `${m.firstName} ${m.lastName}`.trim();

// Who a task is assigned to, for its row: "You", "You, Sam Lee", "Sam Lee +2". Null when
// it's nobody's in particular (or everyone it was assigned to has been deleted).
export function assigneeLabel(task: Pick<Task, 'assignees' | 'assignedToViewer'>, myId: string | null): string | null {
  const others = task.assignees.filter((m) => m.id !== myId).map(memberName);
  const names = task.assignedToViewer ? ['You', ...others] : others;
  if (names.length === 0) return null;
  return names.length <= 2 ? names.join(', ') : `${names[0]} +${names.length - 1}`;
}

// Whether two lists of IDs hold the same people, in any order.
export function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}
