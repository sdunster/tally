import { GraphQLRequestError } from '@/api/graphql';
import { mockMeetingsApi } from '@/mocks/agendas';

import { noteRow, photoRow } from '../../links';
import type { MeetingDetail, MeetingsApi } from '../../types';
import { MeetingSession, TextConflict } from '../session';

// Against the in-memory API, which follows the server's rules on versions and links.

const PHOTO = photoRow({ id: 'mock-asset-seed-mock-photo-1', ready: true } as never);

// A meeting of its own with these items, and a session reading it.
async function open(texts: string[], over: Partial<MeetingsApi> = {}) {
  const made = await mockMeetingsApi.create('kiama', { title: 'Test', description: '', startsAt: 1_900_000_000 });
  for (const text of texts) await mockMeetingsApi.createItem(made.id, { text });
  const seen: (MeetingDetail | null)[] = [];
  const session = new MeetingSession({ ...mockMeetingsApi, ...over }, made.id, (m) => seen.push(m));
  await session.load();
  const texts_ = () => session.meeting!.items.map((i) => i.text);
  const stored = async () => (await mockMeetingsApi.get(made.id))!.items.map((i) => i.text);
  const idOf = (text: string) => session.meeting!.items.find((i) => i.text === text)!.id;
  return { session, id: made.id, shown: texts_, stored, idOf, seen };
}

describe('adding items', () => {
  it('keeps items written quickly one after another in that order, in place', async () => {
    const { session, shown, stored, idOf } = await open(['One', 'Last']);
    await Promise.all([
      session.add({ text: 'Two' }, idOf('One'), 'draft:1'),
      session.add({ text: 'Three' }, 'draft:1', 'draft:2'),
      session.add({ text: 'Four' }, 'draft:2', 'draft:3'),
    ]);
    expect(shown()).toEqual(['One', 'Two', 'Three', 'Four', 'Last']);
    expect(await stored()).toEqual(shown());
    expect(session.itemFor('draft:1')).toBe(idOf('Two'));
  });

  it('goes on after one that couldn’t be added', async () => {
    let failed = false;
    const { session, shown } = await open([], {
      createItem: (id, input) => {
        if (failed) return mockMeetingsApi.createItem(id, input);
        failed = true;
        return Promise.reject(new TypeError('Network request failed'));
      },
    });
    const first = session.add({ text: 'One' }, null, 'draft:1');
    const second = session.add({ text: 'Two' }, 'draft:1', 'draft:2');
    await expect(first).rejects.toThrow('Network');
    await second;
    expect(shown()).toEqual(['Two']);
  });

  it('names an item after what is on it until someone writes over the name', async () => {
    const { session, shown, idOf } = await open([]);
    const item = await session.add({ text: '', rows: [PHOTO] }, null);
    expect(item.text).toBe('Photo');
    await session.attach(item.id, [photoRow({ id: 'mock-asset-seed-mock-photo-2', ready: true } as never)]);
    expect(shown()).toEqual(['Photos']);
    await session.saveText(idOf('Photos'), 'Storm damage', 'Photos');
    await session.detach(item.id, PHOTO);
    expect(shown()).toEqual(['Storm damage']);
  });
});

describe('adding again after the answer was lost', () => {
  // The first add gets there, but fails as far as the phone knows.
  async function losing(texts: string[] = []) {
    let lose = true;
    return open(texts, {
      createItem: async (id, input) => {
        const item = await mockMeetingsApi.createItem(id, input);
        if (!lose) return item;
        lose = false;
        throw new TypeError('Network request failed');
      },
    });
  }

  it('doesn’t add it twice', async () => {
    const { session, stored, idOf } = await losing(['One', 'Two']);
    const one = idOf('One');
    await expect(session.add({ text: 'New' }, one, 'draft:1')).rejects.toThrow('Network');
    // Seen by the meeting's refresh before it is tried again.
    await session.load();
    const item = await session.add({ text: 'New' }, one, 'draft:1');
    expect(await stored()).toEqual(['One', 'New', 'Two']);
    expect(session.itemFor('draft:1')).toBe(item.id);
  });

  it('gives it what was written since', async () => {
    const { session, stored } = await losing();
    await expect(session.add({ text: 'New' }, null, 'draft:1')).rejects.toThrow('Network');
    await session.add({ text: 'New, and more' }, null, 'draft:1');
    expect(await stored()).toEqual(['New, and more']);
  });

  it('doesn’t take another item that says the same for it', async () => {
    const { session, stored } = await losing(['Same']);
    await expect(session.add({ text: 'Same' }, null, 'draft:1')).rejects.toThrow('Network');
    await session.add({ text: 'Same' }, null, 'draft:2');
    await session.add({ text: 'Same' }, null, 'draft:1');
    expect(await stored()).toEqual(['Same', 'Same', 'Same']);
  });
});

