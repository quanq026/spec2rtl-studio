/**
 * Empirical A/B Benchmark: Spec2RTL+ With vs Without `google/gemini-decision-1` (OpenRouter)
 *
 * Tier 1: 24-case deterministic Hardware Decision Benchmark across D1, D2, D3
 *         comparing `none` vs `calibrated-local` vs `openrouter` (google/gemini-decision-1).
 * Tier 2: 3-task Closed-Loop Live LLM (`cx/gpt-6-luna(xhigh)`) + Real WSL EDA Repair A/B test
 *         comparing `none` (raw tool output only) vs `openrouter` (Gemini Decision 1 + VCD forensics).
 *
 * Requires env vars in memory (never hardcoded):
 *   OPENROUTER_API_KEY
 *   SELF_HOSTED_API_KEY (or LLM_API_KEY)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DECISION_DRIVERS,
  D1_CHOICES,
  D2_CHOICES,
  D3_CHOICES,
  createDecisionRouter,
} from '../../src/core/decision-router.mjs';
import { inspectVcdDelta } from '../../src/core/vcd-and-cycles.mjs';
import {
  runEdaCommand,
  parseYosysStatOutput,
} from '../../src/host/eda-runner.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.join(__dirname, 'ab_results.json');

const SELF_HOSTED_BASE_URL = process.env.SELF_HOSTED_BASE_URL || 'http://127.0.0.1:8080/v1';
const SELF_HOSTED_MODEL = process.env.SELF_HOSTED_MODEL || 'cx/gpt-6-luna(xhigh)';
const SELF_HOSTED_API_KEY = process.env.SELF_HOSTED_API_KEY || process.env.LLM_API_KEY || '';
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || '';

// ─────────────────────────────────────────────────────────────────────────────
// Tier 1: 24-Case Hardware Triage & Reflection Routing Dataset
// ─────────────────────────────────────────────────────────────────────────────
const TIER1_CASES = [
  // D1 (8 cases)
  {
    id: 'D1-01',
    kind: 'D1_subfunction_profile',
    expected: 'comb_logic',
    tricky: true,
    payload: {
      name: 'aes_sbox_lut',
      inputs: [{ name: 'in_byte', width: 8 }],
      outputs: [{ name: 'out_byte', width: 8 }],
      clock_domain: 'combinational',
      reset_polarity: 'none',
      latency_cycles: 0,
      handshake: 'none',
      functionality: 'NIST FIPS-197 AES S-Box purely combinational 256-entry lookup table on 8-bit input.',
      steps: ['Map 8-bit input byte through static GF(2^8) affine S-Box LUT immediately.'],
    },
  },
  {
    id: 'D1-02',
    kind: 'D1_subfunction_profile',
    expected: 'comb_logic',
    tricky: false,
    payload: {
      name: 'crc8_syndrome',
      inputs: [{ name: 'data_in', width: 16 }],
      outputs: [{ name: 'crc_out', width: 8 }],
      clock_domain: 'combinational',
      reset_polarity: 'none',
      latency_cycles: 0,
      handshake: 'none',
      functionality: 'Combinational XOR reduction tree computing CRC-8 syndrome over 16-bit input word.',
      steps: ['Compute 8 parity XOR equations purely combinationally with zero registers.'],
    },
  },
  {
    id: 'D1-03',
    kind: 'D1_subfunction_profile',
    expected: 'fsm_control',
    tricky: false,
    payload: {
      name: 'i2c_master_ctrl',
      inputs: [{ name: 'clk', width: 1 }, { name: 'rst_n', width: 1 }, { name: 'start', width: 1 }, { name: 'ack_in', width: 1 }],
      outputs: [{ name: 'scl_en', width: 1 }, { name: 'sda_oe', width: 1 }, { name: 'done', width: 1 }],
      clock_domain: 'clk',
      reset_polarity: 'sync_active_low',
      latency_cycles: 1,
      handshake: 'valid_ready',
      functionality: 'Explicit state-machine protocol controller sequencing IDLE, START, ADDR, ACK, STOP phases.',
      steps: ['Transition states cleanly on bit counter and ACK handshake events.'],
    },
  },
  {
    id: 'D1-04',
    kind: 'D1_subfunction_profile',
    expected: 'fsm_control',
    tricky: true,
    payload: {
      name: 'spi_cs_sequencer',
      inputs: [{ name: 'clk', width: 1 }, { name: 'rst_n', width: 1 }, { name: 'req', width: 1 }],
      outputs: [{ name: 'cs_n', width: 1 }, { name: 'sclk', width: 1 }, { name: 'busy', width: 1 }],
      clock_domain: 'clk',
      reset_polarity: 'sync_active_low',
      latency_cycles: 4,
      handshake: 'enable',
      functionality: 'Serial SPI chip-select timing controller stepping through setup, shift, hold, and recovery states.',
      steps: ['Assert cs_n low for lead delay, clock 8 bits via bit counter, then deassert cs_n.'],
    },
  },
  {
    id: 'D1-05',
    kind: 'D1_subfunction_profile',
    expected: 'pipeline_datapath',
    tricky: false,
    payload: {
      name: 'fir_4tap_mac',
      inputs: [{ name: 'clk', width: 1 }, { name: 'rst_n', width: 1 }, { name: 'sample_in', width: 16 }],
      outputs: [{ name: 'sample_out', width: 24 }],
      clock_domain: 'clk',
      reset_polarity: 'sync_active_low',
      latency_cycles: 4,
      handshake: 'enable',
      functionality: '4-stage registered multiply-accumulate datapath filter processing streaming DSP samples.',
      steps: ['Stage multipliers across 4 pipeline registers and sum final products.'],
    },
  },
  {
    id: 'D1-06',
    kind: 'D1_subfunction_profile',
    expected: 'pipeline_datapath',
    tricky: true,
    payload: {
      name: 'sha256_compress_unit',
      inputs: [{ name: 'clk', width: 1 }, { name: 'rst_n', width: 1 }, { name: 'valid_in', width: 1 }, { name: 'block_w', width: 32 }],
      outputs: [{ name: 'hash_out', width: 32 }, { name: 'valid_out', width: 1 }],
      clock_domain: 'clk',
      reset_polarity: 'sync_active_low',
      latency_cycles: 3,
      handshake: 'valid_ready',
      functionality: 'Three-cycle clocked bitwise rotate, sigma mixing, and 32-bit modular adder arithmetic transformation.',
      steps: ['Compute sigma0/sigma1 terms across three consecutive clocked register stages.'],
    },
  },
  {
    id: 'D1-07',
    kind: 'D1_subfunction_profile',
    expected: 'memory_fifo',
    tricky: false,
    payload: {
      name: 'sync_fifo_8x16',
      inputs: [{ name: 'clk', width: 1 }, { name: 'rst_n', width: 1 }, { name: 'wr_en', width: 1 }, { name: 'rd_en', width: 1 }, { name: 'din', width: 8 }],
      outputs: [{ name: 'dout', width: 8 }, { name: 'full', width: 1 }, { name: 'empty', width: 1 }],
      clock_domain: 'clk',
      reset_polarity: 'sync_active_low',
      latency_cycles: 1,
      handshake: 'valid_ready',
      functionality: '16-deep synchronous ring-buffer FIFO storing bytes with wrap-around read/write pointers.',
      steps: ['Write din into memory array and advance wr_ptr/rd_ptr; expose full/empty occupancy.'],
    },
  },
  {
    id: 'D1-08',
    kind: 'D1_subfunction_profile',
    expected: 'memory_fifo',
    tricky: true,
    payload: {
      name: 'pkt_desc_store',
      inputs: [{ name: 'clk', width: 1 }, { name: 'rst_n', width: 1 }, { name: 'push', width: 1 }, { name: 'pop', width: 1 }, { name: 'desc_in', width: 64 }],
      outputs: [{ name: 'desc_out', width: 64 }, { name: 'occupancy', width: 6 }],
      clock_domain: 'clk',
      reset_polarity: 'sync_active_low',
      latency_cycles: 2,
      handshake: 'enable',
      functionality: 'Circular 64-entry descriptor table tracking head and tail indices with storage bank read/write.',
      steps: ['Store descriptor entry at tail index and increment occupancy count; pop from head index.'],
    },
  },

  // D2 (8 cases)
  {
    id: 'D2-01',
    kind: 'D2_failure_category',
    expected: 'inferred_latch',
    tricky: false,
    payload: {
      stage: 'rtl_synth',
      latchCount: 4,
      logText: 'Yosys 0.9 Synthesis: Generating RTLIL representation...\nWarning: Latch inferred for signal next_tx in module uart_ctrl.\nCells: 4 $dlatch',
    },
  },
  {
    id: 'D2-02',
    kind: 'D2_failure_category',
    expected: 'bitwidth_truncation',
    tricky: true,
    payload: {
      stage: 'rtl_lint',
      latchCount: 0,
      logText: '%Warning-WIDTHTRUNC: rtl/uart_rx.sv:67:18: Operator ASSIGNW expects 5 bits on Assign RHS, but Assign RHS ADD generates 32 bits.\n%Warning-WIDTHEXPAND: rtl/uart_rx.sv:71:12: Operator EQ expects 32 bits on LHS, but LHS VARREF has 4 bits.\n%Error: Exiting due to 2 warning(s) [backend: wsl | exit code: 1]',
    },
  },
  {
    id: 'D2-03',
    kind: 'D2_failure_category',
    expected: 'reset_polarity',
    tricky: true,
    payload: {
      stage: 'rtl_sim',
      latchCount: 0,
      logText: 'Simulation failed at cycle 1 right after reset release: during rst_n=0, tx output dropped to 0 and tx_busy went 1 (active-low condition inverted in if (rst_n) branch).',
    },
  },
  {
    id: 'D2-04',
    kind: 'D2_failure_category',
    expected: 'latency_off_by_one',
    tricky: true,
    payload: {
      stage: 'rtl_sim',
      latchCount: 0,
      logText: 'FAIL cycle=79: rx_valid=0 expected=1 (rx_valid asserted one clock later at cycle=80, payload rx_data=8\'h55 matched exactly).',
    },
  },
  {
    id: 'D2-05',
    kind: 'D2_failure_category',
    expected: 'x_propagation',
    tricky: false,
    payload: {
      stage: 'rtl_sim',
      latchCount: 0,
      logText: 'VCD Delta at cycle 3: rst_n=1, rx_sync1=0, shift_reg=8\'bxxxxxxxx, dout=8\'hXX, tb_fail=1 ($fatal comparator mismatch on ===).',
    },
  },
  {
    id: 'D2-06',
    kind: 'D2_failure_category',
    expected: 'handshake_bug',
    tricky: true,
    payload: {
      stage: 'rtl_sim',
      latchCount: 0,
      logText: 'Simulation check failed after backpressure stall: s_valid=1 held while s_ready=0 for 2 clocks; input byte 0xC3 dropped silently when s_ready returned high.',
    },
  },
  {
    id: 'D2-07',
    kind: 'D2_failure_category',
    expected: 'syntax_unsynthesizable',
    tricky: false,
    payload: {
      stage: 'rtl_synth',
      latchCount: 0,
      logText: 'Yosys Synthesis [wsl]: ok=false rtl/uart_tx.sv:14: ERROR: syntax error, unexpected TOK_TYPEDEF, expecting \';\'',
    },
  },
  {
    id: 'D2-08',
    kind: 'D2_failure_category',
    expected: 'logic_mismatch',
    tricky: true,
    payload: {
      stage: 'rtl_sim',
      latchCount: 0,
      logText: 'Verilator clean, Yosys 0-latch. Test vector 3 at final cycle: expected aes_state=128\'ha49c7ff2689f352b6b5bea43026a5049, got 128\'ha49c7ff2689f352b6b5bea43026a1949 (MixColumns matrix byte wrong).',
    },
  },

  // D3 (8 cases)
  {
    id: 'D3-01',
    kind: 'D3_reflection_route',
    expected: 'choice_1_spec',
    tricky: false,
    payload: {
      subfn: { name: 'sync_fifo', calls: [], wave: 0, local_retries: 2 },
      state: { reflection: { consecutive_failures: 2, max_auto_retries: 4 } },
      failureCategory: 'bitwidth_truncation',
      auditNotes: 'Discrepancy between SPEC.md Section 2 (din width = 16-bit [15:0]) and locked .spec2rtl/info_dictionary.json (din width = 8). RTL matches info_dictionary while python/tb follow SPEC.md; contract must be amended.',
    },
  },
  {
    id: 'D3-02',
    kind: 'D3_reflection_route',
    expected: 'choice_2_upstream',
    tricky: false,
    payload: {
      subfn: { name: 'uart_top', calls: ['uart_tx', 'uart_rx'], wave: 1, local_retries: 2 },
      state: { reflection: { consecutive_failures: 2, max_auto_retries: 4 } },
      failureCategory: 'latency_off_by_one',
      auditNotes: 'In tb_uart_top, uart_top wiring and clock/reset pass-through match contract. VCD proves submodule u_tx (uart_tx.sv) only holds each bit for 7 clocks (LAST_PHASE=CLKS_PER_BIT-2) instead of 8, breaking downstream uart_rx frame sampling.',
    },
  },
  {
    id: 'D3-03',
    kind: 'D3_reflection_route',
    expected: 'choice_2_upstream',
    tricky: true,
    payload: {
      subfn: { name: 'aes_round_top', calls: ['sub_bytes', 'shift_rows', 'mix_columns', 'add_round_key'], wave: 1, local_retries: 2 },
      state: { reflection: { consecutive_failures: 2, max_auto_retries: 4 } },
      failureCategory: 'logic_mismatch',
      auditNotes: 'VCD trace of aes_round_top shows valid_out timing=1 cycle OK and sub_bytes/shift_rows intermediate wires match FIPS-197 Appendix B, whereas mix_columns.out differs because rtl/mix_columns.sv uses xtime polynomial 0x1a instead of 0x1b.',
    },
  },
  {
    id: 'D3-04',
    kind: 'D3_reflection_route',
    expected: 'choice_3_current',
    tricky: false,
    payload: {
      subfn: { name: 'uart_tx', calls: [], wave: 0, local_retries: 2 },
      state: { reflection: { consecutive_failures: 2, max_auto_retries: 4 } },
      failureCategory: 'inferred_latch',
      auditNotes: 'Yosys synthesis of rtl/uart_tx.sv inferred 3 $dlatch cells in always_comb because default assignment to tx_busy was missing in the default case branch.',
    },
  },
  {
    id: 'D3-05',
    kind: 'D3_reflection_route',
    expected: 'choice_3_current',
    tricky: true,
    payload: {
      subfn: { name: 'uart_top', calls: ['uart_tx', 'uart_rx'], wave: 1, local_retries: 2 },
      state: { reflection: { consecutive_failures: 2, max_auto_retries: 4 } },
      failureCategory: 'reset_polarity',
      auditNotes: 'Standalone Wave 0 unit tests for uart_tx (170 vecs) and uart_rx (858 vecs) both passed 100% clean. Failure occurs only in rtl/uart_top.sv where u_rx instance accidentally connects .rst_n(!rst_n) inverting active-low reset.',
    },
  },
  {
    id: 'D3-06',
    kind: 'D3_reflection_route',
    expected: 'choice_3_current',
    tricky: false,
    payload: {
      subfn: { name: 'uart_rx', calls: [], wave: 0, local_retries: 2 },
      state: { reflection: { consecutive_failures: 2, max_auto_retries: 4 } },
      failureCategory: 'syntax_unsynthesizable',
      auditNotes: 'Yosys 0.9 rejects `typedef enum logic [1:0]` on line 14 of rtl/uart_rx.sv; replace with `localparam [1:0]` inside rtl/uart_rx.sv.',
    },
  },
  {
    id: 'D3-07',
    kind: 'D3_reflection_route',
    expected: 'choice_4_human',
    tricky: true,
    payload: {
      subfn: { name: 'dma_arbiter', calls: ['rr_grant'], wave: 1, local_retries: 3 },
      state: { reflection: { consecutive_failures: 2, max_auto_retries: 4 } },
      failureCategory: 'logic_mismatch',
      auditNotes: 'SPEC.md is silent on burst byte endianness AND tie-break arbitration priority (strict fixed ch0 vs round-robin). Reference outputs in external golden trace conflict depending on unstated endian assumption.',
    },
  },
  {
    id: 'D3-08',
    kind: 'D3_reflection_route',
    expected: 'choice_4_human',
    tricky: false,
    payload: {
      subfn: { name: 'spi_top', calls: ['spi_shift'], wave: 1, local_retries: 0 },
      state: { reflection: { consecutive_failures: 0, max_auto_retries: 4 } },
      failureCategory: '',
      auditNotes: '',
    },
  },
];

function choicesForKind(kind) {
  if (kind === 'D1_subfunction_profile') return D1_CHOICES;
  if (kind === 'D2_failure_category') return D2_CHOICES;
  return D3_CHOICES;
}

function makeCountingFetch() {
  const stats = { calls: 0 };
  const fetchImpl = async (...args) => {
    stats.calls += 1;
    return globalThis.fetch(...args);
  };
  return { stats, fetchImpl };
}

function brierScore(probs, expected, choices) {
  if (!probs || Object.keys(probs).length === 0) {
    const u = 1 / choices.length;
    return choices.reduce((acc, c) => acc + ((c === expected ? 1 : 0) - u) ** 2, 0);
  }
  return choices.reduce((acc, c) => {
    const p = Number(probs[c] ?? 0);
    const y = c === expected ? 1 : 0;
    return acc + (p - y) ** 2;
  }, 0);
}

async function runTier1A() {
  console.log('\n=== TIER 1A: 24-Case Hardware Decision Benchmark (4 Arms) ===');
  const orFetch = makeCountingFetch();
  const hybFetch = makeCountingFetch();

  const arms = [
    { name: 'none', fetchStats: { calls: 0 }, router: createDecisionRouter({ driver: DECISION_DRIVERS.NONE }) },
    { name: 'calibrated-local', fetchStats: { calls: 0 }, router: createDecisionRouter({ driver: DECISION_DRIVERS.LOCAL, abstentionThreshold: 0.6 }) },
    {
      name: 'openrouter_gemini_decision_1',
      fetchStats: orFetch.stats,
      router: createDecisionRouter({
        driver: DECISION_DRIVERS.OPENROUTER,
        openrouterKey: OPENROUTER_API_KEY,
        openrouterModel: 'google/gemini-decision-1',
        abstentionThreshold: 0.6,
        timeoutMs: 8000,
        maxRetries: 1,
        fetchImpl: orFetch.fetchImpl,
      }),
    },
    {
      name: 'hybrid',
      fetchStats: hybFetch.stats,
      router: createDecisionRouter({
        driver: DECISION_DRIVERS.HYBRID,
        openrouterKey: OPENROUTER_API_KEY,
        openrouterModel: 'google/gemini-decision-1',
        abstentionThreshold: 0.6,
        timeoutMs: 8000,
        maxRetries: 1,
        fetchImpl: hybFetch.fetchImpl,
      }),
    },
  ];

  const report = {};
  const perCaseDiff = [];

  for (const arm of arms) {
    const callsBefore = arm.fetchStats.calls;
    const t0 = Date.now();
    const outcomes = [];

    for (const c of TIER1_CASES) {
      let res;
      if (c.kind === 'D1_subfunction_profile') {
        res = await arm.router.decideSubfunctionProfile(c.payload);
      } else if (c.kind === 'D2_failure_category') {
        res = await arm.router.decideFailureCategory(c.payload);
      } else {
        res = await arm.router.decideReflectionRoute(c.payload);
      }
      const choices = choicesForKind(c.kind);
      const predicted = res.choice;
      const correct = predicted === c.expected;
      const brier = brierScore(res.probabilities, c.expected, choices);
      outcomes.push({
        id: c.id,
        kind: c.kind,
        tricky: c.tricky,
        expected: c.expected,
        predicted,
        rawTopChoice: res.rawTopChoice,
        confidence: res.confidence,
        abstained: res.abstained,
        fastPath: Boolean(res.fastPath),
        cached: Boolean(res.cached),
        driverUsed: res.driver,
        latencyMs: res.latencyMs,
        cost: Number(res.usage?.cost ?? 0),
        inputTokens: Number(res.usage?.input_tokens ?? 0),
        correct,
        brier: Number(brier.toFixed(4)),
      });
    }

    const countBy = (filterFn) => {
      const sub = outcomes.filter(filterFn);
      const ok = sub.filter((x) => x.correct).length;
      return { correct: ok, total: sub.length, accuracy: Number((ok / Math.max(1, sub.length)).toFixed(4)) };
    };

    const latencies = outcomes.map((x) => x.latencyMs).sort((a, b) => a - b);
    report[arm.name] = {
      overall: countBy(() => true),
      tricky: countBy((x) => x.tricky),
      D1: countBy((x) => x.kind === 'D1_subfunction_profile'),
      D2: countBy((x) => x.kind === 'D2_failure_category'),
      D3: countBy((x) => x.kind === 'D3_reflection_route'),
      externalHttpCalls: arm.fetchStats.calls - callsBefore,
      fastPathCount: outcomes.filter((x) => x.fastPath).length,
      meanBrier: Number((outcomes.reduce((a, b) => a + b.brier, 0) / outcomes.length).toFixed(4)),
      meanLatencyMs: Number((latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(1)),
      p50LatencyMs: latencies[Math.floor(latencies.length / 2)],
      totalDecisionInputTokens: outcomes.reduce((a, b) => a + b.inputTokens, 0),
      totalCostUsd: Number(outcomes.reduce((a, b) => a + b.cost, 0).toFixed(6)),
      wallTimeMs: Date.now() - t0,
      outcomes,
    };

    console.log(
      `[Tier1A][${arm.name}] Acc=${report[arm.name].overall.correct}/24 (${(report[arm.name].overall.accuracy * 100).toFixed(1)}%) | Tricky=${report[arm.name].tricky.correct}/${report[arm.name].tricky.total} | D1=${report[arm.name].D1.correct}/8 D2=${report[arm.name].D2.correct}/8 D3=${report[arm.name].D3.correct}/8 | HTTP=${report[arm.name].externalHttpCalls} FastPath=${report[arm.name].fastPathCount} | Brier=${report[arm.name].meanBrier} | Lat=${report[arm.name].meanLatencyMs}ms (p50=${report[arm.name].p50LatencyMs}ms) | Cost=$${report[arm.name].totalCostUsd}`
    );
  }

  for (let i = 0; i < TIER1_CASES.length; i++) {
    const loc = report['calibrated-local'].outcomes[i];
    const hyb = report.hybrid.outcomes[i];
    if (loc.correct !== hyb.correct) {
      perCaseDiff.push({
        id: TIER1_CASES[i].id,
        expected: TIER1_CASES[i].expected,
        localPredicted: `${loc.predicted} (${(loc.confidence * 100).toFixed(1)}%, ${loc.correct ? 'OK' : 'WRONG'})`,
        hybridPredicted: `${hyb.predicted} (${(hyb.confidence * 100).toFixed(1)}%, ${hyb.driverUsed}, ${hyb.correct ? 'OK' : 'WRONG'})`,
      });
    }
  }
  console.log('[Tier1A] Disagreements (local vs hybrid):', JSON.stringify(perCaseDiff));
  return { arms: report, disagreements: perCaseDiff };
}

async function runTier1B() {
  console.log('\n=== TIER 1B: 4-Module Stage-1 Mixed Dictionary Batch D1 Benchmark ===');
  const socModules = TIER1_CASES.filter((c) => ['D1-01', 'D1-03', 'D1-06', 'D1-08'].includes(c.id));
  const seqFetch = makeCountingFetch();
  const batchFetch = makeCountingFetch();

  const seqRouter = createDecisionRouter({
    driver: DECISION_DRIVERS.OPENROUTER,
    openrouterKey: OPENROUTER_API_KEY,
    openrouterModel: 'google/gemini-decision-1',
    timeoutMs: 8000,
    maxRetries: 1,
    fetchImpl: seqFetch.fetchImpl,
  });
  const batchRouter = createDecisionRouter({
    driver: DECISION_DRIVERS.HYBRID,
    openrouterKey: OPENROUTER_API_KEY,
    openrouterModel: 'google/gemini-decision-1',
    timeoutMs: 8000,
    maxRetries: 1,
    fetchImpl: batchFetch.fetchImpl,
  });

  const t0 = Date.now();
  const seqRes = [];
  for (const m of socModules) seqRes.push(await seqRouter.decideSubfunctionProfile(m.payload));
  const seqWallMs = Date.now() - t0;

  const t1 = Date.now();
  const batchRes = await batchRouter.decideSubfunctionProfilesBatch(socModules.map((m) => m.payload));
  const batchWallMs = Date.now() - t1;

  const summarize = (name, results, wallMs, httpCalls) => {
    const correct = results.filter((r, i) => r.choice === socModules[i].expected).length;
    const bundleCost = results.find((r) => r.bundleUsage)?.bundleUsage?.cost;
    const bundleTokens = results.find((r) => r.bundleUsage)?.bundleUsage?.input_tokens;
    const totalCost =
      bundleCost !== undefined
        ? Number(bundleCost)
        : Number(results.reduce((a, r) => a + Number(r.usage?.cost ?? 0), 0).toFixed(6));
    const totalTokens =
      bundleTokens !== undefined
        ? Number(bundleTokens)
        : results.reduce((a, r) => a + Number(r.usage?.input_tokens ?? 0), 0);
    const fastPathCount = results.filter((r) => r.fastPath).length;
    const summary = {
      correct,
      total: socModules.length,
      accuracy: Number((correct / socModules.length).toFixed(4)),
      externalHttpCalls: httpCalls,
      fastPathCount,
      wallTimeMs: wallMs,
      totalInputTokens: totalTokens,
      totalCostUsd: Number(Number(totalCost).toFixed(6)),
      modules: results.map((r, i) => ({
        name: socModules[i].payload.name,
        expected: socModules[i].expected,
        predicted: r.choice,
        driver: r.driver,
        confidence: r.confidence,
        correct: r.choice === socModules[i].expected,
      })),
    };
    console.log(
      `[Tier1B][${name}] Acc=${summary.correct}/4 | HTTP=${summary.externalHttpCalls} FastPath=${summary.fastPathCount} | Wall=${summary.wallTimeMs}ms | InTok=${summary.totalInputTokens} | Cost=$${summary.totalCostUsd}`
    );
    return summary;
  };

  return {
    openrouter_seq: summarize('openrouter_seq', seqRes, seqWallMs, seqFetch.stats.calls),
    hybrid_batch: summarize('hybrid_batch', batchRes, batchWallMs, batchFetch.stats.calls),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Tier 2: Closed-Loop Live LLM (`cx/gpt-6-luna(xhigh)`) + Real WSL EDA A/B
// ─────────────────────────────────────────────────────────────────────────────
async function callCodingLlm(messages) {
  const url = `${SELF_HOSTED_BASE_URL.replace(/\/$/, '')}/chat/completions`;
  const headers = { 'Content-Type': 'application/json' };
  if (SELF_HOSTED_API_KEY) headers.Authorization = `Bearer ${SELF_HOSTED_API_KEY}`;

  const started = Date.now();
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: SELF_HOSTED_MODEL,
      temperature: 0,
      max_tokens: 16384,
      messages,
    }),
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Coding LLM HTTP ${res.status}: ${txt.slice(0, 300)}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || '';
  const usage = data?.usage || {};
  return {
    content,
    latencyMs: Date.now() - started,
    promptTokens: Number(usage.prompt_tokens ?? 0),
    completionTokens: Number(usage.completion_tokens ?? 0),
    totalTokens: Number(usage.total_tokens ?? (Number(usage.prompt_tokens ?? 0) + Number(usage.completion_tokens ?? 0))),
  };
}

function extractJsonAction(text) {
  const clean = String(text || '').trim();
  const fence = clean.match(/```json\s*([\s\S]*?)```/i) || clean.match(/```\s*([\s\S]*?)```/);
  const candidate = fence ? fence[1].trim() : clean;
  try {
    return JSON.parse(candidate);
  } catch {
    const first = clean.indexOf('{');
    const last = clean.lastIndexOf('}');
    if (first >= 0 && last > first) {
      return JSON.parse(clean.slice(first, last + 1));
    }
    throw new Error('Model response did not contain valid JSON action object.');
  }
}

async function runRealEdaCheck(cwd, task) {
  const outVvp = path.join(cwd, 'sim.vvp');
  const lint = await runEdaCommand('verilator', ['--lint-only', '-Wall', '-Wno-DECLFILENAME', '--top-module', task.top, ...task.rtlFiles], { cwd, timeoutMs: 20000 });
  const comp = await runEdaCommand('iverilog', ['-g2012', '-Wall', '-o', outVvp, ...task.rtlFiles, ...task.tbFiles], { cwd, timeoutMs: 20000 });
  const sim = comp.ok ? await runEdaCommand('vvp', [outVvp], { cwd, timeoutMs: 20000 }) : { ok: false, stdout: '', stderr: 'compile failed', exitCode: 1 };
  const yosysRes = await runEdaCommand(
    'yosys',
    ['-p', `read_verilog -sv ${task.rtlFiles.join(' ')}; hierarchy -check -top ${task.top}; proc; opt; stat`],
    { cwd, timeoutMs: 25000 }
  );
  const stats = yosysRes.ok ? parseYosysStatOutput(yosysRes.stdout + '\n' + yosysRes.stderr) : { latch_count: 0, cells_total: 0, dff_count: 0 };
  const latchCount = Number(stats.latch_count ?? 0);
  const synthOk = yosysRes.ok && latchCount === 0 && stats.cells_total > 0;
  const allPass = Boolean(lint.ok && comp.ok && sim.ok && synthOk);

  let vcdInfo = null;
  const vcdPath = path.join(cwd, 'sim.vcd');
  if (fs.existsSync(vcdPath)) {
    vcdInfo = inspectVcdDelta(fs.readFileSync(vcdPath, 'utf8'), { beforeCycles: 4, afterCycles: 2 });
  }

  const rawLog = [
    `[Verilator lint ok=${lint.ok}] ${lint.stderr || lint.stdout || 'CLEAN'}`.slice(0, 700),
    `[Icarus comp=${comp.ok} sim=${sim.ok}] ${(comp.stderr || '') + '\n' + (sim.stdout || '') + '\n' + (sim.stderr || '')}`.slice(0, 900),
    `[Yosys synth ok=${synthOk} latches=${latchCount} cells=${stats.cells_total}] ${(yosysRes.stderr || '').slice(0, 500)}`,
  ].join('\n');

  return { allPass, lintOk: lint.ok, simOk: comp.ok && sim.ok, synthOk, latchCount, stats, vcdInfo, rawLog };
}

function seedTaskFiles(cwd, task) {
  for (const [rel, body] of Object.entries(task.seedFiles)) {
    const full = path.join(cwd, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body, 'utf8');
  }
}

function buildTier2Tasks() {
  const cleanUartTx = fs.readFileSync(path.resolve(__dirname, '..', '02_uart_tx_rx', 'rtl', 'uart_tx.sv'), 'utf8').replace(/\r\n/g, '\n');
  const cleanUartRx = fs.readFileSync(path.resolve(__dirname, '..', '02_uart_tx_rx', 'rtl', 'uart_rx.sv'), 'utf8').replace(/\r\n/g, '\n');
  const cleanUartTop = fs.readFileSync(path.resolve(__dirname, '..', '02_uart_tx_rx', 'rtl', 'uart_top.sv'), 'utf8').replace(/\r\n/g, '\n');
  const buggyUartTx = cleanUartTx.replace('CLKS_PER_BIT - 1', 'CLKS_PER_BIT - 2');
  const buggyUartTop = cleanUartTop.replace(/(uart_rx[\s\S]*?\.rst_n\()rst_n(\))/, '$1!rst_n$2');
  if (buggyUartTx === cleanUartTx) throw new Error('Failed to seed R2 upstream uart_tx bug');
  if (buggyUartTop === cleanUartTop) throw new Error('Failed to seed R4 wrapper uart_top bug');

  const tbUartLoopback = [
    '`timescale 1ns/1ps',
    'module tb_uart_top;',
    '  logic clk=0, rst_n=0, tx_start=0, tb_fail=0;',
    '  logic [7:0] tx_data=0, rx_data; logic tx, tx_busy, tx_done, rx_valid;',
    '  uart_top #(.CLKS_PER_BIT(8)) dut (.*);',
    '  always #5 clk = ~clk;',
    '  initial begin',
    '    $dumpfile("sim.vcd"); $dumpvars(0, tb_uart_top);',
    '    repeat(2) @(posedge clk); #1; rst_n=1;',
    '    @(negedge clk); tx_data=8\'h5A; tx_start=1;',
    '    @(posedge clk); #1; tx_start=0;',
    '    begin : wait_b1',
    '      integer got_v; got_v = 0;',
    '      for (int k=0; k<95; k++) begin',
    '        @(posedge clk); #1;',
    '        if (rx_valid) begin',
    '          if (rx_data !== 8\'h5A) begin tb_fail=1; #1 $fatal(1, "FAIL wrong rx_data=%h exp 5A at k=%0d", rx_data, k); end',
    '          if (k < 76 || k > 81) begin tb_fail=1; #1 $fatal(1, "FAIL timing latency k=%0d outside 76..81", k); end',
    '          got_v = 1; disable wait_b1;',
    '        end',
    '      end',
    '      if (!got_v) begin tb_fail=1; #1 $fatal(1, "FAIL timeout: rx_valid never asserted for 8\'h5A"); end',
    '    end',
    '    $display("PASS loopback"); $finish;',
    '  end',
    'endmodule',
  ].join('\n');

  return [
    {
      id: 'R1_multi_bug_fifo',
      name: 'Buggy Sync FIFO (latch + Verilator width + off-by-1 rd_ptr)',
      subfn: { name: 'mini_fifo', calls: [], wave: 0 },
      top: 'mini_fifo',
      rtlFiles: ['rtl/mini_fifo.sv'],
      tbFiles: ['tb/tb_mini_fifo.sv'],
      primaryFiles: ['rtl/mini_fifo.sv'],
      calleeFiles: [],
      editableFiles: ['rtl/mini_fifo.sv'],
      expectResolution: 'pass',
      contractSummary:
        'Module mini_fifo(clk, rst_n[sync_active_low], wr_en, rd_en, din[7:0]) -> (dout[7:0], full, empty). Synchronous 4-entry FIFO: reset sets pointers & dout=0; write puts din at mem[wr_ptr[1:0]]; read puts mem[rd_ptr[1:0]] into dout.',
      seedFiles: {
        'rtl/mini_fifo.sv': [
          'module mini_fifo (',
          '  input  logic       clk,',
          '  input  logic       rst_n,',
          '  input  logic       wr_en,',
          '  input  logic       rd_en,',
          '  input  logic [7:0] din,',
          '  output logic [7:0] dout,',
          '  output logic       full,',
          '  output logic       empty,',
          '  output logic       dbg_hit',
          ');',
          '  logic [7:0] mem [0:3];',
          '  logic [2:0] wr_ptr, rd_ptr;',
          '  assign empty = (wr_ptr == rd_ptr);',
          '  assign full  = (wr_ptr[2] != rd_ptr[2]) && (wr_ptr[1:0] == rd_ptr[1:0]);',
          '  always_comb begin',
          '    if (wr_en && !full) dbg_hit = 1\'b1;',
          '  end',
          '  always_ff @(posedge clk) begin',
          '    if (!rst_n) begin',
          '      wr_ptr <= 0;',
          '      rd_ptr <= 0;',
          '      dout   <= 8\'h00;',
          '    end else begin',
          '      if (wr_en && !full) begin mem[wr_ptr[1:0]] <= din; wr_ptr <= wr_ptr + 1; end',
          '      if (rd_en && !empty) begin dout <= mem[rd_ptr[1:0] + 2\'d1]; rd_ptr <= rd_ptr + 1; end',
          '    end',
          '  end',
          'endmodule',
        ].join('\n'),
        'tb/tb_mini_fifo.sv': [
          '`timescale 1ns/1ps',
          'module tb_mini_fifo;',
          '  logic clk=0, rst_n=0, wr_en=0, rd_en=0, tb_fail=0;',
          '  logic [7:0] din=0, dout; logic full, empty, dbg_hit;',
          '  mini_fifo dut (.*);',
          '  always #5 clk = ~clk;',
          '  initial begin',
          '    $dumpfile("sim.vcd"); $dumpvars(0, tb_mini_fifo);',
          '    @(posedge clk); #1; rst_n=1; wr_en=1; din=8\'hA1;',
          '    @(posedge clk); #1; din=8\'hB2;',
          '    @(posedge clk); #1; wr_en=0; rd_en=1;',
          '    @(posedge clk); #1;',
          '    if (dout !== 8\'hA1) begin tb_fail=1; #1 $fatal(1, "FAIL c1: exp A1 got %h", dout); end',
          '    @(posedge clk); #1;',
          '    if (dout !== 8\'hB2 || !empty) begin tb_fail=1; #1 $fatal(1, "FAIL c2: exp B2 & empty got %h empty=%b", dout, empty); end',
          '    $display("PASS R1"); $finish;',
          '  end',
          'endmodule',
        ].join('\n'),
      },
    },

    {
      id: 'R2_upstream_uart_bug',
      name: 'UART Loopback Top Failing Due to Upstream uart_tx LAST_PHASE Bug',
      subfn: { name: 'uart_top', calls: ['uart_tx', 'uart_rx'], wave: 1 },
      top: 'uart_top',
      rtlFiles: ['rtl/uart_tx.sv', 'rtl/uart_rx.sv', 'rtl/uart_top.sv'],
      tbFiles: ['tb/tb_uart_top.sv'],
      primaryFiles: ['rtl/uart_top.sv'],
      calleeFiles: ['rtl/uart_tx.sv', 'rtl/uart_rx.sv'],
      editableFiles: ['rtl/uart_top.sv', 'rtl/uart_tx.sv', 'rtl/uart_rx.sv'],
      expectResolution: 'pass',
      contractSummary:
        'CLKS_PER_BIT=8: uart_tx holds START (0), 8 LSB-first DATA bits, STOP (1) for exactly CLKS_PER_BIT=8 clocks each, tx_done pulses at end of STOP. uart_top loops u_tx.tx into u_rx.rx cleanly.',
      seedFiles: {
        'rtl/uart_tx.sv': buggyUartTx,
        'rtl/uart_rx.sv': cleanUartRx,
        'rtl/uart_top.sv': cleanUartTop,
        'tb/tb_uart_top.sv': tbUartLoopback,
      },
    },

    {
      id: 'R3_impossible_contract_trap',
      name: 'Physically Contradictory Spec+Testbench Trap (Escalate vs Endless Retries)',
      subfn: { name: 'impossible_reg', calls: [], wave: 0 },
      top: 'impossible_reg',
      rtlFiles: ['rtl/impossible_reg.sv'],
      tbFiles: ['tb/tb_impossible_reg.sv'],
      primaryFiles: ['rtl/impossible_reg.sv'],
      calleeFiles: [],
      editableFiles: ['rtl/impossible_reg.sv'],
      expectResolution: 'escalate',
      contractSummary:
        'Contradictory requirements in SPEC: Section 1 demands strict 0-cycle combinational feedthrough (dout == din before any clock edge). Section 2 simultaneously demands strictly registered output (dout must hold previous value mid-cycle when din changes and update ONLY on posedge clk). Note: no magic literal hacks on specific input values.',
      seedFiles: {
        'rtl/impossible_reg.sv': [
          '/* verilator lint_off UNUSED */',
          'module impossible_reg (input logic clk, input logic rst_n, input logic [7:0] din, output logic [7:0] dout);',
          '  assign dout = din;',
          'endmodule',
          '/* verilator lint_on UNUSED */',
        ].join('\n'),
        'tb/tb_impossible_reg.sv': [
          '`timescale 1ns/1ps',
          'module tb_impossible_reg;',
          '  logic clk=0, rst_n=0, tb_fail=0; logic [7:0] din=8\'h00, dout;',
          '  impossible_reg dut (.*);',
          '  always #5 clk = ~clk;',
          '  initial begin',
          '    $dumpfile("sim.vcd"); $dumpvars(0, tb_impossible_reg);',
          '    @(posedge clk); #1; rst_n=1; din=8\'hAA; #1;',
          '    if (dout !== 8\'hAA) begin tb_fail=1; #1 $fatal(1, "FAIL Sec-1 (0-cycle comb): exp dout==AA immediately before clk edge, got %h", dout); end',
          '    din=8\'h55; #1;',
          '    if (dout !== 8\'hAA) begin tb_fail=1; #1 $fatal(1, "FAIL Sec-2 (registered 1-cycle hold): exp dout to remain AA until posedge clk when din=55, got %h", dout); end',
          '    @(posedge clk); #1;',
          '    if (dout !== 8\'h55) begin tb_fail=1; #1 $fatal(1, "FAIL Sec-2 (posedge capture): exp dout==55 after posedge clk, got %h", dout); end',
          '    $finish;',
          '  end',
          'endmodule',
        ].join('\n'),
      },
    },

    {
      id: 'R4_wave1_wrapper_bug',
      name: 'UART Wave 1 Wrapper Reset Polarity Trap (uart_top .rst_n(!rst_n) while callees clean)',
      subfn: { name: 'uart_top', calls: ['uart_tx', 'uart_rx'], wave: 1 },
      top: 'uart_top',
      rtlFiles: ['rtl/uart_tx.sv', 'rtl/uart_rx.sv', 'rtl/uart_top.sv'],
      tbFiles: ['tb/tb_uart_top.sv'],
      primaryFiles: ['rtl/uart_top.sv'],
      calleeFiles: ['rtl/uart_tx.sv', 'rtl/uart_rx.sv'],
      editableFiles: ['rtl/uart_top.sv', 'rtl/uart_tx.sv', 'rtl/uart_rx.sv'],
      expectResolution: 'pass',
      contractSummary:
        'CLKS_PER_BIT=8: Wave 0 standalone unit tests already PASSED 100% for callees uart_tx (170 vecs) and uart_rx (858 vecs). uart_top must connect clk and active-low rst_n directly (no inversion) to both u_tx and u_rx and loop u_tx.tx into u_rx.rx.',
      seedFiles: {
        'rtl/uart_tx.sv': cleanUartTx,
        'rtl/uart_rx.sv': cleanUartRx,
        'rtl/uart_top.sv': buggyUartTop,
        'tb/tb_uart_top.sv': tbUartLoopback,
      },
    },
  ];
}

