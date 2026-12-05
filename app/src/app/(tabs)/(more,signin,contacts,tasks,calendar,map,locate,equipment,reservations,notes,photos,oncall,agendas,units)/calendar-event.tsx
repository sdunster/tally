import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { useCalendarContext } from '@/calendar/CalendarContext';
import { colorHex, NO_CALENDAR_COLOR } from '@/calendar/colors';
import { addDays, dateToDay, defaultTimes, eventProblem, repeatText, RESERVATIONS, toSeconds } from '@/calendar/time';
import type { CalendarEvent, EventInput, EventRepeat } from '@/calendar/types';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { LinkedDocuments, useLinkedDocuments } from '@/linkeddocuments';
import { LinkedNotes, useLinkedNotes } from '@/linkednotes';
import { DateTimeField } from '@/signin/components/DateTimeField';
import { DateField } from '@/tasks/components/DateField';
import { Segmented } from '@/tasks/components/Segmented';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';
import { HistoryLink } from '@/history';

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 5000;

type RepeatChoice = 'NEVER' | EventRepeat;

function Section({ title, children, c }: { title?: string; children: React.ReactNode; c: Palette }) {
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{title}</Text> : null}
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

const dayOf = (unixSeconds: number) => dateToDay(new Date(unixSeconds * 1000));

