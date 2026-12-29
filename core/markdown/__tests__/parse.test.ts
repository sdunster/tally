import { classifyImage, parseMarkdown } from '../parse';
import type { Block, InlineNode } from '../types';

const t = (text: string): InlineNode => ({ type: 'text', text });
const types = (content: string) => parseMarkdown(content).map((b) => b.type);

describe('paragraphs', () => {
  it('makes a single newline a line break', () => {
    expect(parseMarkdown('one\ntwo')).toEqual([
      { type: 'paragraph', children: [t('one'), t('\n'), t('two')], raw: 'one\ntwo' },
    ]);
  });

  it('separates paragraphs with blank lines, including whitespace-only ones', () => {
    expect(types('one\n\ntwo\n  \t\nthree')).toEqual(['paragraph', 'paragraph', 'paragraph']);
  });

  it('keeps leading spaces and has no indented code blocks', () => {
    expect(parseMarkdown('    four spaces\n  two')).toEqual([
      { type: 'paragraph', children: [t('    four spaces'), t('\n'), t('  two')], raw: '    four spaces\n  two' },
    ]);
  });

  it('handles Windows and old Mac line endings', () => {
    expect(types('a\r\n\r\nb\rc')).toEqual(['paragraph', 'paragraph']);
    expect(parseMarkdown('a\r\nb')[0].raw).toBe('a\nb');
  });

  it('is empty for empty content', () => {
    expect(parseMarkdown('')).toEqual([]);
    expect(parseMarkdown('\n \n')).toEqual([]);
  });

  it('is interrupted by other blocks', () => {
    expect(types('text\n# head\n- item\n> quote\ntext')).toEqual([
      'paragraph',
      'heading',
      'list',
      'quote',
      'paragraph',
    ]);
  });
});

describe('headings', () => {
  it('has levels 1 and 2', () => {
    expect(parseMarkdown('# One\n## Two **bold**')).toEqual([
      { type: 'heading', level: 1, children: [t('One')], raw: '# One' },
      {
        type: 'heading',
        level: 2,
        children: [t('Two '), { type: 'bold', children: [t('bold')] }],
        raw: '## Two **bold**',
      },
    ]);
  });

  it.each(['### Three', '#### Four', '#NoSpace', '#', '# ', '##  ', ' # indented', '\\# escaped'])(
    'leaves "%s" literal',
    (line) => {
      const [block] = parseMarkdown(line);
      expect(block.type).toBe('paragraph');
      expect(block.raw).toBe(line);
    },
  );

  it('shows an escaped marker without the backslash', () => {
    expect(parseMarkdown('\\# not a heading')).toEqual([
      { type: 'paragraph', children: [t('# not a heading')], raw: '\\# not a heading' },
    ]);
  });
});

