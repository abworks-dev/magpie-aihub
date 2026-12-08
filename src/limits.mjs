// Context/output defaults, guessed from the platform and the model id.
//
// AIHub publishes no window size in either place the plugin can read:
// `GET /v1/models` returns ids only, and the console model cards carry price,
// alias, health and sample count. Without a value every model would register
// as 128k/16k, so this table gives a conservative guess per family.
//
// Values cross-checked in 2026-12 against models.dev (OpenRouter sync), the
// Amazon Bedrock model cards for the newest families (Claude 5.x, GPT-6,
// Kimi K3, Grok 4.6/4.7), DeepSeek's own API docs, and bigmodel.cn for GLM.
// The table favors the vendor's standard window over beta-only long contexts
// (Claude Sonnet 4/4.5's 1M is a beta; 200k is what the API serves).
//
// These are placeholders, not vendor specifications. A model entry that
// declares `context` or `output` always wins, and a wrong guess only affects
// how the host displays and budgets a window — the router never truncates or
// rejects a request against this number.

const FALLBACK = { context: 128_000, output: 16_384 };

const PLATFORM_DEFAULTS = {
  anthropic: { context: 200_000, output: 64_000 },
  claude: { context: 200_000, output: 64_000 },
  gemini: { context: 1_000_000, output: 32_768 },
  grok: { context: 131_072, output: 16_384 },
  minimax: { context: 196_608, output: 65_536 },
};

// Claude ships under both the `anthropic::` and `claude::` namespaces, so
// both platform keys carry the same family rules.
const CLAUDE_RULES = [
  // Frontier technical models (Fable / Mythos) and the 5.x generation: 1M/128k.
  [/^claude-(?:fable|mythos)/, { context: 1_000_000, output: 128_000 }],
  [/^claude-haiku-latest/, { context: 200_000, output: 64_000 }],
  [/^claude-(?:sonnet|opus)-latest/, { context: 1_000_000, output: 128_000 }],
  // 4.6+ (incl. 4.7 / 4.8 and their -fast variants) and 5.x: 1M/128k.
  [/^claude-(?:opus|sonnet|haiku)-(?:5|4[.-][6-9])/, { context: 1_000_000, output: 128_000 }],
  // Sonnet/Opus/Haiku 4 to 4.5: 200k window, 64k answer cap.
  [/^claude-(?:sonnet|haiku|opus)-4[.-][45]/, { context: 200_000, output: 64_000 }],
  [/^claude-(?:sonnet|haiku)-4(?:[.-]|$)/, { context: 200_000, output: 64_000 }],
  // Opus 4 / 4.1: 200k window with the 32k answer cap.
  [/^claude-opus-4(?:[.-][01])?(?:[.-]|$)/, { context: 200_000, output: 32_000 }],
  [/^claude-3[.-]7/, { context: 200_000, output: 64_000 }],
  [/^claude-3[.-]5/, { context: 200_000, output: 8_192 }],
  [/^claude-3/, { context: 200_000, output: 4_096 }],
];

