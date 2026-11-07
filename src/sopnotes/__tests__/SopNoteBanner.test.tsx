import { fireEvent, render, screen } from '@testing-library/react-native';

import { SopNoteBanner } from '../components/SopNoteBanner';
import { useSopNote } from '../SopNotesContext';
import type { SopNote } from '../types';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('../SopNotesContext', () => ({ useSopNote: jest.fn() }));

const sop = (content: string): SopNote => ({
  place: 'EQUIPMENT',
  noteId: 'n1',
  note: { id: 'n1', title: 'Pre-start checklist', content },
});

describe('<SopNoteBanner />', () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it('shows nothing when no note is linked', async () => {
    jest.mocked(useSopNote).mockReturnValue(null);
    await render(<SopNoteBanner locationId="l1" place="EQUIPMENT" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the title and first line, and opens the note', async () => {
    jest.mocked(useSopNote).mockReturnValue(sop('\n# Check the fluids\nThen the tyres'));
    await render(<SopNoteBanner locationId="l1" place="EQUIPMENT" />);
    expect(screen.getByText('Pre-start checklist')).toBeOnTheScreen();
    expect(screen.getByText('Check the fluids')).toBeOnTheScreen();
    expect(screen.getByText('Tap to read more')).toBeOnTheScreen();
    fireEvent.press(screen.getByLabelText('Unit SOP: Pre-start checklist. Tap to read more.'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/note-item', params: { id: 'n1' } });
  });

  it('leaves out "Tap to read more" when the preview is the whole note', async () => {
    jest.mocked(useSopNote).mockReturnValue(sop('Check the fluids'));
    await render(<SopNoteBanner locationId="l1" place="EQUIPMENT" />);
    expect(screen.getByText('Check the fluids')).toBeOnTheScreen();
    expect(screen.queryByText('Tap to read more')).toBeNull();
    expect(screen.getByLabelText('Unit SOP: Pre-start checklist.')).toBeOnTheScreen();
  });

  it('omits the preview for an empty note', async () => {
    jest.mocked(useSopNote).mockReturnValue(sop(''));
    await render(<SopNoteBanner locationId="l1" place="EQUIPMENT" />);
    expect(screen.getByText('Pre-start checklist')).toBeOnTheScreen();
    expect(screen.queryByText('Check the fluids')).toBeNull();
  });
});
