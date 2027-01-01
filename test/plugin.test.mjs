import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import entry from '../index.mjs';
import { settings, manualBundle, migrateKeyDefaults } from '../src/config.mjs';

test('entry exports only supported module and registers correct config SDKs', async () => {
  assert.equal(entry.id, 'magpie-aihub');
  const hooks = await entry.server({ client: {} }, { models: [{ id: 'responses-model' }, { id: 'chat-model', api: 'chat' }] });
  const config = {};
  await hooks.config(config);
  assert.equal(config.provider['aihub-auto'].api, 'https://aihub.top/v1');
  assert.equal(config.provider['aihub-auto'].models['responses-model'].provider.npm, '@ai-sdk/openai');
  assert.equal(config.provider['aihub-auto'].models['chat-model'].provider.npm, '@ai-sdk/openai-compatible');
  assert.equal(hooks.auth.methods[0].prompts[0].type, 'password');
  assert.equal(hooks.auth.methods[1].prompts[1].type, 'password');
  // Magpie otherwise asks for an unrelated extra API key after the custom prompts.
  assert.ok(hooks.auth.methods.every(method => method.keyless === true && typeof method.authorize === 'function'));
});

test('TOTP sign-in completes on the challenge host and saves only the final credentials', async t => {
  const hooks = await entry.server({ client: {} });
  const method = hooks.auth.methods[2];
  assert.equal(method.prompts[2].type, 'password');
  const inputs = { email: 'user@example.test', password: 'fixture-password', totp: ' 012345 ' };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push(url);
    const body = JSON.parse(init.body);
    if (calls.length <= 2) {
      assert.deepEqual(body, { email: inputs.email, password: inputs.password, turnstile_token: '' });
      if (calls.length === 1) return new Response(null, { status: 503 });
      return Response.json({ code: 0, data: { requires_2fa: true, temp_token: 'fixture-challenge' } });
    }
    assert.deepEqual(body, { temp_token: 'fixture-challenge', totp_code: '012345' });
    return Response.json({ code: 0, data: { access_token: 'access', refresh_token: 'refresh' } });
  });
  const result = await method.authorize(inputs);
  assert.deepEqual(calls, [
    'https://aihub.top/api/v1/auth/login',
    'https://aihub.dog/api/v1/auth/login',
    'https://aihub.dog/api/v1/auth/login/2fa',
  ]);
  assert.equal(result.type, 'success');
  const saved = JSON.parse(result.key);
  assert.equal(saved.access, 'access');
  assert.equal(saved.refresh, 'refresh');
  assert.equal(saved.identity, inputs.email);
  assert.doesNotMatch(JSON.stringify(result), /fixture-password|fixture-challenge|012345/);
});

test('TOTP sign-in handles missing, invalid and refused codes without replaying the challenge', async t => {
  const hooks = await entry.server({ client: {} });
  const [, ordinary, twoFactor] = hooks.auth.methods;
  const inputs = { email: 'user@example.test', password: 'fixture-password', totp: '123456' };
  let challenge = { requires_2fa: true };
  let status = 401;
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    calls++;
    if (url.endsWith('/login')) return Response.json(challenge);
    return new Response('fixture-challenge', { status });
  });
  for (const totp of ['', '12345', '12345x']) {
    assert.match((await twoFactor.authorize({ ...inputs, totp })).error, /6 位/);
  }
  assert.equal(calls, 0);
  assert.match((await twoFactor.authorize(inputs)).error, /临时令牌/);
  challenge = { requires_2fa: true, temp_token: 'fixture-challenge' };
  assert.match((await ordinary.authorize(inputs)).error, /2FA/);
  assert.equal(calls, 2);
  assert.match((await twoFactor.authorize(inputs)).error, /两步验证失败/);
  status = 429;
  assert.match((await twoFactor.authorize(inputs)).error, /请求过多/);
  status = 503;
  assert.equal((await twoFactor.authorize(inputs)).type, 'failed');
  assert.equal(calls, 8);
});

