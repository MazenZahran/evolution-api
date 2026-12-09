import assert from 'node:assert/strict';
import test from 'node:test';

import { ConnectionRecovery } from '../src/utils/connection-recovery';

function clock() {
  const tasks: Array<{ callback: () => Promise<void>; delay: number; cancelled: boolean }> = [];
  return {
    tasks,
    timers: {
      set: (callback: () => Promise<void>, delay: number) => {
        const task = { callback, delay, cancelled: false };
        tasks.push(task);
        return task;
      },
      clear: (handle: unknown) => {
        (handle as { cancelled: boolean }).cancelled = true;
      },
    },
  };
}

test('failed saved-session reconnects back off without overlapping or blocking the caller', async () => {
  const fake = clock();
  let calls = 0;
  const recovery = new ConnectionRecovery(
    () => true,
    async () => {
      calls++;
      throw new Error('temporary storage outage');
    },
    fake.timers,
  );
  recovery.schedule();
  recovery.schedule();
  assert.equal(fake.tasks.length, 1);
  assert.equal(calls, 0);
  for (let index = 0; index < 7; index++) {
    const task = fake.tasks[index];
    assert.equal(task.delay, [1000, 2000, 4000, 8000, 16000, 30000, 30000][index]);
    await task.callback();
  }
  assert.equal(calls, 7);
  recovery.cancel();
  assert.equal(fake.tasks[7].cancelled, true);
});

test('a successful restore stops retries and the next outage starts at the first delay', async () => {
  const fake = clock();
  let calls = 0;
  const recovery = new ConnectionRecovery(
    () => true,
    async () => {
      calls++;
    },
    fake.timers,
  );
  recovery.schedule();
  await fake.tasks[0].callback();
  assert.equal(fake.tasks.length, 1);
  recovery.schedule();
  assert.equal(fake.tasks[1].delay, 1000);
  await fake.tasks[1].callback();
  assert.equal(calls, 2);
});

test('logout or instance removal cancels a pending retry even if its callback races the cancellation', async () => {
  const fake = clock();
  let calls = 0;
  const recovery = new ConnectionRecovery(
    () => true,
    async () => {
      calls++;
    },
    fake.timers,
  );
  recovery.schedule();
  recovery.cancel();
  assert.equal(fake.tasks[0].cancelled, true);
  await fake.tasks[0].callback();
  assert.equal(calls, 0);
});

test('a session already restored elsewhere or rejected by WhatsApp is not reconnected', async () => {
  const fake = clock();
  let eligible = true;
  const recovery = new ConnectionRecovery(
    () => eligible,
    async () => assert.fail('Unexpected reconnect'),
    fake.timers,
  );
  recovery.schedule();
  eligible = false;
  await fake.tasks[0].callback();
  recovery.schedule();
  assert.equal(fake.tasks.length, 1);
});

test('a cancelled old callback cannot clear the pending timer for a newer recovery', async () => {
  const fake = clock();
  let calls = 0;
  const recovery = new ConnectionRecovery(
    () => true,
    async () => {
      calls++;
    },
    fake.timers,
  );
  recovery.schedule();
  recovery.cancel();
  recovery.schedule();
  await fake.tasks[0].callback();
  recovery.schedule();
  assert.equal(fake.tasks.length, 2);
  await fake.tasks[1].callback();
  assert.equal(calls, 1);
});

test('cancelling an in-flight restore prevents its failure from restarting the retry loop', async () => {
  const fake = clock();
  let fail!: () => void;
  const barrier = new Promise<void>((_resolve, reject) => {
    fail = () => reject(new Error('outage'));
  });
  const recovery = new ConnectionRecovery(
    () => true,
    () => barrier,
    fake.timers,
  );
  recovery.schedule();
  const running = fake.tasks[0].callback();
  recovery.schedule();
  assert.equal(fake.tasks.length, 1);
  recovery.cancel();
  fail();
  await running;
  assert.equal(fake.tasks.length, 1);
});
