import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useEquipmentContext } from '@/equipment/EquipmentContext';
import { statusColor } from '@/equipment/StatusBadge';
import {
  EQUIPMENT_STATUSES,
  NEEDS_FIXING,
  statusHint,
  statusLabel,
  type Equipment,
  type EquipmentStatus,
} from '@/equipment/types';
import { SopNoteBanner } from '@/sopnotes';
import { showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';

const MAX_COMMENT = 1000;

// Add an entry to a piece of equipment's log: a status change, which needs a comment
// saying why (`mode=status`), or a note that you've checked it (`mode=check`).
export default function LogEquipment() {
  const c = usePalette();
  const { id, mode } = useLocalSearchParams<{ id: string; mode: 'status' | 'check' }>();
  const { api, changed } = useEquipmentContext();
  const statusMode = mode === 'status';
  const [item, setItem] = useState<Equipment | null>(null);
  const [status, setStatus] = useState<EquipmentStatus | null>(null);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get(id)
      .then((found) => {
        if (!found) throw new Error('This equipment has been deleted.');
        setItem(found);
      })
      .catch((e) => {
        showError('Couldn’t open the equipment', e);
        router.back();
      });
  }, [api, id]);

  const canSave =
    !!item && !saving && (statusMode ? !!status && status !== item.status && comment.trim().length > 0 : true);

  const save = async () => {
    if (!canSave || !item) return;
    setSaving(true);
    try {
      if (statusMode && status) await api.changeStatus(item.id, status, comment.trim());
      else await api.check(item.id, comment.trim());
      changed();
      // Something now needs fixing: offer to add a task for it, in place of this screen.
      if (statusMode && status && NEEDS_FIXING.includes(status)) {
        router.replace({ pathname: '/equipment-task', params: { id: item.id } });
      } else {
        router.back();
      }
    } catch (e) {
      // On a CONFLICT someone else changed the status first; the comment stays on
      // screen so it isn't lost.
      showError(statusMode ? 'Couldn’t change the status' : 'Couldn’t log the check', e);
      setSaving(false);
    }
  };

  const screen = (
    <Stack.Screen
      options={{
        title: statusMode ? 'Change status' : 'Log a check',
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

  if (!item) {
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
      <Text style={[styles.intro, { color: c.textMuted }]}>
        {item.name} is{' '}
        <Text style={{ color: statusColor(item.status, c), fontWeight: '600' }}>
          {statusLabel(item.status).toLowerCase()}
        </Text>
        .{statusMode ? '' : ' Logging a check doesn’t change its status.'}
      </Text>

      {statusMode ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>NEW STATUS</Text>
          <View style={[styles.card, { backgroundColor: c.surface }]}>
            <View style={styles.chips}>
              {EQUIPMENT_STATUSES.filter((s) => s.value !== item.status).map((s) => {
                const selected = s.value === status;
                const color = statusColor(s.value, c);
                return (
                  <Pressable
                    key={s.value}
                    onPress={() => setStatus(s.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={[styles.chip, { borderColor: color, backgroundColor: selected ? color : 'transparent' }]}
                  >
                    <Text style={{ color: selected ? '#FFFFFF' : color, fontWeight: '600' }}>{s.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {status ? <Text style={[styles.hint, { color: c.textMuted }]}>{statusHint(status)}</Text> : null}
          </View>
        </View>
      ) : null}

      {statusMode && status === 'BORROWED' ? (
        <SopNoteBanner locationId={item.locationId} place="EQUIPMENT_BORROWING" />
      ) : null}

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>
          {statusMode ? 'WHY? (REQUIRED)' : 'COMMENT (OPTIONAL)'}
        </Text>
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder={statusMode ? 'e.g. Flat rear tyre, booked in for Tuesday' : 'e.g. Fuel full, lights OK'}
            placeholderTextColor={c.textMuted}
            multiline
            autoFocus={!statusMode}
            maxLength={MAX_COMMENT}
            accessibilityLabel={statusMode ? 'Why the status is changing' : 'Comment'}
            style={[styles.input, { color: c.text }]}
          />
        </View>
      </View>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  intro: { fontSize: 15, marginHorizontal: 4 },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, borderWidth: 1.5 },
  hint: { fontSize: 13, paddingHorizontal: 14, paddingBottom: 12 },
  input: { fontSize: 16, paddingHorizontal: 14, paddingVertical: 12, minHeight: 120, textAlignVertical: 'top' },
});
