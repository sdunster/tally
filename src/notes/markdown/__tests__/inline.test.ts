import { parseInline } from '../inline';
import type { InlineNode } from '../types';

const t = (text: string): InlineNode => ({ type: 'text', text });
const bold = (...children: InlineNode[]): InlineNode => ({ type: 'bold', children });
const italic = (...children: InlineNode[]): InlineNode => ({ type: 'italic', children });
const strike = (...children: InlineNode[]): InlineNode => ({ type: 'strike', children });
const code = (text: string): InlineNode => ({ type: 'code', text });
const link = (url: string, ...children: InlineNode[]): InlineNode => ({ type: 'link', url, children });

describe('emphasis', () => {
  it.each<[string, InlineNode[]]>([
    ['**bold**', [bold(t('bold'))]],
    ['*italic*', [italic(t('italic'))]],
    ['~~gone~~', [strike(t('gone'))]],
    ['a **b** c', [t('a '), bold(t('b')), t(' c')]],
    ['**bold** and *italic*', [bold(t('bold')), t(' and '), italic(t('italic'))]],
    ['***both***', [bold(italic(t('both')))]],
    ['**bold *and italic* bold**', [bold(t('bold '), italic(t('and italic')), t(' bold'))]],
    ['*italic **and bold** italic*', [italic(t('italic '), bold(t('and bold')), t(' italic'))]],
    ['~~**x**~~', [strike(bold(t('x')))]],
    ['**a**b', [bold(t('a')), t('b')]],
  ])('%s', (input, expected) => {
    expect(parseInline(input)).toEqual(expected);
  });

  it.each([
    '**unclosed',
    'unclosed**',
    '*unclosed',
    '~~unclosed',
    '~single~',
    '** spaced **',
    '* spaced *',
    '2 * 3 * 4',
    '****',
    '**',
    '~~~~',
    'a * b',
  ])('leaves "%s" as typed', (input) => {
    expect(parseInline(input)).toEqual([t(input)]);
  });

  it('keeps an unmatched opener next to a real span', () => {
    expect(parseInline('**a*')).toEqual([t('*'), italic(t('a'))]);
  });

  it('never treats underscores as emphasis', () => {
    expect(parseInline('snake_case_name and _x_ and __y__')).toEqual([t('snake_case_name and _x_ and __y__')]);
    expect(parseInline('report_final_v2.pdf')).toEqual([t('report_final_v2.pdf')]);
  });

  it('does not span lines', () => {
    expect(parseInline('a **b')).toEqual([t('a **b')]);
  });
});

describe('inline code', () => {
  it('parses nothing inside backticks', () => {
    expect(parseInline('`**not bold** https://x.com a@b.com \\*`')).toEqual([
      code('**not bold** https://x.com a@b.com \\*'),
    ]);
  });

  it('wins over emphasis that starts outside it', () => {
    expect(parseInline('*a `*` b*')).toEqual([italic(t('a '), code('*'), t(' b'))]);
  });

  it('matches runs of the same length', () => {
    expect(parseInline('``a ` b``')).toEqual([code('a ` b')]);
  });

  it('is literal when unmatched', () => {
    expect(parseInline('`open')).toEqual([t('`open')]);
    expect(parseInline('``a`')).toEqual([t('``a`')]);
    expect(parseInline('``')).toEqual([t('``')]);
  });
});

describe('escapes', () => {
  it.each(['*', '_', '`', '~', '[', ']', '#', '>', '-', '\\'])('\\%s gives %s', (ch) => {
    expect(parseInline(`a\\${ch}b`)).toEqual([t(`a${ch}b`)]);
  });

  it('stops delimiters working', () => {
    expect(parseInline('\\*not italic\\*')).toEqual([t('*not italic*')]);
    expect(parseInline('\\**bold**')).toEqual([t('*'), italic(t('bold')), t('*')]);
    expect(parseInline('\\[a](https://x.com)')).toEqual([t('[a]('), link('https://x.com', t('https://x.com')), t(')')]);
  });

  it('leaves a backslash before anything else alone', () => {
    expect(parseInline('a\\b \\( \\')).toEqual([t('a\\b \\( \\')]);
  });

  it('does not unescape inside code', () => {
    expect(parseInline('`\\*`')).toEqual([code('\\*')]);
  });
});