// Ordered: the first pattern that matches the bare, lower-cased model id wins.
const RULES = {
  openai: [
    // GPT-6 Astra and Sol share the 1.05M window (Bedrock model cards).
    [/^gpt-6/, { context: 1_050_000, output: 128_000 }],
    // From 5.4 on the flagship window grew to 1.05M; mini/nano stay at 400k.
    [/^gpt-5\.[4-9]-(?:mini|nano)/, { context: 400_000, output: 128_000 }],
    [/^gpt-5\.[4-9]/, { context: 1_050_000, output: 128_000 }],
    // The -chat snapshots stay on the 128k chat window.
    [/^gpt-5(?:\.[0-9]+)?-chat/, { context: 128_000, output: 16_384 }],
    [/^gpt-5/, { context: 400_000, output: 128_000 }],
    // Open-weight gpt-oss: 128k window (safeguard caps at 64k output).
    [/^gpt-oss/, { context: 131_072, output: 65_536 }],
    [/^gpt-4\.1/, { context: 1_047_576, output: 32_768 }],
    [/^gpt-4o/, { context: 128_000, output: 16_384 }],
    // o1 / o3 / o4 and their -mini variants share one window (o4-mini 200k/100k).
    [/^o[134](?:-|$)/, { context: 200_000, output: 100_000 }],
    [/^gpt-4-(?:turbo|1106)/, { context: 128_000, output: 4_096 }],
    [/^gpt-4(?:-0314)?$/, { context: 8_192, output: 4_096 }],
    [/^gpt-3\.5/, { context: 16_385, output: 4_096 }],
    [/^gpt-chat-latest/, { context: 400_000, output: 128_000 }],
    [/^gpt-audio/, { context: 128_000, output: 16_384 }],
    // Qwen ids ride AIHub's OpenAI-compatible pool bare.
    [/^qwen(?:[0-9.]+)?-(?:flash|plus)/, { context: 1_000_000, output: 65_536 }],
    [/^qwen3\.[5-9]/, { context: 262_144, output: 65_536 }],
    [/^qwen3-coder/, { context: 262_144, output: 65_536 }],
    [/^qwen3/, { context: 131_072, output: 32_768 }],
    [/^qwen-?2\.5/, { context: 32_768, output: 16_384 }],
    // Llama 3.x is 128k; 4 keeps the 1M window (Scout's 10M is impractical).
    [/^llama-?4/, { context: 1_000_000, output: 16_384 }],
    [/^llama-?3/, { context: 131_072, output: 16_384 }],
  ],
  anthropic: CLAUDE_RULES,
  claude: CLAUDE_RULES,
  deepseek: [
    // V4 and Flash (the current API models): 1M window, 384k answer cap.
    [/^deepseek-(?:v4|flash)/, { context: 1_048_576, output: 393_216 }],
    [/^deepseek-v3\.2-speciale/, { context: 163_840, output: 163_840 }],
    [/^deepseek-(?:chat-)?v3\.1/, { context: 163_840, output: 32_768 }],
    // v3.2 and the chat/reasoner aliases share the 128k window, 64k answers.
    [/^deepseek-(?:v3\.2|chat|reasoner)/, { context: 131_072, output: 65_536 }],
    [/^deepseek-r1/, { context: 163_840, output: 32_768 }],
    [/^deepseek-v3/, { context: 163_840, output: 16_384 }],
  ],
  zhipu: [
    // GLM-5.2 on (5.3 / 5.4 and the Flash line): 1M window, 128k answers.
    [/^glm-5\.[2-9]/, { context: 1_000_000, output: 131_072 }],
    [/^glm-5/, { context: 202_752, output: 131_072 }],
    [/^glm-4\.[67]v/, { context: 131_072, output: 24_000 }],
    [/^glm-4\.7-flash/, { context: 202_752, output: 16_384 }],
    // GLM-4.6 / 4.7: 200k window, 128k answer cap.
    [/^glm-(?:4\.6|4\.7)/, { context: 202_752, output: 131_072 }],
    [/^glm-4\.5v/, { context: 65_536, output: 16_384 }],
    // GLM-4.5 / 4.5-air: 128k window, 96k answer cap.
    [/^glm-4\.5/, { context: 131_072, output: 98_304 }],
    // GLM-4-Plus / Air / Flash keep the 128k window with a 4k answer cap.
    [/^glm-4/, { context: 128_000, output: 4_096 }],
  ],
  kimi: [
    // K3 (Sept 2026): 1M window and answer cap.
    [/^kimi-k3/, { context: 1_048_576, output: 1_048_576 }],
    // K2.5 / K2.6 / K2.7 / K2-thinking / K2-0905: 256k window and answer cap.
    [/^kimi-k2(?:[.-](?:thinking|0905)|\.[5-9])/, { context: 262_144, output: 262_144 }],
    // K2 base: 128k window.
    [/^kimi-k2/, { context: 131_072, output: 32_768 }],
    [/^kimi-latest/, { context: 128_000, output: 4_096 }],
    [/^moonshot-v1-128k/, { context: 128_000, output: 4_096 }],
    [/^moonshot-v1-32k/, { context: 32_000, output: 4_096 }],
    [/^moonshot-v1-8k/, { context: 8_000, output: 4_096 }],
  ],
  grok: [
    [/^grok-code-fast/, { context: 256_000, output: 10_000 }],
    // 4.20 is the 2M long-context line.
    [/^grok-4\.20/, { context: 2_000_000, output: 32_768 }],
    [/^grok-4\.1/, { context: 2_000_000, output: 30_000 }],
    [/^grok-4-fast/, { context: 2_000_000, output: 30_000 }],
    // 4.3 kept the 1M window.
    [/^grok-4\.3/, { context: 1_000_000, output: 30_000 }],
    // 4.5+ (incl. 4.6 / 4.7): 500k window shared between input and output.
    [/^grok-4[.-][4-9]/, { context: 500_000, output: 500_000 }],
    [/^grok-4/, { context: 256_000, output: 32_768 }],
    [/^grok-3-mini/, { context: 131_072, output: 8_192 }],
    [/^grok-3/, { context: 131_072, output: 32_768 }],
    [/^grok-2/, { context: 131_072, output: 8_192 }],
  ],
  gemini: [
    [/^gemini-3/, { context: 1_048_576, output: 65_536 }],
    [/^gemini-2\.5/, { context: 1_048_576, output: 65_536 }],
    [/^gemini-(?:1\.5|2\.0)/, { context: 1_048_576, output: 8_192 }],
    [/^gemma-4/, { context: 262_144, output: 16_384 }],
    [/^gemma-3/, { context: 131_072, output: 16_384 }],
    [/^gemma-2/, { context: 8_192, output: 2_048 }],
  ],
  minimax: [
    [/^minimax-01/, { context: 1_000_192, output: 1_000_192 }],
    [/^minimax-m1/, { context: 1_000_000, output: 40_000 }],
    [/^minimax-m2\.7/, { context: 196_608, output: 131_072 }],
    // M2 / M2.1 / M2.5: 192k window with an equal answer cap.
    [/^minimax-m2/, { context: 196_608, output: 196_608 }],
  ],
};

/**
 * The table's own answer for one model: `{ context, output }` when a rule
 * matched, `undefined` when the family is unknown (the caller may then try
 * models.dev before falling back). Explicit options always take priority,
 * so this is only the value used when nothing was configured.
 */
export function tableLimits(platform, modelId) {
  const id = String(modelId ?? '').toLowerCase();
  for (const [pattern, limits] of RULES[platform] ?? []) {
    if (pattern.test(id)) return { ...limits };
  }
  return undefined;
}

/**
 * Guess `{ context, output }` for one model. Unknown platform or family falls
 * back to the platform default, then the plugin-wide placeholder.
 */
export function defaultLimits(platform, modelId) {
  return tableLimits(platform, modelId) ?? { ...(PLATFORM_DEFAULTS[platform] ?? FALLBACK) };
}

export const FALLBACK_LIMITS = { ...FALLBACK };
