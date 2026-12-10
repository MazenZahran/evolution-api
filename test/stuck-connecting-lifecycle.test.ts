import assert from 'node:assert/strict';
import test from 'node:test';

import { isClosedSocketLogoutError, nextConnectingSince } from '../src/utils/instanceLifecycle';

test('connectingSince starts on paired connecting or 515 restart and does not reset on repeated checks', () => {
  const t1 = '2026-12-10T10:00:00.000Z';
  const t2 = '2026-12-10T10:02:00.000Z';

  // Unpaired connecting (waiting for QR) has no connectingSince
  assert.equal(nextConnectingSince(null, { state: 'connecting', paired: false, now: t1 }), null);

  // Paired 515 post-pairing restart records the start time
  const after515 = nextConnectingSince(null, { state: 'close', paired: true, statusReason: 515, now: t1 });
  assert.equal(after515, t1);

  // Subsequent connecting event preserves original start time rather than sliding it forward
  assert.equal(nextConnectingSince(after515, { state: 'connecting', paired: true, now: t2 }), t1);

  // Open clears connectingSince
  assert.equal(nextConnectingSince(after515, { state: 'open', paired: true, now: t2 }), null);

  // Terminal 401 clears connectingSince
  assert.equal(nextConnectingSince(after515, { state: 'close', paired: true, statusReason: 401, now: t2 }), null);
});

test('closed-socket logout detection matches socket-closed errors only', () => {
  assert.equal(isClosedSocketLogoutError(new Error('Connection Closed')), true);
  assert.equal(isClosedSocketLogoutError('Error: Connection Closed'), true);
  assert.equal(isClosedSocketLogoutError(new Error('WebSocket is not open')), true);
  assert.equal(isClosedSocketLogoutError(new Error('Network timeout')), false);
  assert.equal(isClosedSocketLogoutError(new Error('ECONNREFUSED')), false);
});
