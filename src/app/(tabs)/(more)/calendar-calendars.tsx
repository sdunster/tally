import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useCalendarContext } from '@/calendar/CalendarContext';
import { CALENDAR_COLORS } from '@/calendar/colors';
import type { Calendar, CalendarColor } from '@/calendar/types';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

const MAX_NAME = 100;

function Swatches({
  value,
  onChange,
  c,
  label,
}: {
  value: CalendarColor;
  onChange: (color: CalendarColor) => void;
  c: Palette;
  label: string;
}) {
  return (
    <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {CALENDAR_COLORS.map((color) => {
        const on = color.value === value;
        return (
          <Pressable
            key={color.value}
            onPress={() => onChange(color.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={color.label}
            hitSlop={4}
            style={[styles.swatchRing, { borderColor: on ? c.text : 'transparent' }]}
          >
            <View style={[styles.swatch, { backgroundColor: color.hex }]}>
              {on ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function CalendarCard({ calendar, c }: { calendar: Calendar; c: Palette }) {
  const { api, changed } = useCalendarContext();
  const [name, setName] = useState(calendar.name);

  const save = async (nextName: string, color: CalendarColor) => {
    try {
      await api.updateCalendar(calendar.id, nextName, color);
      changed();
    } catch (e) {
      setName(calendar.name);
      showError('Couldn’t change the calendar', e);
    }
  };

  const rename = () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === calendar.name) {
      setName(calendar.name);
      return;
    }
    save(trimmed, calendar.color);
  };

  const remove = () =>
    confirm(
      `Delete the “${calendar.name}” calendar?`,
      'Its events aren’t deleted: they stay, in no calendar.',
      'Delete',
      async () => {
        try {
          await api.deleteCalendar(calendar.id);
          changed();
        } catch (e) {
          showError('Couldn’t delete the calendar', e);
        }
      },
      true,
    );

  return (
    <View style={[styles.card, { backgroundColor: c.surface }]}>
      <View style={styles.nameRow}>
        <TextInput
          value={name}
          onChangeText={(t) => setName(t.replace(/[\r\n]+/g, ' '))}
          onSubmitEditing={rename}
          onBlur={rename}
          returnKeyType="done"
          maxLength={MAX_NAME}
          accessibilityLabel={`Rename ${calendar.name}`}
          style={[styles.input, { color: c.text }]}
        />
        <Pressable
          onPress={remove}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${calendar.name}`}
          hitSlop={8}
        >
          <Ionicons name="trash-outline" size={20} color={c.danger} />
        </Pressable>
      </View>
      <Swatches
        value={calendar.color}
        onChange={(color) => color !== calendar.color && save(calendar.name, color)}
        c={c}
        label={`${calendar.name} colour`}
      />
    </View>
  );
}

// Add, rename, recolour and delete the selected unit's calendars.
export default function CalendarCalendars() {
  const c = usePalette();
  const { api, location, calendars, changed } = useCalendarContext();
  const [name, setName] = useState('');
  // A new calendar starts on the first colour no calendar has yet.
  const unused = CALENDAR_COLORS.find((p) => !calendars.some((cal) => cal.color === p.value))?.value ?? 'BLUE';
  const [color, setColor] = useState<CalendarColor | null>(null);
  const [adding, setAdding] = useState(false);

  const add = async () => {
    if (!location || !name.trim() || adding) return;
    setAdding(true);
    try {
      await api.createCalendar(location.id, name.trim(), color ?? unused);
      setName('');
      setColor(null);
      changed();
    } catch (e) {
      showError('Couldn’t add the calendar', e);
    } finally {
      setAdding(false);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: location ? `${location.name} calendars` : 'Calendars' }} />
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <View style={styles.nameRow}>
          <TextInput
            value={name}
            onChangeText={(t) => setName(t.replace(/[\r\n]+/g, ' '))}
            onSubmitEditing={add}
            placeholder="New calendar, e.g. Training"
            placeholderTextColor={c.textMuted}
            returnKeyType="done"
            maxLength={MAX_NAME}
            accessibilityLabel="New calendar name"
            style={[styles.input, { color: c.text }]}
          />
          <Pressable
            onPress={add}
            disabled={!name.trim() || adding}
            accessibilityRole="button"
            accessibilityLabel="Add calendar"
            hitSlop={8}
          >
            <Ionicons name="add-circle" size={26} color={name.trim() ? c.accent : c.textMuted} />
          </Pressable>
        </View>
        <Swatches value={color ?? unused} onChange={setColor} c={c} label="New calendar colour" />
      </View>
      <Text style={[styles.hint, { color: c.textMuted }]}>
        Calendars group a unit’s events, each in its own colour. Pick calendars at the top of the Calendar to show only
        theirs; with none picked, every event shows, along with equipment reservations.
      </Text>
      {calendars.length === 0 ? (
        <Text style={[styles.hint, { color: c.textMuted }]}>No calendars yet.</Text>
      ) : (
        calendars.map((cal) => <CalendarCard key={`${cal.id}:${cal.name}`} calendar={cal} c={c} />)
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 48 },
  card: { borderRadius: 12, paddingHorizontal: 14, paddingBottom: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  input: { flex: 1, fontSize: 16, paddingVertical: 12 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  swatchRing: { borderWidth: 2, borderRadius: 18, padding: 2 },
  swatch: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 13, marginHorizontal: 12 },
});
