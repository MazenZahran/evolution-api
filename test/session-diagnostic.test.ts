import assert from 'node:assert/strict';
import test from 'node:test';

import { ConnectionRecovery } from '../src/utils/connection-recovery';
import { ENGINE_RUN_ID, ENGINE_STARTED_AT, sessionDiagnostic } from '../src/utils/session-diagnostic';

test('connection evidence has a stable engine identity and unique retry-safe event IDs', () => {
  const first = sessionDiagnostic('connected', 1, { state: 'open', paired: true });
  const second = sessionDiagnostic('disconnected', 2, { state: 'close', reason_code: 428 });
  assert.equal(first.engine_run_id, ENGINE_RUN_ID);
  assert.equal(second.engine_run_id, ENGINE_RUN_ID);
  assert.equal(first.engine_started_at, ENGINE_STARTED_AT);
  assert.notEqual(first.event_id, second.event_id);
  assert.equal(first.version, 1);
  assert.equal(second.reason_code, 428);
});

test('diagnostic envelopes exclude QR, credentials and arbitrary provider details', () => {
  const event = sessionDiagnostic('storage_read_failed', 4, {
    state: 'close',
    reason_code: 500,
    retryable: false,
    apikey: 'PRIVATE',
    qrcode: 'PRIVATE',
    exception: 'PRIVATE',
    ownerJid: 'PRIVATE',
  } as any);
  assert.equal(event.reason_code, 500);
  assert.equal(event.retryable, false);
  assert.equal(JSON.stringify(event).includes('PRIVATE'), false);
  assert.deepEqual(
    Object.keys(event).sort(),
    [
      'version',
      'event_id',
      'kind',
      'occurred_at',
      'engine_run_id',
      'engine_started_at',
      'sequence',
      'state',
      'reason_code',
      'retryable',
    ].sort(),
  );
});

test('invalid diagnostic fields cannot smuggle arbitrary strings into structured facts', () => {
  const event = sessionDiagnostic(
    'recovery_failed',
    'PRIVATE' as any,
    { state: 'PRIVATE', reason_code: NaN, attempt: -1, delay_ms: Infinity } as any,
  );
  assert.equal(JSON.stringify(event).includes('PRIVATE'), false);
  assert.equal('reason_code' in event, false);
  assert.equal('attempt' in event, false);
  assert.equal(event.sequence, 0);
});

test('recovery events describe scheduling and attempts, not protocol success before it occurs', async () => {
  const callbacks: Array<() => Promise<void>> = [];
  const events: string[] = [];
  const recovery = new ConnectionRecovery(
    () => true,
    async () => {},
    {
      set: (callback) => {
        callbacks.push(callback);
        return callback;
      },
      clear: () => {},
    },
    (kind) => {
      events.push(kind);
    },
  );
  recovery.schedule();
  await callbacks[0]();
  assert.deepEqual(events, ['recovery_scheduled', 'recovery_attempt']);
});

test('a failing diagnostics sink cannot stop saved-session recovery', async () => {
  const callbacks: Array<() => Promise<void>> = [];
  let calls = 0;
  const recovery = new ConnectionRecovery(
    () => true,
    async () => {
      calls++;
    },
    {
      set: (callback) => {
        callbacks.push(callback);
        return callback;
      },
      clear: () => {},
    },
    () => {
      throw new Error('logging unavailable');
    },
  );
  recovery.schedule();
  await callbacks[0]();
  assert.equal(calls, 1);
});
