import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { FormatAction } from '@/notes/markdown/edit';
import type { Palette } from '@/theme/colors';

type Icon = ComponentProps<typeof MaterialCommunityIcons>['name'];

const BUTTONS: { action: FormatAction; label: string; icon: Icon }[] = [
  { action: 'bold', label: 'Bold', icon: 'format-bold' },
  { action: 'italic', label: 'Italic', icon: 'format-italic' },
  { action: 'strike', label: 'Strikethrough', icon: 'format-strikethrough-variant' },
  { action: 'code', label: 'Inline code', icon: 'code-tags' },
  { action: 'heading', label: 'Heading', icon: 'format-header-pound' },
  { action: 'bullet', label: 'Bulleted list', icon: 'format-list-bulleted' },
  { action: 'numbered', label: 'Numbered list', icon: 'format-list-numbered' },
  { action: 'quote', label: 'Quote', icon: 'format-quote-close' },
  { action: 'codeBlock', label: 'Code block', icon: 'code-braces' },
  { action: 'link', label: 'Link', icon: 'link-variant' },
];

// The row of formatting buttons for the note's text. It only reports which was pressed.
export function FormatToolbar({ onAction, c }: { onAction: (action: FormatAction) => void; c: Palette }) {
  return (
    <View style={[styles.bar, { backgroundColor: c.surface, borderColor: c.border }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always">
        {BUTTONS.map(({ action, label, icon }) => (
          <Pressable
            key={action}
            onPress={() => onAction(action)}
            accessibilityRole="button"
            accessibilityLabel={label}
            hitSlop={2}
            style={({ pressed }) => [styles.button, { opacity: pressed ? 0.5 : 1 }]}
          >
            <MaterialCommunityIcons name={icon} size={24} color={c.text} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

// Tall enough to clear when the screen scrolls the caret above the keyboard.
export const TOOLBAR_HEIGHT = 44;

const styles = StyleSheet.create({
  bar: {
    height: TOOLBAR_HEIGHT,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  button: { width: 44, height: TOOLBAR_HEIGHT, alignItems: 'center', justifyContent: 'center' },
});
