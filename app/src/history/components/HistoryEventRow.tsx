import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/theme/colors';

import {
  actorLabel,
  capitalise,
  fieldLabel,
  formatDateTime,
  formatTime,
  isLongText,
  namesOf,
  recordPhrase,
  shownChanges,
  shownValue,
  viaPhrase,
} from '../format';
import type { ChangeEvent } from '../types';

// One change to the record: who did what and when, why if they said, and each field's
// before and after. What a record was created with is folded away until asked for.
export function HistoryEventRow({ event, last, c }: { event: ChangeEvent; last: boolean; c: Palette }) {
  const creation = event.action === 'created';
  const [open, setOpen] = useState(!creation);
  const names = namesOf(event);
  const changes = shownChanges(event.changes);
  const via = viaPhrase(event.via);

  return (
    <View style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}>
      <Text style={[styles.summary, { color: c.text }]}>
        <Text style={styles.actor}>{actorLabel(event)}</Text> {recordPhrase(event)}
      </Text>
      <Text style={[styles.meta, { color: c.textMuted }]} accessibilityLabel={formatDateTime(event.at)}>
        {[formatTime(event.at), via].filter(Boolean).join('  ·  ')}
      </Text>
      {event.comment ? (
        <Text style={[styles.comment, { color: c.text, borderColor: c.accent }]}>{event.comment}</Text>
      ) : null}

      {changes.length > 0 && creation ? (
        <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" hitSlop={8}>
          <Text style={[styles.toggle, { color: c.accent }]}>{open ? 'Hide details' : 'Show details'}</Text>
        </Pressable>
      ) : null}

      {open && changes.length > 0 ? (
        <View style={styles.changes}>
          {changes.map((change) => {
            const before = creation ? null : shownValue(change, 'before', event.changes, names);
            const after = shownValue(change, 'after', event.changes, names);
            const long = isLongText(change.before) || isLongText(change.after);
            return (
              <View key={change.field} style={styles.change}>
                <Text style={[styles.field, { color: c.textMuted }]}>{capitalise(fieldLabel(change.field))}</Text>
                {long ? (
                  <>
                    {before !== null ? (
                      <Text style={[styles.block, { color: c.textMuted, backgroundColor: c.surfaceAlt }]}>
                        {before}
                      </Text>
                    ) : null}
                    <Text style={[styles.block, { color: c.text, backgroundColor: c.surfaceAlt }]}>{after}</Text>
                  </>
                ) : before !== null ? (
                  <Text style={[styles.value, { color: c.text }]}>
                    <Text style={[styles.old, { color: c.textMuted }]}>{before}</Text>
                    {'  →  '}
                    {after}
                  </Text>
                ) : (
                  <Text style={[styles.value, { color: c.text }]}>{after}</Text>
                )}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 14, paddingVertical: 12, gap: 4 },
  summary: { fontSize: 15, lineHeight: 20 },
  actor: { fontWeight: '600' },
  meta: { fontSize: 12 },
  comment: { fontSize: 15, lineHeight: 20, fontStyle: 'italic', borderLeftWidth: 2, paddingLeft: 10, marginTop: 4 },
  toggle: { fontSize: 14, fontWeight: '500', marginTop: 4 },
  changes: { gap: 8, marginTop: 6 },
  change: { gap: 2 },
  field: { fontSize: 12, fontWeight: '500' },
  value: { fontSize: 14, lineHeight: 19 },
  old: { textDecorationLine: 'line-through' },
  block: { fontSize: 14, lineHeight: 19, padding: 8, borderRadius: 8, overflow: 'hidden', marginTop: 2 },
});