describe('links', () => {
  it.each(['https://example.com/a?b=1', 'http://example.com', 'mailto:a@b.com', 'tel:0412345678'])(
    'opens %s',
    (url) => {
      expect(parseInline(`[text](${url})`)).toEqual([link(url, t('text'))]);
    },
  );

  it('allows formatting in the link text but no autolinks', () => {
    expect(parseInline('[**bold** https://a.com](https://b.com)')).toEqual([
      link('https://b.com', bold(t('bold')), t(' https://a.com')),
    ]);
  });

  it('allows balanced parentheses in the url', () => {
    expect(parseInline('[w](https://en.wikipedia.org/wiki/A_(b)) c')).toEqual([
      link('https://en.wikipedia.org/wiki/A_(b)', t('w')),
      t(' c'),
    ]);
  });

  it.each([
    '[x](javascript:alert(1))',
    '[x](ftp://example.com)',
    '[x](file:///etc/passwd)',
    '[x](www.example.com)',
    '[x](/relative)',
    '[x](sms:0412345678)',
    '[x](https://)',
    '[x]()',
    '[](https://example.com)',
    '[x] (https://example.com)',
    '[x](https://example.com "title")',
    '[x](https://example.com',
    '[x',
    '[ ](https://example.com)',
  ])('does not link "%s"', (input) => {
    const nodes = parseInline(input);
    expect(nodes).not.toContainEqual(expect.objectContaining({ type: 'link', children: [t('x')] }));
    expect(JSON.stringify(nodes)).toContain('[');
  });

  it('shows a rejected link in full', () => {
    expect(parseInline('[x](javascript:alert(1))')).toEqual([t('[x](javascript:alert(1))')]);
    expect(parseInline('[x](ftp://example.com)')).toEqual([t('[x](ftp://example.com)')]);
  });

  it('still formats inside a rejected link', () => {
    expect(parseInline('[**x**](ftp://a.b)')).toEqual([t('['), bold(t('x')), t('](ftp://a.b)')]);
  });
});