describe('lists', () => {
  it('parses bullets with - and *', () => {
    expect(parseMarkdown('- a\n* b')).toEqual([
      {
        type: 'list',
        items: [
          { depth: 0, number: null, children: [t('a')], raw: '- a' },
          { depth: 0, number: null, children: [t('b')], raw: '* b' },
        ],
        raw: '- a\n* b',
      },
    ]);
  });

  it('shows the numbers typed without renumbering', () => {
    const [list] = parseMarkdown('1. a\n1. b\n7. c\n10. d');
    expect(list.type === 'list' && list.items.map((i) => i.number)).toEqual(['1', '1', '7', '10']);
  });

  it('nests one level from two spaces, and anything deeper stays at that level', () => {
    const [list] = parseMarkdown('- a\n - b\n  - c\n    - d\n        1. e\n\t- f');
    expect(list.type === 'list' && list.items.map((i) => i.depth)).toEqual([0, 0, 1, 1, 1, 1]);
  });

  it('mixes bullets and numbers in one list', () => {
    const [list] = parseMarkdown('- a\n  1. b\n- c');
    expect(list.type === 'list' && list.items.map((i) => [i.depth, i.number])).toEqual([
      [0, null],
      [1, '1'],
      [0, null],
    ]);
  });

  it('has no checklists', () => {
    const [list] = parseMarkdown('- [ ] todo\n- [x] done');
    expect(list.type === 'list' && list.items.map((i) => i.children)).toEqual([[t('[ ] todo')], [t('[x] done')]]);
  });

  it('formats item text', () => {
    const [list] = parseMarkdown('- **a** https://x.com');
    expect(list.type === 'list' && list.items[0].children.map((n) => n.type)).toEqual(['bold', 'text', 'link']);
  });

  it.each(['-', '-item', '*item*', '*italic* text', '1.', '1.item', '1) a', 'a. b', '\\- escaped', '1234567890. big'])(
    'does not start a list with "%s"',
    (line) => {
      const [block] = parseMarkdown(line);
      expect(block.type).not.toBe('list');
    },
  );

  it('shows a marker with nothing after it as an empty item', () => {
    const [list] = parseMarkdown('- ');
    expect(list.type === 'list' && list.items).toEqual([{ depth: 0, number: null, children: [], raw: '- ' }]);
  });

  it('ends at a blank line or any other line', () => {
    expect(types('- a\n\n- b')).toEqual(['list', 'list']);
    expect(types('- a\nplain\n- b')).toEqual(['list', 'paragraph', 'list']);
    expect(types('- a\n  continuation text')).toEqual(['list', 'paragraph']);
  });
});

describe('quotes', () => {
  it('groups consecutive lines and strips one > and one optional space', () => {
    expect(parseMarkdown('> a\n>b\n>   c\n>\n> **d**')).toEqual([
      {
        type: 'quote',
        children: [t('a'), t('\n'), t('b'), t('\n'), t('  c'), t('\n'), t('\n'), { type: 'bold', children: [t('d')] }],
        raw: '> a\n>b\n>   c\n>\n> **d**',
      },
    ]);
  });

  it('has no lazy continuation', () => {
    expect(parseMarkdown('> quoted\nnot quoted')).toEqual([
      { type: 'quote', children: [t('quoted')], raw: '> quoted' },
      { type: 'paragraph', children: [t('not quoted')], raw: 'not quoted' },
    ]);
  });

  it('does not nest', () => {
    const [quote] = parseMarkdown('>> deeper');
    expect(quote.type === 'quote' && quote.children).toEqual([t('> deeper')]);
  });

  it('is not a quote when the > is escaped or indented', () => {
    expect(types('\\> a')).toEqual(['paragraph']);
    expect(types(' > a')).toEqual(['paragraph']);
  });
});

describe('code blocks', () => {
  it('keeps what is between the fences literal', () => {
    const content = '```\n**bold** https://x.com\n\n  # not a heading\n- not a list\n```';
    expect(parseMarkdown(content)).toEqual([
      { type: 'code', text: '**bold** https://x.com\n\n  # not a heading\n- not a list', raw: content },
    ]);
  });

  it('ignores anything after the opening backticks', () => {
    expect(parseMarkdown('```js title\nx\n```')).toEqual([{ type: 'code', text: 'x', raw: '```js title\nx\n```' }]);
  });

  it('allows an empty block', () => {
    expect(parseMarkdown('```\n```')).toEqual([{ type: 'code', text: '', raw: '```\n```' }]);
  });

  it('closes at the first closing line, ignoring trailing spaces', () => {
    expect(types('```\na\n``` \nb\n```\nc')).toEqual(['code', 'paragraph']);
  });

  it('is not closed by a line of more backticks or one with text', () => {
    expect(types('```\na\n````\nb\n```x\n```')).toEqual(['code']);
  });

  it('leaves an unclosed fence as literal text and parses what follows normally', () => {
    expect(parseMarkdown('```\n# Heading\n- item')).toEqual([
      { type: 'paragraph', children: [t('```')], raw: '```' },
      { type: 'heading', level: 1, children: [t('Heading')], raw: '# Heading' },
      { type: 'list', items: [{ depth: 0, number: null, children: [t('item')], raw: '- item' }], raw: '- item' },
    ]);
  });

  it('leaves an unclosed fence with a language literal too', () => {
    expect(parseMarkdown('```js\nconst a = **1**')).toEqual([
      {
        type: 'paragraph',
        children: [t('```js'), t('\n'), t('const a = '), { type: 'bold', children: [t('1')] }],
        raw: '```js\nconst a = **1**',
      },
    ]);
  });

  it('only pairs fences that can be closed', () => {
    expect(types('```js\na\n```js\nb')).toEqual(['paragraph']);
    expect(types('```js\na\n```\nb\n```js\nc')).toEqual(['code', 'paragraph']);
  });

  it('does not start with indentation', () => {
    expect(types('  ```\ncode\n```')).toEqual(['paragraph']);
  });

  it('is not an indented code block', () => {
    expect(types('    code')).toEqual(['paragraph']);
  });
});

