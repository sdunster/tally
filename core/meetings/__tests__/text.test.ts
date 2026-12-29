import { canSave, initialText, isDirty, judgeText, MAX_TEXT, textReducer, type TextEvent, type TextState } from '..';

const run = (state: TextState, ...events: TextEvent[]) => events.reduce(textReducer, state);
const start = initialText('Agreed.');
const typing = run(start, { type: 'edit', text: 'Mine' });
const sending = run(typing, { type: 'sending' });

describe('text being written', () => {
  it('has something to save once typed in', () => {
    expect([isDirty(start), canSave(start)]).toEqual([false, false]);
    expect([isDirty(typing), canSave(typing)]).toEqual([true, true]);
  });

  it('is sent once, and is then saved', () => {
    expect(sending.sending).toBe('Mine');
    expect(canSave(sending)).toBe(false);
    const saved = run(sending, { type: 'saved' });
    expect(saved).toMatchObject({ text: 'Mine', saved: 'Mine', sending: null });
    expect(isDirty(saved)).toBe(false);
  });

  it('keeps what is typed during a save as unsaved', () => {
    const state = run(sending, { type: 'edit', text: 'Mine too' }, { type: 'saved' });
    expect(state).toMatchObject({ text: 'Mine too', saved: 'Mine', sending: null });
    expect(canSave(state)).toBe(true);
  });

  it('is kept when a save fails, to try again', () => {
    const failed = run(sending, { type: 'failed' });
    expect(failed).toMatchObject({ text: 'Mine', failed: true, sending: null });
    expect(canSave(failed)).toBe(true);
    expect(run(failed, { type: 'edit', text: 'Mine!' }).failed).toBe(false);
  });

  it('isn’t sent when it is too long', () => {
    expect(canSave(initialText('a', 'x'.repeat(MAX_TEXT + 1)))).toBe(false);
  });
});

describe('a refresh', () => {
  it('shows what others wrote when nothing is being typed', () => {
    expect(run(start, { type: 'remote', text: 'Theirs' })).toMatchObject({ text: 'Theirs', saved: 'Theirs' });
  });

  it('leaves text being typed or sent', () => {
    expect(run(typing, { type: 'remote', text: 'Theirs' })).toBe(typing);
    expect(run(sending, { type: 'remote', text: 'Theirs' })).toBe(sending);
  });

  it('leaves the spaces typed where the API has no text', () => {
    const spaces = run(start, { type: 'edit', text: '  ' }, { type: 'sending' }, { type: 'saved' });
    expect(run(spaces, { type: 'remote', text: '' })).toBe(spaces);
  });
});

describe('a conflict', () => {
  const conflicted = run(sending, { type: 'conflicted', text: 'Theirs' });

  it('keeps the member’s text, and doesn’t save it until they choose', () => {
    expect(conflicted).toMatchObject({ text: 'Mine', saved: 'Theirs', conflict: true, sending: null });
    expect(canSave(conflicted)).toBe(false);
    expect(canSave(run(conflicted, { type: 'keepMine' }))).toBe(true);
    const theirs = run(conflicted, { type: 'useTheirs' });
    expect(theirs).toMatchObject({ text: 'Theirs', conflict: false });
    expect(isDirty(theirs)).toBe(false);
  });

  it('is none when both wrote the same', () => {
    expect(run(sending, { type: 'conflicted', text: 'Mine' }).conflict).toBe(false);
  });
});

describe('starting from a draft', () => {
  it('goes on if the text is as it was, and asks first if not', () => {
    expect(canSave(initialText('a', 'draft', 'a'))).toBe(true);
    expect(initialText('theirs', 'draft', 'a').conflict).toBe(true);
    expect(initialText('theirs', 'draft', null).conflict).toBe(true);
    expect(initialText('draft', 'draft', 'a').conflict).toBe(false);
  });
});

describe('judgeText', () => {
  it('saves over the text it was typed over, and nothing else', () => {
    expect(judgeText('a', 'mine', 'a')).toBe('save');
    expect(judgeText('theirs', 'mine', 'a')).toBe('conflict');
    expect(judgeText('mine', 'mine', 'a')).toBe('same');
  });

  it('counts the spaces that indent a list, but not spaces alone', () => {
    expect(judgeText('- a', '  - a', '- a')).toBe('save');
    expect(judgeText('  - a', 'mine', '- a')).toBe('conflict');
    expect(judgeText('', '  ', '')).toBe('same');
    expect(judgeText('', 'mine', '  ')).toBe('save');
  });
});
