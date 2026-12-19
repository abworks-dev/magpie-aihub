// Context/output defaults, guessed from the platform and the model id.
//
// AIHub publishes no window size on any endpoint the plugin can read:
//   - the OpenAI-compatible model list (`/v1/models`) returns ids only.
//   - account API `GET /api/v1/groups/available` and `/api/v1/groups/rates`
//     return multiplier, quotas and group metadata — no `context`/`output`.
//   - hall `GET /api/v2/public/providers?view=catalogue` model cards carry
//     price, alias, health and sample count; the only related field is
//     `long_context_pricing_enabled` (boolean), not a window size.
// Discovery consults models.dev first (src/modelsdev.mjs); this table is the
// fallback for models the registry lacks or reports ambiguously, where every
// number is still a per-family guess. An explicit `context`/`output` on a
// model entry always wins.
//
// Measured 2026-12-18 (gpt-6.2-sol, an account group key, `POST /v1/chat/completions`,
// max_tokens=1, repeated pangram input):
//   920,624 prompt tokens accepted; ~921,700 rejected with
//   `context_length_exceeded` (the error carries no number, so the bracket comes
//   from `usage.prompt_tokens` of the accepted calls). Window is therefore
//   ~920k-922k tokens; the gpt-6 rule keeps 920,000, just inside the accepted
//   side. The `output` cap is still a placeholder: `max_tokens=2,000,000` is
//   accepted, so the API does not validate it and it cannot be measured this way.
//
// These are placeholders, not vendor specifications. A wrong guess only affects
// how the host displays and budgets a window — the router never truncates or
// rejects a request against this number.

const FALLBACK = { context: 128_000, output: 16_384 };

const PLATFORM_DEFAULTS = {
  gemini: { context: 1_000_000, output: 32_768 },
  grok: { context: 131_072, output: 16_384 },
};

// Ordered: the first pattern that matches the bare, lower-cased model id wins.
const RULES = {
  openai: [
    // GPT-6 family: measured bracket lives in the header (920,624 accepted, ~921,700 rejected).
    [/^gpt-6/, { context: 920_000, output: 128_000 }],
    [/^gpt-5/, { context: 400_000, output: 128_000 }],
    [/^gpt-4\.1/, { context: 1_000_000, output: 32_768 }],
    [/^gpt-4o/, { context: 128_000, output: 16_384 }],
    // o1 / o3 / o4 and their -mini variants share one window (o4-mini 200k/100k).
    [/^o[134](?:-|$)/, { context: 200_000, output: 100_000 }],
    [/^gpt-4-turbo/, { context: 128_000, output: 4_096 }],
  ],
  deepseek: [
    // v3.1 and v3.2 share the 128k window and the 64k answer cap.
    [/^deepseek-(?:v3\.[12]|chat|reasoner)/, { context: 128_000, output: 64_000 }],
  ],
  zhipu: [
    [/^glm-(?:4\.5|4\.6|5)/, { context: 200_000, output: 128_000 }],
    // GLM-4-Plus / Air / Flash keep the 128k window with a 4k answer cap.
    [/^glm-4/, { context: 128_000, output: 4_096 }],
  ],
  kimi: [
    [/^kimi-k2/, { context: 256_000, output: 32_768 }],
    [/^kimi-latest/, { context: 128_000, output: 4_096 }],
    [/^moonshot-v1-128k/, { context: 128_000, output: 4_096 }],
    [/^moonshot-v1-32k/, { context: 32_000, output: 4_096 }],
    [/^moonshot-v1-8k/, { context: 8_000, output: 4_096 }],
  ],
  grok: [
    [/^grok-4/, { context: 256_000, output: 32_768 }],
    [/^grok-3-mini/, { context: 131_072, output: 8_192 }],
    [/^grok-3/, { context: 131_072, output: 32_768 }],
    [/^grok-2/, { context: 131_072, output: 8_192 }],
  ],
  gemini: [
    [/^gemini-2\.5/, { context: 1_048_576, output: 65_536 }],
    [/^gemini-(?:1\.5|2\.0)/, { context: 1_048_576, output: 8_192 }],
  ],
};

/**
 * Guess `{ context, output }` for one model. Unknown platform or family falls
 * back to the plugin-wide placeholder. Explicit options always take priority,
 * so this is only the value used when nothing was configured.
 */
export function defaultLimits(platform, modelId) {
  const id = String(modelId ?? '').toLowerCase();
  for (const [pattern, limits] of RULES[platform] ?? []) {
    if (pattern.test(id)) return { ...limits };
  }
  return { ...(PLATFORM_DEFAULTS[platform] ?? FALLBACK) };
}

export const FALLBACK_LIMITS = { ...FALLBACK };
