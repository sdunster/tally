import { parseInline } from './inline';

// Plain text as Markdown that shows as typed, for a name put into a text: "*Draft* roster".
export function escapeMarkdown(text: string): string {
  return parseInline(text).every((n) => n.type === 'text') &&
    !/^\s*(#|>|[-*] |\d+\. |```)/.test(text) &&
    !text.includes('\\')
    ? text
    : text.replace(/[*_`~[\]#>\-\\]/g, '\\$&');
}