// Add an event, or view and change one. Changes apply to every occurrence of a repeating
// event, linked notes included.
export default function CalendarEventScreen() {
  const c = usePalette();
  const { id, day } = useLocalSearchParams<{ id?: string; day?: string }>();
  const { api, location, calendars, picked, changed } = useCalendarContext();
  const [existing, setExisting] = useState<CalendarEvent | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);

  const startDay = day ?? dateToDay(new Date());
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  // A new event goes in the one calendar picked, if just one is.
  const [calendarId, setCalendarId] = useState<string | null>(() => {
    const only = picked.filter((p) => p !== RESERVATIONS);
    return only.length === 1 ? only[0] : null;
  });
  const [allDay, setAllDay] = useState(false);
  const [times, setTimes] = useState(() => defaultTimes(startDay));
  const [dates, setDates] = useState({ startDate: startDay, endDate: startDay });
  const [repeat, setRepeat] = useState<RepeatChoice>('NEVER');
  const [until, setUntil] = useState<string | null>(null);
  const linkedNotes = useLinkedNotes();
  const { reset: resetNotes } = linkedNotes;
  const linkedDocuments = useLinkedDocuments();
  const { reset: resetDocuments } = linkedDocuments;

  useEffect(() => {
    if (!id) return;
    api
      .get(id)
      .then((found) => {
        if (!found) throw new Error('This event has been deleted.');
        setExisting(found);
        setTitle(found.title);
        setDescription(found.description);
        setCalendarId(found.calendarId);
        setAllDay(found.allDay);
        if (found.allDay && found.startDate && found.endDate) {
          setDates({ startDate: found.startDate, endDate: found.endDate });
          setTimes(defaultTimes(found.startDate));
        } else if (found.startTime !== null && found.endTime !== null) {
          setTimes({ startTime: found.startTime, endTime: found.endTime });
          const d = dayOf(found.startTime);
          setDates({ startDate: d, endDate: d });
        }
        setRepeat(found.repeat ?? 'NEVER');
        setUntil(found.repeatUntil);
        resetNotes(found.noteIds, found.notes);
        resetDocuments(found.documentIds, found.documents);
      })
      .catch((e) => {
        showError('Couldn’t open the event', e);
        router.back();
      })
      .finally(() => setLoading(false));
  }, [api, id, resetNotes, resetDocuments]);

  const locationId = existing?.locationId ?? (id ? null : location?.id) ?? null;

  const input: EventInput = {
    title: title.trim(),
    description: description.trim(),
    calendarId,
    repeat: repeat === 'NEVER' ? null : repeat,
    repeatUntil: repeat === 'NEVER' ? null : until,
    ...(allDay ? { allDay: true as const, ...dates } : { allDay: false as const, ...times }),
    // Unchanged, an edit leaves the linked notes alone.
    ...(linkedNotes.changed ? { noteIds: linkedNotes.noteIds } : {}),
    ...(linkedDocuments.changed ? { documentIds: linkedDocuments.documentIds } : {}),
  };
  const problem = eventProblem(input);
  const canSave = !problem && !saving && !loading && !!locationId;

  const firstDay = allDay ? dates.startDate : dayOf(times.startTime);

  const switchAllDay = (on: boolean) => {
    setAllDay(on);
    if (on) {
      // Cover the days the times did.
      setDates({ startDate: dayOf(times.startTime), endDate: dayOf(Math.max(times.startTime, times.endTime - 1)) });
    } else {
      setTimes(defaultTimes(dates.startDate));
    }
  };
  const setStart = (d: Date) => {
    const startTime = toSeconds(d);
    // Keep the length, so moving the start moves the whole event.
    setTimes((t) => ({ startTime, endTime: startTime + Math.max(t.endTime - t.startTime, 60) }));
  };
  const setEnd = (d: Date) => setTimes((t) => ({ ...t, endTime: toSeconds(d) }));
  const setStartDate = (startDate: string) =>
    setDates((d) => {
      // Keep the number of days.
      const days = Math.max(0, Math.round((Date.parse(d.endDate) - Date.parse(d.startDate)) / 86400000));
      return { startDate, endDate: addDays(startDate, days) };
    });
  const setEndDate = (endDate: string) => setDates((d) => ({ ...d, endDate }));
  const setEnds = (on: boolean) => setUntil(on ? addDays(firstDay, repeat === 'DAILY' ? 6 : 28) : null);

  const save = async () => {
    if (!canSave || !locationId) return;
    setSaving(true);
    try {
      if (existing) await api.update(existing.id, existing.version, input);
      else await api.create(locationId, input);
      changed();
      router.back();
    } catch (e) {
      // On a CONFLICT someone else saved first; the edits stay on screen.
      showError('Couldn’t save the event', e);
      setSaving(false);
    }
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      existing.repeat ? 'Delete this repeating event?' : 'Delete this event?',
      existing.repeat
        ? 'Every occurrence will be removed for everyone at the unit.'
        : 'It will be removed for everyone at the unit.',
      'Delete',
      async () => {
        try {
          await api.remove(existing.id);
          changed();
          router.back();
        } catch (e) {
          showError('Couldn’t delete the event', e);
        }
      },
      true,
    );
  };

  const screen = (
    <Stack.Screen
      options={{
        title: id ? 'Event' : 'New event',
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

  const calendarOptions: { id: string | null; name: string; color: string }[] = [
    { id: null, name: 'No calendar', color: NO_CALENDAR_COLOR },
    ...calendars.map((cal) => ({ id: cal.id, name: cal.name, color: colorHex(cal.color) })),
  ];

  const row = (last: boolean) => [
    styles.field,
    !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  ];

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

      <Section title="CALENDAR" c={c}>
        {calendarOptions.map((cal, i) => {
          const on = calendarId === cal.id;
          return (
            <Pressable
              key={cal.id ?? 'none'}
              onPress={() => setCalendarId(cal.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={cal.name}
              style={({ pressed }) => [
                styles.calendarRow,
                { opacity: pressed ? 0.6 : 1, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
              ]}
            >
              <View style={[styles.swatch, { backgroundColor: cal.color }]} />
              <Text style={[styles.calendarName, { color: c.text }]} numberOfLines={1}>
                {cal.name}
              </Text>
              {on ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => router.push({ pathname: '/calendar-calendars', params: { sheet: '1' } })}
          accessibilityRole="button"
          style={({ pressed }) => [styles.manage, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="color-palette" size={16} color={c.accent} />
          <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Manage calendars</Text>
          <Ionicons name="chevron-forward" size={16} color={c.accent} />
        </Pressable>
        {calendarId === null ? (
          <Text style={[styles.hint, { color: c.textMuted }]}>
            Events in no calendar show when no calendars are picked.
          </Text>
        ) : null}
      </Section>

      <Section title="WHEN" c={c}>
        <View style={row(false)}>
          <Text style={[styles.fieldLabel, { color: c.text }]}>All day</Text>
          <Switch value={allDay} onValueChange={switchAllDay} trackColor={{ true: c.accent }} />
        </View>
        {allDay ? (
          <>
            <View style={row(false)}>
              <Text style={[styles.fieldLabel, { color: c.text }]}>Starts</Text>
              <DateField value={dates.startDate} onChange={setStartDate} label="First day" />
            </View>
            <View style={row(true)}>
              <Text style={[styles.fieldLabel, { color: c.text }]}>Ends</Text>
              <DateField value={dates.endDate} onChange={setEndDate} label="Last day" />
            </View>
          </>
        ) : (
          <>
            <View style={row(false)}>
              <Text style={[styles.fieldLabel, { color: c.text }]}>Starts</Text>
              <DateTimeField value={new Date(times.startTime * 1000)} onChange={setStart} label="Starts" />
            </View>
            <View style={row(true)}>
              <Text style={[styles.fieldLabel, { color: c.text }]}>Ends</Text>
              <DateTimeField value={new Date(times.endTime * 1000)} onChange={setEnd} label="Ends" />
            </View>
          </>
        )}
      </Section>

      <Section title="REPEAT" c={c}>
        <View style={styles.padded}>
          <Segmented
            options={[
              { value: 'NEVER' as const, label: 'Never' },
              { value: 'DAILY' as const, label: 'Daily' },
              { value: 'WEEKLY' as const, label: 'Weekly' },
            ]}
            value={repeat}
            onChange={setRepeat}
          />
        </View>
        {repeat !== 'NEVER' ? (
          <>
            <View style={[styles.field, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}>
              <Text style={[styles.fieldLabel, { color: c.text }]}>Stop repeating</Text>
              <Switch value={until !== null} onValueChange={setEnds} trackColor={{ true: c.accent }} />
            </View>
            {until !== null ? (
              <View style={[styles.field, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}>
                <Text style={[styles.fieldLabel, { color: c.text }]}>Last time</Text>
                <DateField value={until} onChange={setUntil} label="Stop repeating after" />
              </View>
            ) : null}
            <Text style={[styles.hint, { color: c.textMuted }]}>
              {repeatText(repeat, until)}
              {repeat === 'WEEKLY' ? ', on the day of the week it starts' : ''}
              {until === null ? ', with no end' : ''}.
            </Text>
          </>
        ) : null}
      </Section>

      {problem && title.trim() ? <Text style={[styles.problem, { color: c.danger }]}>{problem}</Text> : null}

      <Section title="DESCRIPTION (OPTIONAL)" c={c}>
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Where, what to bring, who to call…"
          placeholderTextColor={c.textMuted}
          multiline
          maxLength={MAX_DESCRIPTION}
          accessibilityLabel="Description"
          style={[styles.descriptionInput, { color: c.text }]}
        />
      </Section>

      <Section title="NOTES" c={c}>
        <LinkedNotes
          linked={linkedNotes}
          locationId={locationId}
          title={title}
          documentCount={linkedDocuments.documentIds.length}
          c={c}
        />
      </Section>

      <Section title="DOCUMENTS (BETA)" c={c}>
        <LinkedDocuments
          linked={linkedDocuments}
          locationId={locationId}
          noteCount={linkedNotes.noteIds.length}
          c={c}
        />
      </Section>

      {existing ? (
        <HistoryLink entityType="calendar_event" inSheet id={existing.id} title={existing.title} c={c} />
      ) : null}
      {existing ? (
        <>
          {existing.repeat ? (
            <Text style={[styles.footnote, { color: c.textMuted }]}>
              Changes apply to every time this event repeats.
            </Text>
          ) : null}
          <Text style={[styles.footnote, { color: c.textMuted }]}>
            {[
              existing.createdBy ? `Added by ${existing.createdBy}` : null,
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
            <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Delete event</Text>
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
  padded: { padding: 12 },
  hint: { fontSize: 13, paddingHorizontal: 14, paddingBottom: 12, paddingTop: 4 },
  problem: { fontSize: 14, marginHorizontal: 12, marginTop: -8 },
  titleInput: { fontSize: 17, paddingHorizontal: 14, paddingVertical: 14 },
  calendarRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  calendarName: { flex: 1, fontSize: 16 },
  manage: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 12 },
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
