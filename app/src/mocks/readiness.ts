import type { ReadinessApi, ReadinessCheck, ReadinessStep } from '@/readiness/types';

// A stand-in for the readiness API, used with EXPO_PUBLIC_MOCK_AUTH=1. Submitting goes nowhere.

const delay = (ms = 200) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const step = (id: string, title: string, body: string, rest: Partial<ReadinessStep> = {}): ReadinessStep => ({
  id,
  title,
  body,
  reportProblem: true,
  question: null,
  media: [],
  ...rest,
});

const check: ReadinessCheck = {
  id: 'mock-check',
  name: 'Operational Readiness Check',
  version: 1,
  steps: [
    step('location', 'Where is the vehicle?', 'Enter the unit or place, or share your phone’s location.', {
      reportProblem: false,
      question: { kind: 'LOCATION', prompt: null, required: true },
    }),
    step('lights', 'Outside lights', 'Check that each light works and isn’t damaged.'),
    step('fuel', 'Fuel', 'Turn on the ignition and read the gauge.', {
      question: { kind: 'FUEL', prompt: 'How much fuel is there?', required: true },
    }),
    step('crew', 'Who is on board?', '', {
      reportProblem: false,
      question: { kind: 'PASSENGERS', prompt: null, required: true },
    }),
    step('drive', 'Test drive', 'Listen for odd noises and check the brakes.', {
      question: { kind: 'YES_NO', prompt: 'Did you take it for a test drive?', required: true },
    }),
  ],
};

const vehicle = { id: 'mock-class', name: 'HCV Gen 2', description: 'High clearance vehicle, generation 2' };

export const mockReadinessApi: ReadinessApi = {
  async classes() {
    await delay();
    return [vehicle];
  },
  async readinessClass(id) {
    await delay();
    if (id !== vehicle.id) return null;
    const { name, steps } = check;
    return {
      ...vehicle,
      instanceId: 'mock-instance',
      checks: [{ id: check.id, name, description: '', stepCount: steps.length }],
    };
  },
  async check(id) {
    await delay();
    return id === check.id ? check : null;
  },
  async upload(_instanceId, media, onProgress) {
    for (const progress of [0.3, 0.6, 1]) {
      await delay();
      onProgress(progress);
    }
    return `mock-${media.key}`;
  },
  async submit() {
    await delay();
  },
};
