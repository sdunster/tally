import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { Avatar } from '@/components/Avatar';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useEquipmentContext } from '@/equipment/EquipmentContext';
import { StatusBadge } from '@/equipment/StatusBadge';
import { typeInfo } from '@/equipment/types';
import { PersonPicker } from '@/members/PersonPicker';
import { useReservationsContext } from '@/reservations/ReservationsContext';
import { defaultRange, formatRange, rangeProblem, toSeconds } from '@/reservations/time';
import type {
  ReservableEquipment,
  Reservation,
  ReservationConflict,
  ReservationInput,
  ReservationMember,
} from '@/reservations/types';
import { forYouAlone } from '@/reservations/types';
import { DateTimeField } from '@/signin/components/DateTimeField';
import { Segmented } from '@/tasks/components/Segmented';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

const MAX_FOR = 200;
const MAX_DESCRIPTION = 5000;

// Who a reservation is for: you, members you choose (you among them or not), or free
// text for anyone else, e.g. someone outside the organisation.
type ForMode = 'me' | 'members' | 'text';

const memberName = (m: ReservationMember) => `${m.firstName} ${m.lastName}`.trim();

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

function Section({ title, children, c }: { title?: string; children: React.ReactNode; c: Palette }) {
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{title}</Text> : null}
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

function ConflictWarning({ conflicts, c }: { conflicts: ReservationConflict[]; c: Palette }) {
  const n = conflicts.length;
  return (
    <View accessibilityRole="alert" style={[styles.conflicts, { borderColor: c.warning, backgroundColor: c.surface }]}>
      <View style={styles.conflictsTitleRow}>
        <Ionicons name="warning" size={20} color={c.warning} />
        <Text style={[styles.conflictsTitle, { color: c.text }]}>
          {n === 1 ? 'This overlaps another reservation' : `This overlaps ${n} other reservations`}
        </Text>
      </View>
      {conflicts.map((r) => (
        <Text key={r.id} style={[styles.conflictLine, { color: c.text }]}>
          {r.equipment.map((e) => e.name).join(', ') || 'Equipment deleted'}
          <Text style={{ color: c.textMuted }}>
            {'  ·  '}
            {formatRange(r, new Date(), true)}
            {'  ·  '}For {r.reservedFor}
          </Text>
        </Text>
      ))}
      <Text style={[styles.conflictHint, { color: c.textMuted }]}>
        You can still save it. Check with the other {n === 1 ? 'person' : 'people'} first.
      </Text>
    </View>
  );
}

