import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';

import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useJoinApi } from '@/join/hooks';
import { reloadUntilUnit } from '@/join/onboarding';
import { PrimaryButton } from '@/join/components/ui';
import { useLeaveOnboarding } from '@/join/navigation';
import { showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

// Make a new unit; the person making it is its admin.
export default function CreateUnit() {
  const c = usePalette();
  const api = useJoinApi();
  const { reloadCount } = useUnits();
  const leave = useLeaveOnboarding();
  const { instanceId } = useLocalSearchParams<{ instanceId: string }>();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      await api.createLocation(instanceId, name.trim());
      // The unit shows up in the user's list a moment after it is made.
      await reloadUntilUnit(reloadCount);
      leave(name.trim());
    } catch (e) {
      showError('Couldn’t create the unit', e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.content}>
      <Text style={[styles.text, { color: c.textMuted }]}>
        What is your unit called? You’ll be its admin, and can invite and approve other members from Profile › Unit
        Settings.
      </Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Unit name, e.g. Kiama Unit"
        placeholderTextColor={c.textMuted}
        autoCapitalize="words"
        returnKeyType="done"
        onSubmitEditing={() => name.trim() && void create()}
        accessibilityLabel="Unit name"
        style={[styles.input, { backgroundColor: c.surface, color: c.text }]}
      />
      <PrimaryButton title="Create unit" onPress={() => void create()} busy={busy} disabled={!name.trim()} />
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16 },
  text: { fontSize: 16 },
  input: { fontSize: 17, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14 },
});
