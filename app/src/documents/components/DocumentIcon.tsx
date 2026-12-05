import { Ionicons } from '@expo/vector-icons';

import type { Palette } from '@/theme/colors';

import type { DocumentKind } from '../types';

// A PDF's icon, or a note's.
export function DocumentIcon({ kind, size = 22, c }: { kind: DocumentKind; size?: number; c: Palette }) {
  return kind === 'PDF' ? (
    <Ionicons name="document-attach" size={size} color={c.danger} accessibilityLabel="PDF" />
  ) : (
    <Ionicons name="document-text" size={size} color={c.accent} accessibilityLabel="Note" />
  );
}
