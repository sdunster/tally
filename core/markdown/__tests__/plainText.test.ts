import { toPlainText } from '../plainText';

describe('toPlainText', () => {
  it.each([
    ['## Radio channels', 'Radio channels'],
    ['# Big\n## Small', 'Big\n\nSmall'],
    ['**bold** *italic* ~~gone~~ `code`', 'bold italic gone code'],
    ['[the site](https://example.com) now', 'the site now'],
    ['see https://example.com', 'see https://example.com'],
    ['- one\n  - two\n1. three\n7. four', 'one\ntwo\nthree\nfour'],
    ['> quoted **text**', 'quoted text'],
    ['> a\n> b', 'a\nb'],
    ['one\ntwo\n\nthree', 'one\ntwo\n\nthree'],
    ['a\\*b\\_c', 'a*b_c'],
    ['snake_case and file_name.pdf', 'snake_case and file_name.pdf'],
    ['unclosed **bold and `code', 'unclosed **bold and `code'],
    ['### three', '### three'],
    ['', ''],
  ])('%j gives %j', (content, expected) => {
    expect(toPlainText(content)).toBe(expected);
  });

  it('skips the fence lines and keeps the code', () => {
    expect(toPlainText('before\n```js\nlet a = **1**;\n```\nafter')).toBe('before\n\nlet a = **1**;\n\nafter');
    expect(toPlainText('```\n```')).toBe('');
  });

  it('keeps an unclosed fence as typed', () => {
    expect(toPlainText('```\ntext')).toBe('```\ntext');
  });

  it('turns an image into its caption or [Photo]', () => {
    expect(toPlainText('![Gate code panel](attachment:abc)')).toBe('Gate code panel');
    expect(toPlainText('![](attachment:abc)')).toBe('[Photo]');
    expect(toPlainText('![Map](https://example.com/map.png)')).toBe('Map');
    expect(toPlainText('![](https://example.com/map.png)')).toBe('[Photo]');
  });

  it('keeps an image with a target we do not open as typed', () => {
    expect(toPlainText('![x](file:///a.png)')).toBe('![x](file:///a.png)');
  });
});