test('manual auth bundle remains secret and loader uses dedicated internal placeholder', async () => {
  const hooks = await entry.server({ client: {} });
  const result = await hooks.auth.methods[0].authorize({ keys: JSON.stringify([{ groupId: 1, key: 'FAKE_TEST_KEY', multiplier: 0.1, models: ['model'] }]) });
  assert.equal(result.type, 'success');
  assert.equal(JSON.parse(result.key).mode, 'manual');
  assert.ok(!JSON.stringify(result.metadata).includes('FAKE_TEST_KEY'));
  const loader = await hooks.auth.loader(async () => ({ type: 'api', key: result.key }));
  assert.equal(loader.apiKey, 'magpie-aihub-internal');
  const discovered = await hooks.provider.models({ models: {} }, { auth: { key: result.key } });
  assert.equal(discovered.model.api.npm, '@ai-sdk/openai');
});

test('managed discovery retains the last model list during outages without creating keys', async t => {
  const priorFetch = globalThis.fetch;
  const calls = [];
  let now = Date.now();
  let state = 'available';
  t.mock.method(Date, 'now', () => now);
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(url).pathname;
    assert.equal(new URL(url).origin, 'https://aihub.top');
    assert.equal(init.method ?? 'GET', 'GET');
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer synthetic-access');
    calls.push(path);
    if (state === 'unavailable') return new Response(null, { status: 503 });
    const fixtures = {
      '/api/v1/groups/available': state === 'empty' ? [] : [{ id: 1, status: 'active', platform: 'openai', rate_multiplier: 0.1 }],
      '/api/v1/groups/rates': {},
      '/api/v2/public/providers': [{ group_id: 1, platform: 'openai', available: true, model_cards: [{ model: 'advertised-model', health: 'passed' }] }],
    };
    assert.ok(Object.hasOwn(fixtures, path), 'discovery must not prepare keys or infer');
    return Response.json({ code: 0, data: fixtures[path] });
  };
  try {
    const hooks = await entry.server({ client: { auth: { set: () => assert.fail('discovery must not persist new keys') } } });
    const auth = { type: 'api', key: JSON.stringify({ version: 1, mode: 'managed', instanceId: 'fresh-managed', access: 'synthetic-access', keys: [] }) };
    const models = await hooks.provider.models({ models: {} }, { auth });
    assert.deepEqual(Object.keys(models), ['advertised-model']);
    assert.equal(models['advertised-model'].api.npm, '@ai-sdk/openai');
    assert.equal(models['advertised-model'].providerID, 'aihub-auto');
    assert.equal(calls.length, 3);

    now += 11 * 60_000;
    state = 'unavailable';
    assert.deepEqual(await hooks.provider.models({ models: {} }, { auth }), models);
    const other = { ...auth, key: JSON.stringify({ ...JSON.parse(auth.key), instanceId: 'other-managed', identity: 'other' }) };
    assert.deepEqual(await hooks.provider.models({ models: {} }, { auth: other }), {});

    state = 'empty';
    assert.deepEqual(await hooks.provider.models({ models: {} }, { auth }), {});
  } finally { globalThis.fetch = priorFetch; }
});

test('metadata and page embed the same verified official AIHub image without another asset route', async () => {
  const metadata = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const html = await readFile(new URL('../ui/index.html', import.meta.url), 'utf8');
  const icon = metadata.magpie.icon;
  assert.match(icon, /^data:image\/png;base64,/);
  const bytes = Buffer.from(icon.slice(icon.indexOf(',') + 1), 'base64');
  assert.equal(bytes.length, 20448);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), '4ca27ef38578050dbf72af67769efd77fd3cba146916f60bcb6f1198b93793f0');
  assert.ok(html.includes(`src="${icon}"`));
  assert.ok(html.includes('alt="" aria-hidden="true"'), 'decorative brand image keeps the visible page heading as its accessible name');
});

test('session header is scoped to this provider', async () => {
  const hooks = await entry.server({ client: {} });
  const a = { headers: {} }, b = { headers: {} };
  await hooks['chat.headers']({ model: { providerID: 'aihub-auto' }, sessionID: 'test-session' }, a);
  await hooks['chat.headers']({ model: { providerID: 'other' }, sessionID: 'test-session' }, b);
  assert.equal(a.headers['x-aihub-auto-session'], 'test-session');
  assert.deepEqual(b.headers, {});
});

