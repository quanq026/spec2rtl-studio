/**
 * System 1 Decision Model Router Seam (`ctx.rtlDecisionRouter`).
 *
 * Designed specifically for low-latency bounded categorical routing with
 * calibrated probability distributions & built-in abstention thresholds,
 * keeping code-generation/reasoning locked on DeepSeek while accelerating:
 *   D1: Sub-function complexity & RAG/model-tier classification
 *   D2: Structured EDA / VCD failure root-cause categorization
 *   D3: 4-Choice Adaptive Reflection routing with Abstention -> Human escalation
 *   D4: Next Role Preset selection
 *
 * Drivers:
 *   - 'hybrid' (smart router: 0ms deterministic fast-paths for clear gates + D4, batched/cached OpenRouter google/gemini-decision-1 for hard routing)
 *   - 'calibrated-local' (default when unconfigured, deterministic 0ms hardware-feature classifier)
 *   - 'openrouter' (always-external OpenRouter Decisions API for D1-D4)
 *   - 'google-decision-1' (Google Decisions API HTTP adapter, falls back cleanly on timeout/missing creds)
 *   - 'jev' (TypeSafe AI Jev System-1 HTTP adapter, falls back cleanly on timeout/missing creds)
 */

import { randomUUID } from 'node:crypto';

export const DECISION_DRIVERS = Object.freeze({
  NONE: 'none',
  LOCAL: 'calibrated-local',
  HYBRID: 'hybrid',
  GOOGLE_DECISION_1: 'google-decision-1',
  OPENROUTER: 'openrouter',
  JEV: 'jev',
});

export const D1_CHOICES = Object.freeze(['comb_logic', 'fsm_control', 'pipeline_datapath', 'memory_fifo']);
export const D2_CHOICES = Object.freeze([
  'inferred_latch',
  'bitwidth_truncation',
  'reset_polarity',
  'latency_off_by_one',
  'x_propagation',
  'handshake_bug',
  'syntax_unsynthesizable',
  'logic_mismatch',
]);
export const D3_CHOICES = Object.freeze([
  'choice_1_spec',
  'choice_2_upstream',
  'choice_3_current',
  'choice_4_human',
]);
export const D4_CHOICES = Object.freeze([
  'spec-architect',
  'spec-verifier',
  'pseudo-coder',
  'python-golden-coder',
  'rtl-workhorse',
  'reflection-auditor',
]);

export const DEFAULT_OPENROUTER_DECISIONS_URL = 'https://openrouter.ai/api/alpha/decisions';
const DEFAULT_OPENROUTER_DECISION_MODEL = 'liquid/d1.3-ultra';
export const DECISION_MODEL_ID = DEFAULT_OPENROUTER_DECISION_MODEL;
export const LIQUID_D1_3_ULTRA_INPUT_COST_PER_1M = 0.042;

const NEGATIVE_PROBE_TTL_MS = 5 * 60 * 1000;
const unavailableModelEndpoints = new Map();

