import type { Answer, Draft, Problem, ReadinessCheck, ReadinessStep } from './types';

export const MAX_PROBLEM_MEDIA = 10;
export const MAX_SUBMISSION_MEDIA = 40;

export const FUEL_LEVELS = [
  { value: 'FULL', label: 'Full' },
  { value: 'THREE_QUARTERS', label: '3/4' },
  { value: 'HALF', label: '1/2' },
  { value: 'QUARTER', label: '1/4 or below' },
] as const;

export const needsFuel = (answer: Answer | undefined) =>
  answer?.fuelLevel === 'HALF' || answer?.fuelLevel === 'QUARTER';

// Whether a step's question has been answered. Nobody on board is an answer too.
export function isAnswered(step: ReadinessStep, answer: Answer | undefined): boolean {
  switch (step.question?.kind) {
    case 'FUEL':
      return !!answer?.fuelLevel;
    case 'LOCATION':
      return !!answer?.position || !!answer?.locationText?.trim();
    case 'PASSENGERS':
      return answer?.passengers !== undefined;
    case 'YES_NO':
      return answer?.yes !== undefined;
    default:
      return true;
  }
}

// What stops someone going on from a step, or null.
export function blocker(step: ReadinessStep, answer: Answer | undefined, problem: Problem | undefined): string | null {
  if (step.question?.required && !isAnswered(step, answer)) return 'Answer the question to go on.';
  if (problem && !problem.description.trim()) return 'Say what the problem is, or remove it.';
  return null;
}

// An answer in words, for the summary.
export function answerText(step: ReadinessStep, answer: Answer | undefined): string | null {
  if (!step.question || !answer || !isAnswered(step, answer)) return null;
  switch (step.question.kind) {
    case 'FUEL':
      return FUEL_LEVELS.find((l) => l.value === answer.fuelLevel)?.label ?? null;
    case 'LOCATION': {
      const text = answer.locationText?.trim();
      const shared = answer.position ? 'Your phone’s location' : null;
      return [text, shared].filter(Boolean).join(', ');
    }
    case 'PASSENGERS':
      return answer.passengers?.length ? answer.passengers.join(', ') : 'Nobody else';
    case 'YES_NO':
      return answer.yes ? 'Yes' : 'No';
  }
}

// The problems in the order of their steps.
export function problemsOf(draft: Draft): { step: ReadinessStep; at: number; problem: Problem }[] {
  return draft.check.steps.flatMap((step, at) => {
    const problem = draft.problems[step.id];
    return problem ? [{ step, at, problem }] : [];
  });
}

export const mediaCount = (draft: Draft) => problemsOf(draft).reduce((n, { problem }) => n + problem.media.length, 0);

// Links to photos and videos expire, so a resumed check takes them from the check as it is
// now. Its words stay as they were unless nothing has been saved since.
export function withFreshMedia(draft: Draft, fresh: ReadinessCheck): Draft {
  if (fresh.version === draft.check.version) return { ...draft, check: fresh };
  const links = new Map(fresh.steps.flatMap((s) => s.media).map((m) => [m.id, m]));
  const steps = draft.check.steps.map((s) => ({ ...s, media: s.media.map((m) => links.get(m.id) ?? m) }));
  return { ...draft, check: { ...draft.check, steps } };
}

// The `SubmitReadinessCheckInput` for a finished draft, once its photos and videos are uploaded.
export function submission(draft: Draft) {
  const problems = problemsOf(draft).map(({ step, problem }) => ({
    stepId: step.id,
    description: problem.description.trim(),
    mediaIds: problem.media.flatMap((m) => m.assetId ?? []),
  }));
  const answers = draft.check.steps.flatMap((step) => {
    const answer = draft.answers[step.id];
    if (!step.question || !answer || !isAnswered(step, answer)) return [];
    const { locationText, ...rest } = answer;
    const text = locationText?.trim();
    return [{ stepId: step.id, ...rest, ...(text ? { locationText: text } : {}) }];
  });
  return {
    key: draft.key,
    checkId: draft.check.id,
    checkVersion: draft.check.version,
    equipmentIdentifier: draft.equipmentIdentifier.trim(),
    answers,
    problems,
    staysOnline: problems.length > 0 ? draft.staysOnline : null,
  };
}

const MAX_SUGGESTIONS = 5;

// The names with a word starting with what's typed, leaving out those already added.
export function suggestions(names: string[], typed: string, added: string[]): string[] {
  const query = typed.trim().toLowerCase();
  if (!query) return [];
  const has = new Set(added.map((n) => n.toLowerCase()));
  return names
    .filter((name) => {
      const lower = name.toLowerCase();
      return !has.has(lower) && (lower.startsWith(query) || lower.includes(` ${query}`));
    })
    .slice(0, MAX_SUGGESTIONS);
}
