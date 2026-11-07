import { mockNoteIdByTitle, mockNotesApi } from '@/mocks/notes';
import { mockSopNotesApi } from '@/mocks/sopnotes';

describe('mock SOP notes', () => {
  it('seeds Equipment and On Call at Kiama, in place order', async () => {
    const notes = await mockSopNotesApi.list('kiama');
    expect(notes.map((n) => [n.place, n.note.title])).toEqual([
      ['ON_CALL', 'Radio channels'],
      ['EQUIPMENT', 'KMA48 pre-start checklist'],
    ]);
    expect(notes[0].note.content).toContain('channel 1');
    expect(await mockSopNotesApi.list('ku-ring-gai')).toEqual([]);
  });

  it('links a note of the unit, replaces it and unlinks it', async () => {
    const shed = mockNoteIdByTitle('Shed alarm code');
    let notes = await mockSopNotesApi.set('kiama', 'TASKS', shed);
    expect(notes.find((n) => n.place === 'TASKS')?.note.title).toBe('Shed alarm code');
    const radio = mockNoteIdByTitle('Radio channels');
    notes = await mockSopNotesApi.set('kiama', 'TASKS', radio);
    expect(notes.find((n) => n.place === 'TASKS')?.noteId).toBe(radio);
    notes = await mockSopNotesApi.set('kiama', 'TASKS', null);
    expect(notes.some((n) => n.place === 'TASKS')).toBe(false);
  });

  it('refuses a note of another unit or one that is missing', async () => {
    const other = mockNoteIdByTitle('Training night plan');
    await expect(mockSopNotesApi.set('kiama', 'MAP', other)).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: 'That note can’t be linked. It may have been deleted.',
    });
    await expect(mockSopNotesApi.set('kiama', 'MAP', 'nope')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('leaves out a place whose note was deleted', async () => {
    const note = await mockNotesApi.createNote('kiama', { title: 'Temp', content: '', folderId: null });
    await mockSopNotesApi.set('kiama', 'PHOTOS', note.id);
    expect((await mockSopNotesApi.list('kiama')).some((n) => n.place === 'PHOTOS')).toBe(true);
    await mockNotesApi.deleteNote(note.id);
    expect((await mockSopNotesApi.list('kiama')).some((n) => n.place === 'PHOTOS')).toBe(false);
  });
});