describe('whose an item is', () => {
  const owners = (session: MeetingSession) => session.meeting!.items.map((i) => i.presenter?.name ?? null);

  it('is whoever adds it before the meeting, and nobody once it has started', async () => {
    const { session } = await open([]);
    const before = await session.add({ text: 'Before' }, null);
    expect(before.presenterId).toBe('mock-me');
    await session.setStatus('start');
    await session.add({ text: 'During' }, null);
    await session.attach('draft:gone', [PHOTO]);
    await session.setStatus('finish');
    await session.add({ text: 'After' }, null);
    expect(owners(session)).toEqual([before.presenter!.name, null, null, null]);
  });

  it('is who was chosen, or nobody, whatever the default', async () => {
    const { session } = await open([]);
    const council = { kind: 'TEXT' as const, id: null, name: 'Council' };
    const item = await session.add({ text: 'One', owner: null }, null);
    expect(owners(session)).toEqual([null]);
    await session.setOwner(item.id, council);
    expect(owners(session)).toEqual(['Council']);
    await session.saveText(item.id, 'One, done', 'One');
    expect(owners(session)).toEqual(['Council']);
    await session.setOwner(item.id, null);
    await session.setStatus('start');
    await session.add({ text: 'Two', owner: council }, null);
    expect(owners(session)).toEqual([null, 'Council']);
  });
});

describe('text', () => {
  it('saves over a change to something else of the item', async () => {
    const { session, shown, idOf } = await open(['One']);
    const id = idOf('One');
    const item = session.meeting!.items[0];
    await mockMeetingsApi.patchItem(id, item.version, { photoAssetIds: [PHOTO.id] });
    await session.saveText(id, 'One, done', 'One');
    expect(shown()).toEqual(['One, done']);
    expect(session.meeting!.items[0].photoAssetIds).toEqual([PHOTO.id]);
  });

  it('never saves over someone else’s text', async () => {
    const { session, stored, idOf } = await open(['One']);
    const id = idOf('One');
    await mockMeetingsApi.patchItem(id, session.meeting!.items[0].version, { text: 'Theirs' });
    const save = session.saveText(id, 'Mine', 'One');
    await expect(save).rejects.toBeInstanceOf(TextConflict);
    expect(await stored()).toEqual(['Theirs']);
    // Having seen theirs, keeping mine goes through.
    await session.saveText(id, 'Mine', 'Theirs');
    expect(await stored()).toEqual(['Mine']);
  });

  it('keeps the spaces at its ends, which indent a list', async () => {
    const { session, stored, idOf } = await open(['- One']);
    const id = idOf('- One');
    await session.saveText(id, '  - One', '- One');
    expect(await stored()).toEqual(['  - One']);
    await session.saveText(id, '  - One and ', '  - One');
    await session.saveText(id, '  - One and two', '  - One and ');
    expect(await stored()).toEqual(['  - One and two']);
  });

  it('is saved over a name the item was given while it was being written', async () => {
    const { session, stored } = await open([]);
    const item = await session.add({ text: '', rows: [PHOTO] }, null);
    await session.attach(item.id, [photoRow({ id: 'mock-asset-seed-mock-photo-2', ready: true } as never)]);
    expect(await stored()).toEqual(['Photos']);
    await session.saveText(item.id, 'The new trailer', item.text);
    expect(await stored()).toEqual(['The new trailer']);
  });

  it('gives up, rather than trying for ever, when each try is refused', async () => {
    const patchItem = jest.fn(() => Promise.reject(new GraphQLRequestError('Changed', 'CONFLICT')));
    const { session, idOf } = await open(['One'], { patchItem });
    await expect(session.saveText(idOf('One'), 'Two', 'One')).rejects.toThrow('Changed');
    expect(patchItem).toHaveBeenCalledTimes(3);
  });
});

