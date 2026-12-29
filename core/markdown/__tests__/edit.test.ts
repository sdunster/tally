import {
  continueList,
  cycleHeading,
  insertLink,
  toggleCodeBlock,
  toggleLinePrefix,
  toggleWrap,
  type Edit,
  type Selection,
} from '../edit';

// Written with | for the caret and [ ] around a selection, so the cases read as text.
function parse(marked: string): { text: string; selection: Selection } {
  const open = marked.indexOf('[');
  const close = marked.indexOf(']');
  if (open >= 0 && close > open) {
    const text = marked.slice(0, open) + marked.slice(open + 1, close) + marked.slice(close + 1);
    return { text, selection: { start: open, end: close - 1 } };
  }
  const caret = marked.indexOf('|');
  return { text: marked.replace('|', ''), selection: { start: caret, end: caret } };
}

function show({ text, selection }: Edit): string {
  const { start, end } = selection;
  if (start === end) return `${text.slice(0, start)}|${text.slice(start)}`;
  return `${text.slice(0, start)}[${text.slice(start, end)}]${text.slice(end)}`;
}

const run = (marked: string, edit: (text: string, selection: Selection) => Edit) => {
  const { text, selection } = parse(marked);
  return show(edit(text, selection));
};

describe('toggleWrap', () => {
  it.each([
    ['**', 'a [word] b', 'a **[word]** b'],
    ['*', 'a [word] b', 'a *[word]* b'],
    ['~~', 'a [word] b', 'a ~~[word]~~ b'],
    ['`', 'a [word] b', 'a `[word]` b'],
    ['**', 'a |b', 'a **|**b'],
    ['`', '|', '`|`'],
    ['**', '[all]', '**[all]**'],
    ['**', '[a\nb]', '**[a\nb]**'],
  ])('wraps with %s: %s', (marker, input, expected) => {
    expect(run(input, (t, s) => toggleWrap(t, s, marker))).toBe(expected);
  });

  it.each([
    ['**', 'a **[word]** b', 'a [word] b'],
    ['**', 'a [**word**] b', 'a [word] b'],
    ['*', 'a *[word]* b', 'a [word] b'],
    ['*', 'a [*word*] b', 'a [word] b'],
    ['~~', '~~[x]~~', '[x]'],
    ['`', '`[x]`', '[x]'],
    ['**', 'a **|** b', 'a | b'],
    ['`', '`|`', '|'],
  ])('unwraps %s: %s', (marker, input, expected) => {
    expect(run(input, (t, s) => toggleWrap(t, s, marker))).toBe(expected);
  });

  it('wraps again after unwrapping', () => {
    const first = toggleWrap('word', { start: 0, end: 4 }, '**');
    const second = toggleWrap(first.text, first.selection, '**');
    expect(second).toEqual({ text: 'word', selection: { start: 0, end: 4 } });
  });

  it('does not mistake bold for italic', () => {
    expect(run('**[x]**', (t, s) => toggleWrap(t, s, '*'))).toBe('***[x]***');
    expect(run('[**x**]', (t, s) => toggleWrap(t, s, '*'))).toBe('*[**x**]*');
  });

  it('makes a selection of only markers wrap rather than unwrap', () => {
    expect(run('[**]', (t, s) => toggleWrap(t, s, '*'))).toBe('*[**]*');
  });

  it('copes with a selection past the end or backwards', () => {
    expect(toggleWrap('ab', { start: 5, end: 9 }, '`')).toEqual({ text: 'ab``', selection: { start: 3, end: 3 } });
    expect(toggleWrap('ab', { start: 2, end: 0 }, '`')).toEqual({ text: '`ab`', selection: { start: 1, end: 3 } });
  });
});

