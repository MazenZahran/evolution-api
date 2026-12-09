import assert from 'node:assert/strict';
import test from 'node:test';

import { hasPairedCredentials, processBaileysAuthEvents } from '../src/utils/baileys-pairing-lifecycle';

test('a post-pairing restart waits for durable credentials before loading them again', async () => {
  const order: string[] = [];
  let finishSave!: () => void;
  const saved = new Promise<void>((resolve) => { finishSave = resolve; });
  let persisted = false;
  const processing = processBaileysAuthEvents(
    { 'creds.update': {}, 'connection.update': { connection: 'close' } },
    async () => {
      order.push('saving');
      await saved;
      persisted = true;
      order.push('saved');
    },
    async () => {
      assert.equal(persisted, true);
      order.push('restart');
    },
  );
  await Promise.resolve();
  assert.deepEqual(order, ['saving']);
  finishSave();
  await processing;
  assert.deepEqual(order, ['saving', 'saved', 'restart']);
});

test('a failed credential write cannot start a restart with missing credentials', async () => {
  let restarted = false;
  await assert.rejects(processBaileysAuthEvents(
    { 'creds.update': {}, 'connection.update': { connection: 'close' } },
    async () => { throw new Error('write failed'); },
    async () => { restarted = true; },
  ), /write failed/);
  assert.equal(restarted, false);
});

test('connection-only events continue to be handled and awaited', async () => {
  let handled = false;
  await processBaileysAuthEvents(
    { 'connection.update': { connection: 'open' } },
    () => { throw new Error('unexpected save'); },
    async () => { await Promise.resolve(); handled = true; },
  );
  assert.equal(handled, true);
});

test('an empty socket or a prepared phone number does not prove a QR scan was accepted', () => {
  assert.equal(hasPairedCredentials(), false);
  assert.equal(hasPairedCredentials({ registered: true }), false);
  assert.equal(hasPairedCredentials({ me: { id: '972597505029@s.whatsapp.net', name: 'test' } }), false);
});

test('successful QR credentials are recognized even without the phone-pairing registered flag', () => {
  assert.equal(hasPairedCredentials({
    registered: false,
    me: { id: '972597505029@s.whatsapp.net', name: 'test' },
    account: { accountSignature: new Uint8Array([1]) },
  }), true);
});
