import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';

import { PhotoViewerActions } from '../components/PhotoViewerActions';
import { confirmAndSavePhotos, confirmAndSavePhotosToFiles, confirmAndSharePhotos } from '../savePhoto';
import { asset } from '../testing/fixtures';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../savePhoto', () => ({
  canSharePhotos: () => true,
  confirmAndSavePhotos: jest.fn(),
  confirmAndSavePhotosToFiles: jest.fn(),
  confirmAndSharePhotos: jest.fn(),
}));
jest.mock('@/theme/useTheme', () => ({ usePalette: () => ({ accent: '#00F' }) }));
// The native toolbar isn't available in Jest: a button becomes its label.
jest.mock('expo-router', () => {
  const { Text: MockText, View: MockView } = jest.requireActual('react-native') as {
    Text: typeof Text;
    View: typeof import('react-native').View;
  };
  function Toolbar({ children }: { children: React.ReactNode }) {
    return <MockView>{children}</MockView>;
  }
  function ToolbarButton({ children, onPress }: { children: string; onPress: () => void }) {
    return <MockText onPress={onPress}>{children}</MockText>;
  }
  Toolbar.Button = ToolbarButton;
  Toolbar.Spacer = function ToolbarSpacer() {
    return null;
  };
  return { Stack: { Toolbar } };
});

const original = Platform.OS;
afterEach(() => {
  Platform.OS = original;
  jest.clearAllMocks();
});

describe('<PhotoViewerActions />', () => {
  it('only has Delete and Share on iOS', async () => {
    Platform.OS = 'ios';
    const onDelete = jest.fn();
    const a = asset();
    await render(<PhotoViewerActions asset={a} onDelete={onDelete} deleting={false} />);
    expect(screen.queryByText('Save to Files')).not.toBeOnTheScreen();
    expect(screen.queryByText('Save to Photos')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Delete'));
    expect(onDelete).toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Share'));
    expect(confirmAndSharePhotos).toHaveBeenCalledWith([a], expect.anything());
  });

  it('has Delete, Share and both saves on Android', async () => {
    Platform.OS = 'android';
    const onDelete = jest.fn();
    const a = asset();
    await render(<PhotoViewerActions asset={a} onDelete={onDelete} deleting={false} />);
    await fireEvent.press(screen.getByText('Delete'));
    expect(onDelete).toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Share'));
    expect(confirmAndSharePhotos).toHaveBeenCalledWith([a], expect.anything());
    await fireEvent.press(screen.getByText('Save to Files'));
    expect(confirmAndSavePhotosToFiles).toHaveBeenCalledWith([a], expect.anything());
    await fireEvent.press(screen.getByText('Save to Photos'));
    expect(confirmAndSavePhotos).toHaveBeenCalledWith([a], expect.anything());
  });

  it('stops the actions while the photo is being deleted', async () => {
    Platform.OS = 'android';
    const onDelete = jest.fn();
    await render(<PhotoViewerActions asset={asset()} onDelete={onDelete} deleting />);
    await fireEvent.press(screen.getByText('Delete'));
    expect(onDelete).not.toHaveBeenCalled();
  });
});
