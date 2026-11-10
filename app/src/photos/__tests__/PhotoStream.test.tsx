import { fireEvent, render, screen } from '@testing-library/react-native';

import { light } from '@/theme/colors';

import { AddPhotoMenu } from '../components/AddPhotoMenu';
import { PhotoStream } from '../components/PhotoStream';
import { thumbSource } from '../images';
import type { PendingUpload } from '../pending';
import { local, photo, picked } from '../testing/fixtures';

jest.mock('@/api/config', () => ({ apiConfig: { graphqlUrl: 'https://api.example.com/graphql' } }));
// The icon font isn't in Jest's asset registry; the icons don't matter here.
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const mockLinks: unknown[] = [];
const mockZoomStyles: unknown[] = [];
jest.mock('expo-router', () => {
  const Link = ({ href, children }: { href: unknown; children: React.ReactNode }) => {
    mockLinks.push(href);
    return children;
  };
  Link.AppleZoom = ({ children }: { children: React.ReactElement<{ style: unknown }> }) => {
    mockZoomStyles.push(children.props.style);
    return children;
  };
  return { Link };
});

const NOW = new Date(2026, 10, 2, 15, 30);
const noop = () => {};

const props = {
  uploads: [] as PendingUpload[],
  empty: 'No photos yet.',
  onOpen: noop,
  onRetry: noop,
  onDismiss: noop,
  c: light,
  now: NOW,
};

