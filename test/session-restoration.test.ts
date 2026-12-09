import assert from 'node:assert/strict';
import test from 'node:test';

import { CacheService } from '../src/api/services/cache.service';
import { RedisCache } from '../src/cache/rediscache';
import { readCredentialRecord } from '../src/utils/read-credential-record';
import { restoreSavedInstance } from '../src/utils/restore-saved-instance';
import { AuthStateProvider } from '../src/utils/use-multi-file-auth-state-provider-files';
import { useMultiFileAuthStateRedisDb } from '../src/utils/use-multi-file-auth-state-redis-db';

// Construct only the cache adapter, with an in-memory fake Redis transport.
// Never construct RedisCache normally: that would request a real connection.
function redisStorage(overrides: Record<string, unknown> = {}) {
  const records = new Map<string, string>();
  let writes = 0;
  const client = {
    hGet: async (key: string, field: string) => records.get(`${key}/${field}`) ?? null,
    hSet: async (key: string, field: string, value: string) => {
      writes++;
      records.set(`${key}/${field}`, value);
      return 1;
    },
    ...overrides,
  };
  const adapter = Object.assign(Object.create(RedisCache.prototype), {
    client,
    conf: { PREFIX_KEY: 'test' },
    module: 'sessions',
  });
  return { cache: new CacheService(adapter), records, writes: () => writes };
}

test('a transient Redis credential read failure does not initialize or overwrite a fresh identity', async () => {
  const storage = redisStorage({
    hGet: async () => {
      throw new Error('PRIVATE password');
    },
  });
  await assert.rejects(useMultiFileAuthStateRedisDb('tenant-a', storage.cache), {
    message: 'Failed to load WhatsApp credentials',
  });
  assert.equal(storage.writes(), 0);
});

test('a Redis credential write failure reaches the caller through both cache layers', async () => {
  const storage = redisStorage({
    hSet: async () => {
      throw new Error('PRIVATE password');
    },
  });
  const auth = await useMultiFileAuthStateRedisDb('tenant-a', storage.cache);
  await assert.rejects(auth.saveCreds(), { message: 'Failed to persist WhatsApp credentials' });
});

test('saved credentials preserve their binary keys and identity after a simulated restart', async () => {
  const storage = redisStorage();
  const first = await useMultiFileAuthStateRedisDb('tenant-a', storage.cache);
  first.state.creds.me = { id: 'test@s.whatsapp.net', name: 'test' };
  await first.saveCreds();
  const restored = await useMultiFileAuthStateRedisDb('tenant-a', storage.cache);
  assert.deepEqual(restored.state.creds.noiseKey, first.state.creds.noiseKey);
  assert.equal(restored.state.creds.me.id, first.state.creds.me.id);
  const other = await useMultiFileAuthStateRedisDb('tenant-b', storage.cache);
  assert.equal(other.state.creds.me, undefined);
});

test('corrupt or empty Redis credentials cannot masquerade as a missing session', async () => {
  for (const raw of ['', 'invalid JSON', JSON.stringify('null'), JSON.stringify('[]')]) {
    const storage = redisStorage({ hGet: async () => raw });
    await assert.rejects(useMultiFileAuthStateRedisDb('tenant-a', storage.cache), {
      message: 'Failed to load WhatsApp credentials',
    });
    assert.equal(storage.writes(), 0);
  }
});

test('a disabled cache cannot be used as a successful credential store', async () => {
  const cache = new CacheService(null);
  await assert.rejects(cache.hGet('tenant', 'creds'), { message: 'Failed to load WhatsApp credentials' });
  await assert.rejects(cache.hSet('tenant', 'creds', {}), { message: 'Failed to persist WhatsApp credentials' });
  assert.equal(await cache.hGet('tenant', 'unrelated'), null);
});

test('only an absent database record is treated as a missing identity', async () => {
  assert.equal(await readCredentialRecord(async () => null), null);
  await assert.rejects(
    readCredentialRecord(async () => {
      throw new Error('PRIVATE database URI');
    }),
    {
      message: 'Failed to load WhatsApp credentials',
    },
  );
  for (const creds of ['invalid JSON', 'null', '[]', JSON.stringify('null'), JSON.stringify('broken')]) {
    await assert.rejects(
      readCredentialRecord(async () => ({ creds })),
      {
        message: 'Failed to load WhatsApp credentials',
      },
    );
  }
});

test('both existing database encodings remain readable', async () => {
  const credentials = { me: { id: 'test@s.whatsapp.net' } };
  assert.deepEqual(await readCredentialRecord(async () => ({ creds: JSON.stringify(credentials) })), credentials);
  const twiceEncoded = await readCredentialRecord(async () => ({ creds: JSON.stringify(JSON.stringify(credentials)) }));
  assert.deepEqual(JSON.parse(twiceEncoded), credentials);
});

test('file-provider failures are distinct from a genuinely missing credential file', async () => {
  const outage = new AuthStateProvider({
    create: async () => [{ status: 200 }],
    read: async () => [{ status: 503 }, new Error('PRIVATE provider URL')],
  } as any);
  await assert.rejects(outage.authStateProvider('tenant'), { message: 'Failed to load WhatsApp credentials' });
  const missing = new AuthStateProvider({
    create: async () => [{ status: 409 }, new Error('Already exists')],
    read: async () => [{ status: 404 }, new Error('Not found')],
  } as any);
  const auth = await missing.authStateProvider('tenant');
  assert.ok(auth.state.creds.noiseKey);
});

test('a saved instance is visible before startup reconnect finishes and startup awaits it', async () => {
  const registry = new Map();
  const instance = { id: 'one' };
  let complete!: () => void;
  const barrier = new Promise<void>((resolve) => {
    complete = resolve;
  });
  let finished = false;
  const pending = restoreSavedInstance({
    instance,
    register: (value) => registry.set(value.id, value),
    shouldConnect: true,
    connect: async (value) => {
      assert.equal(registry.get(value.id), value);
      await barrier;
    },
    failed: () => assert.fail('Unexpected restore failure'),
  }).then(() => {
    finished = true;
  });
  await Promise.resolve();
  assert.equal(finished, false);
  complete();
  await pending;
  assert.equal(finished, true);
});

test('one failed reconnect does not hide that tenant or fail startup for the others', async () => {
  const registry = new Map();
  const connected: string[] = [];
  const failed: string[] = [];
  await Promise.all(
    ['bad', 'good'].map((id) =>
      restoreSavedInstance({
        instance: { id },
        register: (value) => registry.set(value.id, value),
        shouldConnect: true,
        connect: async () => {
          if (id === 'bad') throw new Error('Temporary outage');
          connected.push(id);
        },
        failed: () => {
          failed.push(id);
        },
      }),
    ),
  );
  assert.deepEqual(connected, ['good']);
  assert.deepEqual(failed, ['bad']);
  assert.equal(registry.size, 2);
});

test('a saved logged-out/closed instance is registered without an unsolicited login', async () => {
  let registered = false;
  await restoreSavedInstance({
    instance: {},
    register: () => {
      registered = true;
    },
    shouldConnect: false,
    connect: async () => assert.fail('Unexpected reconnect'),
    failed: () => assert.fail('Unexpected failure'),
  });
  assert.equal(registered, true);
});
