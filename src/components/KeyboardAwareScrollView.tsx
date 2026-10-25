import type { ComponentProps } from 'react';
import type { ScrollViewProps } from 'react-native';
import { KeyboardAwareScrollView as BaseScrollView } from 'react-native-keyboard-controller';

type Props = ComponentProps<typeof BaseScrollView>;

// The scroll view for every screen with a text input. It scrolls the focused field into
// view above the keyboard, on iOS and Android alike, and starts below the stack header
// (which is see-through on iOS 26 and later, with content running under it).
export function KeyboardAwareScrollView(props: Props) {
  return (
    <BaseScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
      {...props}
    />
  );
}

// For a FlatList or SectionList with text inputs: `renderScrollComponent={renderKeyboardAwareScrollView}`.
export function renderKeyboardAwareScrollView(props: ScrollViewProps) {
  return <KeyboardAwareScrollView {...props} />;
}
