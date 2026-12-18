import { fold } from '@/contacts/text';
import type { SearchApi, ServerGroup, ServerResult, ServerType } from '@/search/server';
import { searchable } from '@/search/server';
import { todaySydney } from '@/tasks/dates';

import { mockCalendarApi } from './calendar';
import { mockMeetingsApi } from './agendas';
import { mockReservationsApi } from './reservations';
import { mockAllTasks, mockTasksApi } from './tasks';

// An in-memory stand-in for the API's `search`, used with EXPO_PUBLIC_MOCK_AUTH=1, over
// the other mocks' records. It matches as the server does, every word at the start of a
// word, but ranks only by title and doesn't mark excerpts.

const delay = () => new Promise((r) => setTimeout(r, 250));
const now = () => Math.floor(Date.now() / 1000);
const DAY = 24 * 60 * 60;

function words(text: string): string[] {
  return fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function has(text: string, terms: string[]): boolean {
  const all = words(text);
  return terms.every((t) => all.some((w) => w.startsWith(t)));
}

const blank = (type: ServerType, id: string, locationId: string, title: string): ServerResult => ({
  type,
  id,
  locationId,
  title,
  context: null,
  excerpt: null,
  done: false,
  startTime: null,
  endTime: null,
  startDate: null,
  endDate: null,
  dueDate: null,
  completedAt: null,
  meetingId: null,
});

async function candidates(locationId: string, type: ServerType): Promise<[ServerResult, string][]> {
  switch (type) {
    case 'TASK': {
      // The lists' names come from the Tasks API, as the tasks hold only their IDs.
      const lists = await mockTasksApi.taskLists(locationId);
      return mockAllTasks()
        .filter((t) => t.locationId === locationId)
        .map((t) => {
          const list = lists.find((l) => l.id === t.list?.id)?.name ?? null;
          return [
            {
              ...blank('TASK', t.id, locationId, t.title),
              context: list,
              done: !t.open,
              dueDate: t.dueDate,
              completedAt: t.completedAt,
            },
            [t.title, t.description, list, ...t.assignees.map((a) => a.name)].join(' '),
          ];
        });
    }
    case 'CALENDAR_EVENT': {
      const seen = new Set<string>();
      const occurrences = await mockCalendarApi.occurrences(locationId, now() - 365 * DAY, now() + 365 * DAY);
      const today = todaySydney();
      return occurrences.flatMap(({ event: e, startTime, endTime, startDate, endDate }) => {
        if (seen.has(e.id)) return [];
        seen.add(e.id);
        const done = endTime != null ? endTime <= now() : (endDate ?? '') < today;
        return [
          [
            { ...blank('CALENDAR_EVENT', e.id, locationId, e.title), done, startTime, endTime, startDate, endDate },
            `${e.title} ${e.description}`,
          ],
        ];
      });
    }
    case 'RESERVATION': {
      const list = await mockReservationsApi.list(locationId, 0);
      return list.map((r) => {
        const title = r.equipment.map((e) => e.name).join(', ') || 'Reservation';
        return [
          {
            ...blank('RESERVATION', r.id, locationId, title),
            context: r.reservedFor || null,
            done: r.endTime <= now(),
            startTime: r.startTime,
            endTime: r.endTime,
          },
          `${title} ${r.reservedFor} ${r.description}`,
        ];
      });
    }
    case 'MEETING':
    case 'AGENDA_ITEM': {
      const meetings = await mockMeetingsApi.list(locationId, { newestFirst: true, limit: 200 });
      if (type === 'MEETING') {
        return meetings.map((m) => [
          { ...blank('MEETING', m.id, locationId, m.title), done: m.finishedAt != null, startTime: m.startsAt },
          `${m.title} ${m.description}`,
        ]);
      }
      return meetings.flatMap((m) =>
        m.items.map((i): [ServerResult, string] => [
          {
            ...blank(
              'AGENDA_ITEM',
              i.id,
              locationId,
              i.text
                .replace(/[*_#>`]/g, '')
                .trim()
                .split('\n')[0] || 'Topic',
            ),
            context: m.title,
            done: m.finishedAt != null,
            startTime: m.startsAt,
            meetingId: m.id,
          },
          `${i.text} ${i.presenter?.name ?? ''}`,
        ]),
      );
    }
  }
}

export const mockSearchApi: SearchApi = {
  async search(locationIds, text, types, limit) {
    await delay();
    const terms = text.trim().split(/\s+/).flatMap(words);
    return Promise.all(
      types.map(async (type): Promise<ServerGroup> => {
        const found: ServerResult[] = [];
        if (searchable(text)) {
          for (const locationId of locationIds) {
            for (const [result, all] of await candidates(locationId, type)) {
              if (has(all, terms)) found.push(result);
            }
          }
        }
        found.sort(
          (a, b) => Number(!has(a.title, terms)) - Number(!has(b.title, terms)) || Number(a.done) - Number(b.done),
        );
        return { type, results: found.slice(0, limit), more: found.length > limit, truncated: false };
      }),
    );
  },
};
