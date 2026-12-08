import test from 'node:test';
import assert from 'node:assert/strict';
import { externalLimits, resetModelsDevCache } from '../src/modelsdev.mjs';
import { tableLimits, defaultLimits } from '../src/limits.mjs';

// A miniature models.dev api.json: provider entries keyed by id, models keyed
// by the vendor's dash-style id, limits under limit.context / limit.output.
const CATALOG = {
  anthropic: { models: {
    'claude-opus-4-6': { limit: { context: 1_000_000, output: 128_000 } },
    'claude-haiku-4-5': { limit: { context: 200_000, output: 64_000 } },
    'broken-limits': { limit: { context: 0, output: 64_000 } },
  } },
  zhipuai: { models: { 'glm-4.6': { limit: { context: 202_752, output: 131_072 } } } },
  zai: { models: { 'glm-9-open': { limit: { context: 1_000_000, output: 131_072 } } } },
  moonshotai: { models: { 'kimi-k3': { limit: { context: 1_000_000, output: 262_144 } } } },
};

test('resolves limits from the provider entry with one shared fetch', async () => {
  resetModelsDevCache();
  let calls = 0;
  const fetcher = async () => { calls++; return Response.json(CATALOG); };
  assert.deepEqual(await externalLimits('anthropic', 'claude-opus-4-6', { fetcher }), { context: 1_000_000, output: 128_000 });
  assert.deepEqual(await externalLimits('zhipu', 'glm-4.6', { fetcher }), { context: 202_752, output: 131_072 });
  assert.deepEqual(await externalLimits('kimi', 'kimi-k3', { fetcher }), { context: 1_000_000, output: 262_144 });
  assert.equal(calls, 1);
});

test('matches date snapshots, route suffixes and dotted point releases', async () => {
  resetModelsDevCache();
  const fetcher = async () => Response.json(CATALOG);
  assert.deepEqual(await externalLimits('anthropic', 'claude-haiku-4-5-20251001', { fetcher }), { context: 200_000, output: 64_000 });
  assert.deepEqual(await externalLimits('anthropic', 'claude-opus-4.6', { fetcher }), { context: 1_000_000, output: 128_000 });
  assert.deepEqual(await externalLimits('zhipu', 'glm-9-open:free', { fetcher }), { context: 1_000_000, output: 131_072 });
});

test('falls through the provider candidates in order', async () => {
  resetModelsDevCache();
  const fetcher = async () => Response.json(CATALOG);
  // zhipuai has no glm-9-open; the zai entry answers.
  assert.deepEqual(await externalLimits('zhipu', 'glm-9-open', { fetcher }), { context: 1_000_000, output: 131_072 });
});

test('the catalog is cached until the refresh window passes', async () => {
  resetModelsDevCache();
  let now = 1_000_000;
  const clock = () => now;
  let calls = 0;
  const fetcher = async () => { calls++; return Response.json(CATALOG); };
  assert.deepEqual(await externalLimits('anthropic', 'claude-opus-4-6', { fetcher, now: clock }), { context: 1_000_000, output: 128_000 });
  assert.equal(await externalLimits('openai', 'not-in-catalog', { fetcher, now: clock }), null);
  assert.equal(calls, 1);
  now += 13 * 60 * 60 * 1000;
  assert.deepEqual(await externalLimits('anthropic', 'claude-opus-4-6', { fetcher, now: clock }), { context: 1_000_000, output: 128_000 });
  assert.equal(calls, 2);
});

