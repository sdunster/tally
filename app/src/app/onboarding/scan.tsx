import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useIsFocused } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { parseJoinToken } from '@/join/token';
import { usePalette } from '@/theme/useTheme';

// Scan a unit's join QR code with the camera. A Tally code goes on to the join screen, which
// asks before joining; anything else is ignored with a hint.
export default function ScanJoinCode() {
  const c = usePalette();
  const [permission, requestPermission] = useCameraPermissions();
  // Only one camera preview can be live, so it stops while another screen is on top.
  const focused = useIsFocused();
  const [handled, setHandled] = useState(false);
  const [notTally, setNotTally] = useState(false);

  if (!permission) return <View style={{ flex: 1, backgroundColor: c.background }} />;

  if (!permission.granted) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <Text style={[styles.text, { color: c.text }]}>
          Tally needs the camera to scan the QR code your unit’s admin shows you.
        </Text>
        {permission.canAskAgain ? (
          <Pressable onPress={() => void requestPermission()} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>Allow camera</Text>
          </Pressable>
        ) : (
          <Pressable onPress={() => void Linking.openSettings()} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>Open Settings</Text>
          </Pressable>
        )}
      </View>
    );
  }

  const onScanned = ({ data }: { data: string }) => {
    const token = parseJoinToken(data);
    if (!token) {
      setNotTally(true);
      return;
    }
    setHandled(true);
    router.push({ pathname: '/join', params: { token } });
    // Scan again if they come back from the join screen.
    setTimeout(() => setHandled(false), 1500);
  };

  return (
    <View style={[styles.fill, { backgroundColor: '#000000' }]}>
      {focused ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={handled ? undefined : onScanned}
        />
      ) : null}
      <View style={styles.overlay} pointerEvents="none">
        <Text style={styles.hint}>
          {notTally ? 'That isn’t a Tally join code.' : 'Point the camera at the QR code on your admin’s screen.'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  text: { fontSize: 16, textAlign: 'center' },
  overlay: { position: 'absolute', left: 0, right: 0, bottom: 56, alignItems: 'center', paddingHorizontal: 24 },
  hint: {
    color: '#FFFFFF',
    fontSize: 16,
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    overflow: 'hidden',
  },
});
