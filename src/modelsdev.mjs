// Model metadata from models.dev, the registry Magpie itself consults.
//
// AIHub publishes no context/output window, but models.dev carries a canonical
// entry per model id (openai provider first), including `limit.context`,
// `limit.input`, `limit.output`, modalities, attachment/reasoning/tool flags
// and official pricing. Discovery reads this index so limits stop being a
// per-family guess; a missing or ambiguous entry falls back to `limits.mjs`.

const DEFAULT_URL = 'https://models.dev/api.json';
const TTL_MS = 24 * 60 * 60 * 1000;

let cache = { at: 0, index: null, pending: null };

export function resetModelsDevCache() {
  cache = { at: 0, index: null, pending: null };
}

const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

function normalizeEntry(model) {
  if (!model || typeof model !== 'object') return null;
  const limit = model.limit ?? {};
  const input = finite(limit.input);
  const output = finite(limit.output);
  const context = finite(limit.context) ?? (input !== undefined && output !== undefined ? input + output : undefined);
  if (context === undefined && output === undefined) return null;
  const cost = model.cost && typeof model.cost === 'object' ? model.cost : null;
  return {
    id: model.id,
    name: typeof model.name === 'string' && model.name ? model.name : undefined,
    family: model.family,
    context,
    input,
    output,
    attachment: model.attachment === true,
    reasoning: model.reasoning === true,
    toolCall: model.tool_call === true,
    structuredOutput: model.structured_output === true,
    temperature: model.temperature !== false,
    modalities: {
      input: Array.isArray(model.modalities?.input) ? model.modalities.input : [],
      output: Array.isArray(model.modalities?.output) ? model.modalities.output : ['text'],
    },
    reasoningOptions: (model.reasoning_options ?? []).flatMap(option => (Array.isArray(option?.values) ? option.values : [])),
    releaseDate: typeof model.release_date === 'string' ? model.release_date : '',
    knowledge: typeof model.knowledge === 'string' ? model.knowledge : '',
    description: typeof model.description === 'string' ? model.description : '',
    cost: cost
      ? {
          input: finite(cost.input) ?? 0,
          output: finite(cost.output) ?? 0,
          cache: { read: finite(cost.cache_read) ?? 0, write: finite(cost.cache_write) ?? 0 },
        }
      : null,
  };
}

const limitKey = model => JSON.stringify([model?.limit?.context, model?.limit?.input, model?.limit?.output]);

/**
 * Index a models.dev payload by model id. The openai entry wins; without one,
 * providers must agree on the same limit, otherwise the entry is treated as
 * ambiguous and omitted (discovery then uses the family guess).
 */
export function buildIndex(payload) {
  const byId = new Map();
  for (const [provider, value] of Object.entries(payload ?? {})) {
    const models = value?.models;
    if (!models || typeof models !== 'object') continue;
    for (const [id, model] of Object.entries(models)) {
      const rows = byId.get(id) ?? [];
      rows.push({ provider, model });
      byId.set(id, rows);
    }
  }
  const index = new Map();
  for (const [id, rows] of byId) {
    const canonical = rows.find(row => row.provider === 'openai')?.model ?? null;
    let picked = canonical;
    if (!picked) {
      const tally = new Map();
      for (const row of rows) tally.set(limitKey(row.model), (tally.get(limitKey(row.model)) ?? 0) + 1);
      const [key, count] = [...tally].sort((a, b) => b[1] - a[1])[0] ?? [];
      if (count >= 2) picked = rows.find(row => limitKey(row.model) === key)?.model ?? null;
    }
    const entry = picked ? normalizeEntry(picked) : null;
    if (entry) index.set(id, entry);
  }
  return index;
}

/**
 * Fetch and cache the models.dev index. One in-flight request per process;
 * failures clear the pending promise so the next discovery can retry.
 */
export async function loadModelsDev({
  url = DEFAULT_URL,
  fetchImpl = globalThis.fetch,
  now = Date.now,
  ttlMs = TTL_MS,
  timeoutMs = 15_000,
} = {}) {
  if (cache.index && now() - cache.at < ttlMs) return cache.index;
  if (cache.pending) return cache.pending;
  cache.pending = (async () => {
    const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined;
    const response = await fetchImpl(url, { headers: { accept: 'application/json' }, signal });
    if (!response?.ok) throw new Error(`models.dev ${response?.status ?? 'unavailable'}`);
    const index = buildIndex(await response.json());
    cache = { at: now(), index, pending: null };
    return index;
  })();
  cache.pending = cache.pending.catch(error => {
    cache.pending = null;
    throw error;
  });
  return cache.pending;
}