test('a timeout resolves null and is remembered for a short negative window', async () => {
  resetModelsDevCache();
  let now = 1_000_000;
  const clock = () => now;
  const hanging = () => new Promise(() => {});
  assert.equal(await externalLimits('anthropic', 'claude-opus-4-6', { fetcher: hanging, timeoutMs: 50, now: clock }), null);
  // Inside the negative window no second attempt is made at all.
  let calls = 0;
  const fetcher = async () => { calls++; return Response.json(CATALOG); };
  now += 1_000;
  assert.equal(await externalLimits('anthropic', 'claude-opus-4-6', { fetcher, now: clock }), null);
  assert.equal(calls, 0);
  // Past the negative window the catalog is fetched again.
  now += 61_000;
  assert.deepEqual(await externalLimits('anthropic', 'claude-opus-4-6', { fetcher, now: clock }), { context: 1_000_000, output: 128_000 });
  assert.equal(calls, 1);
});

test('a failing response resolves null without throwing', async () => {
  resetModelsDevCache();
  assert.equal(await externalLimits('anthropic', 'claude-opus-4-6', { fetcher: async () => new Response(null, { status: 503 }) }), null);
  resetModelsDevCache();
  assert.equal(await externalLimits('anthropic', 'claude-opus-4-6', { fetcher: async () => Response.json([1, 2, 3]) }), null);
});

test('a caller abort resolves null without poisoning the cache', async () => {
  resetModelsDevCache();
  const ctl = new AbortController();
  ctl.abort();
  assert.equal(await externalLimits('anthropic', 'claude-opus-4-6', { fetcher: () => new Promise(() => {}), signal: ctl.signal, timeoutMs: 50 }), null);
  let calls = 0;
  const fetcher = async () => { calls++; return Response.json(CATALOG); };
  assert.deepEqual(await externalLimits('anthropic', 'claude-opus-4-6', { fetcher }), { context: 1_000_000, output: 128_000 });
  assert.equal(calls, 1);
});

test('disabled tiers and unindexed platforms never touch the network', async () => {
  resetModelsDevCache();
  let calls = 0;
  const fetcher = async () => { calls++; return Response.json(CATALOG); };
  assert.equal(await externalLimits('anthropic', 'claude-opus-4-6', { fetcher, url: '' }), null);
  assert.equal(await externalLimits('anthropic', 'claude-opus-4-6', { fetcher, url: 'off' }), null);
  assert.equal(await externalLimits('opencode-go', 'some-model', { fetcher }), null);
  assert.equal(calls, 0);
});

test('entries with unusable limits are treated as absent', async () => {
  resetModelsDevCache();
  const fetcher = async () => Response.json(CATALOG);
  assert.equal(await externalLimits('anthropic', 'broken-limits', { fetcher }), null);
});

test('the curated table answers without a fetch, and defaults stay the last tier', async () => {
  resetModelsDevCache();
  let calls = 0;
  const fetcher = async () => { calls++; return Response.json(CATALOG); };
  // tableLimits only reports real rule hits.
  assert.deepEqual(tableLimits('openai', 'gpt-5.1'), { context: 400_000, output: 128_000 });
  assert.deepEqual(tableLimits('anthropic', 'claude-opus-4-6'), { context: 1_000_000, output: 128_000 });
  assert.equal(tableLimits('openai', 'some-new-model'), undefined);
  // The three-tier chain: the table wins even when the catalog disagrees.
  const live = { context: 999_999, output: 99_999 };
  const disagreeing = async () => Response.json({ anthropic: { models: { 'claude-opus-4-6': { limit: live } } } });
  const chain = tableLimits('anthropic', 'claude-opus-4-6')
    ?? await externalLimits('anthropic', 'claude-opus-4-6', { fetcher: disagreeing })
    ?? defaultLimits('anthropic', 'claude-opus-4-6');
  assert.deepEqual(chain, { context: 1_000_000, output: 128_000 });
  // An unknown model falls through the catalog miss to the local default.
  const miss = tableLimits('openai', 'some-new-model')
    ?? await externalLimits('openai', 'some-new-model', { fetcher })
    ?? defaultLimits('openai', 'some-new-model');
  assert.deepEqual(miss, { context: 128_000, output: 16_384 });
  assert.equal(calls, 1);
});
