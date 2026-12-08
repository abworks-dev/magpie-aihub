import test from 'node:test';
import assert from 'node:assert/strict';
import { configModels, settings } from '../src/config.mjs';
import { defaultLimits, FALLBACK_LIMITS } from '../src/limits.mjs';

test('defaultLimits guesses per platform family', () => {
  assert.deepEqual(defaultLimits('gemini', 'gemini-2.5-pro'), { context: 1_048_576, output: 65_536 });
  assert.deepEqual(defaultLimits('gemini', 'gemini-1.5-flash'), { context: 1_048_576, output: 8_192 });
  assert.deepEqual(defaultLimits('openai', 'gpt-5.1'), { context: 400_000, output: 128_000 });
  assert.deepEqual(defaultLimits('openai', 'gpt-4.1-mini'), { context: 1_047_576, output: 32_768 });
  assert.deepEqual(defaultLimits('openai', 'o3-mini'), { context: 200_000, output: 100_000 });
  assert.deepEqual(defaultLimits('openai', 'o4-mini'), { context: 200_000, output: 100_000 });
  assert.deepEqual(defaultLimits('deepseek', 'deepseek-chat'), { context: 131_072, output: 65_536 });
  assert.deepEqual(defaultLimits('deepseek', 'deepseek-reasoner'), { context: 131_072, output: 65_536 });
  assert.deepEqual(defaultLimits('deepseek', 'deepseek-v3.1'), { context: 163_840, output: 32_768 });
  assert.deepEqual(defaultLimits('deepseek', 'deepseek-v3.2'), { context: 131_072, output: 65_536 });
  assert.deepEqual(defaultLimits('zhipu', 'glm-4.6'), { context: 202_752, output: 131_072 });
  assert.deepEqual(defaultLimits('zhipu', 'glm-4-plus'), { context: 128_000, output: 4_096 });
  assert.deepEqual(defaultLimits('kimi', 'kimi-k2-0905-preview'), { context: 262_144, output: 262_144 });
  assert.deepEqual(defaultLimits('kimi', 'kimi-latest'), { context: 128_000, output: 4_096 });
  assert.deepEqual(defaultLimits('grok', 'grok-4-fast'), { context: 2_000_000, output: 30_000 });
  assert.deepEqual(defaultLimits('grok', 'grok-3-mini'), { context: 131_072, output: 8_192 });
  assert.deepEqual(defaultLimits('grok', 'grok-3'), { context: 131_072, output: 32_768 });
});

