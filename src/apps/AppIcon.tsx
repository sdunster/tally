import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';

import type { MiniApp } from './registry';

// An app's icon at list size, as on the More grid.
export function AppIcon({ app, size = 30 }: { app: Pick<MiniApp, 'icon' | 'color'>; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.26,
        backgroundColor: app.color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={app.icon} size={size * 0.56} color="#FFFFFF" />
    </View>
  );
}
