import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ActionButton, dialable, openUrl } from '@/components/ContactActions';
import { useDirectory } from '@/directory/DirectoryContext';
import { directionsUrl } from '@/map/geo';
import { MapCanvas } from '@/map/MapCanvas';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

// Close enough in to see the streets around the unit.
const ZOOM = 14;

function Section({ title, children, c }: { title: string; children: ReactNode; c: Palette }) {
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{title}</Text>
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

function Row({
  label,
  value,
  last,
  children,
  c,
}: {
  label: string;
  value: string;
  last: boolean;
  children?: ReactNode;
  c: Palette;
}) {
  return (
    <View style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: c.textMuted }]}>{label}</Text>
        <Text style={[styles.rowValue, { color: c.text }]} selectable>
          {value}
        </Text>
      </View>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

// One unit's details: its code, headquarters, where it is, and how to reach it.
export default function UnitDetails() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { units, error, refresh } = useDirectory();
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

  const position = { latitude: unit.latitude, longitude: unit.longitude };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen options={{ title: unit.name }} />
      <View style={styles.hero}>
        <View style={[styles.code, { backgroundColor: c.accent }]}>
          <Text style={[styles.codeText, { color: c.accentText }]}>{unit.code}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: c.text }]}>{unit.name}</Text>
          <Text style={[styles.hq, { color: c.textMuted }]}>{unit.parentHeadquarters}</Text>
        </View>
      </View>

      {unit.placeholder ? (
        <View style={[styles.notice, { backgroundColor: c.surfaceAlt }]}>
          <Ionicons name="information-circle" size={18} color={c.info} />
          <Text style={[styles.noticeText, { color: c.text }]}>
            Sample details. SESLogin doesn’t have this unit’s address, location, code, headquarters or contacts yet, so
            these are made up.
          </Text>
        </View>
      ) : null}

      <Section title="LOCATION" c={c}>
        <MapCanvas
          style={styles.map}
          initialCamera={{ ...position, zoom: ZOOM }}
          markers={[{ id: unit.id, title: unit.name, color: c.accent, label: unit.code, ...position }]}
        />
        <Row label="Address" value={unit.address} last c={c}>
          <ActionButton
            icon="navigate"
            label={`Directions to ${unit.name}`}
            onPress={() => openUrl(directionsUrl(position))}
            c={c}
          />
        </Row>
      </Section>

      {unit.phoneNumbers.length ? (
        <Section title="PHONE" c={c}>
          {unit.phoneNumbers.map((p, i) => {
            const tel = dialable(p.number);
            return (
              <Row
                key={`${p.label}-${i}`}
                label={p.label}
                value={p.number}
                last={i === unit.phoneNumbers.length - 1}
                c={c}
              >
                {tel ? (
                  <ActionButton icon="call" label={`Call ${p.label}`} onPress={() => openUrl(`tel:${tel}`)} c={c} />
                ) : null}
              </Row>
            );
          })}
        </Section>
      ) : null}

      {unit.emailAddresses.length ? (
        <Section title="EMAIL" c={c}>
          {unit.emailAddresses.map((e, i) => (
            <Row
              key={`${e.label}-${i}`}
              label={e.label}
              value={e.address}
              last={i === unit.emailAddresses.length - 1}
              c={c}
            >
              <ActionButton
                icon="mail"
                label={`Email ${e.label}`}
                onPress={() => openUrl(`mailto:${e.address}`)}
                c={c}
              />
            </Row>
          ))}
        </Section>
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
  hq: { fontSize: 15, marginTop: 2 },
  notice: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 12 },
  noticeText: { flex: 1, fontSize: 13 },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '600', paddingHorizontal: 16 },
  card: { borderRadius: 12, overflow: 'hidden' },
  map: { height: 200 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  rowLabel: { fontSize: 13 },
  rowValue: { fontSize: 16, marginTop: 1 },
  actions: { flexDirection: 'row', gap: 10 },
});
