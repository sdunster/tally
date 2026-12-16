import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { DEFAULT_SETTINGS, NO_FILES, type FileSettings, type FileTotals } from '../files';
import { OfflineFiles } from '../OfflineFiles';
import { useOffline } from '../OfflineContext';
import type { Files } from '../useFiles';

jest.mock('../OfflineContext', () => ({ useOffline: jest.fn() }));

const change = jest.fn(async () => {});
const removeAll = jest.fn(async () => {});
const TOTALS: FileTotals = {
  photo: { files: 30, bytes: 0, stored: 0, failed: 0 },
  pdf: { files: 12, bytes: 48 * 1024 * 1024, stored: 0, failed: 0 },
  usedBytes: 0,
};

async function show(
  settings: Partial<FileSettings> = {},
  totals: FileTotals | null = TOTALS,
  more: Partial<Files> & { online?: boolean } = {},
) {
  const { online = true, ...files } = more;
  jest.mocked(useOffline).mockReturnValue({
    online,
    files: {
      settings: { ...DEFAULT_SETTINGS, ...settings },
      totals,
      downloading: false,
      needsWifi: false,
      change,
      removeAll,
      ...files,
    },
  } as never);
  await render(<OfflineFiles />);
}

describe('<OfflineFiles />', () => {
  beforeEach(() => jest.clearAllMocks());

  it('says how much there is before it’s turned on', async () => {
    await show();
    expect(screen.getByText('12 PDFs, 48 MB')).toBeOnTheScreen();
    expect(screen.getByText('30 photos')).toBeOnTheScreen();
    fireEvent(screen.getByLabelText('Download PDFs'), 'valueChange', true);
    expect(change).toHaveBeenCalledWith({ pdfs: true });
  });

  it('shows how far it’s got, and what it’s waiting for', async () => {
    const partly = { ...TOTALS, pdf: { ...TOTALS.pdf, stored: 8, failed: 1 }, usedBytes: 1024 };
    await show({ pdfs: true }, partly, { needsWifi: true });
    expect(screen.getByText('8 of 12 PDFs saved')).toBeOnTheScreen();
    expect(screen.getByText('The rest will download when you’re on Wi-Fi.')).toBeOnTheScreen();
    await show({ pdfs: true }, partly);
    expect(screen.getByText('1 couldn’t be downloaded. Tally will try again.')).toBeOnTheScreen();
    await show({ pdfs: true }, partly, { online: false });
    expect(screen.getByText('The rest will download when you’re back online.')).toBeOnTheScreen();
  });

  it('asks before removing the files', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await show({ pdfs: true }, { ...TOTALS, usedBytes: 2048 });
    fireEvent.press(screen.getByRole('button', { name: 'Remove Downloaded Files, 2 KB' }));
    expect(removeAll).not.toHaveBeenCalled();
    alert.mock.calls[0][2]?.find((b) => b.text === 'Remove')?.onPress?.();
    expect(removeAll).toHaveBeenCalledTimes(1);
  });

  it('has nothing to remove at first, and isn’t there until it knows', async () => {
    await show({}, NO_FILES);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('No PDFs yet')).toBeOnTheScreen();
    await show({}, null);
    expect(screen.queryByText('No PDFs yet')).toBeNull();
  });
});
