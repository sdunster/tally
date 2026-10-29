import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ActionButton, dialable, openUrl } from '@/components/ContactActions';
import { DetailRow, DetailSection } from '@/components/DetailSection';
import { useContactsSync } from '@/contacts/ContactsContext';
import { countUnitMembers } from '@/contacts/db';
import { useDirectory } from '@/directory/DirectoryContext';
import { formatAddress } from '@/directory/format';
import { FLOOD_AND_STORM_LINE } from '@/directory/types';
import { directionsUrl } from '@/map/geo';
import { MapCanvas } from '@/map/MapCanvas';
import { usePalette } from '@/theme/useTheme';

// Close enough in to see the streets around the unit.
const ZOOM = 14;

// How many members the directory on this device lists at the unit, counting those for
// whom it's one of several units.
function useMemberCount(locationId: string): number | null {
  const db = useSQLiteContext();
  const { version } = useContactsSync();
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    countUnitMembers(db, locationId).then(
      (n) => {
        if (!cancelled) setCount(n);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [db, locationId, version]);
  return count;
}

// One unit's details: where it is, how to reach it, its members and its rescue
// accreditations.
export default function UnitDetails() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { units, error, refresh } = useDirectory();
  const members = useMemberCount(id);
  const unit = units?.find((u) => u.id === id);

  if (!unit) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {units ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>This unit isn’t in the directory any more.</Text>
        ) : error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={refresh} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const position =
    unit.latitude != null && unit.longitude != null ? { latitude: unit.latitude, longitude: unit.longitude } : null;
  const address = formatAddress(unit.address);
  const postal = formatAddress(unit.postalAddress);
  const tel = dialable(unit.phone);
  const flood = dialable(FLOOD_AND_STORM_LINE)!;
  // "Not Applicable" rows say the unit doesn't do that rescue; leave them out.
  const accreditations = (unit.accreditations ?? []).filter((a) => a.status !== 'Not Applicable');

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen options={{ title: unit.name }} />
      <View style={styles.hero}>
        <View style={[styles.code, { backgroundColor: c.accent }]}>
          {unit.code ? (
            <Text style={[styles.codeText, { color: c.accentText }]}>{unit.code}</Text>
          ) : (
            <Ionicons name="business" size={22} color={c.accentText} />
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: c.text }]}>{unit.name}</Text>
          {unit.address?.suburb ? (
            <Text style={[styles.sub, { color: c.textMuted }]}>{unit.address.suburb}</Text>
          ) : null}
        </View>
      </View>

      {position || address || postal ? (
        <DetailSection title="LOCATION" c={c}>
          {position ? (
            <MapCanvas
              style={styles.map}
              initialCamera={{ ...position, zoom: ZOOM }}
              markers={[{ id: unit.id, title: unit.name, color: c.accent, label: unit.code ?? '', ...position }]}
            />
          ) : null}
          {address || position ? (
            <DetailRow label="Address" value={address ?? 'No street address'} muted={!address} last={!postal} c={c}>
              <ActionButton
                icon="navigate"
                label={`Directions to ${unit.name}`}
                onPress={() => openUrl(directionsUrl(position ?? address!))}
                c={c}
              />
            </DetailRow>
          ) : null}
          {postal && postal !== address ? <DetailRow label="Postal address" value={postal} last c={c} /> : null}
        </DetailSection>
      ) : null}

      <DetailSection title="CONTACT" c={c}>
        {unit.phone ? (
          <DetailRow label="Phone" value={unit.phone} last={false} c={c}>
            {tel ? (
              <ActionButton icon="call" label={`Call ${unit.name}`} onPress={() => openUrl(`tel:${tel}`)} c={c} />
            ) : null}
          </DetailRow>
        ) : null}
        {unit.email ? (
          <DetailRow label="Email" value={unit.email} last={false} c={c}>
            <ActionButton
              icon="mail"
              label={`Email ${unit.name}`}
              onPress={() => openUrl(`mailto:${unit.email}`)}
              c={c}
            />
          </DetailRow>
        ) : null}
        <DetailRow label="Flood and storm help" value={FLOOD_AND_STORM_LINE} last c={c}>
          <ActionButton icon="call" label="Call flood and storm help" onPress={() => openUrl(`tel:${flood}`)} c={c} />
        </DetailRow>
      </DetailSection>

      {members ? (
        <DetailSection title="MEMBERS" c={c}>
          <Pressable
            onPress={() => router.push({ pathname: '/unit-members', params: { id: unit.id } })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.link, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="people" size={20} color={c.accent} />
            <Text style={[styles.linkText, { color: c.text }]}>
              {members.toLocaleString()} {members === 1 ? 'member' : 'members'}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </Pressable>
        </DetailSection>
      ) : null}

      {accreditations.length ? (
        <DetailSection title="ACCREDITATIONS" c={c}>
          {accreditations.map((a, i) => (
            <DetailRow
              key={`${a.type}-${i}`}
              label={a.type}
              value={[a.status ?? 'Status unknown', a.number ? `No. ${a.number}` : null, a.note]
                .filter(Boolean)
                .join(' · ')}
              last={i === accreditations.length - 1}
              c={c}
            />
          ))}
        </DetailSection>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 48, gap: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  code: { width: 64, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  codeText: { fontSize: 18, fontWeight: '700', letterSpacing: 1.5 },
  name: { fontSize: 22, fontWeight: '700' },
  sub: { fontSize: 15, marginTop: 2 },
  map: { height: 200 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  linkText: { flex: 1, fontSize: 16 },
});
