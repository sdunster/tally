import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { usePalette } from '@/theme/useTheme';

import { FUEL_LEVELS, needsFuel, suggestions } from '../draft';
import { GOOD_METRES, goodPosition } from '../fix';
import { useUnitMemberNames } from '../passengers';
import type { Answer, ReadinessStep } from '../types';
import { Choices, Notice, SecondaryButton } from './ui';

const YES_NO = [
  { value: true, label: 'Yes' },
  { value: false, label: 'No' },
] as const;

type Props = { answer: Answer | undefined; onChange: (answer: Answer | undefined) => void };

// What a step asks, and the answer so far.
export function Question({ question, ...props }: { question: NonNullable<ReadinessStep['question']> } & Props) {
  const c = usePalette();
  const { answer, onChange } = props;
  return (
    <View style={styles.question}>
      {question.prompt ? <Text style={[styles.prompt, { color: c.text }]}>{question.prompt}</Text> : null}
      {question.kind === 'FUEL' ? (
        <>
          <Choices options={FUEL_LEVELS} value={answer?.fuelLevel} onChange={(fuelLevel) => onChange({ fuelLevel })} />
          {needsFuel(answer) ? <Notice text="Please refuel now if you can, so it’s ready for the next crew." /> : null}
        </>
      ) : question.kind === 'YES_NO' ? (
        <Choices options={YES_NO} value={answer?.yes} onChange={(yes) => onChange({ yes })} />
      ) : question.kind === 'LOCATION' ? (
        <LocationQuestion {...props} />
      ) : (
        <PassengersQuestion {...props} />
      )}
    </View>
  );
}

function LocationQuestion({ answer, onChange }: Props) {
  const c = usePalette();
  const [finding, setFinding] = useState<{ metres: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const search = useRef<AbortController | null>(null);
  useEffect(() => () => search.current?.abort(), []);
  // What's typed while the phone is looking has to be kept.
  const latest = useRef(answer);
  useEffect(() => {
    latest.current = answer;
  });

  const find = async () => {
    const controller = new AbortController();
    search.current = controller;
    setError(null);
    setFinding({ metres: null });
    try {
      const position = await goodPosition((metres) => setFinding({ metres }), controller.signal);
      if (position) onChange({ ...latest.current, position });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your phone couldn’t find where it is. Type it instead.');
    }
    if (search.current === controller) setFinding(null);
  };
  const stop = () => {
    search.current?.abort();
    setFinding(null);
  };

  const position = answer?.position;
  return (
    <>
      <TextInput
        value={answer?.locationText ?? ''}
        onChangeText={(locationText) => onChange({ ...answer, locationText })}
        placeholder="Unit or place"
        placeholderTextColor={c.textMuted}
        accessibilityLabel="Where it is"
        maxLength={300}
        style={[styles.input, { color: c.text, backgroundColor: c.surface, borderColor: c.border }]}
      />
      {position ? (
        <View style={styles.line}>
          <Ionicons name="location" size={22} color={c.success} />
          <Text style={[styles.grow, { color: c.text }]}>
            Your location is added
            {position.accuracy === null ? '' : `, to within ${Math.ceil(position.accuracy)} m`}
          </Text>
          <Pressable
            onPress={() => onChange({ ...answer, position: undefined })}
            accessibilityRole="button"
            hitSlop={8}
          >
            <Text style={[styles.link, { color: c.danger }]}>Remove</Text>
          </Pressable>
        </View>
      ) : finding ? (
        <View style={styles.line} accessibilityLiveRegion="polite">
          <ActivityIndicator color={c.accent} />
          <Text style={[styles.grow, { color: c.textMuted }]}>
            {finding.metres === null
              ? 'Finding where you are…'
              : `Within ${Math.ceil(finding.metres)} m so far. Waiting for ${GOOD_METRES} m or better…`}
          </Text>
          <Pressable onPress={stop} accessibilityRole="button" hitSlop={8}>
            <Text style={[styles.link, { color: c.accent }]}>Cancel</Text>
          </Pressable>
        </View>
      ) : (
        <SecondaryButton title="Share my location" icon="locate" onPress={() => void find()} />
      )}
      {error ? <Text style={{ color: c.danger, fontSize: 15 }}>{error}</Text> : null}
    </>
  );
}

function PassengersQuestion({ answer, onChange }: Props) {
  const c = usePalette();
  const names = useUnitMemberNames();
  const [typed, setTyped] = useState('');
  const added = answer?.passengers ?? [];

  const add = (name: string) => {
    const trimmed = name.trim();
    setTyped('');
    if (trimmed && !added.includes(trimmed)) onChange({ passengers: [...added, trimmed] });
  };
  const remove = (name: string) => {
    const rest = added.filter((n) => n !== name);
    onChange(rest.length > 0 ? { passengers: rest } : undefined);
  };

  return (
    <>
      {added.map((name) => (
        <View key={name} style={[styles.person, { backgroundColor: c.surface }]}>
          <Text style={[styles.grow, { color: c.text }]}>{name}</Text>
          <Pressable
            onPress={() => remove(name)}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${name}`}
            hitSlop={8}
          >
            <Ionicons name="close-circle" size={24} color={c.textMuted} />
          </Pressable>
        </View>
      ))}
      <View style={styles.line}>
        <TextInput
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={() => add(typed)}
          submitBehavior="submit"
          placeholder="Add a name"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="Add a name"
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={100}
          style={[styles.input, styles.grow, { color: c.text, backgroundColor: c.surface, borderColor: c.border }]}
        />
        <SecondaryButton title="Add" onPress={() => add(typed)} disabled={!typed.trim()} />
      </View>
      {suggestions(names, typed, added).map((name) => (
        <Pressable
          key={name}
          onPress={() => add(name)}
          accessibilityRole="button"
          accessibilityLabel={`Add ${name}`}
          style={({ pressed }) => [styles.person, { backgroundColor: pressed ? c.surfaceAlt : c.surface }]}
        >
          <Ionicons name="person-add" size={20} color={c.accent} />
          <Text style={[styles.grow, { color: c.text }]}>{name}</Text>
        </Pressable>
      ))}
      {added.length === 0 && !typed ? (
        <Choices
          options={[{ value: true, label: 'Nobody else' }]}
          value={answer?.passengers ? true : null}
          onChange={() => onChange({ passengers: [] })}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  question: { gap: 12 },
  prompt: { fontSize: 18, fontWeight: '600' },
  input: { minHeight: 50, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 17 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1, fontSize: 16 },
  link: { fontSize: 16, fontWeight: '600' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, padding: 14 },
});
