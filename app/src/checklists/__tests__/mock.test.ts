import { mockChecklistsApi as api } from '@/mocks/checklists';

describe('mock checklists', () => {
  it('lists a unit’s checklists by name', async () => {
    expect((await api.checklists('kiama')).map((c) => c.name)).toEqual(['Shed lock-up', 'Vehicle pre-start']);
    expect((await api.checklists('ku-ring-gai')).map((c) => c.name)).toEqual(['Chainsaw before use']);
  });

  it('adds, edits and deletes a checklist', async () => {
    const made = await api.createChecklist('kiama', {
      name: ' Boat launch ',
      description: '  ',
      items: [' Bungs in ', 'Fuel on'],
    });
    expect(made).toMatchObject({ name: 'Boat launch', description: null, items: ['Bungs in', 'Fuel on'], version: 1 });

    const edited = await api.updateChecklist(made.id, 1, {
      name: 'Boat launch',
      description: 'At the ramp',
      items: ['Bungs in'],
    });
    expect(edited).toMatchObject({ description: 'At the ramp', items: ['Bungs in'], version: 2 });
    expect(await api.checklist(made.id)).toEqual(edited);

    await api.deleteChecklist(made.id);
    expect(await api.checklist(made.id)).toBeNull();
  });

  it('refuses an edit made from an old version', async () => {
    const made = await api.createChecklist('kiama', { name: 'Temp', description: null, items: ['One'] });
    await api.updateChecklist(made.id, 1, { name: 'Temp', description: null, items: ['One', 'Two'] });
    await expect(
      api.updateChecklist(made.id, 1, { name: 'Temp', description: null, items: ['Three'] }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await api.deleteChecklist(made.id);
  });

  it('refuses a checklist with no name, no items or a blank item', async () => {
    await expect(api.createChecklist('kiama', { name: ' ', description: null, items: ['One'] })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(api.createChecklist('kiama', { name: 'Empty', description: null, items: [] })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(
      api.createChecklist('kiama', { name: 'Blank', description: null, items: ['One', ' '] }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});
