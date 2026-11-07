import { checkNoteIds, mockLinkedNotes } from '@/mocks/linkednotes';
import { mockNoteIdByTitle } from '@/mocks/notes';
import { mockMapApi } from '@/mocks/map';
import { mockTasksApi } from '@/mocks/tasks';

const radio = () => mockNoteIdByTitle('Radio channels');

describe('mock linked notes', () => {
  it('lists the seeded links, in order', async () => {
    const tasks = await mockTasksApi.tasks('kiama', 'DUE', null);
    const wash = tasks.find((t) => t.title === 'Wash and refuel KMA48')!;
    expect(wash.notes.map((n) => n.title)).toEqual(['KMA48 pre-start checklist', 'Shed alarm code']);
    expect(wash.noteIds).toEqual(wash.notes.map((n) => n.id));
  });

  it('links a note of the same unit, and only sends what changed', async () => {
    const task = await mockTasksApi.createTask('kiama', {
      title: 'Linked',
      description: null,
      listId: null,
      dueDate: null,
      recurrence: null,
      noteIds: [radio()],
    });
    expect(task.notes).toEqual([{ id: radio(), title: 'Radio channels' }]);
    // Omitted noteIds leave the links alone.
    const edited = await mockTasksApi.updateTask(task.id, task.version, {
      title: 'Linked again',
      description: null,
      listId: null,
      dueDate: null,
      recurrence: null,
    });
    expect(edited.noteIds).toEqual([radio()]);
    // A list replaces them; [] removes them all.
    const cleared = await mockTasksApi.updateTask(edited.id, edited.version, {
      title: 'Linked again',
      description: null,
      listId: null,
      dueDate: null,
      recurrence: null,
      noteIds: [],
    });
    expect(cleared.noteIds).toEqual([]);
  });

  it('links pins too', async () => {
    const pin = await mockMapApi.createMapPin('kiama', {
      type: null,
      title: 'Pin',
      latitude: 0,
      longitude: 0,
      address: '',
      note: '',
      layerId: null,
      noteIds: [radio()],
    });
    expect(pin.notes.map((n) => n.title)).toEqual(['Radio channels']);
  });

  it('refuses what SESLogin refuses', () => {
    expect(() => checkNoteIds([radio(), radio()], [], 'kiama')).toThrow('twice');
    expect(() => checkNoteIds(['missing'], [], 'kiama')).toThrow('missing');
    // A note of another unit.
    expect(() => checkNoteIds([radio()], [], 'ku-ring-gai')).toThrow('missing');
    expect(() =>
      checkNoteIds(
        Array.from({ length: 11 }, (_, i) => `n${i}`),
        [],
        'kiama',
      ),
    ).toThrow('At most 10');
    expect(checkNoteIds(undefined, [], 'kiama')).toBeUndefined();
  });

  it('keeps a link to a note deleted since, without listing it', () => {
    expect(mockLinkedNotes(['gone', radio()]).map((n) => n.title)).toEqual(['Radio channels']);
    expect(checkNoteIds(['gone', radio()], ['gone'], 'kiama')).toEqual(['gone', radio()]);
  });
});
