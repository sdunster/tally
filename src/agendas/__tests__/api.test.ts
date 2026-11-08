import { createMeetingsApi } from '../api';

// What the app sends SESLogin for running a meeting.
function recorder(data: unknown) {
  const calls: { query: string; variables: Record<string, unknown> }[] = [];
  const request = (async (query: string, variables: Record<string, unknown>) => {
    calls.push({ query, variables });
    return data;
  }) as never;
  return { api: createMeetingsApi(request), calls };
}

describe('Agendas API requests', () => {
  it('saves a topic’s text alone with updateAgendaItem, leaving the other fields out', async () => {
    const { api, calls } = recorder({ updateAgendaItem: { id: 't' } });
    await api.patchItem('t', 2, { text: 'Agreed.' });
    expect(calls[0].query).toContain('text: $text');
    expect(calls[0].variables).toEqual({ id: 't', expectedVersion: 2, text: 'Agreed.', presenterId: undefined });
  });

  it('creates a topic with its text', async () => {
    const { api, calls } = recorder({ createAgendaItem: { id: 't' } });
    await api.createItem('m', { text: 'Roster', presenterId: null });
    expect(calls[0].query).toContain('text: $text');
    expect(calls[0].variables).toEqual({ meetingId: 'm', text: 'Roster', presenterId: undefined });
  });

  it('reads each topic’s text with the meeting', async () => {
    const { api, calls } = recorder({ meeting: null });
    await api.get('m');
    expect(calls[0].query).toContain('id meetingId text');
  });
});
