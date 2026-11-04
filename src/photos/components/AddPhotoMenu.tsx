import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/theme/colors';
import type { PhotoSource } from '@/uploads';

type IconName = ComponentProps<typeof Ionicons>['name'];

export const ADD_OPTIONS: { source: PhotoSource; label: string; icon: IconName }[] = [
  { source: 'camera', label: 'Take photo', icon: 'camera' },
  { source: 'library', label: 'Choose from library', icon: 'images' },
  { source: 'files', label: 'Choose file', icon: 'folder-open' },
];

// A bottom sheet of ways to add photos: the same on iOS and Android, where an action sheet
// holds fewer buttons.
export function AddPhotoMenu({
  visible,
  onChoose,
  onClose,
  c,
}: {
  visible: boolean;
  onChoose: (source: PhotoSource) => void;
  onClose: () => void;
  c: Palette;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button">
        <View style={[styles.sheet, { backgroundColor: c.surface }]} accessibilityViewIsModal>
          {ADD_OPTIONS.map((option) => (
            <Pressable
              key={option.source}
              onPress={() => onChoose(option.source)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.option,
                { borderColor: c.border, backgroundColor: pressed ? c.surfaceAlt : c.surface },
              ]}
            >
              <Ionicons name={option.icon} size={22} color={c.accent} />
              <Text style={[styles.label, { color: c.text }]}>{option.label}</Text>
            </Pressable>
          ))}
          <Pressable onPress={onClose} accessibilityRole="button" style={styles.cancel}>
            <Text style={[styles.label, { color: c.accent, fontWeight: '600' }]}>Cancel</Text>
          </Pressable>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 24,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cancel: { alignItems: 'center', paddingVertical: 16 },
  label: { fontSize: 17 },
});
