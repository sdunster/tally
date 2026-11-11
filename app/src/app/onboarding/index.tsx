import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useRefreshWhileVisible } from '@/join/hooks';
import { NameForm } from '@/join/components/NameForm';
import { ChoiceRow } from '@/join/components/ui';
import { chooseStep } from '@/join/onboarding';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

// Where onboarding starts: choose the organisation (if several), give a name (if new), then
// choose how to get into a unit.
export default function Onboarding() {
  const c = usePalette();
  const { onboarding, refreshProfile, logout } = useAuth();
  const { reload } = useUnits();
  const { instanceId } = useLocalSearchParams<{ instanceId?: string }>();
  const step = chooseStep(onboarding, instanceId);

  // A request approved elsewhere shows up as a unit.
  useRefreshWhileVisible(async () => {
    await Promise.all([refreshProfile(), reload()]);
  });

  if (step.kind === 'name') {
    return (
      <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.content}>
        <NameForm instanceId={step.entry.instance.id} instanceName={step.entry.instance.name} onDone={() => {}} />
      </KeyboardAwareScrollView>
    );
  }

  if (step.kind === 'none') {
    return (
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
      >
        <Text style={[styles.title, { color: c.text }]}>You’re not in a unit yet</Text>
        <Text style={[styles.text, { color: c.textMuted }]}>
          Your email address can’t sign up to Tally by itself. Ask an administrator of your unit to invite you, then
          sign in with the address the invitation was sent to.
        </Text>
        <Pressable onPress={() => void logout()} accessibilityRole="button" hitSlop={8}>
          <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>Log out</Text>
        </Pressable>
      </ScrollView>
    );
  }

  if (step.kind === 'pick') {
    return (
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
      >
        <Text style={[styles.title, { color: c.text }]}>Which organisation?</Text>
        <View style={[styles.group, { backgroundColor: c.surface }]}>
          {step.entries.map((e, i) => (
            <ChoiceRow
              key={e.instance.id}
              icon="business"
              title={e.instance.name}
              last={i === step.entries.length - 1}
              onPress={() => router.setParams({ instanceId: e.instance.id })}
            />
          ))}
        </View>
      </ScrollView>
    );
  }

  const { entry } = step;
  const params = { instanceId: entry.instance.id };
  const waiting = entry.joinRequests.length;
  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Text style={[styles.title, { color: c.text }]}>Join your unit</Text>
      <Text style={[styles.text, { color: c.textMuted }]}>
        Hi {entry.person?.name}. Tally works around your unit’s tasks, notes, equipment and more. Choose how to get into{' '}
        {entry.instance.name === 'NSW SES' ? 'yours' : `a ${entry.instance.name} unit`}.
      </Text>
      <View style={[styles.group, { backgroundColor: c.surface }]}>
        <ChoiceRow
          icon="add-circle"
          title="Create a unit"
          subtitle="Set up your unit and become its admin."
          onPress={() => router.push({ pathname: '/onboarding/create', params })}
        />
        <ChoiceRow
          icon="people"
          title="Request to join a unit"
          subtitle="An admin of the unit approves you."
          onPress={() => router.push({ pathname: '/onboarding/request', params })}
        />
        <ChoiceRow
          icon="qr-code"
          title="Scan a QR code"
          subtitle="Join straight away with a code an admin shows you."
          last={waiting === 0}
          onPress={() => router.push({ pathname: '/onboarding/scan', params })}
        />
        {waiting > 0 ? (
          <ChoiceRow
            icon="time"
            title="Waiting for approval"
            subtitle={waiting === 1 ? '1 request' : `${waiting} requests`}
            last
            onPress={() => router.push({ pathname: '/onboarding/waiting', params })}
          />
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 16, paddingBottom: 48 },
  title: { fontSize: 28, fontWeight: '800' },
  text: { fontSize: 16 },
  group: { borderRadius: 12, overflow: 'hidden' },
});
