// The second tier of the limit lookup: models.dev, fetched live.
//
// AIHub publishes no window size, so a model the RULES table in limits.mjs
// does not know is asked of https://models.dev/api.json — the same catalog
// Magpie itself and OpenCode consume (keyed by provider id, models keyed by
// the vendor's dash-style id, limits under `limit.context` / `limit.output`).
// The catalog is cached in memory for `refreshMs` and fetched through the
// host's proxy when one is configured; a fetch that fails or times out is
// remembered for a short negative window so one listing of hundreds of
// models makes at most one doomed attempt. Callers get `null` on any miss
// and fall back to the local defaults — this module never throws.
//
// The table still wins: its values are curated against vendor docs, and a
// live catalog entry for an aggregator route can disagree with what the
// vendor's own API serves. models.dev only fills the gaps.

import { proxyFor } from './proxy.mjs';

export const MODELS_DEV_URL = 'https://models.dev/api.json';

// models.dev provider entries to try per AIHub platform key, most
// authoritative first. `alibaba`/`meta`/`mistral` ride behind openai because
// AIHub serves those ids bare through its OpenAI-compatible pool.
const PROVIDER_KEYS = {
  openai: ['openai', 'alibaba', 'meta', 'mistral'],
  deepseek: ['deepseek'],
  zhipu: ['zhipuai', 'zai'],
  kimi: ['moonshotai', 'moonshotai-cn', 'moonshot'],
  grok: ['xai', 'x-ai'],
  gemini: ['google'],
  anthropic: ['anthropic'],
  claude: ['anthropic'],
  minimax: ['minimax', 'minimax-cn'],
};

// Candidate spellings of one model id: as-is, without a `:free`/`:tee` route
// suffix, without a trailing -20yymmdd date snapshot, and with dotted point
// releases turned into the dash form models.dev keys use.
function idVariants(modelId) {
  const id = String(modelId ?? '').toLowerCase().trim();
  if (!id) return [];
  const bare = id.replace(/:(?:free|tee)$/, '');
  const noDate = bare.replace(/-20\d{6}$/, '');
  const dashes = noDate.replace(/\.(\d+)/g, '-$1');
  return [...new Set([id, bare, noDate, dashes])];
}

const positiveInt = value => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
};

// One catalog for the process, shared by every lookup. `failed` is when the
// last fetch gave up (an aborted caller does not poison it), so the next
// attempt waits out the short negative window instead of hammering.
const cache = { at: 0, failed: 0, json: null, inflight: null };
const FAIL_RETRY_MS = 60_000;

/** Forget the cached catalog; tests use this between cases. */
export function resetModelsDevCache() {
  cache.at = 0; cache.failed = 0; cache.json = null; cache.inflight = null;
}

async function loadCatalog({ url, signal, timeoutMs, refreshMs, fetcher, now }) {
  const stamp = now();
  if (cache.json && stamp - cache.at < refreshMs) return cache.json;
  if (!cache.json && cache.failed && stamp - cache.failed < Math.min(refreshMs, FAIL_RETRY_MS)) return null;
  if (cache.inflight) return cache.inflight;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('models.dev catalog timeout')), timeoutMs);
  timer.unref?.();
  const onAbort = () => controller.abort(signal.reason);
  if (signal?.aborted) controller.abort(signal.reason);
  else signal?.addEventListener('abort', onAbort, { once: true });
  // The fetcher may not honor the signal, so race it against the abort. A
  // controller that is already aborted fires no event, so reject at once.
  const aborted = new Promise((_, reject) => {
    if (controller.signal.aborted) { reject(controller.signal.reason ?? new Error('aborted')); return; }
    controller.signal.addEventListener('abort', () => reject(controller.signal.reason ?? new Error('aborted')), { once: true });
  });
  aborted.catch(() => {});

  cache.inflight = (async () => {
    try {
      const proxy = proxyFor(url);
      const response = await Promise.race([
        fetcher(url, { signal: controller.signal, redirect: 'error', ...(proxy ? { proxy } : {}) }),
        aborted,
      ]);
      if (!response?.ok) throw new Error(`models.dev answered HTTP ${response?.status}`);
      const json = await Promise.race([response.json(), aborted]);
      if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('models.dev catalog is not an object');
      cache.json = json; cache.at = now(); cache.failed = 0;
      return json;
    } catch {
      // A caller-driven abort says nothing about reachability.
      if (!signal?.aborted) cache.failed = now();
      return null;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      cache.inflight = null;
    }
  })();
  return cache.inflight;
}

function fromCatalog(json, platform, modelId) {
  for (const providerId of PROVIDER_KEYS[platform] ?? []) {
    const models = json?.[providerId]?.models;
    if (!models || typeof models !== 'object' || Array.isArray(models)) continue;
    for (const variant of idVariants(modelId)) {
      const entry = models[variant];
      if (!entry || typeof entry !== 'object') continue;
      const context = positiveInt(entry.limit?.context);
      const output = positiveInt(entry.limit?.output);
      // Both ends must be real numbers for the guess to be worth using.
      if (context && output) return { context, output };
    }
  }
  return null;
}

/**
 * Ask models.dev for one model's `{ context, output }`. Resolves `null` when
 * the tier is disabled (`url` empty or "off"), the catalog is unreachable
 * (timeout, offline, blocked), the platform is not one it indexes, or the
 * model is absent — never throws, so the caller can always fall through to
 * the local defaults.
 */
export async function externalLimits(platform, modelId, { url = MODELS_DEV_URL, fetcher = globalThis.fetch, signal, timeoutMs = 4_000, refreshMs = 12 * 60 * 60 * 1000, now = Date.now } = {}) {
  if (!modelId) return null;
  if (!url || url === 'off' || !PROVIDER_KEYS[platform]) return null;
  const json = await loadCatalog({ url, signal, timeoutMs, refreshMs, fetcher, now });
  return fromCatalog(json, platform, modelId);
}
