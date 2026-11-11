import { getItem, setItem } from './storage';

// Which SESLogin site the Sign in tab uses while on the prod environment, a developer option (see "Environments" in
// README.md). Matches the API's `SesLoginTarget`; LOCAL is a SESLogin API on localhost:8000, for simulators only.
export type SesLoginTarget = 'PROD' | 'PREPROD' | 'QA' | 'TEST' | 'LOCAL';

export const SESLOGIN_TARGETS: { value: SesLoginTarget; label: string }[] = [
  { value: 'PROD', label: 'Prod' },
  { value: 'PREPROD', label: 'Preprod' },
  { value: 'QA', label: 'QA' },
  { value: 'TEST', label: 'Test' },
  { value: 'LOCAL', label: 'Local (localhost)' },
];

// Kept apart from the session, so it survives signing out.
const TARGET_KEY = 'tally.seslogin.target';

// The stored choice, or Prod when there is none, it's unknown, or it's Local on a real device (where localhost is
// nothing).
export function resolveSesLoginTarget(stored: string | null, simulator: boolean): SesLoginTarget {
  const target = SESLOGIN_TARGETS.find((t) => t.value === stored)?.value ?? 'PROD';
  return target === 'LOCAL' && !simulator ? 'PROD' : target;
}

export async function loadSesLoginTarget(simulator: boolean): Promise<SesLoginTarget> {
  return resolveSesLoginTarget(await getItem(TARGET_KEY).catch(() => null), simulator);
}

export async function saveSesLoginTarget(target: SesLoginTarget): Promise<void> {
  await setItem(TARGET_KEY, target);
}