describe('images', () => {
  it('is a block when the line is exactly an image', () => {
    expect(parseMarkdown('![A caption](attachment:abc123)')).toEqual([
      { type: 'image', alt: 'A caption', target: 'attachment:abc123', raw: '![A caption](attachment:abc123)' },
    ]);
    expect(parseMarkdown('![](https://x.com/a.png)')[0]).toMatchObject({
      type: 'image',
      alt: '',
      target: 'https://x.com/a.png',
    });
  });

  it('interrupts a paragraph', () => {
    expect(types('before\n![](attachment:1)\nafter')).toEqual(['paragraph', 'image', 'paragraph']);
  });

  it.each(['text ![a](attachment:1)', '![a](attachment:1) text', '![a](b c)', '![a]', '![a] (b)', '!\\[a](b)'])(
    'is not a block in "%s"',
    (line) => {
      expect(types(line)).not.toContain('image');
    },
  );

  it('never turns inline images into anything but text and links', () => {
    const [block] = parseMarkdown('look ![a](attachment:1) and ![b](https://x.com/b.png)');
    const json = JSON.stringify(block);
    expect(json).not.toContain('image');
    expect(json).toContain('"url":"https://x.com/b.png"');
  });
});

describe('classifyImage', () => {
  it('finds attachments', () => {
    expect(classifyImage('attachment:abc-123')).toEqual({ kind: 'attachment', id: 'abc-123' });
  });

  it.each(['https://x.com/a.png', 'http://x.com/a.png', 'mailto:a@b.com'])('shows %s as a link', (target) => {
    expect(classifyImage(target)).toEqual({ kind: 'link', url: target });
  });

  it.each([
    'attachment:',
    'attachments:1',
    'file:///a.png',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    'a.png',
    '',
  ])('leaves "%s" as text', (target) => {
    expect(classifyImage(target)).toEqual({ kind: 'text' });
  });
});

describe('raw', () => {
  it('is kept on every block', () => {
    const content = '# H\npara\n\n- a\n  - b\n\n> q\n\n```\ncode\n```\n![x](attachment:1)';
    const blocks: Block[] = parseMarkdown(content);
    expect(blocks.map((b) => b.raw)).toEqual([
      '# H',
      'para',
      '- a\n  - b',
      '> q',
      '```\ncode\n```',
      '![x](attachment:1)',
    ]);
  });
});

describe('never drops text', () => {
  it.each(['###', '```', '- ', '> ', '**', '[', '![', '![]()', '\\', '1.', '* ', '- [ ]', '`', '~~'])(
    'keeps something for "%s"',
    (content) => {
      expect(parseMarkdown(content).length).toBe(1);
    },
  );

  it('parses 20,000 characters of lines quickly', () => {
    expect(parseMarkdown('```js\n'.repeat(3300)).length).toBeGreaterThan(0);
    expect(parseMarkdown('- a\n'.repeat(5000)).length).toBe(1);
    expect(parseMarkdown('> a\nb\n'.repeat(3000)).length).toBe(6000);
    expect(parseMarkdown('x\n\n'.repeat(6000)).length).toBe(6000);
  });
});
