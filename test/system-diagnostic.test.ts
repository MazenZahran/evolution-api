import assert from 'node:assert/strict';
import test from 'node:test';

import { ENGINE_RUN_ID } from '../src/utils/session-diagnostic';
import { dependencyProbe, isSystemKey, systemDiagnostic } from '../src/utils/system-diagnostic';

test('system diagnostics require the exact configured global key and fail closed', () => {
  assert.equal(isSystemKey('global', 'global'), true);
  for (const input of [undefined, null, '', 'tenant', 'global-other', ['global']]) {
    assert.equal(isSystemKey('global', input), false);
  }
  assert.equal(isSystemKey('', ''), false);
  assert.equal(isSystemKey(undefined, 'anything'), false);
});

test('dependency errors and disabled checks expose no raw details', async () => {
  assert.deepEqual(await dependencyProbe(null), { status: 'disabled' });
  assert.deepEqual(
    await dependencyProbe(async () => {
      throw new Error('PRIVATE');
    }),
    { status: 'error' },
  );
  assert.deepEqual(await dependencyProbe(async () => 'PRIVATE'), { status: 'ok' });
});

test('a hung dependency has a bounded observation without an unhandled later rejection', async () => {
  let reject: (error: Error) => void;
  const pending = new Promise((_, fail) => {
    reject = fail;
  });
  assert.deepEqual(await dependencyProbe(() => pending, 5), { status: 'timeout' });
  reject(new Error('PRIVATE'));
  await new Promise((resolve) => setImmediate(resolve));
});

test('the read-only runtime snapshot separates process identity from dependency health', async () => {
  const data = await systemDiagnostic(
    async () => 1,
    async () => {
      throw new Error('PRIVATE');
    },
  );
  assert.equal(data.engine_run_id, ENGINE_RUN_ID);
  assert.equal(data.dependencies.database.status, 'ok');
  assert.equal(data.dependencies.redis.status, 'error');
  assert.equal(JSON.stringify(data).includes('PRIVATE'), false);
  assert.equal(data.version, 1);
});
