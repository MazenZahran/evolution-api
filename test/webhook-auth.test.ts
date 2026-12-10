import assert from 'node:assert/strict';
import test from 'node:test';

import { buildGlobalWebhookHeaders, sanitizeWebhookUrl } from '../src/utils/webhookAuth';

test('global webhook sends X-Evolution-Token header when configured', () => {
  assert.deepEqual(buildGlobalWebhookHeaders('  secret-token-value  '), {
    'X-Evolution-Token': 'secret-token-value',
  });
  assert.equal(buildGlobalWebhookHeaders(''), undefined);
  assert.equal(buildGlobalWebhookHeaders('   '), undefined);
  assert.equal(buildGlobalWebhookHeaders(undefined), undefined);
});

test('webhook URL sanitizer redacts query tokens without altering normal paths or parameters', () => {
  const withToken = 'https://wa.elegenterp.top/api/evolution/webhook?token=super-secret&source=evo';
  const safe = sanitizeWebhookUrl(withToken);
  assert.ok(!safe.includes('super-secret'));
  assert.ok(safe.includes('source=evo'));
  assert.ok(safe.includes('token=%5BREDACTED%5D'));

  const clean = 'https://wa.elegenterp.top/api/evolution/webhook';
  assert.equal(sanitizeWebhookUrl(clean), clean);
});
