import { Alert } from 'react-native';

import { confirmAndHidePhotos } from '../hidePhotos';

const flush = () => new Promise((r) => setImmediate(r));
const alertMock = () => Alert.alert as jest.Mock;

// The confirm button is the last of [Cancel, action].
const pressHide = () => alertMock().mock.calls[0][2][1].onPress();

beforeEach(() => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  alertMock().mockClear();
});

describe('confirmAndHidePhotos', () => {
  it('asks first, and hides nothing until the member confirms', () => {
    const hide = jest.fn();
    confirmAndHidePhotos(['a', 'b'], hide);
    expect(alertMock()).toHaveBeenCalledWith(
      'Hide 2 photos for everyone?',
      'They will be deleted after 7 days. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Hide 2 photos', style: 'destructive', onPress: expect.any(Function) },
      ],
    );
    expect(hide).not.toHaveBeenCalled();
  });

  it('words it as the viewer does for one photo', () => {
    confirmAndHidePhotos(['a'], jest.fn());
    const [title, message, buttons] = alertMock().mock.calls[0];
    expect(title).toBe('Hide this photo for everyone?');
    expect(message).toBe('It will be deleted after 7 days. This can’t be undone.');
    expect(buttons[1].text).toBe('Hide photo');
  });

  it('hides each photo in turn, reporting progress', async () => {
    const hide = jest.fn(async () => {});
    const onBusy = jest.fn();
    const onDone = jest.fn();
    confirmAndHidePhotos(['a', 'b'], hide, { onBusy, onDone });
    pressHide();
    await flush();
    expect(hide.mock.calls).toEqual([['a'], ['b']]);
    expect(onBusy.mock.calls).toEqual([['Hiding 1 of 2…'], ['Hiding 2 of 2…'], [null]]);
    expect(onDone).toHaveBeenCalled();
  });

  it('stops at a failure and says so', async () => {
    const hide = jest.fn(async (id: string) => {
      if (id === 'b') throw new Error('offline');
    });
    const onBusy = jest.fn();
    const onDone = jest.fn();
    confirmAndHidePhotos(['a', 'b', 'c'], hide, { onBusy, onDone });
    pressHide();
    alertMock().mockClear();
    await flush();
    expect(hide).toHaveBeenCalledTimes(2);
    expect(onDone).not.toHaveBeenCalled();
    expect(onBusy).toHaveBeenLastCalledWith(null);
    expect(alertMock()).toHaveBeenCalledWith('Couldn’t hide all the photos', 'offline');
  });
});
