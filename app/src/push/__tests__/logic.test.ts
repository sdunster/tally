import { pushedNotification } from '../logic';

describe('pushedNotification', () => {
  it('reads the data the API puts in a push', () => {
    expect(
      pushedNotification({
        id: '0001700000000000#abc',
        source: 'tasks',
        kind: 'task.assigned',
        locationId: 'loc1',
        targetType: 'task',
        targetId: 't1',
      }),
    ).toEqual({
      id: '0001700000000000#abc',
      read: false,
      locationId: 'loc1',
      targetType: 'task',
      targetId: 't1',
    });
  });

  it('treats missing optional fields as null', () => {
    expect(pushedNotification({ id: 'sk', source: 'join' })).toEqual({
      id: 'sk',
      read: false,
      locationId: null,
      targetType: null,
      targetId: null,
    });
  });

  it("ignores notifications that aren't the API's", () => {
    expect(pushedNotification(undefined)).toBeNull();
    expect(pushedNotification(null)).toBeNull();
    expect(pushedNotification({})).toBeNull();
    expect(pushedNotification({ id: 'x' })).toBeNull();
    expect(pushedNotification('text')).toBeNull();
  });
});
