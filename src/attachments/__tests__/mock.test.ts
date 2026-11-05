import { mockMapApi } from '@/mocks/map';
import { mockPhotosApi } from '@/mocks/photos';
import { mockTasksApi } from '@/mocks/tasks';

jest.mock('@/api/config', () => ({ apiConfig: { graphqlUrl: 'https://api.example.com/graphql' } }));

// The mocks follow SESLogin's rules for attached photos, so the screens can be tried with them.
describe('attached photos in the mocks', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick'] }));
  afterEach(() => jest.useRealTimers());
  const settle = async <T>(p: Promise<T>) => {
    await jest.runAllTimersAsync();
    return p;
  };

  it('attaches photos from the unit’s Photos to a task, and keeps them on edits that leave them out', async () => {
    const stream = await settle(mockPhotosApi.stream('kiama', 3));
    const ids = stream.nodes.map((p) => p.asset.id);
    const base = { title: 'Fix the gate', description: null, listId: null, dueDate: null, recurrence: null };
    const task = await settle(mockTasksApi.createTask('kiama', { ...base, photoAssetIds: ids }));
    expect(task.photoAssetIds).toEqual(ids);
    expect(task.photos.map((a) => a.id)).toEqual(ids);

    const edited = await settle(mockTasksApi.updateTask(task.id, task.version, { ...base, title: 'Fix both gates' }));
    expect(edited.photoAssetIds).toEqual(ids);
    const cleared = await settle(mockTasksApi.updateTask(edited.id, edited.version, { ...base, photoAssetIds: [] }));
    expect(cleared.photos).toEqual([]);
  });

  it('refuses more than ten, the same one twice, or one it doesn’t know', async () => {
    const stream = await settle(mockPhotosApi.stream('kiama', 1));
    const id = stream.nodes[0].asset.id;
    const pin = {
      type: null,
      title: 'Gate',
      latitude: -34.67,
      longitude: 150.85,
      address: '',
      note: '',
      layerId: null,
    };
    // Caught straight away, so the rejection isn't reported before the timers run.
    const refusal = (photoAssetIds: string[]) =>
      settle(mockMapApi.createMapPin('kiama', { ...pin, photoAssetIds }).catch((e: Error) => e.message));
    expect(await refusal(Array.from({ length: 11 }, (_, i) => `${i}`))).toMatch(/At most 10/);
    expect(await refusal([id, id])).toMatch(/twice/);
    expect(await refusal(['nope'])).toMatch(/can't be attached/);
  });
});
