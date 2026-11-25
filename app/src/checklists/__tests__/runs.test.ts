import { byLine, formatRunTime, progressLabel, uncheckedWarning, withItem } from '../runs';
import type { ChecklistRun } from '../types';

// 2026-03-04 03:05 UTC is 2:05 pm in Sydney (AEDT).
const AT = Date.UTC(2026, 2, 4, 3, 5) / 1000;

const run = (checked: boolean[]): ChecklistRun => ({
  id: 'r',
  checklistId: 'c',
  name: 'Pre-start',
  locationId: 'l',
  itemCount: checked.length,
  checkedCount: checked.filter(Boolean).length,
  startedAt: AT,
  startedBy: 'Sam Lee',
  finished: false,
  finishedAt: null,
  finishedBy: null,
  items: checked.map((c, index) => ({
    index,
    text: `Item ${index}`,
    checked: c,
    checkedAt: c ? AT : null,
    checkedBy: c ? 'Sam Lee' : null,
  })),
});

describe('checklist runs', () => {
  it('shows the time today, and the day too otherwise', () => {
    const plain = (s: string) => s.replace(/ | /g, ' ');
    expect(plain(formatRunTime(AT, new Date((AT + 3600) * 1000)))).toBe('2:05 pm');
    expect(plain(formatRunTime(AT, new Date((AT + 3 * 86400) * 1000)))).toBe('Wed 4 Mar, 2:05 pm');
    expect(plain(formatRunTime(AT, new Date((AT + 400 * 86400) * 1000)))).toBe('Wed 4 Mar 2026, 2:05 pm');
  });

  it('says who and when, or just when', () => {
    const now = new Date((AT + 60) * 1000);
    expect(byLine('Sam Lee', AT, now).replace(/ | /g, ' ')).toBe('Sam Lee · 2:05 pm');
    expect(byLine(null, AT, now).replace(/ | /g, ' ')).toBe('2:05 pm');
  });

  it('labels progress', () => {
    expect(progressLabel(run([true, false, true]))).toBe('2 of 3 checked');
    expect(progressLabel(run([true, true]))).toBe('All 2 checked');
  });

  it('warns about items left when finishing', () => {
    expect(uncheckedWarning(run([true, true]))).toBeNull();
    expect(uncheckedWarning(run([true, false]))).toBe('1 item isn’t checked.');
    expect(uncheckedWarning(run([false, false]))).toBe('2 items aren’t checked.');
  });

  it('checks and clears an item ahead of the save', () => {
    const checked = withItem(run([true, false]), 1, true, 'Alex Morgan', AT + 5);
    expect(checked.checkedCount).toBe(2);
    expect(checked.items[1]).toMatchObject({ checked: true, checkedAt: AT + 5, checkedBy: 'Alex Morgan' });
    const cleared = withItem(checked, 0, false, 'Alex Morgan', AT + 9);
    expect(cleared.checkedCount).toBe(1);
    expect(cleared.items[0]).toMatchObject({ checked: false, checkedAt: null, checkedBy: null });
  });

  it('leaves an item someone else already checked as theirs', () => {
    const same = withItem(run([true]), 0, true, 'Alex Morgan', AT + 5);
    expect(same.items[0].checkedBy).toBe('Sam Lee');
  });
});