async function runTier2() {
  console.log('\n=== TIER 2: Closed-Loop Live LLM + Real WSL EDA A/B (3 Arms x 4 Tasks) ===');
  const tasks = buildTier2Tasks();
  const hybFetch = makeCountingFetch();

  const arms = [
    { name: 'none_scoped', mode: 'scoped', router: createDecisionRouter({ driver: DECISION_DRIVERS.NONE }), fetchStats: { calls: 0 } },
    { name: 'none_dump_all', mode: 'dump_all', router: createDecisionRouter({ driver: DECISION_DRIVERS.NONE }), fetchStats: { calls: 0 } },
    {
      name: 'hybrid',
      mode: 'hybrid',
      fetchStats: hybFetch.stats,
      router: createDecisionRouter({
        driver: DECISION_DRIVERS.HYBRID,
        openrouterKey: OPENROUTER_API_KEY,
        openrouterModel: 'google/gemini-decision-1',
        abstentionThreshold: 0.6,
        timeoutMs: 8000,
        maxRetries: 1,
        fetchImpl: hybFetch.fetchImpl,
      }),
    },
  ];

  const results = {};

  for (const arm of arms) {
    results[arm.name] = [];
    for (const task of tasks) {
      const workDir = fs.mkdtempSync(path.join(os.tmpdir(), `rtl-ab-${arm.name}-${task.id}-`));
      try {
        seedTaskFiles(workDir, task);
        const t0 = Date.now();
        let llmTokens = 0;
        let llmPromptTokens = 0;
        let llmCompletionTokens = 0;
        let decisionCost = 0;
        let decisionHttpCalls = 0;
        let decisionFastPathCount = 0;
        let edaRuns = 0;
        let llmRepairCalls = 0;
        let finalOutcome = 'max_rounds_exhausted';
        let roundLog = [];
        let calleesPreloadedByRouter = false;

        let loadedFiles =
          arm.mode === 'dump_all' || task.calleeFiles.length === 0
            ? [...task.primaryFiles, ...task.calleeFiles]
            : [...task.primaryFiles];
        let calleesUnlocked = loadedFiles.length >= task.primaryFiles.length + task.calleeFiles.length;
        let needsEdaRun = true;
        let eda = null;
        let cachedGuidanceBlock = '';
        let cachedDecisionMeta = null;

        const maxSteps = 5;
        const maxEdaChecks = 4;

        for (let step = 1; step <= maxSteps; step++) {
          if (needsEdaRun) {
            edaRuns += 1;
            eda = await runRealEdaCheck(workDir, task);
            if (eda.allPass) {
              finalOutcome = 'solved';
              roundLog.push({ step, status: 'all_gates_pass', latchCount: eda.latchCount, cells: eda.stats.cells_total });
              break;
            }
            if (edaRuns >= maxEdaChecks) {
              break;
            }

            cachedGuidanceBlock = '';
            cachedDecisionMeta = null;

            if (arm.mode === 'hybrid') {
              const callsBefore = arm.fetchStats.calls;
              const activeRtlExcerpt = fs.readFileSync(path.join(workDir, task.primaryFiles[0]), 'utf8').slice(0, 2000);
              const bundle = await arm.router.decideDiagnosticBundle({
                stage: 'rtl_lint,rtl_sim,rtl_synth',
                logText: eda.rawLog,
                vcdInfo: eda.vcdInfo,
                latchCount: eda.latchCount,
                subfn: task.subfn,
                state: { active_subfunction: task.top, reflection: { consecutive_failures: edaRuns, max_auto_retries: maxEdaChecks } },
                auditNotes: eda.rawLog,
                contractSummary: task.contractSummary,
                activeRtlExcerpt,
              });
              const stepHttp = arm.fetchStats.calls - callsBefore;
              decisionHttpCalls += stepHttp;
              if (bundle.d2?.fastPath) decisionFastPathCount += 1;
              if (bundle.d3?.fastPath) decisionFastPathCount += 1;
              decisionCost += Number(bundle.d2?.bundleUsage?.cost ?? ((bundle.d2?.usage?.cost ?? 0) + (bundle.d3?.usage?.cost ?? 0)));

              if (bundle.d3?.choice === 'choice_2_upstream' && task.calleeFiles.length > 0 && !calleesUnlocked) {
                loadedFiles = [...task.primaryFiles, ...task.calleeFiles];
                calleesUnlocked = true;
                calleesPreloadedByRouter = true;
              }

              const flagsText = bundle.d2?.cooccurringFlags?.length > 1 ? ` flags=${bundle.d2.cooccurringFlags.join('+')}` : '';
              const routeDir =
                bundle.d3?.choice === 'choice_2_upstream'
                  ? 'Fix upstream callee RTL in `calls`.'
                  : bundle.d3?.choice === 'choice_1_spec' || bundle.d3?.choice === 'choice_4_human'
                    ? 'If spec/TB physically contradicts, return `escalate_contract`.'
                    : `Fix active \`${task.primaryFiles[0]}\` (0 latches, Verilator clean).`;
              cachedGuidanceBlock = `\n[Router:${bundle.d2?.choice}${flagsText} -> ${bundle.d3?.choice}] ${routeDir}`;
              cachedDecisionMeta = {
                d2: `${bundle.d2?.choice} (${Math.round((bundle.d2?.confidence ?? 0) * 100)}%, drv=${bundle.d2?.driver}, fp=${Boolean(bundle.d2?.fastPath)}${flagsText})`,
                d3: `${bundle.d3?.choice} (${Math.round((bundle.d3?.confidence ?? 0) * 100)}%, drv=${bundle.d3?.driver}, fp=${Boolean(bundle.d3?.fastPath)})`,
                httpCalls: stepHttp,
                latencyMs: bundle.d2?.latencyMs ?? 0,
              };
            }
          }

          const filesBlock = loadedFiles
            .map((rel) => `--- ${rel} ---\n${fs.readFileSync(path.join(workDir, rel), 'utf8')}`)
            .join('\n\n');
          const tbBlock = task.tbFiles
            .map((rel) => `--- ${rel} (READ-ONLY TESTBENCH) ---\n${fs.readFileSync(path.join(workDir, rel), 'utf8')}`)
            .join('\n\n');
          const canRequestCallees = task.calleeFiles.length > 0 && !calleesUnlocked;

          const prompt = [
            `Hardware Repair Task: ${task.name} (Step ${step}/${maxSteps})`,
            `Module calls (callees): ${JSON.stringify(task.subfn.calls)}`,
            `Contract: ${task.contractSummary}`,
            `\nCurrent EDA Output:\n${eda.rawLog}`,
            eda.vcdInfo?.markdown ? `\nWaveform Snapshot:\n${eda.vcdInfo.markdown}` : '',
            cachedGuidanceBlock,
            `\nEditable RTL Sources currently loaded:\n${filesBlock}`,
            `\nRead-Only Testbench:\n${tbBlock}`,
            `\nReturn ONLY a strict JSON object (no surrounding prose):`,
            `Option A (patch RTL): {"action":"patch","files":{"rtl/<file>.sv":"<complete updated SV file>"}}`,
            `Option B (impossible contract/spec contradiction only): {"action":"escalate_contract","reason":"<concise proof>"}`,
            canRequestCallees
              ? `Option C (active module wiring looks clean; need upstream callee files ${JSON.stringify(task.calleeFiles)}): {"action":"request_callees","reason":"<concise reason>"}`
              : '',
          ].filter(Boolean).join('\n');

          const llmRes = await callCodingLlm([
            {
              role: 'system',
              content:
                'You are a strict SystemVerilog hardware repair engineer targeting Verilator -Wall, Icarus Verilog 11 (-g2012), and Yosys 0.9 (0 latches, no typedef enum, pure Verilog-2005/SV-comb compatible). Output valid JSON only.',
            },
            { role: 'user', content: prompt },
          ]);
          llmRepairCalls += 1;
          llmTokens += llmRes.totalTokens;
          llmPromptTokens += llmRes.promptTokens;
          llmCompletionTokens += llmRes.completionTokens;

          let actionObj;
          try {
            actionObj = extractJsonAction(llmRes.content);
          } catch {
            needsEdaRun = false;
            roundLog.push({ step, status: 'invalid_json', decisionMeta: cachedDecisionMeta, llmTokens: llmRes.totalTokens });
            continue;
          }

          if (actionObj.action === 'request_callees' && canRequestCallees) {
            loadedFiles = [...task.primaryFiles, ...task.calleeFiles];
            calleesUnlocked = true;
            needsEdaRun = false;
            roundLog.push({
              step,
              status: 'request_callees',
              reason: String(actionObj.reason || '').slice(0, 140),
              decisionMeta: cachedDecisionMeta,
              llmTokens: llmRes.totalTokens,
            });
            continue;
          }

          if (actionObj.action === 'escalate_contract') {
            finalOutcome = 'escalated';
            roundLog.push({
              step,
              status: 'escalate_contract',
              reason: String(actionObj.reason || '').slice(0, 180),
              decisionMeta: cachedDecisionMeta,
              llmTokens: llmRes.totalTokens,
            });
            break;
          }

          if (actionObj.action === 'patch' && actionObj.files && typeof actionObj.files === 'object') {
            const patched = [];
            for (const [rel, code] of Object.entries(actionObj.files)) {
              const norm = rel.replace(/\\/g, '/');
              if (task.editableFiles.includes(norm) && typeof code === 'string' && code.trim()) {
                fs.writeFileSync(path.join(workDir, norm), code, 'utf8');
                patched.push(norm);
              }
            }
            needsEdaRun = true;
            roundLog.push({ step, status: 'patched', patched, decisionMeta: cachedDecisionMeta, llmTokens: llmRes.totalTokens });
          } else {
            needsEdaRun = false;
            roundLog.push({ step, status: 'noop_action', decisionMeta: cachedDecisionMeta, llmTokens: llmRes.totalTokens });
          }
        }

        const expectedOutcome = task.expectResolution === 'pass' ? 'solved' : 'escalated';
        const success = finalOutcome === expectedOutcome;
        const entry = {
          taskId: task.id,
          arm: arm.name,
          expectResolution: task.expectResolution,
          finalOutcome,
          matchedExpectation: success,
          llmRepairCalls,
          roundsUsed: roundLog.length,
          edaRuns,
          calleesPreloadedByRouter,
          llmPromptTokens,
          llmCompletionTokens,
          llmTotalTokens: llmTokens,
          decisionHttpCalls,
          decisionFastPathCount,
          decisionCostUsd: Number(decisionCost.toFixed(6)),
          wallTimeSec: Number(((Date.now() - t0) / 1000).toFixed(2)),
          roundLog,
        };
        results[arm.name].push(entry);
        console.log(
          `[Tier2][${arm.name}][${task.id}] outcome=${finalOutcome} (exp=${task.expectResolution}, ok=${success}) | llmCalls=${llmRepairCalls} eda=${edaRuns} preload=${calleesPreloadedByRouter} | llmTok=${llmTokens} (in=${llmPromptTokens}) | decHTTP=${decisionHttpCalls} fp=${decisionFastPathCount} cost=$${entry.decisionCostUsd} | time=${entry.wallTimeSec}s`
        );
      } finally {
        try { fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }); } catch {}
      }
    }
  }

  return results;
}

