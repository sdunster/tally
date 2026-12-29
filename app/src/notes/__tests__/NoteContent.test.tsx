import { parseMarkdown } from '@tally/core/markdown';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, Linking } from 'react-native';

import { NoteContent } from '../NoteContent';

jest.mock('@tally/core/markdown', () => {
  const actual = jest.requireActual('@tally/core/markdown');
  return { ...actual, parseMarkdown: jest.fn(actual.parseMarkdown) };
});

describe('<NoteContent />', () => {
  afterEach(() => jest.restoreAllMocks());

  it('says so when there is no content', async () => {
    await render(<NoteContent content={'  \n'} />);
    expect(screen.getByText('No content')).toBeOnTheScreen();
  });

  it('renders headings as headers and the text of each block', async () => {
    await render(
      <NoteContent content={'# Title\n\nSome **bold** text\n\n- one\n3. three\n\n> quoted\n\n```\ncode\n```'} />,
    );
    expect(screen.getByRole('header')).toHaveTextContent('Title');
    expect(screen.getByText('bold')).toBeOnTheScreen();
    expect(screen.getByText('one')).toBeOnTheScreen();
    expect(screen.getByText('3.')).toBeOnTheScreen();
    expect(screen.getByText('quoted')).toBeOnTheScreen();
    expect(screen.getByText('code')).toBeOnTheScreen();
  });

  it('opens links, and shows an error when it cannot', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('No app'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(<NoteContent content="Call 0412 345 678 or [see](https://example.com)" />);
    await fireEvent.press(screen.getByText('0412 345 678'));
    expect(open).toHaveBeenCalledWith('tel:0412345678');
    await fireEvent.press(screen.getByText('see'));
    expect(open).toHaveBeenCalledWith('https://example.com');
    await screen.findByText('see');
    expect(alert).toHaveBeenCalledWith('Couldn’t open the link', 'No app');
  });

  it('shows a placeholder for an attachment photo', async () => {
    await render(<NoteContent content={'![Gate panel](attachment:abc)\n\n![](attachment:def)'} />);
    expect(screen.getByText('Gate panel')).toBeOnTheScreen();
    expect(screen.getByText('Photo')).toBeOnTheScreen();
    expect(screen.getAllByText('Update Tally to view this photo')).toHaveLength(2);
  });

  it('never loads a remote image: it is a link labelled with the alt text or the URL', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    await render(<NoteContent content={'![A map](https://example.com/map.png)\n\n![](https://example.com/b.png)'} />);
    expect(screen.queryAllByRole('image')).toHaveLength(0);
    expect(JSON.stringify(screen.toJSON())).not.toContain('Image');
    await fireEvent.press(screen.getByText('A map'));
    expect(open).toHaveBeenCalledWith('https://example.com/map.png');
    expect(screen.getByText('https://example.com/b.png')).toBeOnTheScreen();
  });

  it('shows an image with a target we do not open as typed', async () => {
    await render(<NoteContent content="![x](file:///a.png)" />);
    expect(screen.getByText('![x](file:///a.png)')).toBeOnTheScreen();
  });

  it('shows the source of a block type it does not know', async () => {
    jest.mocked(parseMarkdown).mockReturnValueOnce([{ type: 'table', raw: '| a | b |' } as never]);
    await render(<NoteContent content="anything" />);
    expect(screen.getByText('| a | b |')).toBeOnTheScreen();
  });
});
