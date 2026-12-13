import { Ionicons } from '@expo/vector-icons';
import { useRef, useState, type ComponentProps } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Palette } from '@/theme/colors';

export type SheetAction = {
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
};

export type SheetContent = { title: string; detail?: string | null; actions: SheetAction[] };

// A bottom sheet of things to do with what it names, the same on iOS and Android. Shown while
// `content` isn't null. Choosing closes it, then acts once it has gone: on iOS another sheet
// or screen presented while this one is still going never appears. `onClose` says whether
// something was chosen.
export function ActionSheet({
  content,
  onClose,
  c,
}: {
  content: SheetContent | null;
  onClose: (chose: boolean) => void;
  c: Palette;
}) {
  const insets = useSafeAreaInsets();
  const chosen = useRef<SheetAction | null>(null);
  // What was last shown stays while the sheet goes away.
  const [last, setLast] = useState(content);
  if (content && content !== last) setLast(content);
  const shown = content ?? last;

  const choose = (action: SheetAction) => {
    // Modal's onDismiss only fires on iOS, and elsewhere there is nothing to wait for.
    if (Platform.OS === 'ios') chosen.current = action;
    onClose(true);
    if (Platform.OS !== 'ios') action.onPress();
  };
  const dismissed = () => {
    const action = chosen.current;
    chosen.current = null;
    action?.onPress();
  };

  return (
    <Modal
      visible={content !== null}
      transparent
      animationType="fade"
      onRequestClose={() => onClose(false)}
      onDismiss={dismissed}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => onClose(false)}
          accessibilityLabel="Close"
          accessibilityRole="button"
        />
        <View
          style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: Math.max(insets.bottom, 12) }]}
          accessibilityViewIsModal
        >
          <View style={[styles.head, { borderColor: c.border }]}>
            <Text style={[styles.title, { color: c.text }]} numberOfLines={3} accessibilityRole="header">
              {shown?.title}
            </Text>
            {shown?.detail ? <Text style={[styles.detail, { color: c.textMuted }]}>{shown.detail}</Text> : null}
          </View>
          <ScrollView style={styles.actions} bounces={false}>
            {shown?.actions.map((action, i) => {
              const color = action.disabled ? c.textMuted : action.destructive ? c.danger : c.text;
              return (
                <Pressable
                  key={i}
                  onPress={() => choose(action)}
                  disabled={action.disabled}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !!action.disabled }}
                  style={({ pressed }) => [
                    styles.action,
                    { borderColor: c.border, backgroundColor: pressed ? c.surfaceAlt : c.surface },
                  ]}
                >
                  <Ionicons
                    name={action.icon}
                    size={22}
                    color={action.disabled || action.destructive ? color : c.accent}
                  />
                  <Text style={[styles.label, { color }]} numberOfLines={2}>
                    {action.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable onPress={() => onClose(false)} accessibilityRole="button" style={styles.cancel}>
            <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: '80%',
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    overflow: 'hidden',
  },
  head: { paddingHorizontal: 20, paddingVertical: 16, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 17, fontWeight: '600' },
  detail: { fontSize: 15 },
  actions: { flexGrow: 0 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingVertical: 15,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: { fontSize: 17, flex: 1 },
  cancel: { alignItems: 'center', paddingVertical: 15 },
});
