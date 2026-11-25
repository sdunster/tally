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

  it('seeds a run in progress and results, most recently started first', async () => {
    const open = await api.runs('kiama', 'IN_PROGRESS');
    expect(open.map((r) => [r.name, r.checkedCount, r.itemCount])).toEqual([['Vehicle pre-start', 3, 8]]);
    const done = await api.runs('kiama', 'FINISHED');
    expect(done.map((r) => r.name)).toEqual(['Shed lock-up', 'Vehicle pre-start', 'Vehicle pre-start']);
    expect(done.every((r) => r.finished && r.finishedAt !== null)).toBe(true);
  });

  it('narrows runs to one checklist and pages back through them', async () => {
    const shed = (await api.checklists('kiama')).find((c) => c.name === 'Shed lock-up')!;
    expect(await api.runs('kiama', 'FINISHED', { checklistId: shed.id })).toHaveLength(1);
    const [newest] = await api.runs('kiama', 'FINISHED', { limit: 1 });
    const earlier = await api.runs('kiama', 'FINISHED', { startedBefore: newest.startedAt });
    expect(earlier.map((r) => r.id)).not.toContain(newest.id);
    expect(earlier).toHaveLength(2);
  });

  it('starts a run, checks items, finishes it and keeps it as it was', async () => {
    const made = await api.createChecklist('ku-ring-gai', {
      name: 'Trailer',
      description: null,
      items: ['Lights', 'Chains'],
    });
    const started = await api.startChecklist(made.id);
    expect(started).toMatchObject({ name: 'Trailer', itemCount: 2, checkedCount: 0, finished: false });

    const checked = await api.setRunItem(started.id, 1, true);
    expect(checked.checkedCount).toBe(1);
    expect(checked.items[1]).toMatchObject({ checked: true, checkedBy: 'Alex Morgan' });
    expect((await api.setRunItem(started.id, 1, false)).checkedCount).toBe(0);
    await api.setRunItem(started.id, 0, true);
    await expect(api.setRunItem(started.id, 2, true)).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    // Editing or deleting the checklist doesn't change the run.
    await api.deleteChecklist(made.id);
    const finished = await api.finishRun(started.id);
    expect(finished).toMatchObject({ finished: true, finishedBy: 'Alex Morgan', checkedCount: 1 });
    expect(finished.items.map((i) => i.text)).toEqual(['Lights', 'Chains']);

    await expect(api.setRunItem(started.id, 1, true)).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(api.finishRun(started.id)).rejects.toMatchObject({ code: 'CONFLICT' });
    expect((await api.runs('ku-ring-gai', 'FINISHED')).map((r) => r.id)).toContain(started.id);

    await api.deleteRun(started.id);
    expect(await api.run(started.id)).toBeNull();
  });
});
