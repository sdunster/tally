import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { useJoinApi, useRefreshWhileVisible } from '@/join/hooks';
import { showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

// The requests to join units that an admin hasn't answered yet. Once one is approved the
// unit appears, and the app opens.
export default function WaitingForApproval() {
  const c = usePalette();
  const api = useJoinApi();
  const { onboarding, refreshProfile } = useAuth();
  const { reload } = useUnits();
  const { instanceId } = useLocalSearchParams<{ instanceId: string }>();
  const [busyId, setBusyId] = useState<string | null>(null);
  const requests = onboarding.find((o) => o.instance.id === instanceId)?.joinRequests ?? [];

  useRefreshWhileVisible(async () => {
    await Promise.all([refreshProfile(), reload()]);
  });

  const cancel = async (locationId: string) => {
    setBusyId(locationId);
    try {
      await api.cancelRequest(locationId);
      await refreshProfile();
    } catch (e) {
      showError('Couldn’t cancel the request', e);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      {requests.length === 0 ? (
        <Text style={[styles.empty, { color: c.textMuted }]}>You’re not waiting on any requests.</Text>
      ) : (
        <>
          <View style={[styles.group, { backgroundColor: c.surface }]}>
            {requests.map((r, i) => (
              <View
                key={r.locationId}
                style={[
                  styles.row,
                  i < requests.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                ]}
              >
                <Ionicons name="time" size={18} color={c.textMuted} />
                <Text style={[styles.rowText, { color: c.text }]}>{r.locationName}</Text>
                <Pressable
                  onPress={() => void cancel(r.locationId)}
                  disabled={busyId !== null}
                  accessibilityRole="button"
                  accessibilityLabel={`Cancel request to join ${r.locationName}`}
                  hitSlop={8}
                >
                  <Text style={{ color: busyId === r.locationId ? c.textMuted : c.danger, fontSize: 16 }}>Cancel</Text>
                </Pressable>
              </View>
            ))}
          </View>
          <Text style={[styles.footnote, { color: c.textMuted }]}>
            An admin of each unit has been told. This page updates when they answer.
          </Text>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8, paddingBottom: 48 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 14 },
  rowText: { flex: 1, fontSize: 16 },
  footnote: { fontSize: 13, paddingHorizontal: 16 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 24 },
});
