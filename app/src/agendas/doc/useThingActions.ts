import { router } from 'expo-router';

import type { SheetAction } from '@/components/ActionSheet';
import { useOnCallApi } from '@/oncall/OnCallContext';
import { addParty, partyKey } from '@/parties/logic';
import type { Party } from '@/parties/types';
import { MAX_ASSIGNEES } from '@/tasks/assignees';
import { showError } from '@/tasks/confirm';
import { useTasksContext } from '@/tasks/TasksContext';

import type { LinkRow } from '../links';
import { useTasksApi } from '../useTasksApi';
import { openLink } from './openLink';

// What can be done, from the meeting, to the things on its items. `reload` reads the meeting
// again after a change; `onAssign` and `onSwap` ask who, then call `assign` and `swap`.
export function useThingActions({
  reload,
  onAssign,
  onSwap,
}: {
  reload: () => void;
  onAssign: (row: LinkRow) => void;
  onSwap: (row: LinkRow) => void;
}) {
  const tasks = useTasksApi();
  const { changed: tasksChanged } = useTasksContext();
  const { api: roles, changed: rolesChanged } = useOnCallApi();

  const finish = async (row: LinkRow) => {
    try {
      const task = await tasks.task(row.id);
      if (!task) throw new Error('This task has been deleted.');
      if (task.open) await tasks.completeTask(task.id, task.version);
      tasksChanged();
    } catch (e) {
      showError('Couldn’t mark the task done', e);
    }
    reload();
  };

  // Adds someone to who a task is assigned to.
  const assign = async (row: LinkRow, party: Party) => {
    try {
      const task = await tasks.task(row.id);
      if (!task) throw new Error('This task has been deleted.');
      const assignees = addParty(task.assignees, party);
      if (assignees.length > MAX_ASSIGNEES) {
        throw new Error(`A task can be assigned to at most ${MAX_ASSIGNEES} people.`);
      }
      await tasks.updateTask(task.id, task.version, {
        title: task.title,
        description: task.description,
        listId: task.list?.id ?? null,
        dueDate: task.dueDate,
        recurrence: task.recurrence,
        assignees,
      });
      tasksChanged();
    } catch (e) {
      showError('Couldn’t assign the task', e);
    }
    reload();
  };

  // Makes someone the role's primary; everyone else in it stays.
  const swap = async (row: LinkRow, party: Party) => {
    try {
      const role = await roles.role(row.id);
      if (!role) throw new Error('This role has been deleted.');
      await roles.updateRole(role.id, role.version, {
        name: role.name,
        description: role.description,
        phone: role.phone,
        primary: party,
        secondaries: role.secondaries.filter((p) => partyKey(p) !== partyKey(party)),
      });
      rolesChanged();
    } catch (e) {
      showError('Couldn’t change who is on call', e);
    }
    reload();
  };

  const actionsFor = (row: LinkRow): SheetAction[] => {
    const open: SheetAction = { label: 'Open', icon: 'open-outline', onPress: () => openLink(row) };
    const log = (mode: 'status' | 'check') => router.push({ pathname: '/equipment-log', params: { id: row.id, mode } });
    switch (row.kind) {
      case 'task':
        return [
          ...(row.done
            ? []
            : ([
                { label: 'Mark done', icon: 'checkmark-circle-outline', onPress: () => void finish(row) },
                { label: 'Assign someone…', icon: 'person-add-outline', onPress: () => onAssign(row) },
              ] satisfies SheetAction[])),
          open,
        ];
      case 'equipment':
        return [
          { label: 'Change status', icon: 'swap-horizontal-outline', onPress: () => log('status') },
          { label: 'Log a check', icon: 'clipboard-outline', onPress: () => log('check') },
          open,
        ];
      case 'role':
        return [{ label: 'Change who’s on call…', icon: 'people-outline', onPress: () => onSwap(row) }, open];
      case 'photo':
        return [];
      default:
        return [open];
    }
  };

  return { actionsFor, assign, swap };
}
