import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { usePalette } from '@/theme/useTheme';

type Props = { value: Date; onChange: (value: Date) => void; label: string };

function merge(date: Date, time: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), time.getHours(), time.getMinutes());
}

// A date and time picker: iOS's compact inline picker, or two buttons that open Android's
// date and time dialogs. The web preview uses DateTimeField.web.tsx.
export function DateTimeField({ value, onChange, label }: Props) {
  const c = usePalette();
  const scheme = useColorScheme();

  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        value={value}
        mode="datetime"
        display="compact"
        accentColor={c.accent}
        themeVariant={scheme === 'dark' ? 'dark' : 'light'}
        accessibilityLabel={label}
        onValueChange={(_event, date) => onChange(date)}
      />
    );
  }

  const open = (mode: 'date' | 'time') =>
    DateTimePickerAndroid.open({
      value,
      mode,
      onValueChange: (_event, picked) => onChange(mode === 'date' ? merge(picked, value) : merge(value, picked)),
    });
  const button = (mode: 'date' | 'time', text: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${mode}: ${text}`}
      onPress={() => open(mode)}
      style={({ pressed }) => [styles.button, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={{ color: c.text, fontSize: 16 }}>{text}</Text>
    </Pressable>
  );

  return (
    <View style={styles.pair}>
      {button('date', value.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }))}
      {button('time', value.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }))}
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: 8 },
  button: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
});
