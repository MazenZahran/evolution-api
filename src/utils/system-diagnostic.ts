import { timingSafeEqual } from 'node:crypto';

import { ENGINE_RUN_ID, ENGINE_STARTED_AT } from './session-diagnostic';

/** A tenant token must never grant access to cross-tenant runtime diagnostics. */
export function isSystemKey(expected: unknown, provided: unknown): boolean {
  if (typeof expected !== 'string' || !expected || typeof provided !== 'string') return false;
  const wanted = Buffer.from(expected);
  const actual = Buffer.from(provided);
  return wanted.length === actual.length && timingSafeEqual(wanted, actual);
}

export async function dependencyProbe(check: (() => Promise<unknown>) | null, timeoutMs = 2000) {
  if (!check) return { status: 'disabled' };
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([
      Promise.resolve()
        .then(check)
        .then(
          () => ({ status: 'ok' }),
          () => ({ status: 'error' }),
        ),
      new Promise<{ status: string }>((resolve) => {
        timer = setTimeout(() => resolve({ status: 'timeout' }), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function systemDiagnostic(database: () => Promise<unknown>, redis: (() => Promise<unknown>) | null) {
  const [dbResult, redisResult] = await Promise.all([dependencyProbe(database), dependencyProbe(redis)]);
  return {
    version: 1,
    checked_at: new Date().toISOString(),
    engine_run_id: ENGINE_RUN_ID,
    engine_started_at: ENGINE_STARTED_AT,
    dependencies: { database: dbResult, redis: redisResult },
  };
}
