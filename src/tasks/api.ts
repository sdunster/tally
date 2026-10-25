import type { GraphQLRequest } from '@/api/graphql';

import type { Task, TaskInput, TaskList, TaskLocation, TasksApi, TaskView } from './types';

const TASK = `
  id title description locationId dueDate showDate overdue overdueFrom open version
  list { id name }
  recurrence { every unit }
  createdBy lastCompletedAt lastCompletedBy
`;

const LIST = 'id name locationId';

const TASK_INPUT_ARGS =
  '$title: String!, $description: String, $listId: ID, $dueDate: String, $recurrence: TaskRecurrenceInput';
const TASK_INPUT_VALUES =
  'title: $title, description: $description, listId: $listId, dueDate: $dueDate, recurrence: $recurrence';

// SESLogin's Tasks API (`Location.tasks`, `createTask`, …). See its api/README.md "Tasks".
export function createTasksApi(request: GraphQLRequest): TasksApi {
  return {
    async locations() {
      const data = await request<{ tallyViewer: { locations: TaskLocation[] } }>(
        'query TallyLocations { tallyViewer { locations { id name } } }',
      );
      return [...data.tallyViewer.locations].sort((a, b) => a.name.localeCompare(b.name));
    },

    async taskLists(locationId) {
      const data = await request<{ tallyLocation: { taskLists: TaskList[] } }>(
        `query TallyTaskLists($locationId: ID!) { tallyLocation(id: $locationId) { taskLists { ${LIST} } } }`,
        { locationId },
      );
      return data.tallyLocation.taskLists;
    },

    async tasks(locationId, view: TaskView, listId) {
      const data = await request<{ tallyLocation: { tasks: Task[] } }>(
        `query TallyTasks($locationId: ID!, $view: TaskView!, $listId: ID) {
          tallyLocation(id: $locationId) { tasks(view: $view, listId: $listId) { ${TASK} } }
        }`,
        { locationId, view, listId },
      );
      return data.tallyLocation.tasks;
    },

    async task(id) {
      const data = await request<{ task: Task | null }>(`query TallyTask($id: ID!) { task(id: $id) { ${TASK} } }`, {
        id,
      });
      return data.task;
    },

    async createTask(locationId, input: TaskInput) {
      const data = await request<{ createTask: Task }>(
        `mutation TallyCreateTask($locationId: ID!, ${TASK_INPUT_ARGS}) {
          createTask(locationId: $locationId, ${TASK_INPUT_VALUES}) { ${TASK} }
        }`,
        { locationId, ...input },
      );
      return data.createTask;
    },

    async updateTask(id, expectedVersion, input: TaskInput) {
      const data = await request<{ updateTask: Task }>(
        `mutation TallyUpdateTask($id: ID!, $expectedVersion: Int!, ${TASK_INPUT_ARGS}) {
          updateTask(id: $id, expectedVersion: $expectedVersion, ${TASK_INPUT_VALUES}) { ${TASK} }
        }`,
        { id, expectedVersion, ...input },
      );
      return data.updateTask;
    },

    async completeTask(id, expectedVersion) {
      const data = await request<{ completeTask: Task }>(
        `mutation TallyCompleteTask($id: ID!, $expectedVersion: Int!) {
          completeTask(id: $id, expectedVersion: $expectedVersion) { ${TASK} }
        }`,
        { id, expectedVersion },
      );
      return data.completeTask;
    },

    async deleteTask(id) {
      await request('mutation TallyDeleteTask($id: ID!) { deleteTask(id: $id) }', { id });
    },

    async createTaskList(locationId, name) {
      const data = await request<{ createTaskList: TaskList }>(
        `mutation TallyCreateTaskList($locationId: ID!, $name: String!) {
          createTaskList(locationId: $locationId, name: $name) { ${LIST} }
        }`,
        { locationId, name },
      );
      return data.createTaskList;
    },

    async renameTaskList(id, name) {
      const data = await request<{ renameTaskList: TaskList }>(
        `mutation TallyRenameTaskList($id: ID!, $name: String!) { renameTaskList(id: $id, name: $name) { ${LIST} } }`,
        { id, name },
      );
      return data.renameTaskList;
    },

    async deleteTaskList(id) {
      await request('mutation TallyDeleteTaskList($id: ID!) { deleteTaskList(id: $id) }', { id });
    },
  };
}
