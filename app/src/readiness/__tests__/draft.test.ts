import { blocker, isAnswered, submission, suggestions, withFreshMedia } from '../draft';
import type { Draft, ReadinessStep } from '../types';

const step = (id: string, kind?: NonNullable<ReadinessStep['question']>['kind'], videoUrl?: string): ReadinessStep => ({
  id,
  title: id,
  body: '',
  reportProblem: true,
  question: kind ? { kind, prompt: null, required: true } : null,
  media: videoUrl
    ? [{ id: 'm', isVideo: true, fileName: null, width: null, height: null, imageUrl: null, fullUrl: null, videoUrl }]
    : [],
});

const media = {
  key: 'k',
  uri: 'file:///a.mp4',
  isVideo: true,
  contentType: 'video/mp4',
  byteSize: 1,
  filename: 'a',
  width: 1,
  height: 1,
};

const draft = (changes: Partial<Draft> = {}): Draft => ({
  key: 'run',
  instanceId: 'i',
  classId: 'c',
  className: 'HCV',
  equipmentIdentifier: ' SES59S ',
  check: {
    id: 'check',
    name: 'Pre-start',
    version: 3,
    steps: [step('where', 'LOCATION'), step('tyres'), step('fuel', 'FUEL')],
  },
  at: 0,
  answers: {},
  problems: {},
  staysOnline: null,
  ...changes,
});

describe('isAnswered', () => {
  it('takes either a typed place or a position', () => {
    expect(isAnswered(step('a', 'LOCATION'), { locationText: '  ' })).toBe(false);
    expect(isAnswered(step('a', 'LOCATION'), { locationText: 'Kiama' })).toBe(true);
    expect(isAnswered(step('a', 'LOCATION'), { position: { latitude: 1, longitude: 2, accuracy: 9 } })).toBe(true);
  });

  it('takes No, and nobody on board, as answers', () => {
    expect(isAnswered(step('a', 'YES_NO'), { yes: false })).toBe(true);
    expect(isAnswered(step('a', 'PASSENGERS'), { passengers: [] })).toBe(true);
    expect(isAnswered(step('a', 'PASSENGERS'), undefined)).toBe(false);
  });
});

describe('blocker', () => {
  it('stops at an unanswered question or a problem with no words', () => {
    expect(blocker(step('a', 'FUEL'), undefined, undefined)).toMatch(/Answer/);
    expect(blocker(step('a'), undefined, { description: ' ', media: [] })).toMatch(/problem/);
    expect(blocker(step('a'), undefined, undefined)).toBeNull();
  });
});

describe('submission', () => {
  it('sends answers and uploaded media, in step order', () => {
    const input = submission(
      draft({
        answers: { fuel: { fuelLevel: 'HALF' }, where: { locationText: ' Kiama ' } },
        problems: { tyres: { description: ' Flat ', media: [{ ...media, assetId: 'asset' }] } },
        staysOnline: false,
      }),
    );
    expect(input).toEqual({
      key: 'run',
      checkId: 'check',
      checkVersion: 3,
      equipmentIdentifier: 'SES59S',
      answers: [
        { stepId: 'where', locationText: 'Kiama' },
        { stepId: 'fuel', fuelLevel: 'HALF' },
      ],
      problems: [{ stepId: 'tyres', description: 'Flat', mediaIds: ['asset'] }],
      staysOnline: false,
    });
  });

  it('drops the answer about staying online once the problems are gone', () => {
    expect(submission(draft({ staysOnline: false })).staysOnline).toBeNull();
  });
});

describe('withFreshMedia', () => {
  it('takes new links but keeps the words of the version being done', () => {
    const mine = draft({
      check: { id: 'check', name: 'Pre-start', version: 1, steps: [step('old', undefined, 'expired')] },
    });
    const fresh = { id: 'check', name: 'Pre-start', version: 2, steps: [step('new', undefined, 'working')] };
    const { check } = withFreshMedia(mine, fresh);
    expect(check.version).toBe(1);
    expect(check.steps[0].title).toBe('old');
    expect(check.steps[0].media[0].videoUrl).toBe('working');
  });
});

describe('suggestions', () => {
  it('matches the start of any part of a name, leaving out those added', () => {
    const names = ['Alex Morgan', 'Morgan Lee', 'Sam Smith'];
    expect(suggestions(names, 'mor', [])).toEqual(['Alex Morgan', 'Morgan Lee']);
    expect(suggestions(names, 'mor', ['alex morgan'])).toEqual(['Morgan Lee']);
    expect(suggestions(names, ' ', [])).toEqual([]);
  });
});