describe('cycleHeading', () => {
  it.each([
    ['one|', '# one|'],
    ['# one|', '## one|'],
    ['## one|', 'one|'],
    ['a\nb|c\nd', 'a\n# b|c\nd'],
    ['|', '# |'],
    ['one\n|', 'one\n# |'],
    ['\n|a', '\n# |a'],
    ['|\na', '# |\na'],
    ['### three|', '# ### three|'],
    ['#nospace|', '# #nospace|'],
    ['[two\nlines]', '# [two\nlines]'],
  ])('%j', (input, expected) => {
    expect(run(input, cycleHeading)).toBe(expected);
  });

  it('cycles back to no heading', () => {
    let edit: Edit = { text: 'x', selection: { start: 1, end: 1 } };
    const seen = [edit.text];
    for (let i = 0; i < 3; i++) {
      edit = cycleHeading(edit.text, edit.selection);
      seen.push(edit.text);
    }
    expect(seen).toEqual(['x', '# x', '## x', 'x']);
  });
});

describe('toggleLinePrefix', () => {
  const bullet = (t: string, s: Selection) => toggleLinePrefix(t, s, 'bullet');
  const numbered = (t: string, s: Selection) => toggleLinePrefix(t, s, 'numbered');
  const quote = (t: string, s: Selection) => toggleLinePrefix(t, s, 'quote');

  it.each([
    ['a|b', '- a|b'],
    ['- a|b', 'a|b'],
    ['* a|b', 'a|b'],
    ['[a\nb\nc]', '- [a\n- b\n- c]'],
    ['- a\nb|', '- a\n- b|'],
    ['[- a\n- b]', '[a\nb]'],
    ['[a\n\nb]', '- [a\n\n- b]'],
    ['1. a|', '- a|'],
    ['  1. a|', '  - a|'],
    ['  - a|', '  a|'],
    ['a\n[b\n]c', 'a\n- [b\n]c'],
    ['|', '- |'],
  ])('bullet %j', (input, expected) => {
    expect(run(input, bullet)).toBe(expected);
  });

  it.each([
    ['[a\nb\nc]', '1. [a\n2. b\n3. c]'],
    ['x\n[a\nb]', 'x\n1. [a\n2. b]'],
    ['[1. a\n2. b]', '[a\nb]'],
    ['[1. a\nb\n- c]', '1. [a\n2. b\n3. c]'],
    ['[5. a\n7. b]', '[a\nb]'],
    ['[a\n\nb]', '1. [a\n\n2. b]'],
    ['a|', '1. a|'],
    ['- a|', '1. a|'],
  ])('numbered %j', (input, expected) => {
    expect(run(input, numbered)).toBe(expected);
  });

  it.each([
    ['a|', '> a|'],
    ['> a|', 'a|'],
    ['>a|', 'a|'],
    ['[a\n> b]', '> [a\n> b]'],
    ['[> a\n> b]', '[a\nb]'],
    ['[a\nb]', '> [a\n> b]'],
  ])('quote %j', (input, expected) => {
    expect(run(input, quote)).toBe(expected);
  });
});

describe('toggleCodeBlock', () => {
  it.each([
    ['[a\nb]', '```\n[a\nb]\n```'],
    ['x\n[a]\ny', 'x\n```\n[a]\n```\ny'],
    ['|', '```\n|\n```'],
    ['text|', 'text\n```\n|\n```'],
    ['te|xt', 'te\n```\n|\n```\nxt'],
    ['one\n|', 'one\n```\n|\n```'],
    ['x\n```\n[a]\n```\ny', 'x\n[a]\ny'],
    ['```\n[a\nb]\n```', '[a\nb]'],
  ])('%j', (input, expected) => {
    expect(run(input, toggleCodeBlock)).toBe(expected);
  });
});

describe('insertLink', () => {
  it.each([
    ['see [the page] now', 'see [the page](https://|) now'],
    ['|', '[|](https://)'],
    ['a |b', 'a [|](https://)b'],
  ])('%j', (input, expected) => {
    const { text, selection } = parse(input);
    const result = insertLink(text, selection);
    expect(result.text).toBe(expected.replace('|', ''));
    expect(result.selection.start).toBe(expected.indexOf('|'));
    expect(result.selection.end).toBe(expected.indexOf('|'));
  });
});

