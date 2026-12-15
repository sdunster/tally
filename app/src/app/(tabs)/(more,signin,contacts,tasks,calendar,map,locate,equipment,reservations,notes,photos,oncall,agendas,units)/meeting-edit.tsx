import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAgendas } from '@/agendas/AgendasContext';
import { corrected, defaultStart, MAX_DESCRIPTION, MAX_TITLE, meetingProblem, timesProblem } from '@/agendas/logic';
import type { Meeting, MeetingInput } from '@/agendas/types';
import { GraphQLRequestError } from '@/api/graphql';
import { toSeconds } from '@/calendar/time';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { DateTimeField } from '@/signin/components/DateTimeField';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function Section({ title, children, c }: { title?: string; children: React.ReactNode; c: Palette }) {
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{title}</Text> : null}
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

// Plan a meeting, or change or delete one.
export default function MeetingEdit() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { api, location, changed } = useAgendas();
  const [existing, setExisting] = useState<Meeting | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startsAt, setStartsAt] = useState(() => defaultStart());
  // When it really started and finished, if picked again here.
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [finishedAt, setFinishedAt] = useState<number | null>(null);

  const load = useCallback(
    () =>
      api
        .get(id!)
        .then((found) => {
          if (!found) throw new Error('This meeting has been deleted.');
          setExisting(found);
          setTitle(found.title);
          setDescription(found.description);
          setStartsAt(found.startsAt);
        })
        .catch((e) => {
          showError('Couldn’t open the meeting', e);
          router.back();
        })
        .finally(() => setLoading(false)),
    [api, id],
  );

  useEffect(() => {
    if (id) load();
  }, [id, load]);

  const locationId = existing?.locationId ?? (id ? null : location?.id) ?? null;
  const input: MeetingInput = {
    title: title.trim(),
    description: description.trim(),
    startsAt,
    startedAt: corrected(existing?.startedAt ?? null, startedAt),
    finishedAt: corrected(existing?.finishedAt ?? null, finishedAt),
  };
  const problem = meetingProblem(input) ?? (existing ? timesProblem(existing, input) : null);
  const times = [
    { label: existing?.startedAt ? 'Planned start' : 'Starts', value: startsAt, onChange: setStartsAt },
    { label: 'Started', value: existing?.startedAt && (startedAt ?? existing.startedAt), onChange: setStartedAt },
    { label: 'Finished', value: existing?.finishedAt && (finishedAt ?? existing.finishedAt), onChange: setFinishedAt },
  ];
  const canSave = !problem && !saving && !loading && !!locationId;

  const save = async () => {
    if (!canSave || !locationId) return;
    setSaving(true);
    try {
      if (existing) await api.update(existing.id, existing.version, input);
      else await api.create(locationId, input);
      changed();
      router.back();
    } catch (e) {
      if (existing && e instanceof GraphQLRequestError && e.code === 'CONFLICT') {
        // Someone else saved first. Keep what was typed, and take their version's number so
        // saving again goes through (and replaces their change).
        const latest = await api.get(existing.id).catch(() => null);
        if (latest) {
          setExisting(latest);
          showError(
            'The meeting was changed',
            new Error(
              'Someone else changed this meeting first. Your changes are still here; save again to replace theirs.',
            ),
          );
        } else {
          showError('The meeting was changed', new Error('Someone else changed or deleted this meeting first.'));
        }
        changed();
      } else {
        showError('Couldn’t save the meeting', e);
      }
      setSaving(false);
    }
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      `Delete “${existing.title}”?`,
      'The meeting and its agenda will be removed for everyone at the unit.',
      'Delete',
      async () => {
        try {
          await api.remove(existing.id);
          changed();
          // Past the meeting's own screen too, which has nothing left to show.
          router.dismissTo('/agendas');
        } catch (e) {
          showError('Couldn’t delete the meeting', e);
        }
      },
      true,
    );
  };

  const screen = (
    <Stack.Screen
      options={{
        title: id ? 'Meeting' : 'New meeting',
        headerLeft: () => (
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17 }}>Cancel</Text>
          </Pressable>
        ),
        headerRight: () => (
          <Pressable onPress={save} disabled={!canSave} accessibilityRole="button" hitSlop={8}>
            {saving ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <Text style={{ color: canSave ? c.accent : c.textMuted, fontSize: 17, fontWeight: '600' }}>Save</Text>
            )}
          </Pressable>
        ),
      }}
    />
  );

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {screen}
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }

  return (
    <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.container}>
      {screen}

      <Section c={c}>
        <TextInput
          value={title}
          onChangeText={(t) => setTitle(t.replace(/[\r\n]+/g, ' '))}
          placeholder="Title"
          placeholderTextColor={c.textMuted}
          maxLength={MAX_TITLE}
          autoFocus={!existing}
          accessibilityLabel="Title"
          style={[styles.titleInput, { color: c.text }]}
        />
      </Section>

      <Section title="WHEN" c={c}>
        {times.map(({ label, value, onChange }) =>
          value ? (
            <View key={label} style={styles.field}>
              <Text style={[styles.fieldLabel, { color: c.text }]}>{label}</Text>
              <DateTimeField value={new Date(value * 1000)} onChange={(d) => onChange(toSeconds(d))} label={label} />
            </View>
          ) : null,
        )}
      </Section>

      <Section title="DESCRIPTION (OPTIONAL)" c={c}>
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Where, and what it’s for…"
          placeholderTextColor={c.textMuted}
          multiline
          maxLength={MAX_DESCRIPTION}
          accessibilityLabel="Description"
          style={[styles.descriptionInput, { color: c.text }]}
        />
      </Section>

      {problem && title.trim() ? <Text style={[styles.problem, { color: c.danger }]}>{problem}</Text> : null}

      {existing ? (
        <>
          <Text style={[styles.footnote, { color: c.textMuted }]}>
            {[
              existing.createdBy ? `Planned by ${existing.createdBy}` : null,
              existing.updatedBy ? `last changed by ${existing.updatedBy}` : null,
            ]
              .filter(Boolean)
              .join(', ')}
          </Text>
          <Pressable
            onPress={remove}
            accessibilityRole="button"
            style={({ pressed }) => [styles.delete, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Delete meeting</Text>
          </Pressable>
        </>
      ) : null}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  problem: { fontSize: 14, marginHorizontal: 12, marginTop: -8 },
  titleInput: { fontSize: 17, paddingHorizontal: 14, paddingVertical: 14 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 52,
  },
  fieldLabel: { fontSize: 16 },
  descriptionInput: {
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 120,
    textAlignVertical: 'top',
  },
  footnote: { fontSize: 13, textAlign: 'center' },
  delete: { alignItems: 'center', padding: 14, borderRadius: 12 },
});