test('chat default still discovers Gemini Responses and sets its platform header', async () => {
  const hooks = await entry.server({ client: {} }, { defaultApi: 'chat' });
  const data = manualBundle(JSON.stringify([{ groupId: 1, platform: 'gemini', key: 'SYNTHETIC', multiplier: 0.1, models: ['gemini-test'] }]));
  const models = await hooks.provider.models({}, { auth: { key: JSON.stringify({ version: 1, mode: 'manual', instanceId: 'gemini-default', keys: data }) } });
  assert.equal(models['gemini::gemini-test'].api.npm, '@ai-sdk/openai');
  assert.equal(models['gemini::gemini-test'].api.id, 'gemini-test');
  const output = {};
  await hooks['chat.headers']({ model: { providerID: 'aihub-auto', id: 'gemini::gemini-test' } }, output);
  assert.equal(output.headers['x-aihub-auto-platform'], 'gemini');
});

test('configuration refuses unknown secret fields and invalid numeric values', () => {
  assert.throws(() => settings({ password: 'fake' }), /Unknown option/);
  assert.throws(() => settings({ maxMultiplier: NaN }), /Invalid/);
  assert.throws(() => settings({ maxAttempts: 2.5 }), /integer/);
  assert.throws(() => settings({ models: [{ id: 'space bad' }] }), /model id/);
  assert.throws(() => settings({ dailyBudget: -1 }), /Invalid dailyBudget/);
  assert.throws(() => settings({ priceAlertRatio: 0 }), /Invalid priceAlertRatio/);
  assert.throws(() => settings({ breakerFailureRate: 2 }), /Invalid breakerFailureRate/);
  assert.throws(() => settings({ evictIdleDays: 0 }), /Invalid evictIdleDays/);
  assert.throws(() => settings({ evictIdleKeys: 'yes' }), /Boolean option expected/);
  assert.throws(() => settings(migrateKeyDefaults({ keyDefaultsMigrated: 'yes' })), /Boolean option expected/);
  assert.throws(() => settings(migrateKeyDefaults(null)), /Options must be an object/);
  assert.equal(settings({ evictIdleKeys: true, evictIdleDays: 30 }).evictIdleDays, 30);
  assert.equal(settings({ maxMultiplier: 0 }).maxMultiplier, 0);
  assert.throws(() => settings({ platformCaps: { unknown: 1 } }), /Unknown platform/);
  assert.throws(() => settings({ platformCaps: { deepseek: 200 } }), /platformCaps\.deepseek/);
  assert.deepEqual(settings({ platformCaps: { deepseek: 1 } }).platformCaps, { deepseek: 1 });
  assert.equal(settings().autoCreateKeys, false);
  assert.throws(() => manualBundle('[{"groupId":1,"key":"fake"}]'), /multiplier/);
});

test('new installations default to 32 keys with seven-day idle eviction', () => {
  const { maxKeysPerAccount, evictIdleKeys, evictIdleDays } = settings();
  assert.deepEqual({ maxKeysPerAccount, evictIdleKeys, evictIdleDays }, {
    maxKeysPerAccount: 32, evictIdleKeys: true, evictIdleDays: 7,
  });
});

test('key defaults migration aligns legacy options and preserves later edits', () => {
  for (const maxKeysPerAccount of [8, 16]) {
    const legacy = Object.freeze({ maxKeysPerAccount, evictIdleKeys: false, evictIdleDays: 20, poolSize: 3 });
    const migrated = migrateKeyDefaults(legacy);
    assert.deepEqual(migrated, {
      maxKeysPerAccount: 32, evictIdleKeys: true, evictIdleDays: 20, poolSize: 3, keyDefaultsMigrated: true,
    });
    assert.deepEqual(settings(migrateKeyDefaults({ ...migrated, maxKeysPerAccount, evictIdleKeys: false })),
      settings({ ...migrated, maxKeysPerAccount, evictIdleKeys: false }));
  }
  const custom = settings(migrateKeyDefaults({ maxKeysPerAccount: 12, evictIdleKeys: false }));
  assert.equal(custom.maxKeysPerAccount, 12);
  assert.equal(custom.evictIdleKeys, true);
  assert.equal(settings({ maxKeysPerAccount: 16, evictIdleKeys: false }).evictIdleKeys, false);
});

