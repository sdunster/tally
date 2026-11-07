import { createSopNotesApi } from '../api';

describe('SOP notes API', () => {
  it('reads a unit’s links', async () => {
    const sopNotes = [{ place: 'MAP', noteId: 'n1', note: { id: 'n1', title: 'T', content: 'C' } }];
    const request = jest.fn().mockResolvedValue({ tallyLocation: { sopNotes } });
    expect(await createSopNotesApi(request).list('kiama')).toEqual(sopNotes);
    expect(request.mock.calls[0][1]).toEqual({ locationId: 'kiama' });
  });

  it('sets and unsets a link, returning the new list', async () => {
    const request = jest.fn().mockResolvedValue({ setSopNote: { sopNotes: [] } });
    const api = createSopNotesApi(request);
    expect(await api.set('kiama', 'TASKS', 'n1')).toEqual([]);
    await api.set('kiama', 'TASKS', null);
    expect(request.mock.calls[0][1]).toEqual({ locationId: 'kiama', place: 'TASKS', noteId: 'n1' });
    expect(request.mock.calls[1][1]).toEqual({ locationId: 'kiama', place: 'TASKS', noteId: null });
  });
});