describe('moving', () => {
  it('moves an item, and shows it there at once', async () => {
    const { session, shown, stored, idOf } = await open(['One', 'Two', 'Three']);
    const moving = session.move(idOf('Three'), null);
    await Promise.resolve();
    expect(shown()).toEqual(['Three', 'One', 'Two']);
    await moving;
    expect(await stored()).toEqual(['Three', 'One', 'Two']);
  });

  it('moves it among items someone else has added meanwhile', async () => {
    const { session, id, stored, idOf } = await open(['One', 'Two']);
    await mockMeetingsApi.createItem(id, { text: 'Theirs' });
    await session.move(idOf('Two'), null);
    expect(await stored()).toEqual(['Two', 'One', 'Theirs']);
  });

  it('is shown back where it was if it can’t be moved', async () => {
    let offline = false;
    const fail = () => Promise.reject(new TypeError('Network request failed'));
    const { session, shown, idOf } = await open(['One', 'Two'], {
      reorderItems: fail,
      get: (id) => (offline ? fail() : mockMeetingsApi.get(id)),
    });
    offline = true;
    await expect(session.move(idOf('Two'), null)).rejects.toThrow('Network');
    expect(shown()).toEqual(['One', 'Two']);
  });

  it('can write in an item after moving it', async () => {
    const { session, shown, idOf } = await open(['One', 'Two']);
    const two = idOf('Two');
    const moved = session.move(two, null);
    const saved = session.saveText(two, 'Two!', 'Two');
    await Promise.all([moved, saved]);
    expect(shown()).toEqual(['Two!', 'One']);
  });

  it('moves a thing to another item, or to one of its own', async () => {
    const { session, shown, idOf } = await open(['One', 'Two']);
    await session.attach(idOf('One'), [PHOTO]);
    await session.moveLink(PHOTO, idOf('One'), idOf('Two'));
    expect(session.meeting!.items.map((i) => i.photoAssetIds.length)).toEqual([0, 1]);
    await session.moveLink(PHOTO, idOf('Two'), null);
    expect(shown()).toEqual(['One', 'Two', 'Photo']);
    expect(session.meeting!.items.map((i) => i.photoAssetIds.length)).toEqual([0, 0, 1]);
  });

  it('leaves a thing where it was if it can’t go there', async () => {
    const { session, idOf } = await open(['One', 'Two']);
    await session.attach(idOf('One'), [PHOTO]);
    const gone = noteRow({ id: 'not-a-note', title: 'Gone' });
    await expect(session.attach(idOf('Two'), [gone])).rejects.toThrow();
    const full = Array.from({ length: 11 }, (_, i) => photoRow({ id: `p${i}`, ready: true } as never));
    await expect(session.attach(idOf('Two'), full)).rejects.toThrow('at most 10 photos');
    expect(session.meeting!.items[0].photoAssetIds).toEqual([PHOTO.id]);
  });
});

describe('reading', () => {
  it('doesn’t show a read that began before a change', async () => {
    let release = () => {};
    let slow = false;
    const { session, shown } = await open(['One'], {
      get: async (id) => {
        const found = await mockMeetingsApi.get(id);
        if (slow) {
          slow = false;
          await new Promise<void>((r) => (release = r));
        }
        return found;
      },
    });
    slow = true;
    const read = session.load();
    await session.add({ text: 'Two' }, null);
    release();
    await read;
    expect(shown()).toEqual(['One', 'Two']);
  });

  // Reads answer with the meeting as it was when `freeze` was called, as the API's index can.
  async function lagging(texts: string[]) {
    let old: MeetingDetail | null = null;
    const get = async (id: string) => structuredClone(old ?? (await mockMeetingsApi.get(id)));
    const opened = await open(texts, { get });
    return { ...opened, freeze: async () => void (old = structuredClone(await mockMeetingsApi.get(opened.id))) };
  }

  it('keeps what was just added and deleted when a read is behind', async () => {
    const { session, shown, freeze, idOf } = await lagging(['One', 'Two']);
    await freeze();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now());
    await session.add({ text: 'Three' }, null);
    await session.remove(idOf('One'));
    await session.load();
    clock.mockRestore();
    expect(shown()).toEqual(['Two', 'Three']);
  });

  it('believes a read that still differs a while later', async () => {
    const { session, shown, idOf } = await open(['One']);
    await session.add({ text: 'Two' }, null);
    await mockMeetingsApi.removeItem(idOf('Two'));
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 60_000);
    await session.load();
    clock.mockRestore();
    expect(shown()).toEqual(['One']);
  });

  it('doesn’t take the member’s own text for someone else’s after moving an item', async () => {
    const { session, stored, freeze, idOf } = await lagging(['One', 'Two']);
    const one = idOf('One');
    await freeze();
    await session.saveText(one, 'One!', 'One');
    await session.move(one, idOf('Two'));
    await session.saveText(one, 'One!!', 'One!');
    expect(await stored()).toEqual(['Two', 'One!!']);
  });

  it('says when the meeting has been deleted', async () => {
    const { session, id } = await open(['One']);
    await mockMeetingsApi.remove(id);
    expect(await session.load()).toBeNull();
  });
});