describe('autolinks', () => {
  it('links bare URLs', () => {
    expect(parseInline('see https://example.com/a_b?c=1#d now')).toEqual([
      t('see '),
      link('https://example.com/a_b?c=1#d', t('https://example.com/a_b?c=1#d')),
      t(' now'),
    ]);
  });

  it.each([
    ['go to https://example.com.', 'https://example.com'],
    ['(https://example.com)', 'https://example.com'],
    ['https://example.com, and', 'https://example.com'],
    ['"https://example.com"', 'https://example.com'],
    ['**https://example.com**', 'https://example.com'],
  ])('trims the end of %s', (input, url) => {
    const found = JSON.stringify(parseInline(input));
    expect(found).toContain(`"url":"${url}"`);
  });

  it('keeps balanced parentheses in a URL', () => {
    expect(parseInline('https://en.wikipedia.org/wiki/A_(b)')).toEqual([
      link('https://en.wikipedia.org/wiki/A_(b)', t('https://en.wikipedia.org/wiki/A_(b)')),
    ]);
  });

  it.each(['xhttps://example.com', 'ftp://example.com', 'www.example.com', 'https://', 'http:// x', 'example.com'])(
    'does not link %s',
    (input) => {
      expect(JSON.stringify(parseInline(input))).not.toContain('"link"');
    },
  );

  it('links emails', () => {
    expect(parseInline('mail first.last+tag@sub.example.com.au.')).toEqual([
      t('mail '),
      link('mailto:first.last+tag@sub.example.com.au', t('first.last+tag@sub.example.com.au')),
      t('.'),
    ]);
    expect(parseInline('snake_case@example.com')).toEqual([
      link('mailto:snake_case@example.com', t('snake_case@example.com')),
    ]);
  });

  it.each(['@mention', 'a@b', 'a@b.c', 'a @ b.com', 'a@.com', '.a@b.com', 'a@b.com1', 'a..b@c.com'])(
    'does not link "%s"',
    (input) => {
      expect(JSON.stringify(parseInline(input))).not.toContain('"link"');
    },
  );

  const tel = (typed: string, href: string): InlineNode[] => [t('call '), link(`tel:${href}`, t(typed)), t(' now')];

  it.each([
    ['0412 345 678', '0412345678'],
    ['0412345678', '0412345678'],
    ['0412 345678', '0412345678'],
    ['(02) 4232 1234', '0242321234'],
    ['(02)42321234', '0242321234'],
    ['02 4232 1234', '0242321234'],
    ['0242321234', '0242321234'],
    ['08 9123 4567', '0891234567'],
    ['13 11 14', '131114'],
    ['1300 123 456', '1300123456'],
    ['1800123456', '1800123456'],
    ['1800 123 456', '1800123456'],
    ['+61 412 345 678', '+61412345678'],
    ['+61412345678', '+61412345678'],
    ['+61 2 4232 1234', '+61242321234'],
  ])('links the phone number %s', (typed, href) => {
    expect(parseInline(`call ${typed} now`)).toEqual(tel(typed, href));
  });

  it.each([
    '0412 345 67',
    '0412 345 6789',
    '0412 345 678 9',
    '04123456789',
    '0512 345 678',
    '01 4232 1234',
    '02) 4232 1234',
    '02 4232 12345',
    '13 11',
    '13 11 14 15',
    '131114',
    '13 11 144',
    '1300 123 45',
    '1900 123 456',
    '+61 112 345 678',
    '+61 412 345 67',
    'x0412 345 678',
    '10412 345 678',
    '+10412 345 678',
    '0412 345 678x',
    '1.0412 345 678',
    '2024-0412-345-678',
    '123456789012',
    '0412.345.678',
  ])('does not link the near miss "%s"', (input) => {
    expect(JSON.stringify(parseInline(`call ${input} now`))).not.toContain('"link"');
  });

  it('keeps the phone number out of other autolinks', () => {
    expect(parseInline('0412345678@example.com')).toEqual([
      link('mailto:0412345678@example.com', t('0412345678@example.com')),
    ]);
    expect(JSON.stringify(parseInline('https://example.com/0412345678'))).not.toContain('tel:');
  });

  it('does not format inside a bare URL', () => {
    const nodes = parseInline('*https://example.com/*x* ok*');
    expect(JSON.stringify(nodes)).toContain('"url":"https://example.com/*x"');
  });

  it('links a number in parentheses', () => {
    expect(parseInline('(02 4232 1234)')).toEqual([t('('), link('tel:0242321234', t('02 4232 1234')), t(')')]);
  });

  it('links inside emphasis', () => {
    expect(parseInline('**0412 345 678**')).toEqual([bold(link('tel:0412345678', t('0412 345 678')))]);
  });
});

describe('robustness', () => {
  it.each([
    ['unmatched stars', '*a '.repeat(6000)],
    ['unmatched doubles', '**a '.repeat(5000)],
    ['brackets', '['.repeat(20000)],
    ['backticks', '`a'.repeat(10000)],
    ['mixed', '*~[`**a'.repeat(2800)],
    ['one long word', 'a'.repeat(20000)],
    ['at signs', 'a@'.repeat(10000)],
    ['digits', '0412 '.repeat(4000)],
  ])('handles 20,000 characters of %s', (_name, input) => {
    const nodes = parseInline(input);
    const flat = (ns: InlineNode[]): string =>
      ns.map((n) => (n.type === 'text' || n.type === 'code' ? n.text : flat(n.children))).join('');
    expect(flat(nodes).length).toBeGreaterThan(0);
  });
});
