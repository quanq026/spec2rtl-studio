/**
 * Real-Time Token & USD Cost Accounting for Spec2RTL Studio (`spec2rtl-studio`).
 *
 * Tracks per-step parent + child subagent LLM usage (`.spec2rtl/usage.jsonl`)
 * and System-1 Decision Model calls (`.spec2rtl/decisions.jsonl`) against
 * verified public / live-router rate cards for `cx/gpt-6-luna(xhigh)`,
 * `liquid/d1.3-ultra`, and DeepSeek models.
 */

import fs from 'node:fs';
import path from 'node:path';

export const USAGE_FILE = 'usage.jsonl';

/**
 * Verified per-1M-token USD rate table.
 * - `gpt-6-luna` (standard <=272k context): $0.10/1M uncached input, $0.01/1M cached input, $0.125/1M cache write, $0.50/1M output.
 * - `gpt-6-luna` (>272k long context): $0.20/1M uncached input, $0.02/1M cached input, $0.125/1M cache write, $0.75/1M output.
 * - `liquid/d1.3-ultra`: $0.042/1M input, $0.00/1M output (calibrated categorical decisions).
 */
export const MODEL_PRICING_CATALOG = Object.freeze({
  'gpt-6-luna': Object.freeze({
    id: 'gpt-6-luna',
    standard: Object.freeze({
      inputPer1M: 0.10,
      cacheReadPer1M: 0.01,
      cacheWritePer1M: 0.125,
      outputPer1M: 0.50,
    }),
    longContextThreshold: 272_000,
    longContext: Object.freeze({
      inputPer1M: 0.20,
      cacheReadPer1M: 0.02,
      cacheWritePer1M: 0.125,
      outputPer1M: 0.75,
    }),
  }),
  'gpt-5.6-terra': Object.freeze({
    id: 'gpt-5.6-terra',
    standard: Object.freeze({
      inputPer1M: 2.0,
      cacheReadPer1M: 0.2,
      cacheWritePer1M: 2.5,
      outputPer1M: 12.0,
    }),
    longContextThreshold: 272_000,
    longContext: Object.freeze({
      inputPer1M: 4.0,
      cacheReadPer1M: 0.4,
      cacheWritePer1M: 5.0,
      outputPer1M: 18.0,
    }),
  }),
  'gpt-6.1-terra': Object.freeze({
    id: 'gpt-6.1-terra',
    standard: Object.freeze({
      inputPer1M: 1.0,
      cacheReadPer1M: 0.05,
      cacheWritePer1M: 1.25,
      outputPer1M: 5.0,
    }),
    longContextThreshold: 272_000,
    longContext: Object.freeze({
      inputPer1M: 2.0,
      cacheReadPer1M: 0.1,
      cacheWritePer1M: 2.5,
      outputPer1M: 7.5,
    }),
  }),
  'gemini-4-neon': Object.freeze({
    id: 'gemini-4-neon',
    standard: Object.freeze({
      inputPer1M: 3.0,
      cacheReadPer1M: 0.15,
      cacheWritePer1M: 0.375,
      outputPer1M: 15.0,
    }),
  }),
  'gemini-4-hydrogen': Object.freeze({
    id: 'gemini-4-hydrogen',
    standard: Object.freeze({
      inputPer1M: 1.5,
      cacheReadPer1M: 0.075,
      cacheWritePer1M: 0.0833,
      outputPer1M: 7.5,
    }),
  }),
  'liquid/d1.3-ultra': Object.freeze({
    id: 'liquid/d1.3-ultra',
    standard: Object.freeze({
      inputPer1M: 0.042,
      cacheReadPer1M: 0.042,
      cacheWritePer1M: 0.042,
      outputPer1M: 0.0,
    }),
  }),
  'deepseek-chat': Object.freeze({
    id: 'deepseek-chat',
    standard: Object.freeze({
      inputPer1M: 0.28,
      cacheReadPer1M: 0.028,
      cacheWritePer1M: 0.28,
      outputPer1M: 0.42,
    }),
  }),
  'deepseek-reasoner': Object.freeze({
    id: 'deepseek-reasoner',
    standard: Object.freeze({
      inputPer1M: 0.28,
      cacheReadPer1M: 0.028,
      cacheWritePer1M: 0.28,
      outputPer1M: 0.42,
    }),
  }),
});

