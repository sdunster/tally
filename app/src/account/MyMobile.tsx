import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useContactsSync } from '@/contacts/ContactsContext';
import { usePalette } from '@/theme/useTheme';

import { useAccountApi } from './api';

// The member's own mobile number, which everyone in their units can see. Saving it
// updates Contacts straight away, so their own card shows it.
export function MyMobile() {
  const c = usePalette();
  const api = useAccountApi();
  const { syncNow } = useContactsSync();
  // Null until loaded.
  const [saved, setSaved] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.myMobile().then(
      (mobile) => {
        if (cancelled) return;
        setSaved(mobile ?? '');
        setValue(mobile ?? '');
      },
      (e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Couldn’t load your mobile number.');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api]);

  const changed = saved !== null && value.trim() !== saved;
  const save = async () => {
    if (!changed || saving) return;
    setSaving(true);
    setError(null);
    try {
      await api.setMyMobile(value);
      setSaved(value.trim());
      setValue(value.trim());
      void syncNow();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t save your mobile number.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: c.textMuted }]}>YOUR MOBILE NUMBER</Text>
      <View style={[styles.row, { backgroundColor: c.surface }]}>
        {saved === null && !error ? (
          <ActivityIndicator color={c.accent} />
        ) : (
          <TextInput
            value={value}
            onChangeText={setValue}
            onSubmitEditing={save}
            placeholder="Add your mobile number"
            placeholderTextColor={c.textMuted}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            returnKeyType="done"
            maxLength={30}
            editable={saved !== null && !saving}
            accessibilityLabel="Your mobile number"
            style={[styles.input, { color: c.text }]}
          />
        )}
        {changed ? (
          <Pressable
            onPress={save}
            disabled={saving}
            accessibilityRole="button"
            accessibilityState={{ disabled: saving, busy: saving }}
            hitSlop={8}
          >
            <Text style={[styles.save, { color: saving ? c.textMuted : c.accent }]}>{saving ? 'Saving…' : 'Save'}</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={[styles.footnote, { color: error ? c.danger : c.textMuted }]}>
        {error ?? 'Everyone in your units can see this number. Leave it blank to keep it to yourself.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  title: { fontSize: 13, fontWeight: '600', paddingHorizontal: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 48,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 4 },
  save: { fontSize: 16, fontWeight: '600' },
  footnote: { fontSize: 13, paddingHorizontal: 14 },
});
