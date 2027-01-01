import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ChoiceRow } from '@/join/components/ui';
import { useReadinessApi } from '@/readiness/api';
import { FullMessage, SecondaryButton } from '@/readiness/components/ui';
import { readDraft, saveDraft } from '@/readiness/store';
import type { Draft, ReadinessClassSummary } from '@/readiness/types';
import { confirm } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';

// The types of equipment there are checks for, and the check in progress if there is one.
// Scanning the code on a vehicle skips this.
export default function Readiness() {
  const c = usePalette();
  const db = useSQLiteContext();
  const api = useReadinessApi();
  const [classes, setClasses] = useState<ReadinessClassSummary[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      api.classes().then(
        (found) => {
          setClasses(found);
          setError(null);
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the checks'),
      ),
    [api],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
      readDraft(db).then(setDraft, () => {});
    }, [db, load]),
  );

  const discard = () =>
    confirm(
      'Discard this check?',
      'What you’ve entered will be lost.',
      'Discard',
      () => {
        setDraft(null);
        saveDraft(db, null).catch(() => {});
      },
      true,
    );

  if (!classes && !draft) {
    return (
      <FullMessage text={error}>
        {error ? <SecondaryButton title="Try again" onPress={() => void load()} /> : null}
      </FullMessage>
    );
  }
  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      {draft ? (
        <>
          <Text style={[styles.section, { color: c.textMuted }]}>NOT SUBMITTED YET</Text>
          <View style={[styles.card, { backgroundColor: c.surface }]}>
            <ChoiceRow
              icon="play-circle"
              title={`Continue ${draft.equipmentIdentifier}`}
              subtitle={`${draft.className}, ${draft.check.name}`}
              onPress={() => router.push('/readiness-check')}
              last
            />
          </View>
          <SecondaryButton title="Discard it" color={c.danger} onPress={discard} />
        </>
      ) : null}
      {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}
      <Text style={[styles.section, { color: c.textMuted }]}>WHAT ARE YOU CHECKING?</Text>
      {classes && classes.length > 0 ? (
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          {classes.map((item, i) => (
            <ChoiceRow
              key={item.id}
              icon="car"
              title={item.name}
              subtitle={item.description}
              onPress={() => router.push({ pathname: '/readiness-class', params: { classId: item.id } })}
              last={i === classes.length - 1}
            />
          ))}
        </View>
      ) : classes ? (
        <Text style={[styles.hint, { color: c.textMuted }]}>There are no checks yet.</Text>
      ) : null}
      <Text style={[styles.hint, { color: c.textMuted }]}>
        If there’s a readiness QR code on it, scan that with your phone’s camera instead.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  section: { fontSize: 13, fontWeight: '500', marginLeft: 12, marginTop: 4 },
  card: { borderRadius: 12, overflow: 'hidden' },
  hint: { fontSize: 15, marginHorizontal: 12 },
});
