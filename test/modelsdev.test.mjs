import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, loadModelsDev, resetModelsDevCache } from '../src/modelsdev.mjs';

const model = (overrides = {}) => ({
  id: 'gpt-6.2-sol',
  name: 'GPT-6.2 Sol',
  attachment: true,
  reasoning: true,
  tool_call: true,
  structured_output: true,
  temperature: false,
  modalities: { input: ['text', 'image', 'pdf'], output: ['text'] },
  reasoning_options: [{ type: 'effort', values: ['low', 'high'] }],
  limit: { context: 1_050_000, input: 922_000, output: 128_000 },
  cost: { input: 2, output: 10, cache_read: 0.1, cache_write: 2.5 },
  release_date: '2026-11-17',
  ...overrides,
});

test('buildIndex prefers the openai entry and normalizes it', () => {
  const index = buildIndex({
    openai: { models: { 'gpt-6.2-sol': model() } },
    gateway: { models: { 'gpt-6.2-sol': model({ limit: { context: 400_000, output: 16_384 } }) } },
  });
  const entry = index.get('gpt-6.2-sol');
  assert.equal(entry.context, 1_050_000);
  assert.equal(entry.input, 922_000);
  assert.equal(entry.output, 128_000);
  assert.equal(entry.attachment, true);
  assert.deepEqual(entry.modalities.input, ['text', 'image', 'pdf']);
  assert.deepEqual(entry.cost, { input: 2, output: 10, cache: { read: 0.1, write: 2.5 } });
  assert.equal(entry.releaseDate, '2026-11-17');
});

test('buildIndex derives context from input plus output', () => {
  const index = buildIndex({ openai: { models: { m: model({ id: 'm', limit: { input: 200_000, output: 64_000 } }) } } });
  assert.equal(index.get('m').context, 264_000);
  assert.equal(index.get('m').output, 64_000);
});

test('buildIndex falls back to a two-provider consensus without openai', () => {
  const limit = { context: 300_000, output: 32_000 };
  const index = buildIndex({
    a: { models: { m: model({ id: 'm', limit }) } },
    b: { models: { m: model({ id: 'm', limit }) } },
  });
  assert.equal(index.get('m').context, 300_000);
});

test('buildIndex drops an entry providers disagree on', () => {
  const index = buildIndex({
    a: { models: { m: model({ id: 'm', limit: { context: 100_000, output: 8_000 } }) } },
    b: { models: { m: model({ id: 'm', limit: { context: 200_000, output: 16_000 } }) } },
  });
  assert.equal(index.has('m'), false);
});

test('buildIndex skips models without any window', () => {
  const index = buildIndex({ openai: { models: { m: model({ id: 'm', limit: undefined }) } } });
  assert.equal(index.has('m'), false);
});

test('loadModelsDev caches, reuses the in-flight request and expires after ttl', async () => {
  resetModelsDevCache();
  let calls = 0;
  let clock = 0;
  const fetchImpl = async () => {
    calls += 1;
    return { ok: true, json: async () => ({ openai: { models: { 'gpt-6.2-sol': model() } } }) };
  };
  const first = loadModelsDev({ fetchImpl, now: () => clock, ttlMs: 1000 });
  const second = loadModelsDev({ fetchImpl, now: () => clock, ttlMs: 1000 });
  const [a, b] = await Promise.all([first, second]);
  assert.equal(calls, 1);
  assert.equal(a.get('gpt-6.2-sol').output, 128_000);
  assert.equal(b, a);

  clock = 500;
  await loadModelsDev({ fetchImpl, now: () => clock, ttlMs: 1000 });
  assert.equal(calls, 1);

  clock = 2000;
  await loadModelsDev({ fetchImpl, now: () => clock, ttlMs: 1000 });
  assert.equal(calls, 2);
});

test('loadModelsDev clears the pending request after a failure so it can retry', async () => {
  resetModelsDevCache();
  let calls = 0;
  const failing = async () => {
    calls += 1;
    return { ok: false, status: 503, json: async () => ({}) };
  };
  await assert.rejects(loadModelsDev({ fetchImpl: failing, now: () => 0 }), /models\.dev 503/);
  await assert.rejects(loadModelsDev({ fetchImpl: failing, now: () => 0 }), /models\.dev 503/);
  assert.equal(calls, 2);
});
