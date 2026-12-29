import { escapeMarkdown, toPlainText } from '..';

it('escapes a name so it shows as typed', () => {
  expect(escapeMarkdown('Boat training')).toBe('Boat training');
  for (const name of ['# 1 pump', 'Order *new* rope', '- dash', 'a\\*b']) {
    expect(toPlainText(escapeMarkdown(name))).toBe(name);
  }
});