test('defaultLimits guesses the 2026 generations', () => {
  // Claude: 5.x / 4.6+ / frontier at 1M, the 4-to-4.5 line at 200k.
  assert.deepEqual(defaultLimits('claude', 'claude-sonnet-5-5'), { context: 1_000_000, output: 128_000 });
  assert.deepEqual(defaultLimits('claude', 'claude-opus-5-5'), { context: 1_000_000, output: 128_000 });
  assert.deepEqual(defaultLimits('claude', 'claude-sonnet-5'), { context: 1_000_000, output: 128_000 });
  assert.deepEqual(defaultLimits('claude', 'claude-fable-5-2'), { context: 1_000_000, output: 128_000 });
  assert.deepEqual(defaultLimits('anthropic', 'claude-opus-4-7'), { context: 1_000_000, output: 128_000 });
  assert.deepEqual(defaultLimits('anthropic', 'claude-opus-4-6-fast'), { context: 1_000_000, output: 128_000 });
  assert.deepEqual(defaultLimits('anthropic', 'claude-sonnet-4-5'), { context: 200_000, output: 64_000 });
  assert.deepEqual(defaultLimits('anthropic', 'claude-haiku-4-5'), { context: 200_000, output: 64_000 });
  assert.deepEqual(defaultLimits('anthropic', 'claude-sonnet-4'), { context: 200_000, output: 64_000 });
  assert.deepEqual(defaultLimits('anthropic', 'claude-opus-4-1'), { context: 200_000, output: 32_000 });
  assert.deepEqual(defaultLimits('anthropic', 'claude-3-5-sonnet-20240620'), { context: 200_000, output: 8_192 });
  // OpenAI: GPT-6 and the 5.4+ flagship at 1.05M, mini/nano and -chat below.
  assert.deepEqual(defaultLimits('openai', 'gpt-6-astra'), { context: 1_050_000, output: 128_000 });
  assert.deepEqual(defaultLimits('openai', 'gpt-6.2-sol'), { context: 1_050_000, output: 128_000 });
  assert.deepEqual(defaultLimits('openai', 'gpt-5.4'), { context: 1_050_000, output: 128_000 });
  assert.deepEqual(defaultLimits('openai', 'gpt-5.5-pro'), { context: 1_050_000, output: 128_000 });
  assert.deepEqual(defaultLimits('openai', 'gpt-5.4-mini'), { context: 400_000, output: 128_000 });
  assert.deepEqual(defaultLimits('openai', 'gpt-5.1-chat'), { context: 128_000, output: 16_384 });
  assert.deepEqual(defaultLimits('openai', 'gpt-5.2-codex'), { context: 400_000, output: 128_000 });
  assert.deepEqual(defaultLimits('openai', 'gpt-oss-120b'), { context: 131_072, output: 65_536 });
  // DeepSeek V4 / Flash: 1M window, 384k answer cap.
  assert.deepEqual(defaultLimits('deepseek', 'deepseek-v4-pro'), { context: 1_048_576, output: 393_216 });
  assert.deepEqual(defaultLimits('deepseek', 'deepseek-flash'), { context: 1_048_576, output: 393_216 });
  assert.deepEqual(defaultLimits('deepseek', 'deepseek-r1-0528'), { context: 163_840, output: 32_768 });
  // GLM 5.2+ at 1M (bigmodel.cn), 4.6/4.7 at 200k.
  assert.deepEqual(defaultLimits('zhipu', 'glm-5.4'), { context: 1_000_000, output: 131_072 });
  assert.deepEqual(defaultLimits('zhipu', 'glm-5.3-flash'), { context: 1_000_000, output: 131_072 });
  assert.deepEqual(defaultLimits('zhipu', 'glm-5.2'), { context: 1_000_000, output: 131_072 });
  assert.deepEqual(defaultLimits('zhipu', 'glm-5-turbo'), { context: 202_752, output: 131_072 });
  assert.deepEqual(defaultLimits('zhipu', 'glm-4.7-flash'), { context: 202_752, output: 16_384 });
  assert.deepEqual(defaultLimits('zhipu', 'glm-4.5-air'), { context: 131_072, output: 98_304 });
  // Kimi K3 at 1M window and answer cap; K2.5/thinking at 256k.
  assert.deepEqual(defaultLimits('kimi', 'kimi-k3'), { context: 1_048_576, output: 1_048_576 });
  assert.deepEqual(defaultLimits('kimi', 'kimi-k3.1-pro-highspeed'), { context: 1_048_576, output: 1_048_576 });
  assert.deepEqual(defaultLimits('kimi', 'kimi-k2-thinking'), { context: 262_144, output: 262_144 });
  assert.deepEqual(defaultLimits('kimi', 'kimi-k2.5'), { context: 262_144, output: 262_144 });
  assert.deepEqual(defaultLimits('kimi', 'kimi-k2.7-code'), { context: 262_144, output: 262_144 });
  // Grok 4.5+ share the 500k window; 4.3 keeps 1M; 4.1/4-fast go long.
  assert.deepEqual(defaultLimits('grok', 'grok-4.7'), { context: 500_000, output: 500_000 });
  assert.deepEqual(defaultLimits('grok', 'grok-4.6'), { context: 500_000, output: 500_000 });
  assert.deepEqual(defaultLimits('grok', 'grok-4.5'), { context: 500_000, output: 500_000 });
  assert.deepEqual(defaultLimits('grok', 'grok-4.1-fast'), { context: 2_000_000, output: 30_000 });
  assert.deepEqual(defaultLimits('grok', 'grok-4.3'), { context: 1_000_000, output: 30_000 });
  assert.deepEqual(defaultLimits('grok', 'grok-code-fast-1'), { context: 256_000, output: 10_000 });
  // Gemini 3 and Gemma.
  assert.deepEqual(defaultLimits('gemini', 'gemini-3-pro-preview'), { context: 1_048_576, output: 65_536 });
  assert.deepEqual(defaultLimits('gemini', 'gemini-3.1-flash-lite'), { context: 1_048_576, output: 65_536 });
  assert.deepEqual(defaultLimits('gemini', 'gemma-4-31b-it'), { context: 262_144, output: 16_384 });
  // MiniMax M2 line.
  assert.deepEqual(defaultLimits('minimax', 'minimax-m2'), { context: 196_608, output: 196_608 });
  assert.deepEqual(defaultLimits('minimax', 'minimax-m2.5'), { context: 196_608, output: 196_608 });
  assert.deepEqual(defaultLimits('minimax', 'minimax-m2.7'), { context: 196_608, output: 131_072 });
  // Qwen ids that ride AIHub's OpenAI-compatible pool bare.
  assert.deepEqual(defaultLimits('openai', 'qwen3.6-flash'), { context: 1_000_000, output: 65_536 });
  assert.deepEqual(defaultLimits('openai', 'qwen-plus'), { context: 1_000_000, output: 65_536 });
  assert.deepEqual(defaultLimits('openai', 'qwen3.5-397b-a17b'), { context: 262_144, output: 65_536 });
  assert.deepEqual(defaultLimits('openai', 'qwen3-coder'), { context: 262_144, output: 65_536 });
  assert.deepEqual(defaultLimits('openai', 'qwen3-235b-a22b-2507'), { context: 131_072, output: 32_768 });
  assert.deepEqual(defaultLimits('openai', 'qwen-2.5-72b-instruct'), { context: 32_768, output: 16_384 });
});

