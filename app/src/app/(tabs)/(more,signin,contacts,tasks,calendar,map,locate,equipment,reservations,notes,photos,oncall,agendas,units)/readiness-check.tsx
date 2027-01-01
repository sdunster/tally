import { router, Stack, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Keyboard, StyleSheet, Text, View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { PrimaryButton } from '@/join/components/ui';
import { useReadinessApi } from '@/readiness/api';
import { ProblemForm } from '@/readiness/components/ProblemForm';
import { Question } from '@/readiness/components/Question';
import { StepMediaList } from '@/readiness/components/StepMediaList';
import { Summary } from '@/readiness/components/Summary';
import { FullMessage, SecondaryButton } from '@/readiness/components/ui';
import {
  blocker,
  MAX_PROBLEM_MEDIA,
  MAX_SUBMISSION_MEDIA,
  mediaCount,
  problemsOf,
  withFreshMedia,
} from '@/readiness/draft';
import { pickProblemMedia, type MediaSource } from '@/readiness/media';
import { readDraft, saveDraft } from '@/readiness/store';
import type { Answer, Draft, Problem, ProblemMedia } from '@/readiness/types';
import { useUploads } from '@/readiness/useUploads';
import { useTabBar } from '@/tabs/TabBarContext';
import { confirm, showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';

// About how tall Back and Next are, to keep what's being typed in clear of them.
const FOOTER_HEIGHT = 76;

// The check in progress, a step at a time, then its summary. It's saved on the phone at each
// change, so leaving it, or failing to send it, loses nothing.
export default function ReadinessCheckScreen() {
  const c = usePalette();
  const db = useSQLiteContext();
  const api = useReadinessApi();
  const insets = useSafeAreaInsets();
  const { setTabBarHidden } = useTabBar();
  // Undefined until read.
  const [draft, setDraft] = useState<Draft | null | undefined>(undefined);
  const [warning, setWarning] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  // Changes come from uploads too, so they're made to the latest draft, not the one showing.
  const latest = useRef<Draft | null>(null);
  const change = useCallback(
    (update: (draft: Draft) => Draft) => {
      if (!latest.current) return;
      latest.current = update(latest.current);
      setDraft(latest.current);
      saveDraft(db, latest.current).catch(() => {});
    },
    [db],
  );
  const changeProblem = useCallback(
    (stepId: string, update: (problem: Problem) => Problem) =>
      change((d) => {
        const problem = d.problems[stepId];
        return problem ? { ...d, problems: { ...d.problems, [stepId]: update(problem) } } : d;
      }),
    [change],
  );

  const onUploaded = useCallback(
    (key: string, assetId: string) =>
      change((d) => ({
        ...d,
        problems: Object.fromEntries(
          Object.entries(d.problems).map(([id, problem]) => [
            id,
            { ...problem, media: problem.media.map((m) => (m.key === key ? { ...m, assetId } : m)) },
          ]),
        ),
      })),
    [change],
  );
  const { states, upload } = useUploads(api, onUploaded);

  useEffect(() => {
    let cancelled = false;
    // Links to photos and videos last an hour, so they're fetched again on coming back.
    const refresh = () => {
      const checkId = latest.current?.check.id;
      if (!checkId) return;
      api.check(checkId).then(
        (fresh) => {
          if (fresh && !cancelled) change((d) => withFreshMedia(d, fresh));
        },
        () => {},
      );
    };
    readDraft(db)
      .catch(() => null)
      .then((stored) => {
        if (cancelled) return;
        latest.current = stored;
        setDraft(stored);
        refresh();
        // Anything that didn't finish uploading last time.
        for (const { problem } of stored ? problemsOf(stored) : [])
          for (const m of problem.media) upload(stored!.instanceId, m).catch(() => {});
      });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [api, db, change, upload]);

  const at = draft?.at ?? 0;
  const go = useCallback(
    (to: number) => {
      Keyboard.dismiss();
      setWarning(null);
      setSendError(null);
      change((d) => ({ ...d, at: to }));
    },
    [change],
  );

  useFocusEffect(
    useCallback(() => {
      // Back and Next take the tab bar's place.
      setTabBarHidden(true);
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        if (sent !== null || at === 0) return false;
        if (!sending) go(at - 1);
        return true;
      });
      return () => {
        setTabBarHidden(false);
        back.remove();
      };
    }, [setTabBarHidden, at, go, sending, sent]),
  );

  if (sent !== null) {
    return (
      <FullMessage text={`Your check of ${sent} has been submitted. Thank you.`}>
        <Stack.Screen options={{ title: 'Submitted', headerBackVisible: false, gestureEnabled: false }} />
        <View style={styles.done}>
          <PrimaryButton title="Done" onPress={() => router.dismissTo('/readiness')} />
        </View>
      </FullMessage>
    );
  }
  if (!draft) return <FullMessage text={draft === null ? 'There’s no check in progress.' : null} />;

  const { steps } = draft.check;
  const step = steps.at(at);
  const problem = step && draft.problems[step.id];

  const setAnswer = (answer: Answer | undefined) => {
    setWarning(null);
    change((d) => {
      const { [step!.id]: _, ...rest } = d.answers;
      return { ...d, answers: answer ? { ...rest, [step!.id]: answer } : rest };
    });
  };
  const setProblem = (next: Problem | undefined) => {
    setWarning(null);
    change((d) => {
      const { [step!.id]: _, ...rest } = d.problems;
      return { ...d, problems: next ? { ...rest, [step!.id]: next } : rest };
    });
  };

  const pick = async (source: MediaSource) => {
    const stepId = step!.id;
    const room = Math.min(MAX_PROBLEM_MEDIA - (problem?.media.length ?? 0), MAX_SUBMISSION_MEDIA - mediaCount(draft));
    try {
      const picked = await pickProblemMedia(source, room);
      changeProblem(stepId, (p) => ({ ...p, media: [...p.media, ...picked] }));
      // A failure shows on the photo, and submitting tries again.
      for (const m of picked) upload(draft.instanceId, m).catch(() => {});
    } catch (e) {
      showError('Couldn’t add it', e);
    }
  };

  const next = () => {
    if (!step) return;
    const stop = blocker(step, draft.answers[step.id], problem);
    setWarning(stop);
    if (stop) return;
    if (problem && problem.media.length === 0) {
      confirm(
        'Go on without a photo or video?',
        'One makes the problem much quicker to understand and fix.',
        'Go on without',
        () => go(at + 1),
      );
      return;
    }
    go(at + 1);
  };

  const submit = async () => {
    const problems = problemsOf(draft);
    if (problems.length > 0 && draft.staysOnline === null) {
      setWarning('Say whether it can stay online first.');
      return;
    }
    // A later version of the app, or a cleared answer, can leave a step unfinished.
    const unfinished = steps.findIndex((s) => blocker(s, draft.answers[s.id], draft.problems[s.id]));
    if (unfinished >= 0) {
      go(unfinished);
      setWarning(blocker(steps[unfinished], draft.answers[steps[unfinished].id], draft.problems[steps[unfinished].id]));
      return;
    }
    setSending(true);
    setSendError(null);
    setWarning(null);
    try {
      await Promise.all(problems.flatMap((p) => p.problem.media).map((m) => upload(draft.instanceId, m)));
      await api.submit(latest.current!);
      latest.current = null;
      await saveDraft(db, null).catch(() => {});
      setSent(draft.equipmentIdentifier);
    } catch (e) {
      const why = e instanceof Error ? e.message : 'Something went wrong.';
      setSendError(`It hasn’t been submitted: ${why} Nothing has been lost, so you can try again.`);
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: c.background }]}>
      <Stack.Screen
        options={{ title: step ? `${draft.equipmentIdentifier}: ${at + 1} of ${steps.length}` : 'Summary' }}
      />
      <KeyboardAwareScrollView
        // Each step starts at its top.
        key={step?.id ?? 'summary'}
        style={styles.screen}
        contentContainerStyle={styles.content}
        keyboardDismissMode="on-drag"
        bottomOffset={FOOTER_HEIGHT + 16}
      >
        {step ? (
          <>
            <Text style={[styles.title, { color: c.text }]} accessibilityRole="header">
              {step.title}
            </Text>
            {step.body ? <Text style={[styles.body, { color: c.text }]}>{step.body}</Text> : null}
            <StepMediaList media={step.media} />
            {step.question ? (
              <Question question={step.question} answer={draft.answers[step.id]} onChange={setAnswer} />
            ) : null}
            {problem ? (
              <ProblemForm
                problem={problem}
                uploads={states}
                canAdd={problem.media.length < MAX_PROBLEM_MEDIA && mediaCount(draft) < MAX_SUBMISSION_MEDIA}
                onDescription={(description) => {
                  setWarning(null);
                  changeProblem(step.id, (p) => ({ ...p, description }));
                }}
                onPick={pick}
                onRemoveMedia={(key) =>
                  changeProblem(step.id, (p) => ({ ...p, media: p.media.filter((m) => m.key !== key) }))
                }
                onRetry={(m: ProblemMedia) => void upload(draft.instanceId, m).catch(() => {})}
                onRemove={() => setProblem(undefined)}
              />
            ) : step.reportProblem ? (
              <SecondaryButton
                title="Report a problem"
                icon="alert-circle"
                color={c.danger}
                onPress={() => setProblem({ description: '', media: [] })}
              />
            ) : null}
          </>
        ) : (
          <Summary
            draft={draft}
            onOpen={(to) => {
              if (!sending) go(to);
            }}
            onStaysOnline={(staysOnline) => {
              setWarning(null);
              change((d) => ({ ...d, staysOnline }));
            }}
          />
        )}
      </KeyboardAwareScrollView>
      {/* Above the keyboard when it is open, without the space for the home indicator. */}
      <KeyboardStickyView offset={{ opened: Math.max(insets.bottom, 12) - 12 }}>
        <View
          style={[
            styles.footer,
            { backgroundColor: c.surface, borderColor: c.border, paddingBottom: Math.max(insets.bottom, 12) },
          ]}
        >
          {(warning ?? sendError) ? (
            <Text style={[styles.warning, { color: c.danger }]} accessibilityLiveRegion="assertive">
              {warning ?? sendError}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            {at > 0 ? (
              <View style={styles.button}>
                <SecondaryButton title="Back" onPress={() => go(at - 1)} disabled={sending} />
              </View>
            ) : null}
            <View style={styles.button}>
              {step ? (
                <PrimaryButton title="Next" onPress={next} />
              ) : (
                <PrimaryButton
                  title={sendError ? 'Try again' : 'Submit'}
                  onPress={() => void submit()}
                  busy={sending}
                />
              )}
            </View>
          </View>
        </View>
      </KeyboardStickyView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 16, paddingBottom: 32 },
  title: { fontSize: 26, fontWeight: '800' },
  body: { fontSize: 17, lineHeight: 25 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  warning: { fontSize: 15 },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  button: { flex: 1 },
  done: { alignSelf: 'stretch' },
});
