// How text is prepared for searching, shared by Contacts and the Search app's index.

export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function digits(s: string): string {
  return s.replace(/\D/g, '');
}

// A name folded and without its punctuation and spaces: "O’Connor" → "oconnor".
export function squash(name: string): string {
  return fold(name).replace(/[^\p{L}\p{N}]/gu, '');
}

// A phone number as bare digits, in both local (04…) and international (614…) form, so
// either prefix matches. Empty if there are no digits in it.
export function phoneForms(number: string): string[] {
  const d = digits(number);
  if (!d) return [];
  if (d.startsWith('61')) return [d, '0' + d.slice(2)];
  if (d.startsWith('0')) return [d, '61' + d.slice(1)];
  return [d];
}
