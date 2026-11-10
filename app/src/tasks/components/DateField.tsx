import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet, Text, useColorScheme } from 'react-native';

import { usePalette } from '@/theme/useTheme';

import { dateToDay, dayToDate, formatDay } from '../dates';

type Props = { value: string; onChange: (day: string) => void; label: string };

// A day picker: iOS's compact inline picker, or a button that opens Android's dialog.
// The web preview uses DateField.web.tsx.
export function DateField({ value, onChange, label }: Props) {
  const c = usePalette();
  const scheme = useColorScheme();

  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        value={dayToDate(value)}
        mode="date"
        display="compact"
        accentColor={c.accent}
        themeVariant={scheme === 'dark' ? 'dark' : 'light'}
        accessibilityLabel={label}
        onValueChange={(_event, date) => onChange(dateToDay(date))}
      />
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${formatDay(value)}`}
      onPress={() =>
        DateTimePickerAndroid.open({
          value: dayToDate(value),
          mode: 'date',
          onValueChange: (_event, date) => onChange(dateToDay(date)),
        })
      }
      style={({ pressed }) => [styles.button, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={{ color: c.text, fontSize: 16 }}>{formatDay(value)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
});