test('defaultLimits falls back when the family is unknown', () => {
  assert.deepEqual(defaultLimits('openai', 'some-new-model'), { context: 128_000, output: 16_384 });
  assert.deepEqual(defaultLimits('unknown-platform', 'whatever'), { context: 128_000, output: 16_384 });
  assert.deepEqual(defaultLimits('gemini', 'gemini-9'), { context: 1_000_000, output: 32_768 });
  assert.deepEqual(defaultLimits('anthropic', 'claude-999'), { context: 200_000, output: 64_000 });
  assert.deepEqual(defaultLimits('claude', 'claude-999'), { context: 200_000, output: 64_000 });
  assert.deepEqual(defaultLimits('minimax', 'minimax-m9'), { context: 196_608, output: 65_536 });
  assert.deepEqual(FALLBACK_LIMITS, { context: 128_000, output: 16_384 });
});

test('configModels applies the guessed limit and keeps explicit values', () => {
  const options = settings({
    models: [
      { id: 'gemini::gemini-2.5-pro' },
      { id: 'gpt-5.1' },
      { id: 'deepseek::deepseek-chat', context: 64_000, output: 8_000 },
      { id: 'claude::claude-sonnet-5-5' },
    ],
  });
  const models = configModels(options);
  assert.deepEqual(models['gemini::gemini-2.5-pro'].limit, { context: 1_048_576, output: 65_536 });
  assert.deepEqual(models['gpt-5.1'].limit, { context: 400_000, output: 128_000 });
  assert.deepEqual(models['deepseek::deepseek-chat'].limit, { context: 64_000, output: 8_000 });
  assert.deepEqual(models['claude::claude-sonnet-5-5'].limit, { context: 1_000_000, output: 128_000 });
});

test('configModels falls back to 128k when the model is unknown', () => {
  const models = configModels(settings({ models: [{ id: 'gpt-4-unknown-x' }] }));
  assert.deepEqual(models['gpt-4-unknown-x'].limit, { context: 128_000, output: 16_384 });
});