test('only the refused account requests native re-login and signing in restores its usage', async t => {
  const hooks = await entry.server({ client: {} });
  const expired = { type: 'api', key: JSON.stringify({ version: 1, mode: 'managed', instanceId: 'expired', identity: 'a@example.test', access: 'old', refresh: 'refused', keys: [] }) };
  const other = { type: 'api', key: JSON.stringify({ ...JSON.parse(expired.key), instanceId: 'healthy', identity: 'b@example.test', access: 'other' }) };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const path = new URL(url).pathname;
    if (path === '/api/v1/auth/login') {
      const form = JSON.parse(init.body);
      assert.equal(form.email, 'a@example.test');
      if (form.password !== 'synthetic-password') return new Response(null, { status: 401 });
      return Response.json({ access_token: 'new', refresh_token: 'new-refresh', user: { email: form.email } });
    }
    if (path === '/api/v1/auth/refresh' || new Headers(init.headers).get('authorization') === 'Bearer old') return new Response(null, { status: 401 });
    return Response.json(path === '/api/v1/auth/me' ? { balance: 8 } : {});
  });
  const card = auth => hooks.auth.usage(async () => auth, {});
  assert.equal((await card(expired)).signIn, 'expired');
  await assert.rejects(hooks.provider.models({ models: {} }, { auth: expired }), { signIn: 'expired' });
  assert.equal((await card(other)).balance, '$8.00');
  const authorize = hooks.auth.methods[1].authorize;
  assert.deepEqual(await authorize({ email: 'a@example.test', password: 'invalid' }), { type: 'failed', error: 'AIHub 拒绝登录，请核对邮箱和密码。' });
  const again = await authorize({ email: ' a@example.test ', password: 'synthetic-password' });
  assert.equal(again.type, 'success');
  assert.equal(again.metadata.email, JSON.parse(expired.key).identity);
  assert.ok(!JSON.stringify(again).includes('synthetic-password'));
  const recovered = await card(again);
  assert.equal(recovered.error, undefined);
  assert.equal(recovered.balance, '$8.00');
  assert.notEqual((await card(other)).signIn, 'expired');
});

test('model discovery failure keeps the provider catalogue instead of blanking it', async () => {
  const hooks = await entry.server({ client: {} });
  const key = JSON.stringify({ version: 1, mode: 'managed', instanceId: 'catalogue-fallback', access: 'expired-access', keys: [] });
  const priorFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'expired' }), { status: 401 });
  try {
    const kept = await hooks.provider.models({ models: { kept: { id: 'kept' } } }, { auth: { key } });
    assert.deepEqual(Object.keys(kept), ['kept']);
  } finally { globalThis.fetch = priorFetch; }
});

test('provider models expose Magpie reasoning variants for reasoning-capable families', async () => {
  const hooks = await entry.server({ client: {} });
  const data = manualBundle(JSON.stringify([{ groupId: 1, key: 'SYNTHETIC', multiplier: 0.1, models: ['gpt-5.6', 'text-embedding-3-large'] }]));
  const models = await hooks.provider.models({ models: {} }, { auth: { key: JSON.stringify({ version: 1, mode: 'manual', instanceId: 'reasoning-default', keys: data }) } });
  assert.equal(models['gpt-5.6'].capabilities.reasoning, true);
  assert.deepEqual(Object.keys(models['gpt-5.6'].variants), ['low', 'max', 'medium', 'minimal', 'xhigh', 'high'].sort());
  assert.equal(models['text-embedding-3-large'].capabilities.reasoning, false);
  assert.deepEqual(models['text-embedding-3-large'].variants, {});
});