// Reserve equipment, or view and change a reservation.
export default function ReservationScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { api, location, changed } = useReservationsContext();
  const { user } = useAuth();
  const equipmentContext = useEquipmentContext();
  const [existing, setExisting] = useState<Reservation | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);

  const [equipment, setEquipment] = useState<ReservableEquipment[] | null>(null);
  const [equipmentError, setEquipmentError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [range, setRange] = useState(() => defaultRange());
  const [forMode, setForMode] = useState<ForMode>('me');
  const [forText, setForText] = useState('');
  const [members, setMembers] = useState<ReservationMember[]>([]);
  const [picking, setPicking] = useState(false);
  const [description, setDescription] = useState('');

  const locationId = existing?.locationId ?? (id ? null : location?.id) ?? null;

  useEffect(() => {
    if (!id) return;
    api
      .get(id)
      .then((found) => {
        if (!found) throw new Error('This reservation has been cancelled.');
        setExisting(found);
        setSelected(found.equipmentIds);
        setRange({ startTime: found.startTime, endTime: found.endTime });
        if (found.reservedForText !== null) {
          setForMode('text');
          setForText(found.reservedForText);
        } else if (forYouAlone(found)) {
          setForMode('me');
        } else {
          setForMode('members');
          setMembers(found.reservedForMembers);
        }
        setDescription(found.description);
      })
      .catch((e) => {
        showError('Couldn’t open the reservation', e);
        router.back();
      })
      .finally(() => setLoading(false));
  }, [api, id]);

  useEffect(() => {
    if (!locationId) return;
    api.equipment(locationId).then(
      (list) => {
        setEquipment(list);
        setEquipmentError(null);
      },
      (e: unknown) => setEquipmentError(e instanceof Error ? e.message : 'Couldn’t load the equipment'),
    );
  }, [api, locationId, equipmentContext.version]);

  // Ask the API what this would overlap as the details change, a moment after the last
  // change. Only a warning: saving is never blocked. Results are kept with the details
  // they were for, so stale ones are never shown.
  const selectedKey = selected.join(',');
  const excludeId = existing?.id;
  const probe =
    locationId && selected.length > 0 && range.endTime > range.startTime
      ? `${locationId}|${selectedKey}|${range.startTime}|${range.endTime}|${excludeId ?? ''}`
      : null;
  const [found, setFound] = useState<{ probe: string; conflicts: ReservationConflict[] } | null>(null);
  useEffect(() => {
    if (!probe || !locationId) return;
    let current = true;
    const timer = setTimeout(() => {
      api
        .conflicts(locationId, selectedKey.split(','), range.startTime, range.endTime, excludeId)
        .then((list) => current && setFound({ probe, conflicts: list }))
        .catch(() => current && setFound({ probe, conflicts: [] }));
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [api, probe, locationId, selectedKey, range.startTime, range.endTime, excludeId]);
  const conflicts = found && found.probe === probe ? found.conflicts : [];

  const rangeChanged = !existing || existing.startTime !== range.startTime || existing.endTime !== range.endTime;
  const problem = rangeProblem(range, new Date(), rangeChanged);
  // The members as they were, so an edit to something else keeps any deleted since.
  const membersUnchanged =
    !!existing &&
    existing.reservedForText === null &&
    !forYouAlone(existing) &&
    sameIds(
      members.map((m) => m.id),
      existing.reservedForMembers.map((m) => m.id),
    );
  const forOk =
    forMode === 'me' ||
    (forMode === 'text' && forText.trim().length > 0) ||
    (forMode === 'members' && (members.length > 0 || membersUnchanged));
  const canSave = selected.length > 0 && !problem && forOk && !saving && !loading;

  // Equipment on the reservation that has been deleted since: it stays on it unless
  // the reservation is changed to other equipment.
  const missing = useMemo(
    () => (equipment ? selected.filter((s) => !equipment.some((e) => e.id === s)).length : 0),
    [equipment, selected],
  );

  const toggle = (equipmentId: string) =>
    setSelected((prev) =>
      prev.includes(equipmentId) ? prev.filter((x) => x !== equipmentId) : [...prev, equipmentId],
    );

  const setStart = (d: Date) => {
    const startTime = toSeconds(d);
    // Keep the length, so moving the start moves the whole reservation.
    setRange((r) => ({ startTime, endTime: startTime + Math.max(r.endTime - r.startTime, 60) }));
  };
  const setEnd = (d: Date) => setRange((r) => ({ ...r, endTime: toSeconds(d) }));

  // Who it's for, as the API takes it; nothing when an edit leaves it as it was.
  const reservedFor = (): Pick<ReservationInput, 'reservedFor' | 'reservedForMemberIds'> => {
    if (forMode === 'me') return existing && forYouAlone(existing) ? {} : { reservedFor: '', reservedForMemberIds: [] };
    if (forMode === 'members') return membersUnchanged ? {} : { reservedForMemberIds: members.map((m) => m.id) };
    const text = forText.trim();
    return existing && text === existing.reservedForText ? {} : { reservedFor: text };
  };

  const addMember = (m: ReservationMember) =>
    setMembers((prev) => (prev.some((p) => p.id === m.id) ? prev : [...prev, m]));
  const removeMember = (memberId: string) => setMembers((prev) => prev.filter((p) => p.id !== memberId));
  const me: ReservationMember | null = user?.id ? { id: user.id, firstName: user.name, lastName: '' } : null;

  const doSave = async () => {
    if (!locationId) return;
    setSaving(true);
    const input = { equipmentIds: selected, ...range, ...reservedFor(), description: description.trim() };
    try {
      if (existing) await api.update(existing.id, existing.version, input);
      else await api.create(locationId, input);
      changed();
      router.back();
    } catch (e) {
      // On a CONFLICT someone else saved first; the edits stay on screen.
      showError('Couldn’t save the reservation', e);
      setSaving(false);
    }
  };

  const save = () => {
    if (!canSave) return;
    if (conflicts.length === 0) {
      doSave();
      return;
    }
    const n = conflicts.length;
    confirm(
      n === 1 ? 'This overlaps another reservation' : `This overlaps ${n} other reservations`,
      'The same equipment is reserved for some of that time. Save anyway?',
      'Save anyway',
      doSave,
    );
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      'Cancel this reservation?',
      'It will be removed for everyone at the unit.',
      'Cancel reservation',
      async () => {
        try {
          await api.remove(existing.id);
          changed();
          router.back();
        } catch (e) {
          showError('Couldn’t cancel the reservation', e);
        }
      },
      true,
    );
  };

  // Equipment is managed in its own app; open it on the same unit.
  const manageEquipment = () => {
    if (locationId) equipmentContext.select(locationId);
    router.push('/equipment');
  };

  const screen = (
    <Stack.Screen
      options={{
        title: id ? 'Reservation' : 'Reserve equipment',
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

  const forOptions: { value: ForMode; label: string }[] = [
    { value: 'me', label: 'Me' },
    { value: 'members', label: 'Members' },
    { value: 'text', label: 'Other' },
  ];
  const addRows = [
    { key: 'add', icon: 'person-add' as const, label: 'Add member', onPress: () => setPicking(true) },
    ...(me && !members.some((m) => m.id === me.id)
      ? [{ key: 'me', icon: 'person' as const, label: 'Add me', onPress: () => addMember(me) }]
      : []),
  ];

  return (
    <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.container}>
      {screen}

      {conflicts.length ? <ConflictWarning conflicts={conflicts} c={c} /> : null}

      <Section title="EQUIPMENT" c={c}>
        {equipment === null ? (
          equipmentError ? (
            <Text style={[styles.hint, styles.padded, { color: c.danger }]}>{equipmentError}</Text>
          ) : (
            <ActivityIndicator color={c.accent} style={styles.padded} />
          )
        ) : equipment.length === 0 ? (
          <Text style={[styles.hint, styles.padded, { color: c.textMuted }]}>
            This unit has no equipment yet. Add it in the Equipment app first.
          </Text>
        ) : (
          equipment.map((e, i) => {
            const on = selected.includes(e.id);
            const type = typeInfo(e.type);
            return (
              <Pressable
                key={e.id}
                onPress={() => toggle(e.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${e.name}, ${type.label}`}
                style={({ pressed }) => [
                  styles.equipmentRow,
                  { opacity: pressed ? 0.6 : 1 },
                  i < equipment.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                ]}
              >
                <Ionicons
                  name={on ? 'checkmark-circle' : 'ellipse-outline'}
                  size={24}
                  color={on ? c.accent : c.textMuted}
                />
                <Ionicons name={type.icon} size={18} color={c.textMuted} />
                <Text style={[styles.equipmentName, { color: c.text }]} numberOfLines={1}>
                  {e.name}
                </Text>
                {e.status !== 'IN_SERVICE' ? <StatusBadge status={e.status} c={c} /> : null}
              </Pressable>
            );
          })
        )}
        {missing ? (
          <Text style={[styles.hint, styles.padded, { color: c.textMuted }]}>
            Also {missing} piece{missing === 1 ? '' : 's'} of equipment that has since been deleted.
          </Text>
        ) : null}
        <Pressable
          onPress={manageEquipment}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.manage,
            { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Ionicons name="construct" size={16} color={c.accent} />
          <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Manage equipment</Text>
          <Ionicons name="chevron-forward" size={16} color={c.accent} />
        </Pressable>
      </Section>

      <Section title="WHEN" c={c}>
        <View style={[styles.field, { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}>
          <Text style={[styles.fieldLabel, { color: c.text }]}>Starts</Text>
          <DateTimeField value={new Date(range.startTime * 1000)} onChange={setStart} label="Starts" />
        </View>
        <View style={styles.field}>
          <Text style={[styles.fieldLabel, { color: c.text }]}>Ends</Text>
          <DateTimeField value={new Date(range.endTime * 1000)} onChange={setEnd} label="Ends" />
        </View>
        {problem ? <Text style={[styles.hint, { color: c.danger }]}>{problem}</Text> : null}
      </Section>

      <Section title="FOR" c={c}>
        <View style={styles.padded}>
          <Segmented options={forOptions} value={forMode} onChange={setForMode} />
        </View>
        {forMode === 'members' ? (
          <>
            {members.map((m) => {
              const name = memberName(m);
              return (
                <View
                  key={m.id}
                  style={[styles.memberRow, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}
                >
                  <Avatar name={name} size={32} />
                  <Text style={[styles.memberName, { color: c.text }]} numberOfLines={1}>
                    {name}
                    {m.id === me?.id ? <Text style={{ color: c.textMuted }}> (you)</Text> : null}
                  </Text>
                  <Pressable
                    onPress={() => removeMember(m.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${name}`}
                    hitSlop={8}
                  >
                    <Ionicons name="close-circle" size={22} color={c.textMuted} />
                  </Pressable>
                </View>
              );
            })}
            {addRows.map((row) => (
              <Pressable
                key={row.key}
                onPress={row.onPress}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.manage,
                  { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Ionicons name={row.icon} size={16} color={c.accent} />
                <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>{row.label}</Text>
              </Pressable>
            ))}
            {members.length === 0 && !!existing?.reservedForMemberIds.length && membersUnchanged ? (
              <Text style={[styles.hint, styles.hintTop, { color: c.textMuted }]}>
                The members it was for have since been deleted.
              </Text>
            ) : null}
          </>
        ) : null}
        {forMode === 'text' ? (
          <TextInput
            value={forText}
            onChangeText={(t) => setForText(t.replace(/[\r\n]+/g, ' '))}
            placeholder="Someone outside SES, an organisation, or e.g. Detailing / clean"
            placeholderTextColor={c.textMuted}
            maxLength={MAX_FOR}
            autoFocus={!existing}
            accessibilityLabel="Who it’s for"
            style={[styles.forInput, { color: c.text, borderColor: c.border }]}
          />
        ) : null}
      </Section>

      <Section title="DESCRIPTION (OPTIONAL)" c={c}>
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="What it’s for, where it’s going, who to call…"
          placeholderTextColor={c.textMuted}
          multiline
          maxLength={MAX_DESCRIPTION}
          accessibilityLabel="Description"
          style={[styles.descriptionInput, { color: c.text }]}
        />
      </Section>

      <PersonPicker
        visible={picking}
        title="Reserve for"
        locationId={locationId}
        exclude={members.map((m) => m.id)}
        onPick={addMember}
        onClose={() => setPicking(false)}
      />

      {existing ? (
        <>
          <Text style={[styles.footnote, { color: c.textMuted }]}>
            {[
              existing.createdBy ? `Made by ${existing.createdBy}` : null,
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
            <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Cancel reservation</Text>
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
  hint: { fontSize: 13, paddingHorizontal: 14, paddingBottom: 12 },
  equipmentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  equipmentName: { flex: 1, fontSize: 16 },
  hintTop: { paddingTop: 12 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  memberName: { flex: 1, fontSize: 16 },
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
  forInput: {
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  descriptionInput: {
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 120,
    textAlignVertical: 'top',
  },
  conflicts: { borderWidth: 1.5, borderRadius: 12, padding: 14, gap: 8 },
  conflictsTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  conflictsTitle: { flex: 1, fontSize: 16, fontWeight: '700' },
  conflictLine: { fontSize: 14, lineHeight: 20 },
  conflictHint: { fontSize: 13 },
  footnote: { fontSize: 13, textAlign: 'center' },
  delete: { alignItems: 'center', padding: 14, borderRadius: 12 },
});
