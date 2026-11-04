import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';
import { canConnect, connectToNetwork } from '@/wifi/connect';
import { QrCode } from '@/wifi/QrCode';
import { wifiQrPayload } from '@/wifi/qr';
import { useWifi } from '@/wifi/WifiContext';

const COPIED_MS = 1500;

// A labelled value that copies itself when tapped, saying so for a moment.
function CopyField({ label, value, mono, c }: { label: string; value: string; mono?: boolean; c: Palette }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(value);
      setCopied(true);
    } catch (e) {
      showError(`Couldn’t copy the ${label.toLowerCase()}`, e);
    }
  };

  return (
    <Pressable
      onPress={copy}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      accessibilityHint="Copies it"
      style={({ pressed }) => [styles.field, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={styles.fieldText}>
        <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>
        <Text style={[styles.value, mono && styles.mono, { color: c.text }]}>{value}</Text>
      </View>
      {copied ? (
        <Text style={[styles.copied, { color: c.success }]}>Copied</Text>
      ) : (
        <Ionicons name="copy-outline" size={20} color={c.accent} />
      )}
    </Pressable>
  );
}

// One network: its name and password to copy or type in, a QR code for another phone's
// camera, and a button to join it on this one.
export default function WifiNetwork() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { networks } = useWifi();
  const network = networks?.find((n) => n.id === id);
  const [connecting, setConnecting] = useState(false);

  if (!network) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <Stack.Screen options={{ title: 'WiFi' }} />
        <Text style={[styles.empty, { color: c.textMuted }]}>This network is no longer set up in SESLogin.</Text>
      </View>
    );
  }

  const connect = async () => {
    setConnecting(true);
    try {
      const result = await connectToNetwork(network);
      const message =
        result === 'suggested'
          ? `${network.ssid} has been added. Android joins it when it’s in range; if it asks, allow Tally’s suggested networks.`
          : `This device is joining ${network.ssid}.`;
      if (Platform.OS === 'web') globalThis.alert?.(message);
      else Alert.alert('WiFi', message);
    } catch (e) {
      showError(`Couldn’t connect to ${network.ssid}`, e);
    } finally {
      setConnecting(false);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen options={{ title: network.title }} />
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <CopyField label="Network name (SSID)" value={network.ssid} c={c} />
        <View style={[styles.divider, { backgroundColor: c.border }]} />
        {network.security === 'nopass' ? (
          <View style={styles.field}>
            <View style={styles.fieldText}>
              <Text style={[styles.label, { color: c.textMuted }]}>Password</Text>
              <Text style={[styles.value, { color: c.textMuted }]}>None, this is an open network</Text>
            </View>
          </View>
        ) : (
          <CopyField label="Password" value={network.password} mono c={c} />
        )}
      </View>

      <View style={[styles.card, styles.qr, { backgroundColor: c.surface }]}>
        <View style={styles.qrFrame}>
          <QrCode value={wifiQrPayload(network)} size={220} />
        </View>
        <Text style={[styles.hint, { color: c.textMuted }]}>Scan with another phone’s camera to join.</Text>
      </View>

      {canConnect ? (
        <Pressable
          onPress={connect}
          disabled={connecting}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: c.accent, opacity: pressed || connecting ? 0.7 : 1 },
          ]}
        >
          {connecting ? (
            <ActivityIndicator color={c.accentText} />
          ) : (
            <Text style={[styles.buttonText, { color: c.accentText }]}>Connect this device</Text>
          )}
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  card: { borderRadius: 12, padding: 14 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fieldText: { flex: 1, gap: 4 },
  label: { fontSize: 13, fontWeight: '600' },
  value: { fontSize: 17 },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
  copied: { fontSize: 14, fontWeight: '600' },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 12 },
  qr: { alignItems: 'center', gap: 12 },
  // White behind the code in dark mode too, with a little extra quiet zone.
  qrFrame: { backgroundColor: '#FFFFFF', borderRadius: 8, padding: 8 },
  hint: { fontSize: 14, textAlign: 'center' },
  button: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  buttonText: { fontSize: 17, fontWeight: '600' },
});
