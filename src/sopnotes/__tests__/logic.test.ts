import { findSop, newNoteTitle, PLACES, placeApp, placeLabel, preview } from '../logic';
import type { SopNote } from '../types';

describe('preview', () => {
  const firstLine = (content: string) => preview(content).line;

  it('returns the first non-empty line', () => {
    expect(firstLine('\n\n  Check the radios first.  \nThen sign in.')).toBe('Check the radios first.');
  });

  it('strips Markdown markers', () => {
    expect(firstLine('# Equipment SOP\nBody')).toBe('Equipment SOP');
    expect(firstLine('- **Wash** the [truck](https://example.com) and *dry* it')).toBe('Wash the truck and dry it');
    expect(firstLine('> `Radio check` on channel 3')).toBe('Radio check on channel 3');
    expect(firstLine('1. Sign in at the kiosk')).toBe('Sign in at the kiosk');
  });

  it('skips a heading with no text and is empty for no content', () => {
    expect(firstLine('')).toBe('');
    expect(firstLine('  \n \n')).toBe('');
  });

  it('says whether there is more than the first line to read', () => {
    expect(preview('Check the radios first.').more).toBe(false);
    expect(preview('\n# Check the radios\n\n').more).toBe(false);
    expect(preview('Check the radios first.\nThen sign in.').more).toBe(true);
    expect(preview('Check the radios. '.repeat(10)).more).toBe(true);
    expect(preview('').more).toBe(false);
  });
});

describe('places', () => {
  it('has the nine places in order, with labels matching the apps', () => {
    expect(PLACES.map((p) => p.place)).toEqual([
      'ON_CALL',
      'EQUIPMENT',
      'EQUIPMENT_BORROWING',
      'TASKS',
      'CALENDAR',
      'MAP',
      'RESERVATIONS',
      'NOTES',
      'PHOTOS',
    ]);
    for (const { place, appId } of PLACES) expect(placeApp(place)?.id).toBe(appId);
    expect(placeLabel('EQUIPMENT_BORROWING')).toBe('Borrowing equipment');
    expect(placeLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW');
    expect(placeApp('SOMETHING_NEW')).toBeUndefined();
  });

  it('names a new note after its unit and place', () => {
    expect(newNoteTitle('EQUIPMENT', 'Kiama Unit')).toBe('Kiama Unit Equipment SOP');
    expect(newNoteTitle('ON_CALL')).toBe('On Call SOP');
  });

  it('finds a link by place and ignores unknown ones', () => {
    const notes: SopNote[] = [
      { place: 'FUTURE_PLACE', noteId: 'n1', note: { id: 'n1', title: 'A', content: '' } },
      { place: 'MAP', noteId: 'n2', note: { id: 'n2', title: 'B', content: '' } },
    ];
    expect(findSop(notes, 'MAP')?.noteId).toBe('n2');
    expect(findSop(notes, 'TASKS')).toBeNull();
  });
});
