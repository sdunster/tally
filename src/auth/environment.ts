import { getItem, setItem } from './storage';

// The SESLogin sites Tally can sign in to. Everyone uses prod; developers (SESLogin users
// with `isDev`) can pick another on the sign-in screen. See "Environments" in README.md.
export type EnvironmentId = 'prod' | 'preprod' | 'qa' | 'test';

export type Environment = { id: EnvironmentId; label: string; issuer: string };

export const ENVIRONMENTS: Environment[] = [
  { id: 'prod', label: 'Prod', issuer: 'https://seslogin.com' },
  { id: 'preprod', label: 'Preprod', issuer: 'https://preprod.seslogin.com' },
  { id: 'qa', label: 'QA', issuer: 'https://qa.seslogin.com' },
  { id: 'test', label: 'Test', issuer: 'https://test.seslogin.com' },
];

const PROD = ENVIRONMENTS[0];

// Kept apart from the session, so both survive signing out.
const ENVIRONMENT_KEY = 'tally.environment';
const DEV_KEY = 'tally.environment.dev';

let current: Environment = PROD;

// The environment in use, read synchronously by the API configs. Prod until
// loadEnvironment() has run.
export function currentEnvironment(): Environment {
  return current;
}

// Restore the chosen environment, and whether the last person to sign in was a developer.
export async function loadEnvironment(): Promise<{ environment: Environment; isDev: boolean }> {
  const [id, dev] = await Promise.all([getItem(ENVIRONMENT_KEY).catch(() => null), getItem(DEV_KEY).catch(() => null)]);
  current = ENVIRONMENTS.find((e) => e.id === id) ?? PROD;
  return { environment: current, isDev: dev === '1' };
}

export async function saveEnvironment(environment: Environment): Promise<void> {
  current = environment;
  await setItem(ENVIRONMENT_KEY, environment.id);
}

export async function saveIsDev(isDev: boolean): Promise<void> {
  await setItem(DEV_KEY, isDev ? '1' : '0');
}
