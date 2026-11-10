import { getItem, setItem } from './storage';

// The backends Tally can sign in to. Everyone uses prod, Tally's own API; developers
// (users with `isDev`) can turn on a picker for the sign-in screen from Profile. The
// SESLogin sites are the old backend, kept there while the move off it finishes. See
// "Environments" in README.md.
export type EnvironmentId = 'prod' | 'seslogin' | 'preprod' | 'qa' | 'test';

export type Environment = { id: EnvironmentId; label: string; issuer: string };

export const ENVIRONMENTS: Environment[] = [
  { id: 'prod', label: 'Prod', issuer: 'https://tally.sdunster.com' },
  { id: 'seslogin', label: 'SESLogin', issuer: 'https://seslogin.com' },
  { id: 'preprod', label: 'SESLogin preprod', issuer: 'https://preprod.seslogin.com' },
  { id: 'qa', label: 'SESLogin QA', issuer: 'https://qa.seslogin.com' },
  { id: 'test', label: 'SESLogin test', issuer: 'https://test.seslogin.com' },
];

const PROD = ENVIRONMENTS[0];

// Kept apart from the session, so both survive signing out.
const ENVIRONMENT_KEY = 'tally.environment';
const DEV_KEY = 'tally.environment.dev';
const PICKER_KEY = 'tally.environment.picker';

let current: Environment = PROD;

// The environment in use, read synchronously by the API configs. Prod until
// loadEnvironment() has run.
export function currentEnvironment(): Environment {
  return current;
}

// Restore the chosen environment, whether the last person to sign in was a developer, and
// whether the sign-in screen's picker has been turned on.
export async function loadEnvironment(): Promise<{ environment: Environment; isDev: boolean; pickerEnabled: boolean }> {
  const [id, dev, picker] = await Promise.all(
    [ENVIRONMENT_KEY, DEV_KEY, PICKER_KEY].map((key) => getItem(key).catch(() => null)),
  );
  current = ENVIRONMENTS.find((e) => e.id === id) ?? PROD;
  return { environment: current, isDev: dev === '1', pickerEnabled: picker === '1' };
}

export async function saveEnvironment(environment: Environment): Promise<void> {
  current = environment;
  await setItem(ENVIRONMENT_KEY, environment.id);
}

export async function saveIsDev(isDev: boolean): Promise<void> {
  await setItem(DEV_KEY, isDev ? '1' : '0');
}

export async function savePickerEnabled(enabled: boolean): Promise<void> {
  await setItem(PICKER_KEY, enabled ? '1' : '0');
}
