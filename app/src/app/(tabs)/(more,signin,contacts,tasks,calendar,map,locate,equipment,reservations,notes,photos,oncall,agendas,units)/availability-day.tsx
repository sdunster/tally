import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAvailability } from '@/availability/AvailabilityContext';
import { STATUS_STYLES, StatusPicker } from '@/availability/components/StatusPicker';
import {
  formatFullDay,
  groupPart,
  MAX_NOTE,
  myAnswer,
  PART_LABELS,
  STATUS_LABELS,
  STATUSES,
  type PartRow,
} from '@/availability/logic';
import type { Part } from '@/availability/types';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { showError } from '@/tasks/confirm';
import { Segmented } from '@/tasks/components/Segmented';
import { formatDay } from '@/tasks/dates';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

const PARTS: Part[] = ['day', 'night'];

// Alert.alert shows nothing on web, so the web preview uses the browser's own dialog.
function tell(title: string, message: string) {
  if (Platform.OS === 'web') globalThis.alert?.(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

function People({ title, rows, color, c }: { title: string; rows: PartRow[]; color: string; c: Palette }) {
  if (rows.length === 0) return null;
  return (
    <View style={styles.section}>
      <View style={styles.groupTitle}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>
          {title} · {rows.length}
        </Text>
      </View>
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        {rows.map((row, i) => (
          <View
            key={row.personId}
            style={[
              styles.person,
              i < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
            ]}
          >
            <Text style={[styles.personName, { color: c.text }]}>
              {row.name || 'Someone'}
              {row.isMine ? <Text style={{ color: c.textMuted }}> (you)</Text> : null}
            </Text>
            {row.note ? <Text style={[styles.personNote, { color: c.textMuted }]}>{row.note}</Text> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

// One day at the selected unit: your answer and note, and who has said what. `locationId`
// switches to that unit first, for a notification about another one.
export default function AvailabilityDay() {
  const c = usePalette();
  const { date, locationId } = useLocalSearchParams<{ date: string; locationId?: string }>();
  const { api, location, locations, days, data, error, select, setMine } = useAvailability();
  const [part, setPart] = useState<Part>('day');
  const [asking, setAsking] = useState(false);

  // The unit a notification is about, until it has been switched to.
  const wanted = useRef(locationId);
  useEffect(() => {
    if (!wanted.current || !locations) return;
    if (locations.some((l) => l.id === wanted.current)) select(wanted.current);
    wanted.current = undefined;
  }, [locations, select]);

  const mine = data ? myAnswer(data.entries, date) : null;
  const savedNote = mine?.note ?? '';
  const [note, setNote] = useState(savedNote);
  // Follow the saved note when it changes underneath, such as once it has loaded.
  const [seenNote, setSeenNote] = useState(savedNote);
  if (savedNote !== seenNote) {
    setSeenNote(savedNote);
    setNote(savedNote);
  }

  const today = days[0];
  const title = formatDay(date, today);
  const full = formatFullDay(date, today);
  const save = (change: Parameters<typeof setMine>[1]) =>
    setMine(date, change).catch((e) => showError('Couldn’t save your availability', e));
  const saveNote = () => {
    const next = note.trim();
    setNote(next);
    if (next !== savedNote) save({ note: next });
  };

  const ask = async () => {
    if (!location) return;
    setAsking(true);
    try {
      const asked = await api.request(location.id, date);
      tell(
        asked === 0 ? 'Everyone has answered' : `Asked ${asked} ${asked === 1 ? 'member' : 'members'}`,
        asked === 0
          ? 'Nobody is left to ask about this day.'
          : 'They’ve each been sent a notification asking whether they’re available.',
      );
    } catch (e) {
      showError('Couldn’t ask the unit', e);
    }
    setAsking(false);
  };

  const header = <Stack.Screen options={{ title }} />;

  if (!location || !data || !mine) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        {error ? (
          <Text style={{ color: c.danger, textAlign: 'center' }}>{error}</Text>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  if (!days.includes(date)) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        <Text style={{ color: c.textMuted, textAlign: 'center', fontSize: 15 }}>
          {date < today ? 'That day has passed.' : 'That day is too far ahead to show yet.'}
        </Text>
      </View>
    );
  }

  const groups = groupPart(data.members, data.entries, date, part);
  const unanswered = groupPart(data.members, data.entries, date, 'day').noAnswer.filter((row) =>
    groupPart(data.members, data.entries, date, 'night').noAnswer.some((n) => n.personId === row.personId),
  );
  const othersToAsk = unanswered.filter((row) => !row.isMine).length;

  return (
    <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.content}>
      {header}
      <Text style={[styles.subtitle, { color: c.textMuted }]}>
        {title === full ? location.name : `${full} · ${location.name}`}
      </Text>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, styles.inset, { color: c.textMuted }]}>Your answer</Text>
        <View style={[styles.card, styles.mine, { backgroundColor: c.surface }]}>
          {PARTS.map((p) => (
            <View key={p} style={styles.minePart}>
              <View style={styles.partName}>
                <Ionicons name={p === 'day' ? 'sunny' : 'moon'} size={16} color={c.textMuted} />
                <Text style={[styles.partLabel, { color: c.text }]}>{PART_LABELS[p]}</Text>
              </View>
              <StatusPicker
                label={PART_LABELS[p]}
                value={mine[p]}
                onChange={(status) => save({ [p]: status })}
                labelled
                c={c}
              />
            </View>
          ))}
          <TextInput
            value={note}
            onChangeText={setNote}
            onBlur={saveNote}
            onSubmitEditing={saveNote}
            placeholder="Add a note, such as “after 2pm”"
            placeholderTextColor={c.textMuted}
            maxLength={MAX_NOTE}
            returnKeyType="done"
            accessibilityLabel="Note"
            style={[styles.noteInput, { color: c.text, backgroundColor: c.surfaceAlt }]}
          />
        </View>
      </View>

      <Segmented options={PARTS.map((p) => ({ value: p, label: PART_LABELS[p] }))} value={part} onChange={setPart} />

      {STATUSES.map((status) => (
        <People
          key={status}
          title={STATUS_LABELS[status]}
          rows={groups[status]}
          color={c[STATUS_STYLES[status].color]}
          c={c}
        />
      ))}
      <People title="No answer" rows={groups.noAnswer} color={c.border} c={c} />

      {data.viewerIsAdmin ? (
        <View style={styles.section}>
          <Pressable
            onPress={ask}
            disabled={asking || othersToAsk === 0}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.ask,
              { backgroundColor: c.surface, opacity: pressed || asking || othersToAsk === 0 ? 0.5 : 1 },
            ]}
          >
            <Ionicons name="notifications" size={18} color={c.accent} />
            <Text style={[styles.askText, { color: c.accent }]}>Ask who hasn’t answered</Text>
          </Pressable>
          <Text style={[styles.footnote, styles.inset, { color: c.textMuted }]}>
            {othersToAsk === 0
              ? 'Everyone else has answered for this day.'
              : `Sends a notification to the ${othersToAsk === 1 ? 'one member' : `${othersToAsk} members`} who ${othersToAsk === 1 ? 'hasn’t' : 'haven’t'} answered for this day.`}
          </Text>
        </View>
      ) : null}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  subtitle: { fontSize: 14, paddingHorizontal: 4, marginBottom: -4 },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '600' },
  inset: { paddingHorizontal: 16 },
  groupTitle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  card: { borderRadius: 12, overflow: 'hidden' },
  mine: { padding: 12, gap: 10 },
  minePart: { gap: 6 },
  partName: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  partLabel: { fontSize: 15, fontWeight: '600' },
  noteInput: { fontSize: 15, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  person: { paddingHorizontal: 14, paddingVertical: 10 },
  personName: { fontSize: 16 },
  personNote: { fontSize: 13, marginTop: 2 },
  ask: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 14, borderRadius: 12 },
  askText: { fontSize: 16, fontWeight: '600' },
  footnote: { fontSize: 13 },
});
