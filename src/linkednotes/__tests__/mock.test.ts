import { checkNoteIds, mockLinkedNotes } from '@/mocks/linkednotes';
import { mockNoteIdByTitle } from '@/mocks/notes';
import { mockCalendarApi } from '@/mocks/calendar';
import { mockEquipmentApi } from '@/mocks/equipment';
import { mockMapApi } from '@/mocks/map';
import { mockOnCallApi } from '@/mocks/oncall';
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

  it('lists the seeded links on equipment, calendar events and on-call roles', async () => {
    const equipment = await mockEquipmentApi.list('kiama');
    expect(equipment.find((e) => e.name === 'KMA48')!.notes.map((n) => n.title)).toEqual(['KMA48 pre-start checklist']);

    const roles = await mockOnCallApi.roles('kiama');
    expect(roles.find((r) => r.name === 'Duty Officer')!.notes.map((n) => n.title)).toEqual(['Radio channels']);

    const now = Math.floor(Date.now() / 1000);
    const occurrences = await mockCalendarApi.occurrences('kiama', now - 86400, now + 3 * 86400);
    const radioCheck = occurrences.filter((o) => o.event.title === 'Radio check');
    expect(radioCheck.length).toBeGreaterThan(1);
    // Every occurrence of a repeating event carries the event's links.
    for (const o of radioCheck) expect(o.event.notes.map((n) => n.title)).toEqual(['Radio channels']);
  });

  it('links equipment, events and roles, replacing or keeping the links like tasks', async () => {
    const equipment = await mockEquipmentApi.create(
      'kiama',
      { type: 'TOOL', name: 'Linked tool', description: '', noteIds: [radio()] },
      'IN_SERVICE',
      '',
    );
    expect(equipment.noteIds).toEqual([radio()]);
    const kept = await mockEquipmentApi.update(equipment.id, equipment.version, {
      type: 'TOOL',
      name: 'Linked tool',
      description: '',
    });
    expect(kept.noteIds).toEqual([radio()]);
    const cleared = await mockEquipmentApi.update(kept.id, kept.version, {
      type: 'TOOL',
      name: 'Linked tool',
      description: '',
      noteIds: [],
    });
    expect(cleared.notes).toEqual([]);

    const timing = { allDay: true as const, startDate: '2030-01-01', endDate: '2030-01-01' };
    const event = { title: 'Linked event', description: '', calendarId: null, repeat: null, repeatUntil: null };
    const created = await mockCalendarApi.create('kiama', { ...event, ...timing, noteIds: [radio()] });
    expect(created.notes.map((n) => n.title)).toEqual(['Radio channels']);
    const eventKept = await mockCalendarApi.update(created.id, created.version, { ...event, ...timing });
    expect(eventKept.noteIds).toEqual([radio()]);
    expect((await mockCalendarApi.get(created.id))!.notes).toHaveLength(1);

    const role = await mockOnCallApi.createRole('kiama', {
      name: 'Linked role',
      description: '',
      phone: null,
      primaryPersonId: null,
      secondaryPersonIds: [],
      noteIds: [radio()],
    });
    expect(role.notes.map((n) => n.title)).toEqual(['Radio channels']);
    const roleKept = await mockOnCallApi.updateRole(role.id, role.version, {
      name: 'Linked role',
      description: '',
      phone: null,
      primaryPersonId: null,
      secondaryPersonIds: [],
    });
    expect(roleKept.noteIds).toEqual([radio()]);
  });

  it('refuses a note of another unit on equipment', async () => {
    await expect(
      mockEquipmentApi.create(
        'ku-ring-gai',
        { type: 'TOOL', name: 'Other', description: '', noteIds: [radio()] },
        'IN_SERVICE',
        '',
      ),
    ).rejects.toThrow('missing');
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