function envRate(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * Resolve per-1M-token USD rates for a model identifier and prompt length.
 */
export function resolveModelPricing(modelId = '', promptTokens = 0) {
  const m = String(modelId || '').trim().toLowerCase();
  if (!m || /\bfree\b/.test(m)) {
    return {
      modelFamily: m || 'unknown',
      tier: 'free',
      inputPer1M: 0,
      cacheReadPer1M: 0,
      cacheWritePer1M: 0,
      outputPer1M: 0,
    };
  }

  if (/gpt-6-luna|\bluna\b/.test(m)) {
    const entry = MODEL_PRICING_CATALOG['gpt-6-luna'];
    const isLong = Number(promptTokens || 0) > entry.longContextThreshold;
    const base = isLong ? entry.longContext : entry.standard;
    return {
      modelFamily: 'gpt-6-luna',
      tier: isLong ? '>272k' : '<=272k',
      inputPer1M: isLong ? base.inputPer1M : envRate('SPEC2RTL_LUNA_INPUT_PER_1M', base.inputPer1M),
      cacheReadPer1M: isLong ? base.cacheReadPer1M : envRate('SPEC2RTL_LUNA_CACHED_PER_1M', base.cacheReadPer1M),
      cacheWritePer1M: envRate('SPEC2RTL_LUNA_CACHE_WRITE_PER_1M', base.cacheWritePer1M),
      outputPer1M: isLong ? base.outputPer1M : envRate('SPEC2RTL_LUNA_OUTPUT_PER_1M', base.outputPer1M),
    };
  }

  if (/gpt-5\.6-terra/.test(m)) {
    const entry = MODEL_PRICING_CATALOG['gpt-5.6-terra'];
    const isLong = Number(promptTokens || 0) > entry.longContextThreshold;
    const base = isLong ? entry.longContext : entry.standard;
    return { modelFamily: 'gpt-5.6-terra', tier: isLong ? '>272k' : '<=272k', ...base };
  }
  if (/gpt-6\.1-terra|\bterra\b/.test(m)) {
    const entry = MODEL_PRICING_CATALOG['gpt-6.1-terra'];
    const isLong = Number(promptTokens || 0) > entry.longContextThreshold;
    const base = isLong ? entry.longContext : entry.standard;
    return { modelFamily: 'gpt-6.1-terra', tier: isLong ? '>272k' : '<=272k', ...base };
  }
  if (/gemini-4-neon|\bneon\b/.test(m)) {
    return { modelFamily: 'gemini-4-neon', tier: 'standard', ...MODEL_PRICING_CATALOG['gemini-4-neon'].standard };
  }
  if (/gemini-4-hydrogen|\bhydrogen\b/.test(m)) {
    return { modelFamily: 'gemini-4-hydrogen', tier: 'standard', ...MODEL_PRICING_CATALOG['gemini-4-hydrogen'].standard };
  }

  if (/liquid\/d1\.3|d1\.3-ultra/.test(m)) {
    const base = MODEL_PRICING_CATALOG['liquid/d1.3-ultra'].standard;
    return {
      modelFamily: 'liquid/d1.3-ultra',
      tier: 'decision',
      inputPer1M: envRate('SPEC2RTL_LIQUID_INPUT_PER_1M', base.inputPer1M),
      cacheReadPer1M: envRate('SPEC2RTL_LIQUID_INPUT_PER_1M', base.cacheReadPer1M),
      cacheWritePer1M: envRate('SPEC2RTL_LIQUID_INPUT_PER_1M', base.cacheWritePer1M),
      outputPer1M: 0,
    };
  }

  if (/deepseek-reasoner|deepseek-r1/.test(m)) {
    return { modelFamily: 'deepseek-reasoner', tier: 'standard', ...MODEL_PRICING_CATALOG['deepseek-reasoner'].standard };
  }
  if (/deepseek/.test(m)) {
    return { modelFamily: 'deepseek-chat', tier: 'standard', ...MODEL_PRICING_CATALOG['deepseek-chat'].standard };
  }

  // Fallback for unknown paid models: default to luna rates unless overridden
  return {
    modelFamily: m,
    tier: 'default',
    ...MODEL_PRICING_CATALOG['gpt-6-luna'].standard,
  };
}

/**
 * Normalize OpenAI/pi-ai/DSH usage payload into exact token buckets and USD cost.
 * Note: In pi-ai (`dsh-llm-pi-ai`), `inputTokens` is ALREADY uncached input (with `cacheReadTokens`
 * split out), whereas raw OpenAI `prompt_tokens` INCLUDES `prompt_tokens_details.cached_tokens`.
 */
export function calculateStepCost(usage = {}, modelId = '') {
  const hasRawOpenAiPrompt = usage.prompt_tokens !== undefined && usage.inputTokens === undefined && usage.uncachedInputTokens === undefined;
  const cacheReadTokens = Math.max(
    0,
    Number(usage.cacheReadTokens ?? usage.cached_tokens ?? usage.prompt_tokens_details?.cached_tokens ?? 0) || 0
  );
  const cacheWriteTokens = Math.max(0, Number(usage.cacheWriteTokens ?? usage.cache_creation_input_tokens ?? 0) || 0);
  const uncachedInputTokens = hasRawOpenAiPrompt
    ? Math.max(0, (Number(usage.prompt_tokens) || 0) - cacheReadTokens)
    : Math.max(0, Number(usage.uncachedInputTokens ?? usage.inputTokens ?? usage.input_tokens ?? 0) || 0);
  const outputTokens = Math.max(0, Number(usage.outputTokens ?? usage.completion_tokens ?? usage.output_tokens ?? 0) || 0);
  const promptTotal = uncachedInputTokens + cacheReadTokens + cacheWriteTokens;
  const totalTokens = Math.max(promptTotal + outputTokens, Number(usage.totalTokens ?? usage.total_tokens ?? 0) || 0);

  const rates = resolveModelPricing(modelId, promptTotal);
  const uncachedCostUsd = (uncachedInputTokens / 1_000_000) * rates.inputPer1M;
  const cacheReadCostUsd = (cacheReadTokens / 1_000_000) * rates.cacheReadPer1M;
  const cacheWriteCostUsd = (cacheWriteTokens / 1_000_000) * rates.cacheWritePer1M;
  const outputCostUsd = (outputTokens / 1_000_000) * rates.outputPer1M;
  const catalogCostUsd = uncachedCostUsd + cacheReadCostUsd + cacheWriteCostUsd + outputCostUsd;

  const explicitCost = Number(usage.cost ?? usage.costUsd ?? 0);
  const billedCostUsd = Number.isFinite(explicitCost) && explicitCost > 0 ? explicitCost : catalogCostUsd;

  return {
    modelFamily: rates.modelFamily,
    tier: rates.tier,
    rates,
    uncachedInputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    outputTokens,
    totalTokens,
    uncachedCostUsd: Number(uncachedCostUsd.toFixed(8)),
    cacheReadCostUsd: Number(cacheReadCostUsd.toFixed(8)),
    cacheWriteCostUsd: Number(cacheWriteCostUsd.toFixed(8)),
    outputCostUsd: Number(outputCostUsd.toFixed(8)),
    catalogCostUsd: Number(catalogCostUsd.toFixed(8)),
    totalCostUsd: Number(billedCostUsd.toFixed(8)),
  };
}

function readJsonlRecords(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  try {
    return fs
      .readFileSync(filePath, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Aggregate total LLM step cost (parent + all child subagents) and System-1 Decision Model cost
 * from `<cwd>/.spec2rtl/usage.jsonl` and `<cwd>/.spec2rtl/decisions.jsonl`.
 */
export function summarizeWorkspaceCost(cwd) {
  const specDir = path.join(path.resolve(cwd || process.cwd()), '.spec2rtl');
  const usageRows = readJsonlRecords(path.join(specDir, USAGE_FILE));
  const decisionRows = readJsonlRecords(path.join(specDir, 'decisions.jsonl'));

  const byRole = {};
  const byModel = {};
  let steps = 0;
  let parentSteps = 0;
  let subagentSteps = 0;
  let uncachedInputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;
  let llmCostUsd = 0;

  for (const row of usageRows) {
    steps += 1;
    if (row.isSubagent) subagentSteps += 1;
    else parentSteps += 1;

    const calc = calculateStepCost(
      {
        uncachedInputTokens: row.uncachedInputTokens ?? row.inputTokens ?? 0,
        cacheReadTokens: row.cacheReadTokens ?? 0,
        cacheWriteTokens: row.cacheWriteTokens ?? 0,
        outputTokens: row.outputTokens ?? 0,
        cost: row.providerCostUsd ?? 0,
      },
      row.model || ''
    );
    const rowCost = typeof row.costUsd === 'number' && row.costUsd > 0 ? row.costUsd : calc.totalCostUsd;

    uncachedInputTokens += calc.uncachedInputTokens;
    cacheReadTokens += calc.cacheReadTokens;
    cacheWriteTokens += calc.cacheWriteTokens;
    outputTokens += calc.outputTokens;
    totalTokens += calc.totalTokens;
    llmCostUsd += rowCost;

    const roleKey = String(row.role || (row.isSubagent ? 'subagent-worker' : 'rtl-orchestrator'));
    if (!byRole[roleKey]) {
      byRole[roleKey] = { steps: 0, uncachedInputTokens: 0, cacheReadTokens: 0, outputTokens: 0, totalTokens: 0, costUsd: 0 };
    }
    byRole[roleKey].steps += 1;
    byRole[roleKey].uncachedInputTokens += calc.uncachedInputTokens;
    byRole[roleKey].cacheReadTokens += calc.cacheReadTokens;
    byRole[roleKey].outputTokens += calc.outputTokens;
    byRole[roleKey].totalTokens += calc.totalTokens;
    byRole[roleKey].costUsd = Number((byRole[roleKey].costUsd + rowCost).toFixed(8));

    const modelKey = String(row.model || 'unknown');
    if (!byModel[modelKey]) {
      byModel[modelKey] = { steps: 0, uncachedInputTokens: 0, cacheReadTokens: 0, outputTokens: 0, totalTokens: 0, costUsd: 0 };
    }
    byModel[modelKey].steps += 1;
    byModel[modelKey].uncachedInputTokens += calc.uncachedInputTokens;
    byModel[modelKey].cacheReadTokens += calc.cacheReadTokens;
    byModel[modelKey].outputTokens += calc.outputTokens;
    byModel[modelKey].totalTokens += calc.totalTokens;
    byModel[modelKey].costUsd = Number((byModel[modelKey].costUsd + rowCost).toFixed(8));
  }

  let totalDecisions = 0;
  let disabledDecisions = 0;
  let externalCalls = 0;
  let fastPathCalls = 0;
  let localFallbackCalls = 0;
  let billedInputTokens = 0;
  let billedCostUsd = 0;
  let estimatedLiquidInputTokens = 0;
  let estimatedLiquidCostUsd = 0;
  const controlPlane = {
    actions: 0,
    escalations: 0,
    abstentionStops: 0,
    byTier: {},
  };

  for (const dec of decisionRows) {
    const drv = String(dec.driver || '');
    if (drv === 'control-plane') {
      controlPlane.actions += 1;
      if (dec.kind === 'CP_abstention_gate') {
        controlPlane.abstentionStops += 1;
      } else {
        if (dec.escalated) controlPlane.escalations += 1;
        const t = String(dec.tier || dec.choice || 'unknown');
        controlPlane.byTier[t] = (controlPlane.byTier[t] || 0) + 1;
      }
      continue;
    }
    totalDecisions += 1;
    if (drv === 'none') {
      disabledDecisions += 1;
      continue;
    }
    if (dec.fastPath || drv === 'hybrid-local') {
      fastPathCalls += 1;
    } else if (drv === 'openrouter' || drv === 'google-decision-1' || drv === 'jev' || drv === 'self-hosted-decision') {
      externalCalls += 1;
      const inTok = Number(dec.usage?.input_tokens ?? 0) || 0;
      const cUsd = Number(dec.usage?.cost ?? 0) || ((inTok / 1_000_000) * 0.042);
      billedInputTokens += inTok;
      billedCostUsd += cUsd;
      estimatedLiquidInputTokens += inTok;
      estimatedLiquidCostUsd += cUsd;
    } else {
      localFallbackCalls += 1;
      const estTok = Number(dec.estimatedLiquidInputTokens ?? 0) || 0;
      const estUsd = Number(dec.estimatedLiquidCostUsd ?? 0) || ((estTok / 1_000_000) * 0.042);
      estimatedLiquidInputTokens += estTok;
      estimatedLiquidCostUsd += estUsd;
    }
  }

  return {
    llm: {
      steps,
      parentSteps,
      subagentSteps,
      uncachedInputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      outputTokens,
      totalTokens,
      costUsd: Number(llmCostUsd.toFixed(8)),
      byRole,
      byModel,
    },
    decisionModel: {
      totalDecisions,
      disabledDecisions,
      externalCalls,
      fastPathCalls,
      localFallbackCalls,
      billedInputTokens,
      billedCostUsd: Number(billedCostUsd.toFixed(8)),
      estimatedLiquidInputTokens,
      estimatedLiquidCostUsd: Number(estimatedLiquidCostUsd.toFixed(8)),
      controlPlane,
    },
    totalBilledCostUsd: Number((llmCostUsd + billedCostUsd).toFixed(8)),
    totalWithProjectedLiquidUsd: Number((llmCostUsd + estimatedLiquidCostUsd).toFixed(8)),
  };
}
