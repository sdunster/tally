import { isSimulator } from './simulator';
import { getItem, setItem } from './storage';

// The Tally APIs the app can sign in to. Everyone uses prod; developers (users with
// `isDev`) can turn on a picker for the sign-in screen from Profile. See "Environments"
// in README.md.
export type EnvironmentId = 'prod' | 'preprod' | 'local';

export type Environment = {
  id: EnvironmentId;
  label: string;
  issuer: string;
  // Where the GraphQL API is, if it isn't at the issuer's /graphql.
  graphqlUrl?: string;
};

// Preprod runs the `preprod` branch's API on prod's data, to try a release before it
// reaches everyone.
export const ENVIRONMENTS: Environment[] = [
  { id: 'prod', label: 'Prod', issuer: 'https://tally.sdunster.com' },
  { id: 'preprod', label: 'Preprod', issuer: 'https://preprod.tally.sdunster.com' },
  // The API run on this computer with `make dev-local`, which serves GraphQL at its root. Only
  // a simulator can reach it: on a phone, localhost is the phone.
  ...(isSimulator
    ? [
        {
          id: 'local' as const,
          label: 'Local',
          issuer: 'http://localhost:8000',
          graphqlUrl: 'http://localhost:8000/',
        },
      ]
    : []),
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
// whether the sign-in screen's picker has been turned on. `retired` is true when the stored
// environment is one this version no longer has (such as the old SESLogin sites): it falls
// back to prod, and the session stored for it is no use there. That choice is forgotten, so
// it is true once.
export async function loadEnvironment(): Promise<{
  environment: Environment;
  isDev: boolean;
  pickerEnabled: boolean;
  retired: boolean;
}> {
  const [id, dev, picker] = await Promise.all(
    [ENVIRONMENT_KEY, DEV_KEY, PICKER_KEY].map((key) => getItem(key).catch(() => null)),
  );
  const found = ENVIRONMENTS.find((e) => e.id === id);
  current = found ?? PROD;
  const retired = id !== null && !found;
  if (retired) await setItem(ENVIRONMENT_KEY, PROD.id).catch(() => {});
  return { environment: current, isDev: dev === '1', pickerEnabled: picker === '1', retired };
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
