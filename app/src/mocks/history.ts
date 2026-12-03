import type { ChangeEvent, HistoryApi } from '@/history/types';

// Every mock record has the same short history: added a fortnight ago, one edit since.
// Enough to show the screen; the mocks don't record their own changes.
export const mockHistoryApi: HistoryApi = {
  async get(entityType, id) {
    const now = Math.floor(Date.now() / 1000);
    const base = {
      entityType,
      label: '',
      comment: null,
      isSystem: false,
      via: 'tally-app',
      people: [],
      references: [],
    };
    const events: ChangeEvent[] = [
      {
        ...base,
        id: `${id}-1`,
        at: now - 14 * 86400,
        action: 'created',
        actorName: 'Sam Smith',
        changes: [{ field: 'description', before: null, after: JSON.stringify('Added from the mock data.') }],
      },
      {
        ...base,
        id: `${id}-2`,
        at: now - 2 * 86400,
        action: 'updated',
        actorName: 'Alex Morgan',
        changes: [
          {
            field: 'description',
            before: JSON.stringify('Added from the mock data.'),
            after: JSON.stringify('Updated in the mock data.'),
          },
        ],
      },
    ];
    return events;
  },
};