describe('continueList', () => {
  // The user typed Return where | is, which gives `next`.
  const press = (marked: string, selectionHint = true) => {
    const { text, selection } = parse(marked);
    const next = `${text.slice(0, selection.start)}\n${text.slice(selection.start)}`;
    const result = continueList(text, next, selectionHint ? selection : undefined);
    return result && show(result);
  };

  it.each([
    ['- a|', '- a\n- |'],
    ['* a|', '* a\n* |'],
    ['1. a|', '1. a\n2. |'],
    ['9. a|', '9. a\n10. |'],
    ['7. a|', '7. a\n8. |'],
    ['  - a|', '  - a\n  - |'],
    ['    3. a|', '    3. a\n    4. |'],
    ['> a|', '> a\n> |'],
    ['>a|', '>a\n>|'],
    ['x\n- a|\ny', 'x\n- a\n- |\ny'],
    ['- **a**|', '- **a**\n- |'],
  ])('continues %j', (input, expected) => {
    expect(press(input)).toBe(expected);
  });

  it.each([
    ['- |', '|'],
    ['1. |', '|'],
    ['> |', '|'],
    ['>|', '|'],
    ['  - |', '|'],
    ['a\n- |', 'a\n|'],
    ['- a\n- |', '- a\n|'],
    ['- a\n- |\nb', '- a\n|\nb'],
    ['-   |', '|'],
  ])('ends the list on the empty item %j', (input, expected) => {
    expect(press(input)).toBe(expected);
  });

  it('continues a checklist-looking bullet like any other', () => {
    expect(continueList('- [ ] a', '- [ ] a\n')?.text).toBe('- [ ] a\n- ');
  });

  it.each([
    'plain|',
    '# heading|',
    '-no space|',
    '*italic*|',
    'a 1. b|',
    '|',
    '- a|b',
    '- |a',
    '```\n- a|\n```',
    '```\n- a|',
  ])('leaves %j to the plain newline', (input) => {
    expect(press(input)).toBeNull();
  });

  it('does not continue inside a code fence, but does after one', () => {
    expect(press('```\n- a|\n```')).toBeNull();
    expect(press('```\n1. a|')).toBeNull();
    expect(press('```\nx\n```\n- a|')).toBe('```\nx\n```\n- a\n- |');
  });

  it('ignores changes that are not a single newline', () => {
    expect(continueList('- a', '- ab')).toBeNull();
    expect(continueList('- a', '- a\n\n')).toBeNull();
    expect(continueList('- a', '- a, b')).toBeNull();
    expect(continueList('- a', '-')).toBeNull();
    expect(continueList('- a', '')).toBeNull();
    expect(continueList('- a', '- b\n')).toBeNull();
  });

  it('finds the newline without a selection, or with a stale one', () => {
    expect(continueList('- a', '- a\n')?.text).toBe('- a\n- ');
    expect(continueList('- a', '- a\n', { start: 0, end: 0 })?.text).toBe('- a\n- ');
    expect(continueList('- a', '- a\n', { start: 4, end: 4 })?.text).toBe('- a\n- ');
    expect(continueList('- a', '- a\n', { start: 3, end: 3 })?.text).toBe('- a\n- ');
  });

  it('uses the selection to tell which of several newlines was added', () => {
    // Caret on the blank line after the item: no item there, so nothing to continue.
    expect(continueList('- a\n\nb', '- a\n\n\nb', { start: 4, end: 4 })).toBeNull();
    // Caret at the end of the item: continues.
    expect(continueList('- a\n\nb', '- a\n\n\nb', { start: 3, end: 3 })?.text).toBe('- a\n- \n\nb');
  });
});
