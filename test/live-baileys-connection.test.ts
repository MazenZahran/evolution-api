import assert from 'node:assert/strict';
import { test } from 'node:test';

import { liveBaileysConnection } from '../src/utils/live-baileys-connection';

test('stale open state with a closed transport allows the existing connect route to reconnect', () => {
  const recorded = { state: 'open' as const, statusReason: 200 };
  const actual = liveBaileysConnection(recorded, false);
  assert.equal(actual.state, 'close');
  assert.equal(actual.statusReason, 428);
  assert.equal(recorded.state, 'open');
  assert.equal(recorded.statusReason, 200);
});

test('a missing client is not an open WhatsApp session', () => {
  assert.equal(liveBaileysConnection({ state: 'open' }, undefined).state, 'close');
});

test('an open socket and an open session preserve the connected result', () => {
  assert.deepEqual(liveBaileysConnection({ state: 'open', instance: 'test' }, true), {
    state: 'open', instance: 'test',
  });
});

test('an open socket alone does not promote a session that is still connecting', () => {
  assert.equal(liveBaileysConnection({ state: 'connecting' }, true).state, 'connecting');
});

test('logged-out or forbidden reasons are preserved rather than reclassified as a transport failure', () => {
  for (const statusReason of [401, 403]) {
    assert.deepEqual(liveBaileysConnection({ state: 'close', statusReason }, false), { state: 'close', statusReason });
  }
});
