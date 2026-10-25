import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { GraphQLRequestError } from '@/api/graphql';
import { categoryLabel } from '@/signin/categories';
import { CategoryIcon } from '@/signin/components/CategoryIcon';
import { DateTimeField } from '@/signin/components/DateTimeField';
import { useSignInContext } from '@/signin/SignInContext';
import {
  dateToSeconds,
  formatDuration,
  isOverTwelveHours,
  nowSeconds,
  secondsToDate,
  timeProblem,
  timeProblemText,
} from '@/signin/time';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function Row({ label, children, c, last }: { label: string; children: React.ReactNode; c: Palette; last?: boolean }) {
  return (
    <View style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}>
      <Text style={[styles.rowLabel, { color: c.text }]}>{label}</Text>
      {children}
    </View>
  );
}

// Step 2 of signing out: check the times and the category, then confirm.
export default function SignOutConfirm() {
  const c = usePalette();
  const { api, draft, setDraft, setOpenPeriod, refresh } = useSignInContext();
  const [saving, setSaving] = useState(false);

  if (!draft?.category) return null;
  const { period, startTime, endTime, category } = draft;

  const problem = timeProblem(startTime, endTime);

  const submit = async () => {
    setSaving(true);
    try {
      await api.signOut({
        id: period.id,
        expectedVersion: period.version,
        startTime,
        endTime,
        categoryId: category.id,
      });
      setOpenPeriod(null);
      setDraft(null);
      router.dismissAll();
    } catch (e) {
      showError('Couldn’t sign out', e);
      setSaving(false);
      if (e instanceof GraphQLRequestError && e.code === 'CONFLICT') {
        // Changed elsewhere, so what's on screen is out of date.
        setDraft(null);
        router.dismissAll();
        refresh();
      }
    }
  };

  const confirmPressed = () => {
    // Checked again here, since time has passed since the screen was drawn.
    if (saving || timeProblem(startTime, endTime, nowSeconds())) return;
    if (isOverTwelveHours(startTime, endTime)) {
      confirm('This entry is over 12 hours — is that right?', undefined, 'Yes, it’s right', submit);
    } else {
      submit();
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen options={{ title: 'Confirm' }} />
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <Row label="Start" c={c}>
          <DateTimeField
            label="Start"
            value={secondsToDate(startTime)}
            onChange={(d) => setDraft({ ...draft, startTime: dateToSeconds(d) })}
          />
        </Row>
        <Row label="End" c={c}>
          <DateTimeField
            label="End"
            value={secondsToDate(endTime)}
            onChange={(d) => setDraft({ ...draft, endTime: dateToSeconds(d) })}
          />
        </Row>
        <Row label="Duration" c={c} last>
          <Text style={{ color: problem ? c.danger : c.text, fontSize: 16, fontWeight: '500' }}>
            {problem === 'order' ? '—' : formatDuration(endTime - startTime)}
          </Text>
        </Row>
      </View>
      {problem ? (
        <Text style={[styles.error, { color: c.danger }]} accessibilityLiveRegion="polite">
          {timeProblemText[problem]}
        </Text>
      ) : null}

      <Pressable
        onPress={() => router.push({ pathname: '/signout-category', params: { change: '1' } })}
        accessibilityRole="button"
        accessibilityLabel={`Category: ${categoryLabel(category)}. Change`}
        style={({ pressed }) => [
          styles.card,
          styles.category,
          { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <CategoryIcon name={category.icon} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.categoryName, { color: c.text }]}>{categoryLabel(category)}</Text>
          {category.groupName ? <Text style={{ color: c.textMuted, fontSize: 13 }}>{category.groupName}</Text> : null}
        </View>
        <Text style={{ color: c.accent, fontSize: 16 }}>Change</Text>
      </Pressable>

      <Pressable
        onPress={confirmPressed}
        disabled={saving || !!problem}
        accessibilityRole="button"
        accessibilityLabel="Confirm"
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: problem ? c.surfaceAlt : c.accent, opacity: pressed || saving ? 0.7 : 1 },
        ]}
      >
        {saving ? (
          <ActivityIndicator color={c.accentText} />
        ) : (
          <Text style={[styles.buttonText, { color: problem ? c.textMuted : c.accentText }]}>Confirm</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48 },
  card: { borderRadius: 12, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 52,
  },
  rowLabel: { fontSize: 16 },
  error: { fontSize: 14, marginHorizontal: 12, marginTop: -8 },
  category: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  categoryName: { fontSize: 17, fontWeight: '600' },
  button: { alignItems: 'center', justifyContent: 'center', minHeight: 60, borderRadius: 16, marginTop: 8 },
  buttonText: { fontSize: 20, fontWeight: '700' },
});
