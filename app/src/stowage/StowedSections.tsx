import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useEquipmentContext } from '@/equipment/EquipmentContext';
import type { Equipment } from '@/equipment/types';
import type { Palette } from '@/theme/colors';

import { placesText } from './places';
import type { Stowed } from './types';

type Loaded = { id: string; count: number; stowed: Stowed | null; failed: boolean };

// The parts of a piece of equipment's screen about stowage: where it's stowed, when it's on a
// vehicle's list, and how much is stowed on it. Nothing for equipment with neither.
export function StowedSections({
  equipment,
  c,
}: {
  equipment: Pick<Equipment, 'id' | 'locationId' | 'updatedAt'>;
  c: Palette;
}) {
  const { api, version } = useEquipmentContext();
  const { id, locationId, updatedAt } = equipment;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.stowedOn({ id, locationId }), api.stowedIn({ id, locationId })]).then(
      ([items, stowed]) => {
        if (!cancelled) setLoaded({ id, count: items.length, stowed, failed: false });
      },
      () => {
        // What's shown already is better than an error.
        if (!cancelled) {
          setLoaded((prev) => (prev?.id === id ? prev : { id, count: 0, stowed: null, failed: true }));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, id, locationId, updatedAt, version, attempt]);

  const retry = useCallback(() => {
    setLoaded(null);
    setAttempt((n) => n + 1);
  }, []);

  if (loaded?.id !== id) return null;
  const { count, stowed, failed } = loaded;
  return (
    <>
      {stowed ? (
        <Section title="STOWED IN" c={c}>
          <Row
            icon="location-outline"
            text={`${stowed.vehicle.name} · ${placesText(stowed.item.places)}`}
            hint="Opens what’s stowed on the vehicle"
            onPress={() =>
              router.push({
                pathname: '/stowed-equipment',
                params: { id: stowed.vehicle.id, item: stowed.item.id },
              })
            }
            c={c}
          />
        </Section>
      ) : null}
      {count ? (
        <Section title="STOWED EQUIPMENT" c={c}>
          <Row
            icon="file-tray-stacked-outline"
            text={count === 1 ? '1 item' : `${count.toLocaleString('en-AU')} items`}
            hint="Opens the list, by locker"
            onPress={() => router.push({ pathname: '/stowed-equipment', params: { id } })}
            c={c}
          />
        </Section>
      ) : null}
      {failed ? (
        <Section title="STOWED EQUIPMENT" c={c}>
          <Row icon="refresh" text="Couldn’t load. Try again" hint="" onPress={retry} c={c} />
        </Section>
      ) : null}
    </>
  );
}

function Section({ title, c, children }: { title: string; c: Palette; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.title, { color: c.textMuted }]}>
        {title}
      </Text>
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

function Row({
  icon,
  text,
  hint,
  onPress,
  c,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  text: string;
  hint: string;
  onPress: () => void;
  c: Palette;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint={hint || undefined}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={20} color={c.textMuted} />
      <Text style={[styles.text, { color: c.text }]}>{text}</Text>
      <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  title: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  text: { flex: 1, fontSize: 16 },
});
