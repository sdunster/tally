import { minutesDate, minutesNoteTitle, sharePayload } from '../share';

const at = (y: number, m: number, d: number) => Math.floor(new Date(y, m - 1, d, 19, 30).getTime() / 1000);

describe('minutes sharing', () => {
  it('formats the date', () => {
    expect(minutesDate(at(2026, 11, 18))).toBe('18 Nov 2026');
    expect(minutesDate(at(2027, 1, 3))).toBe('3 Jan 2027');
  });

  it('titles the note after the meeting and its date', () => {
    expect(minutesNoteTitle('Monthly unit meeting', at(2026, 11, 18))).toBe(
      'Minutes: Monthly unit meeting (18 Nov 2026)',
    );
    expect(minutesNoteTitle('  Padded  ', at(2026, 11, 18))).toBe('Minutes: Padded (18 Nov 2026)');
  });

  it('cuts a very long meeting title so the note title fits', () => {
    const title = minutesNoteTitle('x'.repeat(300), at(2026, 11, 18));
    expect(title.length).toBeLessThanOrEqual(200);
    expect(title.startsWith('Minutes: xxx')).toBe(true);
    expect(title.endsWith('…  (18 Nov 2026)'.replace('  ', ' '))).toBe(true);
  });

  it('shares the Markdown with the meeting title as the subject', () => {
    expect(sharePayload(' Monthly unit meeting ', '# Hi')).toEqual({ message: '# Hi', title: 'Monthly unit meeting' });
    expect(sharePayload('  ', '# Hi').title).toBe('Meeting minutes');
  });
});