export function maskDecisionKeyHint(rawKey) {
  const s = String(rawKey || '').trim();
  if (!s) return '';
  if (s.length <= 10) return '••••';
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

function isOpenAiChatUrl(rawUrl) {
  const u = String(rawUrl || '').trim().replace(/\/+$/, '');
  return /\/chat\/completions$/i.test(u) || /\/v1$/i.test(u);
}

function normalizeDecisionEndpointUrl(rawUrl) {
  const u = String(rawUrl || '').trim();
  if (!u) return DEFAULT_OPENROUTER_DECISIONS_URL;
  if (/\/v1\/?$/i.test(u)) return `${u.replace(/\/+$/, '')}/chat/completions`;
  return u;
}

function parseJsonObjectFromChatText(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    const m = s.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      return JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
}

/**
 * Live zero-token connectivity & credential probe for the configured System-1 Decision Model provider.
 * Returns honest `connected: true|false` so UI status dots reflect real reachability & key validity.
 */
export async function probeDecisionConnection(options = {}) {
  const checkedAt = new Date().toISOString();
  const startedAt = Date.now();
  const driver = String(options.driver ?? process.env.SPEC2RTL_DECISION_DRIVER ?? DECISION_DRIVERS.HYBRID).trim().toLowerCase();
  const apiUrl = String(options.apiUrl || options.openrouterUrl || process.env.OPENROUTER_DECISION_URL || DEFAULT_OPENROUTER_DECISIONS_URL).trim();
  const apiKey = String(
    options.apiKey !== undefined
      ? options.apiKey
      : (options.openrouterKey !== undefined ? options.openrouterKey : (process.env.OPENROUTER_API_KEY ?? ''))
  ).trim();
  const fetchFn = options.fetchImpl || globalThis.fetch;
  const timeoutMs = Math.min(Math.max(500, Number(options.timeoutMs ?? 4500)), 10000);

  if (driver === DECISION_DRIVERS.LOCAL || driver === DECISION_DRIVERS.NONE) {
    return {
      ok: false,
      connected: false,
      status: 'local_only',
      providerLabel: 'Local Heuristic',
      message: 'External API disabled (local heuristic only)',
      latencyMs: 0,
      checkedAt,
    };
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(apiUrl);
  } catch {
    return {
      ok: false,
      connected: false,
      status: 'unreachable',
      providerLabel: 'Custom API',
      message: 'Invalid endpoint URL',
      latencyMs: 0,
      checkedAt,
    };
  }

  const isOpenRouter = /(?:^|\.)openrouter\.ai$/i.test(parsedUrl.hostname);
  const providerLabel = isOpenRouter ? 'OpenRouter' : 'Custom API';

  if (isOpenRouter && !apiKey) {
    return {
      ok: false,
      connected: false,
      status: 'missing_key',
      providerLabel,
      message: 'API key missing',
      latencyMs: 0,
      checkedAt,
    };
  }

  if (typeof fetchFn !== 'function') {
    return {
      ok: false,
      connected: false,
      status: 'unreachable',
      providerLabel,
      message: 'Fetch API unavailable',
      latencyMs: 0,
      checkedAt,
    };
  }

  let probeUrl;
  if (isOpenRouter) {
    probeUrl = `${parsedUrl.origin}/api/v1/auth/key`;
  } else {
    const clean = apiUrl.replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(clean)) {
      probeUrl = clean.replace(/\/chat\/completions$/i, '/models');
    } else if (/\/v1$/i.test(clean)) {
      probeUrl = `${clean}/models`;
    } else {
      probeUrl = clean;
    }
  }

  const headers = { Accept: 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  try {
    const res = await fetchFn(probeUrl, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (res.status === 200 || (res.ok && !isOpenRouter)) {
      return {
        ok: true,
        connected: true,
        status: 'connected',
        providerLabel,
        message: 'Connected',
        latencyMs,
        checkedAt,
      };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        connected: false,
        status: apiKey ? 'invalid_key' : 'missing_key',
        providerLabel,
        message: apiKey ? `Invalid API key (HTTP ${res.status})` : 'API key missing',
        latencyMs,
        checkedAt,
      };
    }
    return {
      ok: false,
      connected: false,
      status: 'unreachable',
      providerLabel,
      message: `HTTP ${res.status}`,
      latencyMs,
      checkedAt,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const reason = err?.name === 'TimeoutError' ? 'Request timed out' : (err?.message || 'Network error');
    return {
      ok: false,
      connected: false,
      status: 'unreachable',
      providerLabel,
      message: reason,
      latencyMs,
      checkedAt,
    };
  }
}

export function parseToggleFlag(raw, defaultValue = true) {
  if (raw === undefined || raw === null || raw === '') return defaultValue;
  if (typeof raw === 'boolean') return raw;
  const norm = String(raw).trim().toLowerCase();
  if (['off', '0', 'false', 'no', 'none', 'disabled'].includes(norm)) return false;
  if (['on', '1', 'true', 'yes', 'enabled'].includes(norm)) return true;
  return defaultValue;
}

export function isDecisionModelEnabled(options = {}) {
  if (options.enabled !== undefined) return parseToggleFlag(options.enabled, true);
  if (options.decisionModel !== undefined) return parseToggleFlag(options.decisionModel, true);
  if (process.env.SPEC2RTL_DECISION_MODEL !== undefined && process.env.SPEC2RTL_DECISION_MODEL !== '') {
    return parseToggleFlag(process.env.SPEC2RTL_DECISION_MODEL, true);
  }
  const reqDriver = String(options.driver ?? process.env.SPEC2RTL_DECISION_DRIVER ?? '').trim().toLowerCase();
  if (reqDriver === DECISION_DRIVERS.NONE) return false;
  return true;
}

function estimateDecisionPayloadTokens(questionSpecs, statePayload, model) {
  const bytes = Buffer.byteLength(JSON.stringify({ model, state: statePayload, questions: questionSpecs }), 'utf8');
  return Math.max(1, Math.ceil(bytes / 4));
}

function computeLiquidDecisionCostUsd(inputTokens) {
  return Number(((Math.max(0, Number(inputTokens) || 0) / 1_000_000) * LIQUID_D1_3_ULTRA_INPUT_COST_PER_1M).toFixed(8));
}

export const DECISION_INSTRUCTIONS = Object.freeze({
  D1_subfunction_profile:
    'Classify the hardware module architecture profile from its contract specification (ports, clock_domain, reset_polarity, latency_cycles, handshake, functionality).',
  D2_failure_category:
    'Identify the single dominant technical root cause behind this hardware verification/EDA tool failure.',
  D3_reflection_route:
    'Choose the optimal Adaptive Reflection recovery route for this failing hardware module based on logs, waveforms, call dependencies, and spec contract.',
  D4_next_preset:
    'Select the next specialized RTL engineering agent role needed to advance the current Spec2RTL+ pipeline state.',
});

export const DECISION_CRITERIA = Object.freeze({
  D1_subfunction_profile: {
    comb_logic: 'Purely combinational datapath or LUT/ALU block (clock_domain=combinational, latency_cycles=0, no internal registers/FSM/FIFO storage).',
    fsm_control: 'Sequential state machine, protocol controller, timer, or handshake controller (UART/SPI/arbiter/valid-ready ctrl) governed by explicit state transitions.',
    pipeline_datapath: 'Multi-cycle clocked arithmetic, cryptographic round, DSP/FIR/MAC, or registered multi-stage transform datapath (may integrate submodules or pipeline stages).',
    memory_fifo: 'Storage-centric FIFO, ring buffer, SRAM/BRAM controller, queue, or register file tracking read/write pointers and full/empty occupancy.',
  },
  D2_failure_category: {
    inferred_latch: 'Yosys or linter inferred an unintended latch ($dlatch / incomplete if-case branch assignment in combinational logic).',
    bitwidth_truncation: 'Verilator or compiler width mismatch/truncation/expansion warning (%Warning-WIDTHTRUNC / WIDTHEXPAND / bitwidth / size mismatch).',
    reset_polarity: 'Wrong reset polarity or sync/async sensitivity (e.g., active-low vs active-high inverted or wrong reset state at cycle 0..2).',
    latency_off_by_one: 'Cycle timing / pipeline alignment off by one or more clock cycles (early/late valid, tx_done, or loopback latency shift).',
    x_propagation: 'Uninitialized register or tri-state X/Z propagation visible in simulation or VCD traces.',
    handshake_bug: 'Valid/ready, req/ack, full/empty, or tx_start/tx_busy flow-control protocol error dropping, duplicating, or locking beats.',
    syntax_unsynthesizable: 'Tool parser syntax error, unsupported SystemVerilog feature in Yosys 0.9 (e.g. typedef enum/localparam syntax error), undeclared signal, or non-synthesizable construct.',
    logic_mismatch: 'Synthesizes and compiles cleanly, but functional behavior or testbench assertions fail against expected golden output values.',
  },
  D3_reflection_route: {
    choice_1_spec: 'The specification or .spec2rtl/info_dictionary.json contract itself contains contradictory, impossible, or mismatched requirements (e.g. 0-cycle latency demanded alongside registered hold-after-reset, or port width mismatch vs original spec).',
    choice_2_upstream: 'Current top/wrapper module logic and wiring match the spec, so failure originates inside an upstream callee/submodule listed in `calls` whose outputs misbehave (fix upstream dependency).',
    choice_3_current: 'Failure is localized inside the current module RTL, testbench stimulus, or Verilog syntax and can be resolved directly in the current module without altering the contract or upstream callees.',
    choice_4_human: 'Insufficient diagnostic signal, genuinely ambiguous architectural trade-off, or unresolvable spec impossibility requiring human engineer escalation.',
  },
  D4_next_preset: {
    'spec-architect': 'Stage 0/1 spec ingestion, summaries, DAG plan.json, and info_dictionary.json authoring.',
    'spec-verifier': 'Read-only contract or pseudocode cross-verification via spec_verify.',
    'pseudo-coder': 'Stage 2.1 cycle-accurate hardware pseudocode authoring.',
    'python-golden-coder': 'Stage 2.2 bit-accurate Python reference oracle + vector export.',
    'rtl-workhorse': 'Stage 2.3/4 synthesizable SystemVerilog/HLS coding and Verilator/Icarus/Yosys signoff.',
    'reflection-auditor': 'Stage 3 VCD waveform and 4-state failure forensics.',
  },
});

const SPEC_CONFLICT_RE = /\b(contradict\w*|impossib\w*|discrepanc\w*|mutually\s+exclusive|conflict\w*\s+with\s+spec|spec\s+conflict\w*|ambig\w+\s+spec|silent\s+on\s+required)\b/i;

/**
 * Extract unambiguous deterministic hardware/EDA gate triggers from tool logs.
 */
export function detectDeterministicGates({ stage = '', logText = '', latchCount = 0 } = {}) {
  const txt = `${stage}\n${logText}`;
  const hasLatch = Number(latchCount) > 0 || /\$dlatch\b|latch inferred for signal|inferred latch/i.test(txt);
  const hasSyntax = /(?:error:\s*syntax error|unexpected\s+tok_|unable to bind wire\/reg|cannot synthesize|non-synthesizable|%Error-(?:TIMESCALEMOD|STMTDLY|PROCASSWIRE|ASSIGNIN|MODDUP|PINMISSING|IMPLICIT|BLKANDNBLK|UNDRIVEN|MULTIDRIVEN)\b|%Warning-(?:MULTITOP|BLKSEQ|COMBDLY|IMPLICIT|PINMISSING|CASEINCOMPLETE|UNUSED|UNDRIVEN|UNOPTFLAT|UNOPT|UNSIGNED|CASEX|CASEOVERLAP|ALWCOMBORDER|LATCH)\b|Exiting due to \d+ warning(?:\(s\))?|Module\s+[`\\'\w]+\s+referenced in module[\s\S]{0,80}is not part of the design|Unknown module type|instantiates undefined entity|Gate-Level Structural Guard)/i.test(txt);
  const hasWidthLint = /%Warning-WIDTH(?:TRUNC|EXPAND)?\b/i.test(txt);
  const hasXProp = /Post-synthesis output is X\/Z|\bgot=[01xz]*[xz][01xz]*\b/i.test(txt);
  const hasSimFail = /\$fatal\b|\b(?:simulation\s+)?fail(?:ed)?\b[^\n]*(?:cycle|exp|got|mismatch|timeout|sec-|reset)|tb_fail\s*=\s*1|\bsim=false\b|Quartus Post-Synth VCD Mismatch/i.test(txt);
  const flags = [];
  if (hasSyntax) flags.push('syntax_unsynthesizable');
  if (hasLatch) flags.push('inferred_latch');
  if (hasWidthLint) flags.push('bitwidth_truncation');
  if (hasXProp) flags.push('x_propagation');
  return { hasLatch, hasSyntax, hasWidthLint, hasXProp, hasSimFail, flags };
}

function buildFastPathProbs(choices, winner, winnerProb = 0.99) {
  const remCount = Math.max(1, choices.length - 1);
  const rem = Number(((1 - winnerProb) / remCount).toFixed(4));
  const probs = {};
  let acc = 0;
  for (const c of choices) {
    if (c !== winner) {
      probs[c] = rem;
      acc += rem;
    }
  }
  probs[winner] = Number((1 - acc).toFixed(4));
  return probs;
}

function hasSpecConflictCueInPayload(payload = {}) {
  return SPEC_CONFLICT_RE.test(`${payload.auditNotes || ''} ${payload.logText || ''}`);
}

function summarizeContextForExternalDecision(kind, payload = {}) {
  if (!payload || typeof payload !== 'object') return payload;
  if (kind === 'D1_subfunction_profile') {
    return {
      name: payload.name,
      inputs: payload.inputs,
      outputs: payload.outputs,
      clock_domain: payload.clock_domain,
      reset_polarity: payload.reset_polarity,
      latency_cycles: payload.latency_cycles,
      handshake: payload.handshake,
      functionality: payload.functionality,
      steps: payload.steps,
      calls: payload.calls,
    };
  }
  if (kind === 'D2_failure_category') {
    return {
      stage: payload.stage,
      latchCount: Number(payload.latchCount ?? 0),
      hardGateFlags: detectDeterministicGates(payload).flags,
      logText: String(payload.logText || '').slice(0, 2600),
      vcdExcerpt: payload.vcdInfo?.markdown ? String(payload.vcdInfo.markdown).slice(0, 1200) : null,
    };
  }
  if (kind === 'D3_reflection_route') {
    const notesText = String(payload.auditNotes || payload.logText || '');
    return {
      subfunction: payload.subfn?.name || payload.state?.active_subfunction || null,
      wave: payload.subfn?.wave ?? 0,
      upstreamCallees: payload.subfn?.calls || [],
      localRetries: payload.subfn?.local_retries ?? 0,
      failureHistory: payload.subfn?.failure_history || [],
      consecutiveFailures: payload.state?.reflection?.consecutive_failures ?? 0,
      maxAutoRetries: payload.state?.reflection?.max_auto_retries ?? 4,
      failureCategory: payload.failureCategory || null,
      hardGateFlags: detectDeterministicGates({
        stage: payload.stage || '',
        logText: notesText,
        latchCount: payload.latchCount ?? 0,
      }).flags,
      activeRtlExcerpt: payload.activeRtlExcerpt ? String(payload.activeRtlExcerpt).slice(0, 2000) : null,
      contractSummary: payload.contractSummary ? String(payload.contractSummary).slice(0, 1600) : null,
      vcdExcerpt: payload.vcdInfo?.markdown || payload.state?.latest_vcd?.markdown
        ? String(payload.vcdInfo?.markdown || payload.state?.latest_vcd?.markdown).slice(0, 1200)
        : null,
      auditNotes: notesText.slice(0, 2600),
    };
  }
  if (kind === 'diagnostic_bundle') {
    const notesText = String(payload.logText || payload.auditNotes || '');
    return {
      stage: payload.stage,
      latchCount: Number(payload.latchCount ?? 0),
      hardGateFlags: detectDeterministicGates(payload).flags,
      subfunction: payload.subfn?.name || payload.state?.active_subfunction || null,
      wave: payload.subfn?.wave ?? 0,
      upstreamCallees: payload.subfn?.calls || [],
      localRetries: payload.subfn?.local_retries ?? 0,
      failureHistory: payload.subfn?.failure_history || [],
      consecutiveFailures: payload.state?.reflection?.consecutive_failures ?? 0,
      maxAutoRetries: payload.state?.reflection?.max_auto_retries ?? 4,
      failureCategory: payload.failureCategory || null,
      activeRtlExcerpt: payload.activeRtlExcerpt ? String(payload.activeRtlExcerpt).slice(0, 2000) : null,
      contractSummary: payload.contractSummary ? String(payload.contractSummary).slice(0, 1600) : null,
      vcdExcerpt: payload.vcdInfo?.markdown || payload.state?.latest_vcd?.markdown
        ? String(payload.vcdInfo?.markdown || payload.state?.latest_vcd?.markdown).slice(0, 1200)
        : null,
      logText: notesText.slice(0, 2600),
    };
  }
  return payload;
}

function softmax(logitsMap, temperature = 1.0) {
  const keys = Object.keys(logitsMap);
  const scaled = keys.map((k) => (Number(logitsMap[k]) || 0) / Math.max(0.1, temperature));
  const maxVal = Math.max(...scaled);
  const exps = scaled.map((v) => Math.exp(v - maxVal));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  const probs = {};
  for (let i = 0; i < keys.length; i++) {
    probs[keys[i]] = Number((exps[i] / sum).toFixed(4));
  }
  return probs;
}

function topChoice(probs) {
  let bestKey = null;
  let bestProb = -1;
  for (const [k, p] of Object.entries(probs)) {
    if (p > bestProb) {
      bestKey = k;
      bestProb = p;
    }
  }
  return { choice: bestKey, confidence: Number(bestProb.toFixed(4)) };
}

/**
 * Resolve driver order & API endpoints from options or environment variables.
 */
export function resolveDecisionDriver(options = {}) {
  if (!isDecisionModelEnabled(options)) {
    return DECISION_DRIVERS.NONE;
  }
  const requested = (options.driver ?? process.env.SPEC2RTL_DECISION_DRIVER ?? DECISION_DRIVERS.LOCAL).toLowerCase();
  if (requested === DECISION_DRIVERS.NONE) {
    return DECISION_DRIVERS.NONE;
  }
  if (requested === DECISION_DRIVERS.HYBRID) {
    if (options.openrouterKey || process.env.OPENROUTER_API_KEY || options.openrouterUrl || process.env.OPENROUTER_DECISION_URL) {
      return DECISION_DRIVERS.HYBRID;
    }
    if (options.googleUrl || process.env.GOOGLE_DECISION_API_URL) {
      return DECISION_DRIVERS.GOOGLE_DECISION_1;
    }
    if (options.jevUrl || process.env.JEV_API_URL) {
      return DECISION_DRIVERS.JEV;
    }
    return DECISION_DRIVERS.LOCAL;
  }
  if (requested === DECISION_DRIVERS.OPENROUTER && (options.openrouterKey || process.env.OPENROUTER_API_KEY || options.openrouterUrl || process.env.OPENROUTER_DECISION_URL)) {
    return DECISION_DRIVERS.OPENROUTER;
  }
  if (requested === DECISION_DRIVERS.GOOGLE_DECISION_1) {
    if (options.googleUrl || process.env.GOOGLE_DECISION_API_URL) {
      return DECISION_DRIVERS.GOOGLE_DECISION_1;
    }
    if (options.openrouterKey || process.env.OPENROUTER_API_KEY) {
      return DECISION_DRIVERS.OPENROUTER;
    }
  }
  if (requested === DECISION_DRIVERS.JEV && (options.jevUrl || process.env.JEV_API_URL)) {
    return DECISION_DRIVERS.JEV;
  }
  return DECISION_DRIVERS.LOCAL;
}

function normalizeProbMap(choices, rawProbs) {
  if (!rawProbs || typeof rawProbs !== 'object') return null;
  const normalized = {};
  let sum = 0;
  for (const c of choices) {
    const val = Math.max(0, Number(rawProbs[c] ?? 0));
    normalized[c] = val;
    sum += val;
  }
  if (sum <= 0) return null;
  for (const c of choices) normalized[c] = Number((normalized[c] / sum).toFixed(4));
  return normalized;
}

/**
 * Query OpenRouter Decisions API (`/api/alpha/decisions`) supporting single or batched questions
 * with automatic 1-retry resilience on transient network/429/5xx failures.
 */
async function queryOpenRouterDecisions(questionSpecs, statePayload, options = {}) {
  const timeoutMs = Math.min(Math.max(500, Number(options.timeoutMs ?? 5000)), 12000);
  const maxAttempts = Math.max(1, Number(options.maxRetries ?? 1) + 1);
  const retryDelayMs = Math.max(0, Number(options.retryDelayMs ?? 150));
  const fetchFn = options.fetchImpl || globalThis.fetch;
  if (typeof fetchFn !== 'function') return null;

  const rawUrl = options.openrouterUrl || process.env.OPENROUTER_DECISION_URL || DEFAULT_OPENROUTER_DECISIONS_URL;
  const url = normalizeDecisionEndpointUrl(rawUrl);
  const apiKey = options.openrouterKey || process.env.OPENROUTER_API_KEY;
  const model = options.openrouterModel || process.env.OPENROUTER_DECISION_MODEL || DEFAULT_OPENROUTER_DECISION_MODEL;
  if (!apiKey && !options.openrouterUrl && !process.env.OPENROUTER_DECISION_URL) return null;

  const negKey = `${url}::${model}`;
  const blockedUntil = unavailableModelEndpoints.get(negKey) || 0;
  if (!options.bypassNegativeCache && blockedUntil > Date.now()) {
    return null;
  }

  const useChatProtocol = isOpenAiChatUrl(rawUrl);
  const questions = {};
  for (const q of questionSpecs) {
    questions[q.id] = {
      type: 'choice',
      instructions: q.instructions,
      criteria: q.criteria,
    };
  }

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const requestBody = useChatProtocol
    ? JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 220,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You are a System-1 hardware routing classifier. Return ONLY a JSON object of the form {"answers":{"<id>":{"choice":"<one allowed choice>","confidence":0.85}}} with no prose.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              state: statePayload,
              questions: questionSpecs.map((q) => ({
                id: q.id,
                choices: q.choices,
                instructions: q.instructions,
                criteria: q.criteria,
              })),
            }),
          },
        ],
      })
    : JSON.stringify({ model, state: statePayload, questions });

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let shouldRetry = false;
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers,
        body: requestBody,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        if (res.status === 404) {
          unavailableModelEndpoints.set(negKey, Date.now() + NEGATIVE_PROBE_TTL_MS);
          return null;
        }
        if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
          shouldRetry = true;
        } else {
          return null;
        }
      } else {
        const data = await res.json();
        let answers = data?.answers;
        if (useChatProtocol && (!answers || typeof answers !== 'object')) {
          const content = data?.choices?.[0]?.message?.content;
          const parsed = parseJsonObjectFromChatText(content);
          answers = parsed?.answers && typeof parsed.answers === 'object' ? parsed.answers : parsed;
        }
        if (!answers || typeof answers !== 'object') return null;

        const parsedAnswers = {};
        for (const q of questionSpecs) {
          const ans = answers[q.id];
          const probs = normalizeProbMap(q.choices, ans?.probabilities);
          if (probs) {
            parsedAnswers[q.id] = { probs };
          } else if (typeof ans?.choice === 'string' && q.choices.includes(ans.choice)) {
            const conf = Math.min(0.99, Math.max(0.5, Number(ans.confidence ?? 0.85)));
            const rem = Number(((1 - conf) / Math.max(1, q.choices.length - 1)).toFixed(4));
            const fallbackMap = {};
            for (const c of q.choices) fallbackMap[c] = c === ans.choice ? conf : rem;
            parsedAnswers[q.id] = { probs: fallbackMap };
          }
        }
        if (Object.keys(parsedAnswers).length === 0) return null;

        const rawIn = Number(data?.usage?.input_tokens ?? data?.usage?.prompt_tokens ?? 0);
        const rawOut = Number(data?.usage?.output_tokens ?? data?.usage?.completion_tokens ?? 0);
        const rawCost = Number(data?.usage?.cost ?? 0);
        const computedCost = rawCost > 0 ? rawCost : computeLiquidDecisionCostUsd(rawIn);

        return {
          rawDriver: DECISION_DRIVERS.OPENROUTER,
          model: data?.model || model,
          usage: data?.usage
            ? {
                input_tokens: rawIn,
                output_tokens: rawOut,
                cost: computedCost,
              }
            : null,
          answers: parsedAnswers,
        };
      }
    } catch {
      if (attempt < maxAttempts) {
        shouldRetry = true;
      } else {
        return null;
      }
    }
    if (shouldRetry && retryDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }
  return null;
}

/**
 * Query external System 1 API (`google-decision-1`, `openrouter`, or `jev`) with strict schema & timeout.
 * Returns normalized `{ probs, rawDriver, model?, usage? }` or `null` if unavailable/timed out.
 */
async function tryExternalDecisionApi(driver, kind, choices, contextPayload, options = {}) {
  if (driver === DECISION_DRIVERS.OPENROUTER || driver === DECISION_DRIVERS.HYBRID) {
    const statePayload = summarizeContextForExternalDecision(kind, contextPayload);
    const res = await queryOpenRouterDecisions(
      [
        {
          id: kind,
          choices,
          instructions: DECISION_INSTRUCTIONS[kind] || `Classify ${kind}`,
          criteria: DECISION_CRITERIA[kind] || Object.fromEntries(choices.map((c) => [c, c])),
        },
      ],
      statePayload,
      options
    );
    const ans = res?.answers?.[kind];
    if (!ans) return null;
    return {
      probs: ans.probs,
      rawDriver: res.rawDriver,
      model: res.model,
      usage: res.usage,
    };
  }

  const timeoutMs = Math.min(Math.max(200, Number(options.timeoutMs ?? 1500)), 5000);
  const fetchFn = options.fetchImpl || globalThis.fetch;
  if (typeof fetchFn !== 'function') return null;

  const isGoogle = driver === DECISION_DRIVERS.GOOGLE_DECISION_1;
  const url = isGoogle
    ? (options.googleUrl || process.env.GOOGLE_DECISION_API_URL)
    : (options.jevUrl || process.env.JEV_API_URL);
  const apiKey = isGoogle
    ? (options.googleKey || process.env.GOOGLE_DECISION_API_KEY)
    : (options.jevKey || process.env.JEV_API_KEY);

  if (!url) return null;

  const body = isGoogle
    ? {
        model: options.googleModel || 'google-decision-1',
        task: `spec2rtl:${kind}`,
        choices,
        input: summarizeContextForExternalDecision(kind, contextPayload),
      }
    : {
        model: options.jevModel || 'jev-system1',
        schema: { type: 'enum', values: choices },
        context: summarizeContextForExternalDecision(kind, contextPayload),
      };

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const rawProbs = data?.probabilities || data?.scores;
    const normalized = normalizeProbMap(choices, rawProbs);
    if (normalized) {
      return { probs: normalized, rawDriver: driver };
    }
    if (typeof data?.choice === 'string' && choices.includes(data.choice)) {
      const conf = Math.min(0.99, Math.max(0.5, Number(data.confidence ?? 0.85)));
      const rem = Number(((1 - conf) / Math.max(1, choices.length - 1)).toFixed(4));
      const fallback = {};
      for (const c of choices) fallback[c] = c === data.choice ? conf : rem;
      return { probs: fallback, rawDriver: driver };
    }
  } catch {
    // Fail safely to calibrated-local
  }
  return null;
}

function isCombinationalClockDomain(clockDomain) {
  const cd = String(clockDomain || '').trim().toLowerCase();
  return cd === 'combinational' || cd === 'none';
}

function localLogitsD1(entry = {}) {
  const text = `${entry.name || ''} ${entry.functionality || ''} ${(entry.steps || []).join(' ')} ${entry.handshake || ''}`.toLowerCase();
  const logits = {
    comb_logic: 1.0,
    fsm_control: 0.4,
    pipeline_datapath: 0.4,
    memory_fifo: 0.2,
  };
  if (/\b(fifo|buffer|bram|sram|memory|queue|ram|rom|ring)\b/.test(text)) logits.memory_fifo += 3.0;
  if (/\b(fsm|state|uart|spi|arbiter|handshake|valid_ready|ctrl|controller|seq)\b/.test(text)) logits.fsm_control += 2.6;
  if (/\b(pipeline|stage|aes|round|mixcolumns|mac|fir|fft|datapath|latency)\b/.test(text) || Number(entry.latency_cycles || 0) >= 2) {
    logits.pipeline_datapath += 2.6;
  }
  if ((isCombinationalClockDomain(entry.clock_domain) || Number(entry.latency_cycles ?? 0) === 0) && !/\b(fsm|fifo|uart)\b/.test(text)) {
    logits.comb_logic += 2.4;
  }
  return logits;
}

function localLogitsD2({ stage = '', logText = '', latchCount = 0 } = {}) {
  const txt = `${stage}\n${logText}`.toLowerCase();
  const logits = {
    inferred_latch: 0.1,
    bitwidth_truncation: 0.4,
    reset_polarity: 0.2,
    latency_off_by_one: 0.4,
    x_propagation: 0.2,
    handshake_bug: 0.2,
    syntax_unsynthesizable: 0.3,
    logic_mismatch: 0.9,
  };

  if (Number(latchCount) > 0 || /\$dlatch|inferred latch|latch inferred|incomplete.*branch/i.test(txt)) {
    logits.inferred_latch += 4.2;
  }
  if (/widthexpand|widthtrunc|bit.?width|truncat|size mismatch|port width|dimension mismatch/i.test(txt)) {
    logits.bitwidth_truncation += 3.2;
  }
  if (/reset|rst_n|rst\b.*mismatch|stuck at (0|x)/i.test(txt)) {
    logits.reset_polarity += 2.4;
  }
  if (/cycle\s*\d+|latency|off.?by.?one|early|late by 1|cycle mismatch|pipeline/i.test(txt)) {
    logits.latency_off_by_one += 2.5;
  }
  if (/\bx\b.*prop|unknown.*x|value=x|\bxxx+\b/i.test(txt)) {
    logits.x_propagation += 2.7;
  }
  if (/valid|ready|stall|backpressure|full|empty|handshake/i.test(txt)) {
    logits.handshake_bug += 2.4;
  }
  if (/syntax error|unable to bind|undeclared|malloc|std::vector|cannot synthesize|non-synthesizable/i.test(txt)) {
    logits.syntax_unsynthesizable += 3.3;
  }
  if (/assertion|golden|mismatch|expected.*got|expected.*actual|failed/i.test(txt)) {
    logits.logic_mismatch += 2.0;
  }
  return logits;
}

function localLogitsD3({ subfn, state, auditNotes = '', failureCategory = '' } = {}) {
  const failures = Number(state?.reflection?.consecutive_failures || 0);
  const maxAutoRetries = Number(state?.reflection?.max_auto_retries || 4);
  const hasUpstream = Array.isArray(subfn?.calls) && subfn.calls.length > 0;
  const notes = `${auditNotes} ${failureCategory}`.toLowerCase();

  const logits = {
    choice_1_spec: 0.4,
    choice_2_upstream: hasUpstream ? 0.8 : -4.0,
    choice_3_current: 1.5,
    choice_4_human: 0.3,
  };

  if (/\b(spec|ambiguous|contradict|width conflict|contract|missing port|reset polarity unclear|info_dictionary)\b/.test(notes)) {
    logits.choice_1_spec += 2.7;
  }
  if (hasUpstream && /\b(upstream|callee|submodule|dependency|subbytes|wrong output from)\b/.test(notes)) {
    logits.choice_2_upstream += 2.5;
  }
  if (['inferred_latch', 'syntax_unsynthesizable', 'bitwidth_truncation', 'x_propagation'].includes(failureCategory)) {
    logits.choice_3_current += 2.2;
  }
  if (failures >= maxAutoRetries) {
    logits.choice_4_human += 5.0;
  } else if (failures === 0 && !notes.trim()) {
    // Low signal -> keep probabilities intentionally close so abstention can fire!
    logits.choice_1_spec = 1.0;
    logits.choice_2_upstream = hasUpstream ? 1.0 : -1.0;
    logits.choice_3_current = 1.1;
    logits.choice_4_human = 0.9;
  }
  return logits;
}

function localLogitsD4(state = {}) {
  const phase = state.phase || 'stage0_ingest';
  const logits = {
    'spec-architect': 0.1,
    'spec-verifier': 0.1,
    'pseudo-coder': 0.1,
    'python-golden-coder': 0.1,
    'rtl-workhorse': 0.1,
    'reflection-auditor': 0.1,
  };

  if (phase === 'stage0_ingest' || phase === 'understanding') {
    if (state.artifacts?.plan_ready && state.artifacts?.dictionary_ready && !state.artifacts?.dictionary_verified) {
      logits['spec-verifier'] += 4.0;
    } else {
      logits['spec-architect'] += 4.0;
    }
    return logits;
  }
  if (phase === 'reflection' || Number(state.reflection?.consecutive_failures || 0) >= 2) {
    logits['reflection-auditor'] += 4.0;
    return logits;
  }
  if (phase === 'synthesis_signoff') {
    logits['rtl-workhorse'] += 4.0;
    return logits;
  }
  const active = (state.subfunctions || []).find((s) => s.name === state.active_subfunction) || state.subfunctions?.[0];
  if (!active || !active.pseudocode_drafted) {
    logits['pseudo-coder'] += 4.0;
  } else if (!active.pseudocode_verified) {
    logits['spec-verifier'] += 4.0;
  } else if (!active.python_verified) {
    logits['python-golden-coder'] += 4.0;
  } else {
    logits['rtl-workhorse'] += 4.0;
  }
  return logits;
}

export function clearDecisionNegativeCache() {
  unavailableModelEndpoints.clear();
}

export const COMPUTE_TIERS = Object.freeze({
  economy_low: Object.freeze({ id: 'economy_low', rank: 0, effort: 'low', pool: 'economy' }),
  economy_medium: Object.freeze({ id: 'economy_medium', rank: 1, effort: 'medium', pool: 'economy' }),
  workhorse_high: Object.freeze({ id: 'workhorse_high', rank: 2, effort: 'high', pool: 'economy' }),
  frontier_xhigh: Object.freeze({ id: 'frontier_xhigh', rank: 3, effort: 'xhigh', pool: 'frontier' }),
});

const TIER_BY_RANK = Object.freeze([
  COMPUTE_TIERS.economy_low,
  COMPUTE_TIERS.economy_medium,
  COMPUTE_TIERS.workhorse_high,
  COMPUTE_TIERS.frontier_xhigh,
]);

function isDictEntryCombinational(entry = {}) {
  const cd = String(entry?.clock_domain || '').trim().toLowerCase();
  if (!cd) return false;
  return /^(combinational|comb|none|n\/a|async|0|-)$/.test(cd);
}

/**
 * Decide optimal compute tier (effort + economy/frontier pool) for an agent based on
 * role, System-1 D1 arch_profile/confidence, structural constraints, and live failures.
 * Enforces monotonic upward escalation when previousRank >= 0 to protect prompt cache.
 */
export function decideComputeAllocation({
  enabled = true,
  role = '',
  state = {},
  dictionaryEntries = [],
  ingestedSpec = null,
  previousRank = -1,
} = {}) {
  if (!enabled) {
    return {
      enabled: false,
      tier: null,
      rank: -1,
      effort: null,
      pool: null,
      escalated: false,
      reason: 'decision_disabled',
    };
  }

  const r = String(role || '').trim().toLowerCase();
  const phase = String(state?.phase || '').toLowerCase();
  const failures = Number(state?.reflection?.consecutive_failures || 0);
  const subs = Array.isArray(state?.subfunctions) ? state.subfunctions : [];
  const dictByName = new Map(
    (Array.isArray(dictionaryEntries) ? dictionaryEntries : [])
      .filter((d) => d && typeof d === 'object' && d.name)
      .map((d) => [String(d.name), d])
  );

  let maxPortWidth = 0;
  for (const d of dictByName.values()) {
    for (const p of [...(Array.isArray(d.inputs) ? d.inputs : []), ...(Array.isArray(d.outputs) ? d.outputs : [])]) {
      const w = Number(p?.width || 0);
      if (w > maxPortWidth) maxPortWidth = w;
    }
  }
  const isWideOrMultiModule = subs.length >= 4 || maxPortWidth >= 64;

  let target = COMPUTE_TIERS.workhorse_high;
  let reason = 'default_workhorse';

  const isOrchestrator = r === 'rtl-orchestrator' || r === 'spec2rtl-orchestrator';
  if (isOrchestrator) {
    // Orchestrator only dispatches subagents & summarizes — keep strictly in Economy pool
    target = failures >= 1 || phase === 'reflection' ? COMPUTE_TIERS.economy_medium : COMPUTE_TIERS.economy_low;
    reason = failures >= 1 || phase === 'reflection' ? 'orchestrator_reflection_economy' : 'orchestrator_dispatch';
  } else if (r === 'pseudo-coder' || r === 'spec-verifier') {
    target = failures >= 1 ? COMPUTE_TIERS.economy_medium : COMPUTE_TIERS.economy_low;
    reason = failures >= 1 ? 'lightweight_stage_retry' : 'lightweight_stage_worker';
  } else if (r === 'spec-architect') {
    const isLargeSpec = Number(ingestedSpec?.char_count || 0) >= 12000 || Number(ingestedSpec?.headings?.length || 0) >= 16;
    target = failures >= 1 || isLargeSpec ? COMPUTE_TIERS.workhorse_high : COMPUTE_TIERS.economy_medium;
    reason = failures >= 1
      ? 'stage1_contract_retry'
      : isLargeSpec
        ? 'large_spec_contract_architect'
        : 'stage1_contract_architect';
  } else if (r === 'python-golden-coder' || r === 'python-coder') {
    const allComb =
      subs.length > 0 &&
      subs.every((sf) => {
        if (sf.arch_profile === 'comb_logic') return true;
        const d = dictByName.get(String(sf.name || ''));
        return Boolean(d && isDictEntryCombinational(d) && Number(d.latency_cycles ?? 0) === 0);
      });
    const hasHandshakeOrMealySeq = subs.some((sf) => {
      const d = dictByName.get(String(sf.name || ''));
      return Boolean(
        d && ((d.handshake && d.handshake !== 'none') || (!isDictEntryCombinational(d) && Number(d.latency_cycles ?? 1) === 0))
      );
    });
    if (failures >= 1 || isWideOrMultiModule || hasHandshakeOrMealySeq) {
      target = COMPUTE_TIERS.workhorse_high;
      reason = failures >= 1
        ? 'golden_failure_high'
        : isWideOrMultiModule
          ? 'wide_or_multimodule_golden_oracle'
          : 'handshake_or_mealy_golden_oracle';
    } else if (allComb && subs.length <= 3 && maxPortWidth < 32) {
      target = COMPUTE_TIERS.economy_low;
      reason = 'comb_golden_oracle';
    } else {
      target = COMPUTE_TIERS.economy_medium;
      reason = 'sequential_golden_oracle';
    }
  } else if (r === 'reflection-auditor' || r === 'cross-auditor' || phase === 'reflection' || failures >= 1) {
    target = COMPUTE_TIERS.frontier_xhigh;
    reason = failures >= 1 ? 'failure_escalation' : 'reflection_or_auditor';
  } else {
    const unfinished = subs.filter((sf) => !sf.sv_verified || !sf.synth_clean);
    const activeSet = unfinished.length > 0 ? unfinished : subs;
    const hasPipelineOrRetry = activeSet.some(
      (sf) =>
        sf.arch_profile === 'pipeline_datapath' ||
        Number(sf.local_retries || 0) >= 1 ||
        (sf.arch_profile && Number(sf.arch_confidence ?? 1) < 0.7)
    );
    const hasSequentialOrStructural =
      isWideOrMultiModule ||
      Boolean(ingestedSpec?.gate_level_requested) ||
      activeSet.some((sf) => {
        if (sf.arch_profile === 'fsm_control' || sf.arch_profile === 'memory_fifo') return true;
        const d = dictByName.get(String(sf.name || ''));
        if (!d) return false;
        if (d.gate_level_only === true || /\b(gate[- ]level|structural|nand|nor)\b/i.test(String(d.functionality || ''))) return true;
        return !isDictEntryCombinational(d);
      });

    if (hasPipelineOrRetry) {
      target = COMPUTE_TIERS.frontier_xhigh;
      reason = 'complex_datapath_or_retry';
    } else if (hasSequentialOrStructural || activeSet.length === 0) {
      target = COMPUTE_TIERS.workhorse_high;
      reason = 'sequential_or_structural_rtl';
    } else {
      target = COMPUTE_TIERS.economy_medium;
      reason = 'pure_combinational_rtl';
    }
  }

  const prev = Number.isInteger(previousRank) ? previousRank : -1;
  let finalTier = target;
  let finalReason = reason;
  if (prev >= 0 && target.rank < prev) {
    finalTier = TIER_BY_RANK[Math.min(prev, TIER_BY_RANK.length - 1)] || target;
    finalReason = 'monotonic_cache_preserve';
  }

  return {
    enabled: true,
    tier: finalTier.id,
    rank: finalTier.rank,
    effort: finalTier.effort,
    pool: finalTier.pool,
    escalated: prev >= 0 && finalTier.rank > prev,
    reason: finalReason,
  };
}

function parseModelOverrideSpec(rawSpec, fallbackProvider = '') {
  const s = String(rawSpec || '').trim();
  if (!s) return null;
  const colonIdx = s.indexOf(':');
  if (colonIdx > 0 && !s.includes('://')) {
    return {
      provider: s.slice(0, colonIdx).trim(),
      model: s.slice(colonIdx + 1).trim(),
    };
  }
  return { provider: fallbackProvider, model: s };
}

function mapEffortToSupportedList(targetEffort, supportedEfforts = []) {
  if (!Array.isArray(supportedEfforts) || supportedEfforts.length === 0) return undefined;
  const lowerMap = new Map(supportedEfforts.map((e) => [String(e).toLowerCase(), String(e)]));
  const prefs = {
    low: ['low', 'minimal', 'off', 'medium'],
    medium: ['medium', 'low', 'high'],
    high: ['high', 'medium', 'max'],
    xhigh: ['xhigh', 'max', 'ultra', 'high'],
  };
  for (const cand of prefs[targetEffort] || [targetEffort]) {
    if (lowerMap.has(cand)) return lowerMap.get(cand);
  }
  return undefined;
}

/**
 * Translate a logical compute allocation into a concrete DSH ModelSelection
 * (`{ provider, model, reasoningEffort? }`), supporting both 9router `(low|medium|high|xhigh)`
 * suffix models, standard DSH `reasoningEffort`, and Economy/Frontier model pools.
 */
export function resolveConcreteModelSelection({
  allocation,
  baseSelection,
  catalogModelsByProvider = null,
  modelReasoningEfforts = null,
  economyModelSpec = '',
  frontierModelSpec = '',
} = {}) {
  if (!allocation?.enabled || !baseSelection?.provider || !baseSelection?.model) {
    return null;
  }

  const econ = parseModelOverrideSpec(economyModelSpec, baseSelection.provider);
  const front = parseModelOverrideSpec(frontierModelSpec, baseSelection.provider);
  let chosen = baseSelection;
  if (allocation.pool === 'frontier' && front?.model) {
    chosen = front;
  } else if (allocation.pool === 'economy' && econ?.model) {
    chosen = econ;
  }

  const provider = chosen.provider || baseSelection.provider;
  let model = chosen.model || baseSelection.model;
  let reasoningEffort = chosen.reasoningEffort;

  const catalogSet =
    catalogModelsByProvider instanceof Map
      ? catalogModelsByProvider.get(provider)
      : catalogModelsByProvider && typeof catalogModelsByProvider === 'object'
        ? catalogModelsByProvider[provider]
        : null;
  const hasModel = (id) => {
    if (!catalogSet) return true;
    if (catalogSet instanceof Set) return catalogSet.has(id);
    if (Array.isArray(catalogSet)) return catalogSet.includes(id);
    return true;
  };

  // Validate pool override exists in catalog when catalog is loaded; fall back cleanly to baseSelection
  if (chosen !== baseSelection && !hasModel(model)) {
    return resolveConcreteModelSelection({
      allocation,
      baseSelection,
      catalogModelsByProvider,
      modelReasoningEfforts,
    });
  }

  const suffixMatch = model.match(/^(.+)\((low|medium|high|xhigh)\)$/i);
  if (suffixMatch) {
    const basePrefix = suffixMatch[1];
    const candidate = `${basePrefix}(${allocation.effort})`;
    if (hasModel(candidate)) {
      model = candidate;
      reasoningEffort = undefined;
    }
  } else if (Array.isArray(modelReasoningEfforts) && modelReasoningEfforts.length > 0) {
    const mapped = mapEffortToSupportedList(allocation.effort, modelReasoningEfforts);
    if (mapped) reasoningEffort = mapped;
  }

  return reasoningEffort !== undefined
    ? { provider, model, reasoningEffort }
    : { provider, model };
}

export function createDecisionRouter(options = {}) {
  const abstentionThreshold = Number(options.abstentionThreshold ?? 0.6);
  const CACHE_MAX = 128;
  const responseCache = new Map();
  let runtimeEnabled = isDecisionModelEnabled(options);
  let runtimeDriver = String(options.driver ?? process.env.SPEC2RTL_DECISION_DRIVER ?? DECISION_DRIVERS.HYBRID).trim().toLowerCase() || DECISION_DRIVERS.HYBRID;
  let runtimeModel = String(options.openrouterModel || process.env.OPENROUTER_DECISION_MODEL || DEFAULT_OPENROUTER_DECISION_MODEL).trim() || DEFAULT_OPENROUTER_DECISION_MODEL;
  let runtimeApiUrl = String(options.openrouterUrl || process.env.OPENROUTER_DECISION_URL || DEFAULT_OPENROUTER_DECISIONS_URL).trim() || DEFAULT_OPENROUTER_DECISIONS_URL;
  let runtimeApiKey = options.openrouterKey !== undefined ? String(options.openrouterKey || '').trim() : null;

  function effectiveApiKey() {
    return runtimeApiKey !== null ? runtimeApiKey : String(process.env.OPENROUTER_API_KEY || '').trim();
  }

  function resolveMergedOpts(routeOptions = {}) {
    const key = effectiveApiKey();
    const merged = {
      ...options,
      driver: runtimeDriver,
      openrouterModel: runtimeModel,
      openrouterUrl: runtimeApiUrl,
      ...(key ? { openrouterKey: key } : {}),
      ...routeOptions,
    };
    if (routeOptions.enabled === undefined && routeOptions.decisionModel === undefined) {
      merged.enabled = runtimeEnabled;
    }
    return merged;
  }

  function buildRecord(kind, choices, probs, activeDriver, configuredDriver, startedAt, routeOptions = {}, meta = {}) {
    const best = topChoice(probs);
    const threshold = routeOptions.abstentionThreshold ?? (kind === 'D3_reflection_route' ? abstentionThreshold : 0);
    const abstained = threshold > 0 && best.confidence < threshold;
    const finalChoice = abstained && choices.includes('choice_4_human') ? 'choice_4_human' : best.choice;

    return {
      decisionId: randomUUID().slice(0, 8),
      kind,
      driver: activeDriver,
      requestedDriver: configuredDriver,
      model: meta.model || runtimeModel,
      choice: finalChoice,
      rawTopChoice: best.choice,
      confidence: best.confidence,
      abstentionThreshold: threshold,
      abstained,
      probabilities: probs,
      ...(meta.fastPath ? { fastPath: true } : {}),
      ...(meta.cached ? { cached: true } : {}),
      ...(kind === 'D2_failure_category' && Array.isArray(meta.cooccurringFlags) ? { cooccurringFlags: meta.cooccurringFlags } : {}),
      ...(meta.usage ? { usage: meta.usage } : {}),
      ...(meta.bundleUsage ? { bundleUsage: meta.bundleUsage } : {}),
      ...(meta.estimatedLiquidInputTokens !== undefined ? { estimatedLiquidInputTokens: meta.estimatedLiquidInputTokens } : {}),
      ...(meta.estimatedLiquidCostUsd !== undefined ? { estimatedLiquidCostUsd: meta.estimatedLiquidCostUsd } : {}),
      latencyMs: meta.latencyMs ?? (Date.now() - startedAt),
      ts: new Date().toISOString(),
    };
  }

  function buildNoneRecord(kind, configuredDriver, startedAt) {
    return {
      decisionId: randomUUID().slice(0, 8),
      kind,
      driver: DECISION_DRIVERS.NONE,
      requestedDriver: configuredDriver,
      choice: null,
      rawTopChoice: null,
      confidence: 0,
      abstentionThreshold: 0,
      abstained: false,
      probabilities: {},
      usage: null,
      hint: null,
      latencyMs: Date.now() - startedAt,
      ts: new Date().toISOString(),
    };
  }

  async function queryOpenRouterWithCache(questionSpecs, statePayload, configuredDriver, mergedOpts = {}) {
    const model = mergedOpts.openrouterModel || process.env.OPENROUTER_DECISION_MODEL || DEFAULT_OPENROUTER_DECISION_MODEL;
    const ids = questionSpecs.map((q) => q.id).join(',');
    const cacheKey = `${configuredDriver}:${model}:${JSON.stringify({ ids, statePayload })}`;

    if (!mergedOpts.noCache && responseCache.has(cacheKey)) {
      return {
        ...responseCache.get(cacheKey),
        cached: true,
        usage: { input_tokens: 0, output_tokens: 0, cost: 0 },
      };
    }

    const ext = await queryOpenRouterDecisions(questionSpecs, statePayload, mergedOpts);
    if (!ext) return null;

    if (!mergedOpts.noCache) {
      if (responseCache.size >= CACHE_MAX) {
        const oldestKey = responseCache.keys().next().value;
        if (oldestKey !== undefined) responseCache.delete(oldestKey);
      }
      responseCache.set(cacheKey, ext);
    }
    return { ...ext, cached: false };
  }

  function tryFastPathD1(entry = {}) {
    if (
      isCombinationalClockDomain(entry?.clock_domain) &&
      Number(entry?.latency_cycles ?? -1) === 0 &&
      (!Array.isArray(entry?.calls) || entry.calls.length === 0)
    ) {
      return {
        probs: { comb_logic: 0.99, fsm_control: 0.0033, pipeline_datapath: 0.0033, memory_fifo: 0.0034 },
      };
    }
    return null;
  }

  function tryFastPathD2(input = {}, gates = detectDeterministicGates(input)) {
    if (gates.hasSyntax && !gates.hasSimFail) {
      return { choice: 'syntax_unsynthesizable', probs: buildFastPathProbs(D2_CHOICES, 'syntax_unsynthesizable', 0.99) };
    }
    if (gates.hasLatch && !gates.hasSimFail && !gates.hasSyntax) {
      return { choice: 'inferred_latch', probs: buildFastPathProbs(D2_CHOICES, 'inferred_latch', 0.99) };
    }
    if (gates.hasWidthLint && !gates.hasSimFail && !gates.hasLatch && !gates.hasSyntax) {
      return { choice: 'bitwidth_truncation', probs: buildFastPathProbs(D2_CHOICES, 'bitwidth_truncation', 0.99) };
    }
    return null;
  }

  function tryFastPathD3(input = {}) {
    const hasUpstream = Array.isArray(input.subfn?.calls) && input.subfn.calls.length > 0;
    const failures = Number(input.state?.reflection?.consecutive_failures ?? 0);
    const maxRetries = Number(input.state?.reflection?.max_auto_retries ?? 4);
    const hasSpecConflictCue = hasSpecConflictCueInPayload(input);
    const hasNotes = Boolean(String(input.auditNotes || input.logText || '').trim());
    const hasVcd = Boolean(input.vcdInfo?.markdown || input.state?.latest_vcd?.markdown);

    if (failures === 0 && !hasNotes && !input.failureCategory && !hasVcd) {
      return {
        probs: {
          choice_3_current: 0.28,
          choice_1_spec: 0.25,
          choice_2_upstream: hasUpstream ? 0.24 : 0.02,
          choice_4_human: hasUpstream ? 0.23 : 0.45,
        },
      };
    }
    if (failures >= maxRetries) {
      return { probs: buildFastPathProbs(D3_CHOICES, 'choice_4_human', 0.97) };
    }
    if (
      ['inferred_latch', 'syntax_unsynthesizable', 'bitwidth_truncation'].includes(input.failureCategory) &&
      !hasSpecConflictCue
    ) {
      if (!hasUpstream) {
        return { probs: buildFastPathProbs(D3_CHOICES, 'choice_3_current', 0.97) };
      }
      const diagText = `${input.auditNotes || ''} ${input.logText || ''}`.toLowerCase();
      const curName = String(input.subfn?.name || '').toLowerCase();
      const callsList = (input.subfn?.calls || []).map((c) => String(c || '').toLowerCase()).filter(Boolean);
      const namesUpstreamOnly =
        callsList.some((c) => diagText.includes(`${c}.sv`) || diagText.includes(`${c}.v`)) &&
        (!curName || (!diagText.includes(`${curName}.sv`) && !diagText.includes(`${curName}.v`)));
      if (!namesUpstreamOnly) {
        return { probs: buildFastPathProbs(D3_CHOICES, 'choice_3_current', 0.97) };
      }
    }
    return null;
  }

  async function decide(kind, choices, localLogitsFn, contextPayload, routeOptions = {}) {
    const startedAt = Date.now();
    const mergedOpts = resolveMergedOpts(routeOptions);
    const configuredDriver = resolveDecisionDriver(mergedOpts);
    if (configuredDriver === DECISION_DRIVERS.NONE) {
      return buildNoneRecord(kind, configuredDriver, startedAt);
    }

    const d2Gates = kind === 'D2_failure_category' ? detectDeterministicGates(contextPayload) : null;
    const cooccurringFlags = d2Gates ? d2Gates.flags : undefined;
    const useHybridFastPath = configuredDriver === DECISION_DRIVERS.HYBRID || Boolean(routeOptions.preferLocal);

    if (useHybridFastPath) {
      let fp = null;
      if (kind === 'D1_subfunction_profile') fp = tryFastPathD1(contextPayload);
      else if (kind === 'D2_failure_category') fp = tryFastPathD2(contextPayload, d2Gates);
      else if (kind === 'D3_reflection_route') fp = tryFastPathD3(contextPayload);
      else if (kind === 'D4_next_preset' && !routeOptions.forceExternal) {
        fp = { probs: softmax(localLogitsFn(contextPayload), routeOptions.temperature ?? 1.0) };
      }

      if (fp) {
        return buildRecord(kind, choices, fp.probs, 'hybrid-local', configuredDriver, startedAt, routeOptions, {
          fastPath: true,
          cooccurringFlags,
          latencyMs: 0,
        });
      }
      if (routeOptions.preferLocal) {
        const logits = localLogitsFn(contextPayload);
        const probs = softmax(logits, routeOptions.temperature ?? 1.0);
        const localDriver = configuredDriver === DECISION_DRIVERS.LOCAL ? DECISION_DRIVERS.LOCAL : 'hybrid-local';
        return buildRecord(kind, choices, probs, localDriver, configuredDriver, startedAt, routeOptions, {
          fastPath: localDriver === 'hybrid-local',
          cooccurringFlags,
          latencyMs: 0,
        });
      }
    }

    let probs = null;
    let activeDriver = DECISION_DRIVERS.LOCAL;
    let model = null;
    let usage = null;
    let cached = false;
    let latencyMsOverride = null;

    if (configuredDriver === DECISION_DRIVERS.OPENROUTER || configuredDriver === DECISION_DRIVERS.HYBRID) {
      const statePayload = summarizeContextForExternalDecision(kind, contextPayload);
      const ext = await queryOpenRouterWithCache(
        [
          {
            id: kind,
            choices,
            instructions: DECISION_INSTRUCTIONS[kind] || `Classify ${kind}`,
            criteria: DECISION_CRITERIA[kind] || Object.fromEntries(choices.map((c) => [c, c])),
          },
        ],
        statePayload,
        configuredDriver,
        mergedOpts
      );
      const ans = ext?.answers?.[kind];
      if (ans) {
        probs = ans.probs;
        activeDriver = ext.rawDriver;
        model = ext.model || null;
        usage = ext.usage || null;
        cached = Boolean(ext.cached);
        if (cached) latencyMsOverride = 0;
      }
    } else if (configuredDriver !== DECISION_DRIVERS.LOCAL) {
      const ext = await tryExternalDecisionApi(configuredDriver, kind, choices, contextPayload, mergedOpts);
      if (ext) {
        probs = ext.probs;
        activeDriver = ext.rawDriver;
        model = ext.model || null;
        usage = ext.usage || null;
      }
    }

    let estimatedLiquidInputTokens;
    let estimatedLiquidCostUsd;
    if (!probs) {
      const logits = localLogitsFn(contextPayload);
      probs = softmax(logits, routeOptions.temperature ?? 1.0);
      activeDriver = DECISION_DRIVERS.LOCAL;
      const statePayload = summarizeContextForExternalDecision(kind, contextPayload);
      estimatedLiquidInputTokens = estimateDecisionPayloadTokens(
        [{ id: kind, choices, instructions: DECISION_INSTRUCTIONS[kind] || kind, criteria: DECISION_CRITERIA[kind] || {} }],
        statePayload,
        runtimeModel
      );
      estimatedLiquidCostUsd = computeLiquidDecisionCostUsd(estimatedLiquidInputTokens);
    }

    return buildRecord(kind, choices, probs, activeDriver, configuredDriver, startedAt, routeOptions, {
      model,
      usage,
      cached,
      cooccurringFlags,
      estimatedLiquidInputTokens,
      estimatedLiquidCostUsd,
      latencyMs: latencyMsOverride,
    });
  }

  return {
    isEnabled() {
      return runtimeEnabled;
    },

    setEnabled(nextValue) {
      runtimeEnabled = parseToggleFlag(nextValue, true);
      return runtimeEnabled;
    },

    configure(patch = {}) {
      let invalidateCache = false;
      if (patch.enabled !== undefined) {
        runtimeEnabled = parseToggleFlag(patch.enabled, runtimeEnabled);
      }
      if (typeof patch.driver === 'string' && patch.driver.trim()) {
        const nextDriver = patch.driver.trim().toLowerCase();
        if (nextDriver !== runtimeDriver) {
          runtimeDriver = nextDriver;
          invalidateCache = true;
        }
      }
      const nextModelRaw = patch.model ?? patch.openrouterModel;
      if (typeof nextModelRaw === 'string' && nextModelRaw.trim()) {
        const nextModel = nextModelRaw.trim();
        if (nextModel !== runtimeModel) {
          runtimeModel = nextModel;
          invalidateCache = true;
        }
      }
      const nextUrlRaw = patch.apiUrl ?? patch.openrouterUrl;
      if (typeof nextUrlRaw === 'string' && nextUrlRaw.trim()) {
        const nextUrl = nextUrlRaw.trim();
        if (nextUrl !== runtimeApiUrl) {
          runtimeApiUrl = nextUrl;
          invalidateCache = true;
        }
      }
      if (patch.clearApiKey === true) {
        runtimeApiKey = '';
        invalidateCache = true;
      } else {
        const nextKeyRaw = patch.apiKey !== undefined ? patch.apiKey : patch.openrouterKey;
        if (typeof nextKeyRaw === 'string' && nextKeyRaw.trim()) {
          runtimeApiKey = nextKeyRaw.trim();
          invalidateCache = true;
        }
      }
      if (invalidateCache) {
        responseCache.clear();
        unavailableModelEndpoints.clear();
      }
      return this.driverInfo();
    },

    driverInfo() {
      const key = effectiveApiKey();
      return {
        enabled: runtimeEnabled,
        requestedDriver: runtimeDriver,
        model: runtimeModel,
        apiUrl: runtimeApiUrl,
        hasApiKey: Boolean(key),
        activeDriver: resolveDecisionDriver(resolveMergedOpts()),
        abstentionThreshold,
        supportedDrivers: Object.values(DECISION_DRIVERS),
      };
    },

    decideComputeAllocation(input = {}) {
      return decideComputeAllocation({ ...input, enabled: runtimeEnabled });
    },

    async decideSubfunctionProfile(entry, routeOptions = {}) {
      const res = await decide('D1_subfunction_profile', D1_CHOICES, localLogitsD1, entry, routeOptions);
      const modelTier = res.choice === 'comb_logic' ? 'fast_coder' : 'deep_reasoner';
      return { ...res, recommendedTier: modelTier };
    },

    async decideSubfunctionProfilesBatch(entries = [], routeOptions = {}) {
      if (!Array.isArray(entries) || entries.length === 0) return [];
      const startedAt = Date.now();
      const mergedOpts = resolveMergedOpts(routeOptions);
      const configuredDriver = resolveDecisionDriver(mergedOpts);

      if (configuredDriver === DECISION_DRIVERS.NONE) {
        return entries.map(() => ({
          ...buildNoneRecord('D1_subfunction_profile', configuredDriver, startedAt),
          recommendedTier: null,
        }));
      }

      const resolved = new Array(entries.length);
      const pendingIndices = [];

      if (configuredDriver === DECISION_DRIVERS.HYBRID || routeOptions.preferLocal) {
        for (let i = 0; i < entries.length; i++) {
          const fp = tryFastPathD1(entries[i]);
          if (fp) {
            const rec = buildRecord('D1_subfunction_profile', D1_CHOICES, fp.probs, 'hybrid-local', configuredDriver, startedAt, routeOptions, {
              fastPath: true,
              latencyMs: 0,
            });
            resolved[i] = { ...rec, recommendedTier: rec.choice === 'comb_logic' ? 'fast_coder' : 'deep_reasoner' };
          } else {
            pendingIndices.push(i);
          }
        }
      } else {
        for (let i = 0; i < entries.length; i++) pendingIndices.push(i);
      }

      if (pendingIndices.length > 0 && !routeOptions.preferLocal && (configuredDriver === DECISION_DRIVERS.OPENROUTER || configuredDriver === DECISION_DRIVERS.HYBRID)) {
        const modulesState = {};
        const questionSpecs = [];
        for (const idx of pendingIndices) {
          const qid = `d1_${idx}`;
          const entry = entries[idx];
          modulesState[qid] = summarizeContextForExternalDecision('D1_subfunction_profile', entry);
          questionSpecs.push({
            id: qid,
            choices: D1_CHOICES,
            instructions: `Classify ONLY hardware module "${entry?.name || qid}" found at state.modules.${qid} using its ports, clock_domain, reset_polarity, latency_cycles, handshake, functionality, and steps.`,
            criteria: DECISION_CRITERIA.D1_subfunction_profile,
          });
        }

        const ext = await queryOpenRouterWithCache(questionSpecs, { modules: modulesState }, configuredDriver, mergedOpts);
        if (ext?.answers) {
          const splitUsage = ext.cached
            ? { input_tokens: 0, output_tokens: 0, cost: 0 }
            : ext.usage
              ? {
                  input_tokens: Math.round(ext.usage.input_tokens / Math.max(1, pendingIndices.length)),
                  output_tokens: 0,
                  cost: Number((ext.usage.cost / Math.max(1, pendingIndices.length)).toFixed(8)),
                }
              : null;
          const bundleUsage = ext.cached ? { input_tokens: 0, output_tokens: 0, cost: 0 } : ext.usage;
          const batchLatency = ext.cached ? 0 : (Date.now() - startedAt);

          for (const idx of pendingIndices) {
            const ans = ext.answers[`d1_${idx}`];
            if (ans) {
              const rec = buildRecord('D1_subfunction_profile', D1_CHOICES, ans.probs, ext.rawDriver, configuredDriver, startedAt, routeOptions, {
                model: ext.model,
                usage: splitUsage,
                bundleUsage,
                cached: Boolean(ext.cached),
                latencyMs: batchLatency,
              });
              resolved[idx] = { ...rec, recommendedTier: rec.choice === 'comb_logic' ? 'fast_coder' : 'deep_reasoner' };
            }
          }
        }
      }

      for (let i = 0; i < entries.length; i++) {
        if (!resolved[i]) {
          if (configuredDriver === DECISION_DRIVERS.GOOGLE_DECISION_1 || configuredDriver === DECISION_DRIVERS.JEV) {
            resolved[i] = await this.decideSubfunctionProfile(entries[i], routeOptions);
          } else {
            const probs = softmax(localLogitsD1(entries[i]), routeOptions.temperature ?? 1.0);
            const statePayload = summarizeContextForExternalDecision('D1_subfunction_profile', entries[i]);
            const estTok = estimateDecisionPayloadTokens(
              [{ id: `d1_${i}`, choices: D1_CHOICES, instructions: DECISION_INSTRUCTIONS.D1_subfunction_profile, criteria: DECISION_CRITERIA.D1_subfunction_profile }],
              statePayload,
              runtimeModel
            );
            const rec = buildRecord('D1_subfunction_profile', D1_CHOICES, probs, DECISION_DRIVERS.LOCAL, configuredDriver, startedAt, routeOptions, {
              estimatedLiquidInputTokens: estTok,
              estimatedLiquidCostUsd: computeLiquidDecisionCostUsd(estTok),
              latencyMs: 0,
            });
            resolved[i] = { ...rec, recommendedTier: rec.choice === 'comb_logic' ? 'fast_coder' : 'deep_reasoner' };
          }
        }
      }

      return resolved;
    },

    async decideFailureCategory(failureInput, routeOptions = {}) {
      return decide('D2_failure_category', D2_CHOICES, localLogitsD2, failureInput, routeOptions);
    },

    async decideReflectionRoute(reflectionInput, routeOptions = {}) {
      return decide('D3_reflection_route', D3_CHOICES, localLogitsD3, reflectionInput, routeOptions);
    },

    async decideNextPreset(stateSnapshot, routeOptions = {}) {
      return decide('D4_next_preset', D4_CHOICES, localLogitsD4, stateSnapshot, routeOptions);
    },

    async decideDiagnosticBundle(bundleInput = {}, routeOptions = {}) {
      const startedAt = Date.now();
      const mergedOpts = resolveMergedOpts(routeOptions);
      const configuredDriver = resolveDecisionDriver(mergedOpts);

      if (configuredDriver === DECISION_DRIVERS.NONE) {
        return {
          d2: buildNoneRecord('D2_failure_category', configuredDriver, startedAt),
          d3: buildNoneRecord('D3_reflection_route', configuredDriver, startedAt),
        };
      }

      const gates = detectDeterministicGates(bundleInput);
      const hasUpstream = Array.isArray(bundleInput.subfn?.calls) && bundleInput.subfn.calls.length > 0;
      const failures = Number(bundleInput.state?.reflection?.consecutive_failures ?? 0);
      const hasSpecConflictCue = hasSpecConflictCueInPayload(bundleInput);

      const d2Input = {
        stage: bundleInput.stage,
        logText: bundleInput.logText,
        vcdInfo: bundleInput.vcdInfo,
        latchCount: bundleInput.latchCount,
      };
      const buildD3Input = (failureCategory) => ({
        subfn: bundleInput.subfn,
        state: bundleInput.state,
        auditNotes: bundleInput.auditNotes || bundleInput.logText,
        failureCategory: failureCategory || '',
        contractSummary: bundleInput.contractSummary,
        activeRtlExcerpt: bundleInput.activeRtlExcerpt,
        vcdInfo: bundleInput.vcdInfo,
      });

      // Fast local path for attempt-1 leaf failures (no callees, no spec conflict) or explicit preferLocal
      if (routeOptions.preferLocal || (configuredDriver === DECISION_DRIVERS.HYBRID && !hasUpstream && failures <= 1 && !hasSpecConflictCue)) {
        const fpD2 = tryFastPathD2(d2Input, gates);
        const d2Probs = fpD2 ? fpD2.probs : softmax(localLogitsD2(d2Input), routeOptions.temperature ?? 1.0);
        const localDriver = configuredDriver === DECISION_DRIVERS.LOCAL ? DECISION_DRIVERS.LOCAL : 'hybrid-local';
        const d2 = buildRecord('D2_failure_category', D2_CHOICES, d2Probs, localDriver, configuredDriver, startedAt, routeOptions, {
          fastPath: localDriver === 'hybrid-local',
          cooccurringFlags: gates.flags,
          latencyMs: 0,
        });

        let d3Probs;
        let d3Driver = localDriver;
        let d3FastPath = localDriver === 'hybrid-local';
        if (!hasUpstream && failures <= 1 && !hasSpecConflictCue) {
          d3Probs = buildFastPathProbs(D3_CHOICES, 'choice_3_current', 0.95);
        } else {
          const fpD3 = tryFastPathD3(buildD3Input(d2.choice));
          d3Probs = fpD3 ? fpD3.probs : softmax(localLogitsD3(buildD3Input(d2.choice)), routeOptions.temperature ?? 1.0);
        }
        const d3 = buildRecord('D3_reflection_route', D3_CHOICES, d3Probs, d3Driver, configuredDriver, startedAt, routeOptions, {
          fastPath: d3FastPath,
          latencyMs: 0,
        });
        return { d2, d3 };
      }

      if (configuredDriver === DECISION_DRIVERS.HYBRID) {
        const fpD2 = tryFastPathD2(d2Input, gates);
        const fpD3 = tryFastPathD3(buildD3Input(fpD2?.choice || bundleInput.failureCategory || ''));

        if (fpD2 && fpD3) {
          return {
            d2: buildRecord('D2_failure_category', D2_CHOICES, fpD2.probs, 'hybrid-local', configuredDriver, startedAt, routeOptions, {
              fastPath: true,
              cooccurringFlags: gates.flags,
              latencyMs: 0,
            }),
            d3: buildRecord('D3_reflection_route', D3_CHOICES, fpD3.probs, 'hybrid-local', configuredDriver, startedAt, routeOptions, {
              fastPath: true,
              latencyMs: 0,
            }),
          };
        }

        if (fpD2) {
          const d2 = buildRecord('D2_failure_category', D2_CHOICES, fpD2.probs, 'hybrid-local', configuredDriver, startedAt, routeOptions, {
            fastPath: true,
            cooccurringFlags: gates.flags,
            latencyMs: 0,
          });
          const statePayload = summarizeContextForExternalDecision('diagnostic_bundle', {
            ...bundleInput,
            failureCategory: d2.choice,
          });
          const extD3 = await queryOpenRouterWithCache(
            [
              {
                id: 'd3',
                choices: D3_CHOICES,
                instructions: DECISION_INSTRUCTIONS.D3_reflection_route,
                criteria: DECISION_CRITERIA.D3_reflection_route,
              },
            ],
            statePayload,
            configuredDriver,
            mergedOpts
          );
          if (extD3?.answers?.d3) {
            const d3 = buildRecord('D3_reflection_route', D3_CHOICES, extD3.answers.d3.probs, extD3.rawDriver, configuredDriver, startedAt, routeOptions, {
              model: extD3.model,
              usage: extD3.usage,
              cached: Boolean(extD3.cached),
              latencyMs: extD3.cached ? 0 : (Date.now() - startedAt),
            });
            return { d2, d3 };
          }
          const fallbackD3Probs = softmax(localLogitsD3(buildD3Input(d2.choice)), routeOptions.temperature ?? 1.0);
          return {
            d2,
            d3: buildRecord('D3_reflection_route', D3_CHOICES, fallbackD3Probs, DECISION_DRIVERS.LOCAL, configuredDriver, startedAt, routeOptions),
          };
        }
      }

      if (configuredDriver === DECISION_DRIVERS.OPENROUTER || configuredDriver === DECISION_DRIVERS.HYBRID) {
        const statePayload = summarizeContextForExternalDecision('diagnostic_bundle', bundleInput);
        const ext = await queryOpenRouterWithCache(
          [
            {
              id: 'd2',
              choices: D2_CHOICES,
              instructions: DECISION_INSTRUCTIONS.D2_failure_category,
              criteria: DECISION_CRITERIA.D2_failure_category,
            },
            {
              id: 'd3',
              choices: D3_CHOICES,
              instructions: DECISION_INSTRUCTIONS.D3_reflection_route,
              criteria: DECISION_CRITERIA.D3_reflection_route,
            },
          ],
          statePayload,
          configuredDriver,
          mergedOpts
        );

        if (ext?.answers?.d2 && ext?.answers?.d3) {
          const latencyMs = ext.cached ? 0 : (Date.now() - startedAt);
          const halfUsage = ext.cached
            ? { input_tokens: 0, output_tokens: 0, cost: 0 }
            : ext.usage
              ? {
                  input_tokens: Math.round(ext.usage.input_tokens / 2),
                  output_tokens: 0,
                  cost: Number((ext.usage.cost / 2).toFixed(8)),
                }
              : null;
          const bundleUsage = ext.cached ? { input_tokens: 0, output_tokens: 0, cost: 0 } : ext.usage;
          return {
            d2: buildRecord('D2_failure_category', D2_CHOICES, ext.answers.d2.probs, ext.rawDriver, configuredDriver, startedAt, routeOptions, {
              model: ext.model,
              usage: halfUsage,
              bundleUsage,
              cached: Boolean(ext.cached),
              cooccurringFlags: gates.flags,
              latencyMs,
            }),
            d3: buildRecord('D3_reflection_route', D3_CHOICES, ext.answers.d3.probs, ext.rawDriver, configuredDriver, startedAt, routeOptions, {
              model: ext.model,
              usage: halfUsage,
              bundleUsage,
              cached: Boolean(ext.cached),
              latencyMs,
            }),
          };
        }
      }

      const d2 = await decide('D2_failure_category', D2_CHOICES, localLogitsD2, d2Input, {
        ...routeOptions,
        driver: configuredDriver === DECISION_DRIVERS.OPENROUTER || configuredDriver === DECISION_DRIVERS.HYBRID ? DECISION_DRIVERS.LOCAL : routeOptions.driver,
      });
      const d3 = await decide('D3_reflection_route', D3_CHOICES, localLogitsD3, buildD3Input(d2.choice), {
        ...routeOptions,
        driver: configuredDriver === DECISION_DRIVERS.OPENROUTER || configuredDriver === DECISION_DRIVERS.HYBRID ? DECISION_DRIVERS.LOCAL : routeOptions.driver,
      });
      return { d2, d3 };
    },
  };
}
