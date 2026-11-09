import { Ionicons } from '@expo/vector-icons';
import type { SFSymbol } from 'expo-symbols';
import { Fragment, useRef, type ComponentProps } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/theme/colors';
import type { PhotoSource } from '@/uploads';

type IconName = ComponentProps<typeof Ionicons>['name'];

// `sf` is the icon in the native menu that iOS shows in place of the sheet. `dividerBefore`
// sets the option apart from the ones above it.
export type AddOption<S extends string = PhotoSource> = {
  source: S;
  label: string;
  icon: IconName;
  sf: SFSymbol;
  disabled?: boolean;
  dividerBefore?: boolean;
};

export const ADD_OPTIONS: AddOption[] = [
  { source: 'camera', label: 'Take photo', icon: 'camera', sf: 'camera' },
  { source: 'library', label: 'Choose from library', icon: 'images', sf: 'photo.on.rectangle' },
  { source: 'files', label: 'Choose file', icon: 'folder-open', sf: 'folder' },
];

export const CLIPBOARD_OPTION: AddOption = {
  source: 'clipboard',
  label: 'Paste from clipboard',
  icon: 'clipboard',
  sf: 'doc.on.clipboard',
};

// A bottom sheet of ways to add photos: the same on iOS and Android, where an action sheet
// holds fewer buttons. Choosing closes the sheet and calls onChoose once it has gone: on iOS
// a picker presented while the sheet is still dismissing never appears. `options` adds to or
// replaces the usual three.
export function AddPhotoMenu<S extends string = PhotoSource>({
  visible,
  onChoose,
  onClose,
  c,
  options = ADD_OPTIONS as AddOption<S>[],
}: {
  visible: boolean;
  onChoose: (source: S) => void;
  onClose: () => void;
  c: Palette;
  options?: AddOption<S>[];
}) {
  const chosen = useRef<S | null>(null);

  const choose = (source: S) => {
    onClose();
    // Modal's onDismiss only fires on iOS, and Android can show the picker straight away.
    if (Platform.OS === 'ios') chosen.current = source;
    else onChoose(source);
  };

  const dismissed = () => {
    const source = chosen.current;
    chosen.current = null;
    if (source) onChoose(source);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onDismiss={dismissed}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button">
        <View style={[styles.sheet, { backgroundColor: c.surface }]} accessibilityViewIsModal>
          {options.map((option) => (
            <Fragment key={option.source}>
              {option.dividerBefore ? <View style={[styles.divider, { backgroundColor: c.surfaceAlt }]} /> : null}
              <Pressable
                onPress={() => choose(option.source)}
                disabled={option.disabled}
                accessibilityRole="button"
                accessibilityState={{ disabled: !!option.disabled }}
                style={({ pressed }) => [
                  styles.option,
                  { borderColor: c.border, backgroundColor: pressed ? c.surfaceAlt : c.surface },
                ]}
              >
                <Ionicons name={option.icon} size={22} color={option.disabled ? c.textMuted : c.accent} />
                <Text style={[styles.label, { color: option.disabled ? c.textMuted : c.text }]}>{option.label}</Text>
              </Pressable>
            </Fragment>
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
  divider: { height: 8 },
  cancel: { alignItems: 'center', paddingVertical: 16 },
  label: { fontSize: 17 },
});
