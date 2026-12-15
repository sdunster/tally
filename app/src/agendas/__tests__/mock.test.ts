import { mockMeetingsApi } from '@/mocks/agendas';
import { mockTasksApi } from '@/mocks/tasks';

const withTask = (id: string, title: string) => ({ text: title, taskIds: [id] });

// The in-memory Agendas API follows the API's link rules, so the screens can be tried (and
// these tests can pin what the app relies on) without a server.

// The first upcoming meeting, which has the seeded topics.
async function firstMeeting() {
  const [meeting] = await mockMeetingsApi.list('kiama', { startsAfter: Math.floor(Date.now() / 1000) });
  return meeting;
}

async function aTask(title: string) {
  const [due, scheduled] = await Promise.all([
    mockTasksApi.tasks('kiama', 'DUE', null),
    mockTasksApi.tasks('kiama', 'SCHEDULED', null),
  ]);
  return [...due, ...scheduled].find((t) => t.title === title)!;
}

describe('mock agenda item links', () => {
  it('lists a topic’s links as objects, and the meeting lists their IDs', async () => {
    const meeting = await firstMeeting();
    const summary = meeting.items.find((i) => i.text.startsWith('## Vehicle servicing schedule'))!;
    expect(summary.taskIds).toHaveLength(1);
    expect(summary.photoAssetIds).toHaveLength(2);
    const item = (await mockMeetingsApi.getItem(summary.id))!;
    expect(item.tasks.map((t) => t.title)).toEqual(['Book vehicle service']);
    expect(item.equipment.map((e) => e.name)).toEqual(['KMA45']);
    expect(item.photos).toHaveLength(2);
  });

  it('makes a topic from one item, as attaching it to a blank one does', async () => {
    const meeting = await firstMeeting();
    const task = await aTask('Test generator');
    const item = await mockMeetingsApi.createItem(meeting.id, withTask(task.id, task.title));
    expect(item.text).toBe('Test generator');
    expect(item.presenterId).toBe('mock-me');
    expect(item.taskIds).toEqual([task.id]);
    expect(item.tasks).toHaveLength(1);
    expect(item.equipmentIds).toEqual([]);
  });

  it('keeps links an update leaves out, and replaces or clears the ones it sends', async () => {
    const meeting = await firstMeeting();
    const task = await aTask('Test generator');
    const made = await mockMeetingsApi.createItem(meeting.id, withTask(task.id, 'x'));
    const same = await mockMeetingsApi.updateItem(made.id, made.version, {
      text: 'Renamed',
    });
    expect(same.taskIds).toEqual([task.id]);
    const cleared = await mockMeetingsApi.updateItem(same.id, same.version, {
      text: 'Renamed',
      taskIds: [],
    });
    expect(cleared.taskIds).toEqual([]);
  });

  it('refuses too many, the same one twice, and items from another unit', async () => {
    const meeting = await firstMeeting();
    const base = { text: 'Topic' };
    const task = await aTask('Test generator');
    await expect(
      mockMeetingsApi.createItem(meeting.id, { ...base, taskIds: [task.id, task.id] }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      mockMeetingsApi.createItem(meeting.id, { ...base, taskIds: Array.from({ length: 11 }, (_, i) => `t${i}`) }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    const [other] = await mockTasksApi.tasks('ku-ring-gai', 'DUE', null);
    const [otherScheduled] = other ? [other] : await mockTasksApi.tasks('ku-ring-gai', 'SCHEDULED', null);
    await expect(
      mockMeetingsApi.createItem(meeting.id, { ...base, taskIds: [otherScheduled.id] }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('wants some text or a link', async () => {
    const meeting = await firstMeeting();
    await expect(mockMeetingsApi.createItem(meeting.id, { text: '  ' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    const task = await aTask('Test generator');
    const linked = await mockMeetingsApi.createItem(meeting.id, { text: '', taskIds: [task.id] });
    expect(linked.text).toBe('');
  });

  it('leaves out a task deleted since, but keeps its ID', async () => {
    const meeting = await firstMeeting();
    const made = await mockTasksApi.createTask('kiama', {
      title: 'Short lived',
      description: null,
      listId: null,
      dueDate: null,
      recurrence: null,
    });
    const item = await mockMeetingsApi.createItem(meeting.id, withTask(made.id, made.title));
    await mockTasksApi.deleteTask(made.id);
    const read = (await mockMeetingsApi.getItem(item.id))!;
    expect(read.tasks).toEqual([]);
    expect(read.taskIds).toEqual([made.id]);
  });
});

describe('mock meeting running', () => {
  it('starts, finishes and reopens a meeting, keeping when it first started', async () => {
    const meeting = await mockMeetingsApi.create('kiama', {
      title: 'Run me',
      description: '',
      startsAt: 1_900_000_000,
    });
    const started = await mockMeetingsApi.start(meeting.id, meeting.version);
    expect(started.status).toBe('IN_PROGRESS');
    const finished = await mockMeetingsApi.finish(started.id, started.version);
    expect(finished.status).toBe('FINISHED');
    const reopened = await mockMeetingsApi.start(finished.id, finished.version);
    expect(reopened.status).toBe('IN_PROGRESS');
    expect(reopened.startedAt).toBe(started.startedAt);
    expect(reopened.finishedAt).toBeNull();
  });

  it('corrects when a meeting started and finished, but not before it has', async () => {
    const input = { title: 'Fix me', description: '', startsAt: 1_700_000_000 };
    const made = await mockMeetingsApi.create('kiama', input);
    await expect(
      mockMeetingsApi.update(made.id, made.version, { ...input, startedAt: 1_700_000_000 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    const started = await mockMeetingsApi.start(made.id, made.version);
    const finished = await mockMeetingsApi.finish(made.id, started.version);
    const fixed = await mockMeetingsApi.update(made.id, finished.version, {
      ...input,
      startedAt: 1_700_000_300,
      finishedAt: 1_700_003_600,
    });
    expect(fixed).toMatchObject({ status: 'FINISHED', startedAt: 1_700_000_300, finishedAt: 1_700_003_600 });
  });

  it('changes a topic’s text with a patch that leaves everything else alone, and conflicts on a stale version', async () => {
    const [meeting] = await mockMeetingsApi.list('kiama', { startsAfter: Math.floor(Date.now() / 1000) });
    const topic = await mockMeetingsApi.createItem(meeting.id, { text: 'Minutes' });
    const saved = await mockMeetingsApi.patchItem(topic.id, topic.version, { text: 'Agreed.' });
    expect(saved).toMatchObject({ text: 'Agreed.', presenterId: topic.presenterId, version: topic.version + 1 });
    const listed = (await mockMeetingsApi.get(meeting.id))!.items.find((i) => i.id === topic.id)!;
    expect(listed.text).toBe('Agreed.');
    await expect(mockMeetingsApi.patchItem(topic.id, topic.version, { text: 'Late' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    // Clearing the text of a topic with no links leaves it with nothing.
    await expect(mockMeetingsApi.patchItem(topic.id, saved.version, { text: '' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('puts a topic added in a meeting under way on the one list, last', async () => {
    const meeting = await mockMeetingsApi.create('kiama', { title: 'Live', description: '', startsAt: 1_900_000_000 });
    const first = await mockMeetingsApi.createItem(meeting.id, { text: 'One' });
    const started = await mockMeetingsApi.start(meeting.id, meeting.version);
    const second = await mockMeetingsApi.createItem(started.id, { text: 'Two' });
    expect([first.position, second.position]).toEqual([1, 2]);
    const read = (await mockMeetingsApi.get(meeting.id))!;
    expect(read.items.map((i) => i.text)).toEqual(['One', 'Two']);
  });

  it('links a created task to the topic with a patch that keeps the existing ones', async () => {
    const [meeting] = await mockMeetingsApi.list('kiama', { startsAfter: Math.floor(Date.now() / 1000) });
    const existing = await aTask('Test generator');
    const topic = await mockMeetingsApi.createItem(meeting.id, { ...withTask(existing.id, 'x') });
    const created = await mockTasksApi.createTask('kiama', {
      title: 'Follow up',
      description: null,
      listId: null,
      dueDate: null,
      recurrence: null,
    });
    const linked = await mockMeetingsApi.patchItem(topic.id, topic.version, {
      taskIds: [...topic.taskIds, created.id],
    });
    expect(linked.taskIds).toEqual([existing.id, created.id]);
    expect(linked.tasks.map((t) => t.title)).toEqual(['Test generator', 'Follow up']);
  });
});

describe('mock meeting minutes', () => {
  it('writes the minutes as Markdown from the meeting’s topics', async () => {
    const meeting = await firstMeeting();
    const found = (await mockMeetingsApi.minutes(meeting.id))!;
    expect(found.locationId).toBe('kiama');
    expect(found.minutes).toContain(`# ${meeting.title}`);
    expect(found.minutes).not.toContain('Presented by');
    expect(found.minutes).toContain('\n- **Vehicle servicing schedule**');
    expect(found.minutes).not.toContain('Other business');
    expect(found.minutes).toContain('\n  - Task: Book vehicle service');
    expect(found.minutes).toContain('\n  - 2 photos – view them in the Tally photos app');
  });

  it('is null for a meeting that is gone', async () => {
    expect(await mockMeetingsApi.minutes('nope')).toBeNull();
  });
});
