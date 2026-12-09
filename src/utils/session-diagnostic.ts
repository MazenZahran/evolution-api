import { randomUUID } from 'node:crypto';

export const ENGINE_RUN_ID = randomUUID();
export const ENGINE_STARTED_AT = new Date(Date.now() - process.uptime() * 1000).toISOString();
export const SESSION_DIAGNOSTICS_VERSION = 1;
export const SESSION_DIAGNOSTIC_KINDS = [
  'connected',
  'connecting',
  'disconnected',
  'pairing_restart',
  'qr_ready',
  'storage_read_failed',
  'storage_write_failed',
  'storage_recovered',
  'restore_failed',
  'recovery_scheduled',
  'recovery_attempt',
  'recovery_failed',
] as const;
export type SessionDiagnosticKind = (typeof SESSION_DIAGNOSTIC_KINDS)[number];
export type SessionDiagnosticFacts = {
  state?: string;
  reason_code?: number;
  attempt?: number;
  delay_ms?: number;
  paired?: boolean;
  retryable?: boolean;
};

/** Never spread provider objects: this envelope may be retained for support. */
export function sessionDiagnostic(kind: SessionDiagnosticKind, sequence: number, facts: SessionDiagnosticFacts = {}) {
  if (!SESSION_DIAGNOSTIC_KINDS.includes(kind)) throw new Error('Unsupported connection diagnostic');
  const event: Record<string, unknown> = {
    version: SESSION_DIAGNOSTICS_VERSION,
    event_id: randomUUID(),
    kind,
    occurred_at: new Date().toISOString(),
    engine_run_id: ENGINE_RUN_ID,
    engine_started_at: ENGINE_STARTED_AT,
    sequence: Number.isSafeInteger(sequence) && sequence >= 0 ? sequence : 0,
  };
  if (['open', 'connecting', 'close', 'closed'].includes(facts.state)) event.state = facts.state;
  for (const [key, max] of Object.entries({ reason_code: 9999, attempt: 100000, delay_ms: 300000 })) {
    if (Number.isInteger(facts[key]) && facts[key] >= 0 && facts[key] <= max) event[key] = facts[key];
  }
  for (const key of ['paired', 'retryable']) {
    if (typeof facts[key] === 'boolean') event[key] = facts[key];
  }
  return event;
}