describe('<PhotoStream />', () => {
  it('shows a heading for each day with its photos newest first', async () => {
    const photos = [
      photo('a', local(2026, 11, 2, 14)),
      photo('b', local(2026, 11, 2, 9)),
      photo('c', local(2026, 11, 1, 20)),
      photo('d', local(2026, 10, 30, 8)),
    ];
    await render(<PhotoStream {...props} photos={photos} />);
    expect(screen.getByText('Today')).toBeOnTheScreen();
    expect(screen.getByText('Yesterday')).toBeOnTheScreen();
    expect(screen.getByText('Friday 30 October')).toBeOnTheScreen();
    expect(screen.getAllByRole('imagebutton')).toHaveLength(4);
  });

  it('opens the photo that was tapped', async () => {
    const onOpen = jest.fn();
    const photos = [photo('a', local(2026, 11, 2, 14)), photo('b', local(2026, 11, 2, 9))];
    await render(<PhotoStream {...props} photos={photos} onOpen={onOpen} />);
    await fireEvent.press(screen.getAllByRole('imagebutton')[1]);
    expect(onOpen).toHaveBeenCalledWith(photos[1]);
  });

  it('marks the selected photos and still reports taps in selection mode', async () => {
    const onOpen = jest.fn();
    const photos = [photo('a', local(2026, 11, 2, 14)), photo('b', local(2026, 11, 2, 9))];
    await render(<PhotoStream {...props} photos={photos} onOpen={onOpen} selected={new Set(['b'])} />);
    const [first, second] = screen.getAllByRole('imagebutton');
    expect(first).not.toBeSelected();
    expect(second).toBeSelected();
    await fireEvent.press(first);
    expect(onOpen).toHaveBeenCalledWith(photos[0]);
  });

  it('leaves opening to the link when a thumbnail zooms open', async () => {
    const onOpen = jest.fn();
    const photos = [photo('a', local(2026, 11, 2, 14))];
    await render(
      <PhotoStream
        {...props}
        photos={photos}
        onOpen={onOpen}
        zoomHref={(p) => ({ pathname: '/photo', params: { id: p.id } })}
      />,
    );
    expect(mockLinks).toEqual([{ pathname: '/photo', params: { id: 'a' } }]);
    // The real Link drops a style function, leaving a thumbnail with no size.
    expect(mockZoomStyles[0]).toEqual(expect.objectContaining({ width: expect.any(Number) }));
    await fireEvent.press(screen.getByRole('imagebutton'));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('explains the empty stream', async () => {
    await render(<PhotoStream {...props} photos={[]} empty="No photos yet. Photos are kept for 30 days." />);
    expect(screen.getByText('No photos yet. Photos are kept for 30 days.')).toBeOnTheScreen();
  });

  it('shows a spinner rather than the empty message while loading', async () => {
    await render(<PhotoStream {...props} photos={null} loading />);
    expect(screen.queryByText('No photos yet.')).not.toBeOnTheScreen();
  });

  it('shows photos being added, and failures with Try again and Dismiss', async () => {
    const onRetry = jest.fn();
    const onDismiss = jest.fn();
    const uploads: PendingUpload[] = [
      { id: 'u1', locationId: 'kiama', picked: picked(), status: 'uploading', progress: 0.4 },
      {
        id: 'u2',
        locationId: 'kiama',
        picked: picked(),
        status: 'failed',
        progress: 0,
        error: 'The upload failed. Check your connection and try again.',
        retryable: true,
      },
      {
        id: 'u3',
        locationId: 'kiama',
        picked: picked(),
        status: 'failed',
        progress: 0,
        error: 'This unit has added 100 photos today. Try again tomorrow.',
        retryable: false,
      },
    ];
    await render(<PhotoStream {...props} photos={[]} uploads={uploads} onRetry={onRetry} onDismiss={onDismiss} />);
    expect(screen.getByText('Adding a photo…')).toBeOnTheScreen();
    expect(screen.getByText('40%')).toBeOnTheScreen();
    expect(screen.getByText('The upload failed. Check your connection and try again.')).toBeOnTheScreen();
    expect(screen.getByText('This unit has added 100 photos today. Try again tomorrow.')).toBeOnTheScreen();
    // Only the first failure can be retried.
    expect(screen.getAllByText('Try again')).toHaveLength(1);
    expect(screen.getAllByText('Dismiss')).toHaveLength(2);

    await fireEvent.press(screen.getByText('Try again'));
    expect(onRetry).toHaveBeenCalledWith('u2');
    await fireEvent.press(screen.getAllByText('Dismiss')[1]);
    expect(onDismiss).toHaveBeenCalledWith('u3');
    // The empty message stays away while something is being added.
    expect(screen.queryByText('No photos yet.')).not.toBeOnTheScreen();
  });
});

describe('thumbSource', () => {
  it('resolves the URL and caches by photo, not by the daily-changing signature', () => {
    const p = photo('a', 100);
    expect(thumbSource(p)).toEqual({
      uri: 'https://api.example.com/media/asset-a/thumb?e=1&s=2',
      cacheKey: 'asset-a:thumb',
    });
    const later = { ...p, asset: { ...p.asset, thumbUrl: '/media/asset-a/thumb?e=2&s=9' } };
    expect(thumbSource(later)?.cacheKey).toBe(thumbSource(p)?.cacheKey);
  });

  it('is null until the asset is ready', () => {
    const p = photo('a', 100);
    expect(thumbSource({ ...p, asset: { ...p.asset, thumbUrl: null } })).toBeNull();
  });
});

describe('<AddPhotoMenu />', () => {
  it('offers the three ways to add photos', async () => {
    const onChoose = jest.fn();
    await render(<AddPhotoMenu visible onChoose={onChoose} onClose={noop} c={light} />);
    expect(screen.getByText('Take photo')).toBeOnTheScreen();
    expect(screen.getByText('Choose from library')).toBeOnTheScreen();
    expect(screen.getByText('Choose file')).toBeOnTheScreen();
  });

  it('does nothing for a disabled option', async () => {
    const onChoose = jest.fn();
    const options = [
      { source: 'camera', label: 'Add from camera', icon: 'camera', sf: 'camera', disabled: true } as const,
    ];
    await render(<AddPhotoMenu visible onChoose={onChoose} onClose={noop} c={light} options={[...options]} />);
    await fireEvent.press(screen.getByText('Add from camera'));
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('closes, then chooses once the sheet has gone', async () => {
    const onChoose = jest.fn();
    const onClose = jest.fn();
    await render(<AddPhotoMenu visible onChoose={onChoose} onClose={onClose} c={light} />);
    await fireEvent.press(screen.getByText('Choose from library'));
    expect(onClose).toHaveBeenCalled();
    // iOS can't present the picker over a sheet that's still dismissing.
    expect(onChoose).not.toHaveBeenCalled();
    await fireEvent(screen.getByText('Choose file'), 'dismiss');
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenCalledWith('library');
  });
});
