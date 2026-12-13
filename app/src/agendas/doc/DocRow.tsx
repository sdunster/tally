import type { ReactNode } from 'react';
import { StyleSheet, View, type AccessibilityActionEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { Palette } from '@/theme/colors';

import type { RowDrag } from './useRowDrag';

// One bullet of the agenda: its mark, its text, and what goes under it. Holding the text
// picks the row up, to drag it to another place or, let go where it was, for its menu.
export function DocRow({
  id,
  movable,
  drag,
  label,
  onAction,
  highlighted = false,
  children,
  under,
  c,
}: {
  id: string;
  movable: boolean;
  drag: RowDrag;
  // For a screen reader, which can't drag.
  label?: string;
  onAction?: (action: 'up' | 'down' | 'menu') => void;
  highlighted?: boolean;
  children: ReactNode;
  under?: ReactNode;
  c: Palette;
}) {
  const { offset, scrolled, begin, update, end } = drag;
  const lifted = drag.dragging?.key === id;
  const pan = usePanGesture({
    enabled: movable,
    activateAfterLongPress: 300,
    onActivate: () => {
      'worklet';
      scheduleOnRN(begin, id);
    },
    onUpdate: (e) => {
      'worklet';
      offset.set(e.translationY);
      scheduleOnRN(update, e.translationY, e.absoluteY);
    },
    onDeactivate: () => {
      'worklet';
      scheduleOnRN(end);
    },
  });
  const lift = useAnimatedStyle(() => ({
    transform: [{ translateY: lifted ? offset.get() + scrolled.get() : 0 }, { scale: lifted ? 1.02 : 1 }],
  }));

  return (
    <Animated.View
      onLayout={(e) => drag.onRowLayout(id, e)}
      style={[
        styles.row,
        highlighted && { backgroundColor: c.surface },
        lifted && [styles.lifted, { backgroundColor: c.surface }],
        lift,
      ]}
    >
      <View style={[styles.mark, { backgroundColor: c.textMuted }]} />
      <View style={styles.body}>
        <GestureDetector gesture={pan}>
          <View
            collapsable={false}
            accessibilityLabel={label}
            accessibilityActions={
              movable && onAction
                ? [
                    { name: 'up', label: 'Move up' },
                    { name: 'down', label: 'Move down' },
                    { name: 'menu', label: 'More' },
                  ]
                : undefined
            }
            onAccessibilityAction={(e: AccessibilityActionEvent) =>
              onAction?.(e.nativeEvent.actionName as 'up' | 'down' | 'menu')
            }
          >
            {children}
          </View>
        </GestureDetector>
        {under}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, paddingVertical: 10, paddingHorizontal: 16 },
  lifted: {
    zIndex: 1,
    borderRadius: 12,
    boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
  },
  // Level with the first line of text.
  mark: { width: 6, height: 6, borderRadius: 3, marginTop: 8 },
  body: { flex: 1, gap: 8 },
});
