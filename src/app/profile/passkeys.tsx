import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';

import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { usePasskeysApi } from '@/passkeys/api';
import { passkeyDetail, type Passkey, type PasskeysApi } from '@/passkeys/types';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function PasskeyRow({
  passkey,
  api,
  c,
  last,
  onChanged,
}: {
  passkey: Passkey;
  api: PasskeysApi;
  c: Palette;
  last: boolean;
  onChanged: () => void;
}) {
  const [name, setName] = useState(passkey.name);

  const rename = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === passkey.name) {
      setName(passkey.name);
      return;
    }
    try {
      await api.rename(passkey.id, trimmed);
      onChanged();
    } catch (e) {
      setName(passkey.name);
      showError('Couldn’t rename the passkey', e);
    }
  };

  const remove = () =>
    confirm(
      `Delete “${passkey.name}”?`,
      passkey.signsInToSeslogin
        ? 'You won’t be able to sign in to Tally or SESLogin with it any more. You can still sign in with a code sent to your email.'
        : 'You won’t be able to sign in to Tally with it any more. You can still sign in with a code sent to your email.',
      'Delete',
      async () => {
        try {
          await api.remove(passkey.id);
          onChanged();
        } catch (e) {
          showError('Couldn’t delete the passkey', e);
        }
      },
      true,
    );

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: c.surface },
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
      ]}
    >
      <Ionicons name="key-outline" size={20} color={c.textMuted} />
      <View style={styles.rowText}>
        <TextInput
          value={name}
          onChangeText={setName}
          onSubmitEditing={rename}
          onBlur={rename}
          returnKeyType="done"
          maxLength={100}
          accessibilityLabel={`Rename ${passkey.name}`}
          style={[styles.input, { color: c.text }]}
        />
        <Text style={[styles.detail, { color: c.textMuted }]}>{passkeyDetail(passkey)}</Text>
        {passkey.signsInToSeslogin ? (
          <Text style={[styles.detail, { color: c.textMuted }]}>Also signs in to SESLogin</Text>
        ) : null}
      </View>
      <Pressable onPress={remove} accessibilityRole="button" accessibilityLabel={`Delete ${passkey.name}`} hitSlop={8}>
        <Ionicons name="trash-outline" size={20} color={c.danger} />
      </Pressable>
    </View>
  );
}

// The passkeys that sign the member in to Tally: rename them by editing the name, delete
// them, or add one on this device. Opened from Profile.
export default function Passkeys() {
  const c = usePalette();
  const api = usePasskeysApi();
  const [passkeys, setPasskeys] = useState<Passkey[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [adding, setAdding] = useState(false);

  const showResult = useCallback((loading: Promise<Passkey[]>) => {
    return loading.then(
      (list) => {
        setPasskeys(list);
        setError(null);
      },
      (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load your passkeys.'),
    );
  }, []);
  const load = useCallback(() => showResult(api.list()), [api, showResult]);

  useEffect(() => {
    void showResult(api.list());
  }, [api, showResult]);

  // Whether it was saved or not, the list may have changed (another try in the browser).
  const add = async () => {
    setAdding(true);
    try {
      await api.add();
    } catch (e) {
      showError('Couldn’t add a passkey', e);
    } finally {
      setAdding(false);
      void load();
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <KeyboardAwareScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {passkeys === null && !error ? <ActivityIndicator color={c.accent} style={styles.loading} /> : null}

      {error && passkeys === null ? (
        <View style={styles.center}>
          <Text style={[styles.hint, { color: c.textMuted }]}>{error}</Text>
          <Pressable onPress={() => void load()} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {passkeys ? (
        <View style={styles.section}>
          {passkeys.length ? (
            <View style={styles.group}>
              {passkeys.map((p, i) => (
                <PasskeyRow
                  // Keyed by name too, so the field shows a rename made elsewhere.
                  key={`${p.id}:${p.name}`}
                  passkey={p}
                  api={api}
                  c={c}
                  last={i === passkeys.length - 1}
                  onChanged={() => void load()}
                />
              ))}
            </View>
          ) : (
            <Text style={[styles.hint, { color: c.textMuted }]}>You have no passkeys yet.</Text>
          )}
          <Text style={[styles.hint, { color: c.textMuted }]}>
            A passkey signs you in to Tally with Face ID, your fingerprint or your screen lock instead of a code sent to
            your email. Tap a name to rename it.
          </Text>
        </View>
      ) : null}

      {passkeys ? (
        <View style={styles.section}>
          <View style={[styles.group, { backgroundColor: c.surface }]}>
            <Pressable
              onPress={add}
              disabled={adding}
              accessibilityRole="button"
              accessibilityState={{ disabled: adding, busy: adding }}
              style={({ pressed }) => [styles.addRow, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Ionicons name="add-circle" size={22} color={adding ? c.textMuted : c.accent} />
              <Text style={[styles.addLabel, { color: adding ? c.textMuted : c.accent }]}>
                {adding ? 'Adding…' : 'Add a passkey'}
              </Text>
            </Pressable>
          </View>
          <Text style={[styles.hint, { color: c.textMuted }]}>
            Opens SESLogin, which emails you a code to confirm it’s you, then saves a passkey on this device. If the
            code goes to your SESLogin email, the passkey signs in to SESLogin too.
          </Text>
        </View>
      ) : null}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 20 },
  loading: { marginTop: 24 },
  center: { alignItems: 'center', gap: 12, paddingTop: 24 },
  section: { gap: 6 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  rowText: { flex: 1, gap: 2 },
  input: { fontSize: 16, paddingVertical: 4 },
  detail: { fontSize: 13 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 14 },
  addLabel: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 13, marginHorizontal: 12, textAlign: 'left' },
});
