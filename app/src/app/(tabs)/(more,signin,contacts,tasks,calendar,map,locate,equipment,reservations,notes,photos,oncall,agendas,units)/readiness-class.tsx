import * as Crypto from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';

import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { ChoiceRow } from '@/join/components/ui';
import { useReadinessApi } from '@/readiness/api';
import { FullMessage, SecondaryButton } from '@/readiness/components/ui';
import { pendingReadiness } from '@/readiness/link';
import { readDraft, saveDraft } from '@/readiness/store';
import type { ReadinessClass } from '@/readiness/types';
import { confirm, showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

// One type of equipment: which one it is, and which check to do. Where a vehicle's QR code
// leads, with its call sign (`id`) filled in.
export default function ReadinessClassScreen() {
  const c = usePalette();
  const db = useSQLiteContext();
  const api = useReadinessApi();
  const { classId, id } = useLocalSearchParams<{ classId: string; id?: string }>();
  // Undefined while loading.
  const [found, setFound] = useState<ReadinessClass | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [identifier, setIdentifier] = useState(id ?? '');
  const [missing, setMissing] = useState(false);
  const [starting, setStarting] = useState(false);

  const load = useCallback(
    () =>
      api.readinessClass(classId).then(
        (next) => {
          setFound(next);
          setError(null);
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the checks'),
      ),
    [api, classId],
  );
  useEffect(() => {
    void load();
  }, [load]);

  // Here now, so a link remembered while they signed in and joined a unit has done its job.
  const { units } = useUnits();
  const hasUnit = !!units?.length;
  useEffect(() => {
    if (hasUnit) pendingReadiness.set(null);
  }, [hasUnit]);

  if (!found) {
    const gone = found === null ? 'These checks aren’t available to you, or have been removed.' : null;
    return (
      <FullMessage text={error ?? gone}>
        {error ? <SecondaryButton title="Try again" onPress={() => void load()} /> : null}
      </FullMessage>
    );
  }

  const begin = async (checkId: string) => {
    setStarting(true);
    try {
      const check = await api.check(checkId);
      if (!check) throw new Error('That check has been removed.');
      await saveDraft(db, {
        key: Crypto.randomUUID(),
        instanceId: found.instanceId,
        classId: found.id,
        className: found.name,
        equipmentIdentifier: identifier.trim(),
        check,
        at: 0,
        answers: {},
        problems: {},
        staysOnline: null,
      });
      router.push('/readiness-check');
    } catch (e) {
      showError('Couldn’t start the check', e);
    } finally {
      setStarting(false);
    }
  };
  const start = async (checkId: string) => {
    if (!identifier.trim()) {
      setMissing(true);
      return;
    }
    const draft = await readDraft(db).catch(() => null);
    if (!draft) return begin(checkId);
    confirm(
      'Start a new check?',
      `You haven’t submitted the one for ${draft.equipmentIdentifier}. Starting another discards it.`,
      'Start new check',
      () => void begin(checkId),
      true,
    );
  };

  return (
    <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: found.name }} />
      <Text style={[styles.label, { color: c.text }]}>Which one is it?</Text>
      <TextInput
        value={identifier}
        onChangeText={(text) => {
          setIdentifier(text);
          setMissing(false);
        }}
        placeholder="Call sign, such as SES59S"
        placeholderTextColor={c.textMuted}
        accessibilityLabel="Call sign"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={50}
        style={[
          styles.input,
          { color: c.text, backgroundColor: c.surface, borderColor: missing ? c.danger : c.border },
        ]}
      />
      {missing ? <Text style={{ color: c.danger, fontSize: 15 }}>Enter the call sign first.</Text> : null}
      <Text style={[styles.label, styles.second, { color: c.text }]}>Which check are you doing?</Text>
      {found.checks.length === 0 ? (
        <Text style={{ color: c.textMuted, fontSize: 16 }}>There are no checks for it yet.</Text>
      ) : (
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          {found.checks.map((check, i) => (
            <ChoiceRow
              key={check.id}
              icon="shield-checkmark"
              title={check.name}
              subtitle={check.description || `${check.stepCount} ${check.stepCount === 1 ? 'step' : 'steps'}`}
              onPress={() => {
                if (!starting) void start(check.id);
              }}
              last={i === found.checks.length - 1}
            />
          ))}
        </View>
      )}
      {starting ? <ActivityIndicator color={c.accent} /> : null}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10, paddingBottom: 48 },
  label: { fontSize: 18, fontWeight: '600' },
  second: { marginTop: 16 },
  input: { minHeight: 54, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 20, fontWeight: '600' },
  card: { borderRadius: 12, overflow: 'hidden' },
});
