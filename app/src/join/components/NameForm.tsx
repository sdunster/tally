import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';

import { useJoinApi } from '../hooks';
import { PrimaryButton } from './ui';

// The first step for someone with no person in an organisation yet: the name their unit
// will see. `onDone` runs once it is saved.
export function NameForm({
  instanceId,
  instanceName,
  onDone,
}: {
  instanceId: string;
  instanceName: string;
  onDone: () => void;
}) {
  const c = usePalette();
  const api = useJoinApi();
  const { refreshProfile, user } = useAuth();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await api.createPerson(instanceId, name.trim());
      await refreshProfile();
      onDone();
    } catch (e) {
      showError('Couldn’t save your name', e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.form}>
      <Text style={[styles.title, { color: c.text }]}>Welcome to Tally</Text>
      <Text style={[styles.text, { color: c.textMuted }]}>
        {user?.email ? `You’re signed in as ${user.email}. ` : ''}What should your {instanceName} unit call you?
      </Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Your name"
        placeholderTextColor={c.textMuted}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        returnKeyType="done"
        onSubmitEditing={() => name.trim() && void save()}
        accessibilityLabel="Your name"
        style={[styles.input, { backgroundColor: c.surface, color: c.text }]}
      />
      <PrimaryButton title="Continue" onPress={() => void save()} busy={busy} disabled={!name.trim()} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16 },
  title: { fontSize: 28, fontWeight: '800' },
  text: { fontSize: 16 },
  input: { fontSize: 17, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14 },
});
