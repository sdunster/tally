import { canSave, initialText, isDirty, textReducer, type TextEvent, type TextState } from '../topicText';

const run = (state: TextState, ...events: TextEvent[]) => events.reduce(textReducer, state);

describe('topic text editor state', () => {
  const start = initialText('Agreed.', 3);

  it('starts clean with nothing to save', () => {
    expect(isDirty(start)).toBe(false);
    expect(canSave(start)).toBe(false);
  });

  it('has something to save once typed in', () => {
    const typed = run(start, { type: 'edit', text: 'Agreed. Alice to book it.' });
    expect(isDirty(typed)).toBe(true);
    expect(canSave(typed)).toBe(true);
  });

  it('saves against the version it has, then takes the new one', () => {
    const typed = run(start, { type: 'edit', text: 'More' });
    const sending = textReducer(typed, { type: 'saveStarted' });
    expect(sending.sending).toBe('More');
    expect(canSave(sending)).toBe(false);
    const done = textReducer(sending, { type: 'saved', version: 4 });
    expect(done).toMatchObject({ text: 'More', saved: 'More', version: 4, sending: null });
    expect(isDirty(done)).toBe(false);
  });

  it('keeps what was typed during a save as unsaved', () => {
    const state = run(
      start,
      { type: 'edit', text: 'One' },
      { type: 'saveStarted' },
      { type: 'edit', text: 'One two' },
      { type: 'saved', version: 4 },
    );
    expect(state.text).toBe('One two');
    expect(state.saved).toBe('One');
    expect(canSave(state)).toBe(true);
  });

  it('keeps the text when a save fails, and allows trying again', () => {
    const failed = run(start, { type: 'edit', text: 'One' }, { type: 'saveStarted' }, { type: 'failed' });
    expect(failed).toMatchObject({ text: 'One', failed: true, sending: null });
    expect(canSave(failed)).toBe(true);
    expect(textReducer(failed, { type: 'edit', text: 'One!' }).failed).toBe(false);
  });

  describe('a refresh of the meeting', () => {
    it('shows what others wrote when nothing is being typed', () => {
      const next = textReducer(start, { type: 'remote', text: 'Agreed. Done.', version: 4 });
      expect(next).toMatchObject({ text: 'Agreed. Done.', saved: 'Agreed. Done.', version: 4 });
    });

    it('never replaces text being typed', () => {
      const typing = textReducer(start, { type: 'edit', text: 'Mine' });
      const next = textReducer(typing, { type: 'remote', text: 'Theirs', version: 4 });
      expect(next).toBe(typing);
    });

    it('leaves a save in flight alone', () => {
      const sending = run(start, { type: 'edit', text: 'Mine' }, { type: 'saveStarted' });
      expect(textReducer(sending, { type: 'remote', text: 'Theirs', version: 4 })).toBe(sending);
    });

    it('ignores a slow read of an older or the same version', () => {
      expect(textReducer(start, { type: 'remote', text: 'Old', version: 2 })).toBe(start);
      expect(textReducer(start, { type: 'remote', text: 'Same', version: 3 })).toBe(start);
    });
  });

  describe('a conflict', () => {
    const conflicted = run(
      start,
      { type: 'edit', text: 'Mine' },
      { type: 'saveStarted' },
      { type: 'conflicted', text: 'Theirs', version: 5 },
    );

    it('keeps the member’s text and takes the new version', () => {
      expect(conflicted).toMatchObject({ text: 'Mine', saved: 'Theirs', version: 5, conflict: true, sending: null });
    });

    it('does not save again by itself', () => {
      expect(isDirty(conflicted)).toBe(true);
      expect(canSave(conflicted)).toBe(false);
    });

    it('can be saved again once the member keeps theirs, against the new version', () => {
      const kept = textReducer(conflicted, { type: 'keepMine' });
      expect(canSave(kept)).toBe(true);
      expect(kept.version).toBe(5);
    });

    it('takes theirs on request', () => {
      expect(textReducer(conflicted, { type: 'discard' })).toMatchObject({ text: 'Theirs', conflict: false });
    });

    it('is no conflict when the text already matches', () => {
      const same = run(
        start,
        { type: 'edit', text: 'Same' },
        { type: 'saveStarted' },
        { type: 'conflicted', text: 'Same', version: 5 },
      );
      expect(same.conflict).toBe(false);
      expect(isDirty(same)).toBe(false);
    });
  });
});
