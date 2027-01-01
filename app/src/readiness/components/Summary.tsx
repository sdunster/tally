import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePalette } from '@/theme/useTheme';

import { answerText, problemsOf } from '../draft';
import type { Draft } from '../types';
import { Choices } from './ui';

// The end of a check: what was found, to look over before sending it.
export function Summary({
  draft,
  onOpen,
  onStaysOnline,
}: {
  draft: Draft;
  onOpen: (at: number) => void;
  onStaysOnline: (staysOnline: boolean) => void;
}) {
  const c = usePalette();
  const problems = problemsOf(draft);
  const answers = draft.check.steps.flatMap((step, at) => {
    const text = answerText(step, draft.answers[step.id]);
    return text ? [{ step, at, text }] : [];
  });
  const row = (key: string, at: number, title: string, text: string, extra?: string) => (
    <Pressable
      key={key}
      onPress={() => onOpen(at)}
      accessibilityRole="button"
      accessibilityHint="Opens this step to change it"
      style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color: c.textMuted }]}>{title}</Text>
        <Text style={[styles.rowText, { color: c.text }]}>{text}</Text>
        {extra ? <Text style={[styles.rowTitle, { color: c.textMuted }]}>{extra}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );

  return (
    <>
      <View style={styles.head}>
        <Ionicons
          name={problems.length > 0 ? 'alert-circle' : 'checkmark-circle'}
          size={36}
          color={problems.length > 0 ? c.danger : c.success}
        />
        <Text style={[styles.title, { color: c.text }]} accessibilityRole="header">
          {problems.length === 0
            ? 'No problems found'
            : problems.length === 1
              ? '1 problem found'
              : `${problems.length} problems found`}
        </Text>
      </View>
      {problems.map(({ step, at, problem }) =>
        row(
          step.id,
          at,
          step.title,
          problem.description,
          problem.media.length === 0
            ? undefined
            : problem.media.length === 1
              ? '1 photo or video'
              : `${problem.media.length} photos and videos`,
        ),
      )}
      {problems.length > 0 ? (
        <View style={styles.ask}>
          <Text style={[styles.question, { color: c.text }]}>Can {draft.equipmentIdentifier || 'it'} stay online?</Text>
          <Choices
            options={[
              { value: true, label: 'Yes' },
              { value: false, label: 'No' },
            ]}
            value={draft.staysOnline}
            onChange={onStaysOnline}
          />
        </View>
      ) : null}
      {answers.length > 0 ? <Text style={[styles.section, { color: c.textMuted }]}>YOUR ANSWERS</Text> : null}
      {answers.map(({ step, at, text }) => row(step.id, at, step.question?.prompt ?? step.title, text))}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 26, fontWeight: '800', flex: 1 },
  ask: { gap: 12, marginVertical: 8 },
  question: { fontSize: 18, fontWeight: '600' },
  section: { fontSize: 13, fontWeight: '500', marginLeft: 12, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, padding: 14 },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14 },
  rowText: { fontSize: 17 },
});