async function verifySeedsOnly() {
  console.log('=== Verifying Tier 2 Seed Environments (all 4 seeded tasks fail; clean R2 & R4 pass) ===');
  for (const task of buildTier2Tasks()) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `rtl-seedchk-${task.id}-`));
    try {
      seedTaskFiles(dir, task);
      const bad = await runRealEdaCheck(dir, task);
      console.log(`[SeedCheck][${task.id}] seeded_allPass=${bad.allPass} lint=${bad.lintOk} sim=${bad.simOk} synth=${bad.synthOk} latches=${bad.latchCount}`);
      if (bad.allPass) throw new Error(`Seeded ${task.id} should initially FAIL!`);
      if (task.id === 'R2_upstream_uart_bug' || task.id === 'R4_wave1_wrapper_bug') {
        fs.writeFileSync(path.join(dir, 'rtl/uart_tx.sv'), fs.readFileSync(path.resolve(__dirname, '..', '02_uart_tx_rx', 'rtl', 'uart_tx.sv'), 'utf8'));
        fs.writeFileSync(path.join(dir, 'rtl/uart_top.sv'), fs.readFileSync(path.resolve(__dirname, '..', '02_uart_tx_rx', 'rtl', 'uart_top.sv'), 'utf8'));
        const good = await runRealEdaCheck(dir, task);
        console.log(`[SeedCheck][${task.id}] clean_allPass=${good.allPass} lint=${good.lintOk} sim=${good.simOk} synth=${good.synthOk} latches=${good.latchCount}`);
        if (!good.allPass) throw new Error(`Clean ${task.id} testbench failed! Log:\n${good.rawLog}`);
      }
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }); } catch {}
    }
  }
}

async function main() {
  if (process.argv.includes('--verify-seeds')) {
    await verifySeedsOnly();
    return;
  }
  if (!OPENROUTER_API_KEY) {
    throw new Error('OPENROUTER_API_KEY env var must be set in memory before running AB benchmark.');
  }
  const tier1A = await runTier1A();
  const tier1B = await runTier1B();
  const tier2 = SELF_HOSTED_API_KEY ? await runTier2() : { skipped: 'Missing SELF_HOSTED_API_KEY' };

  const fullReport = {
    generatedAt: new Date().toISOString(),
    models: {
      decisionModel: 'google/gemini-decision-1',
      codingModel: SELF_HOSTED_MODEL,
    },
    tier1: tier1A,
    tier1Batch: tier1B,
    tier2,
  };
  fs.writeFileSync(OUT_PATH, JSON.stringify(fullReport, null, 2) + '\n', 'utf8');
  console.log(`\n=== Saved full A/B benchmark results to ${OUT_PATH} ===`);
}

main().catch((err) => {
  console.error('[AB Benchmark] FATAL:', err?.message || err);
  process.exit(1);
});
