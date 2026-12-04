import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  PHASES,
  TARGET_FLOWS,
  TASK_BRIEF_FILE,
  SPEC_EXTRACTED_FILE,
  resolveTargetFlow,
  classifyFileRole,
  validatePlanFile,
  validateHardwareDictionaryFile,
  extractVerilogModuleSignatures,
  verifySpecContractOrPseudocode,
  getEffectiveMaxAutoRetries,
  classifyCommandKinds,
  isSubfunctionVerified,
  invalidateDownstreamDependents,
  matchSubfunctionForCommand,
  checkRoleAccess,
  evaluatePreToolGateSync,
  handleHookEvent,
  ingestSpecText,
  loadState,
  saveState,
  ensureSpec2RtlDir,
  computeExecutionWaves,
  createSubfunctionEntry,
  normalizeDictionaryEntries,
  formatPinnedContractBlock,
  validateGoldenVectorsFile,
  isModuleGateLevelOnly,
  auditGateLevelVerilog,
  auditAntiVectorMemorization,
  formatWorkflowBanner,
  formatWakeupBanner,
  saveLessons,
  loadLessons,
  loadGlobalLessons,
  selectRelevantGlobalLessons,
  isNoWorkspaceCwd,
  hasPipelineStarted,
} from '../src/core/engine.mjs';
import {
  normalizeErrorSignature,
  computeComplexityBudgetSec,
  createWatchdogTracker,
  evaluateWatchdogTick,
  inspectWorkspaceWatchdogSnapshot,
} from '../src/core/dynamic-timeout.mjs';
import {
  normalizeClockDomain,
  generateQuartusProjectFiles,
  generateQuartusVwf,
  ensureVwfDataDuration,
  parseQuartusMapReport,
  verifyQuartusSimVcdOutputs,
  ALTERA_DE2_PIN_MAP,
  resolveDe2PinAssignments,
  parseQuartusStaReport,
} from '../src/core/quartus-project.mjs';
import {
  inspectVcdDelta,
  compareCycles4State,
  parseGoldenVectorBits,
  parseJsonPreservingLargeInts,
  generateGoldenVerilogTestbench,
} from '../src/core/vcd-and-cycles.mjs';
import {
  createDecisionRouter,
  detectDeterministicGates,
  DECISION_MODEL_ID,
  parseToggleFlag,
  clearDecisionNegativeCache,
  COMPUTE_TIERS,
  decideComputeAllocation,
  resolveConcreteModelSelection,
  probeDecisionConnection,
  maskDecisionKeyHint,
} from '../src/core/decision-router.mjs';
import { calculateStepCost, resolveModelPricing, summarizeWorkspaceCost, USAGE_FILE } from '../src/core/cost-tracker.mjs';
import { expandEffortModelsInYamlBlock, writeExpandedRuntimeModelPatch } from '../src/host/model-patch.mjs';
import { apply as applyRolePreset } from '../src/host/role-preset.mjs';
import { importDshDep, resolveDshDepPath } from '../src/host/dsh-resolve.mjs';
import { parseYosysStatOutput, resolveEdaTool } from '../src/host/eda-runner.mjs';
import { apply as applyRtlHost, buildStudioSnapshot, buildSubagentFastStartBrief, isProviderAllowed, readWorkspacePreviewFile } from '../src/host/index.mjs';
import { retrieveHardwarePatterns, DEFAULT_RAG_PATTERNS } from '../src/rag/rag-corpus.mjs';
import { verifyCaseExternalOracle } from '../scripts/run-benchmark.mjs';
import { buildKitchenWorkflow, resolveKitchenStationId, PORT_OFFSET_Y } from '../src/core/kitchen-graph.mjs';
import { registerRtlTools } from '../src/host/tools.mjs';
import { parseArgs as parseStudioCliArgs, resolveWebBindHost } from '../bin/spec2rtl-studio.mjs';

function makeTmpDir(prefix = 'rtl-studio-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function captureTools(cwd) {
  const registered = new Map();
  const fakeCtx = {
    get(name) {
      if (name === 'tools') {
        return {
          register(def) {
            registered.set(def.name, def);
          },
        };
      }
      return undefined;
    },
  };
  registerRtlTools(fakeCtx, async () => cwd);
  return registered;
}

test('1. DAG validator rejects cycles and unknown callees, accepts multi-wave AES DAG', () => {
  const tmp = makeTmpDir();
  try {
    const cyclePath = path.join(tmp, 'cycle.json');
    fs.writeFileSync(
      cyclePath,
      JSON.stringify({
        subfunctions: [
          { name: 'A', calls: ['B'] },
          { name: 'B', calls: ['A'] },
        ],
      })
    );
    const cycRes = validatePlanFile(cyclePath);
    assert.equal(cycRes.ok, false);
    assert.match(cycRes.error, /Cycle detected.*A -> B -> A/);

    const missingPath = path.join(tmp, 'missing.json');
    fs.writeFileSync(
      missingPath,
      JSON.stringify({
        subfunctions: [{ name: 'Top', calls: ['GhostMod'] }],
      })
    );
    const misRes = validatePlanFile(missingPath);
    assert.equal(misRes.ok, false);
    assert.match(misRes.error, /unknown dependency "GhostMod"/);

    const aesPath = path.join(tmp, 'aes.json');
    fs.writeFileSync(
      aesPath,
      JSON.stringify({
        target_flow: 'native_sv',
        top_module: 'aes_round_top',
        subfunctions: [
          { name: 'sub_bytes', calls: [], complexity: 'simple' },
          { name: 'shift_rows', calls: [], complexity: 'simple' },
          { name: 'mix_columns', calls: [], complexity: 'complex' },
          { name: 'add_round_key', calls: [], complexity: 'simple' },
          {
            name: 'aes_round_top',
            calls: ['sub_bytes', 'shift_rows', 'mix_columns', 'add_round_key'],
            complexity: 'parameterized',
          },
        ],
      })
    );
    const okRes = validatePlanFile(aesPath);
    assert.equal(okRes.ok, true);
    const entries = computeExecutionWaves(okRes.entries.map((e) => createSubfunctionEntry(e.name, e)));
    assert.equal(entries.find((e) => e.name === 'sub_bytes').wave, 0);
    assert.equal(entries.find((e) => e.name === 'aes_round_top').wave, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('2. Hardware dictionary rejects placeholders, invalid combinational latency, and duplicate ports', () => {
  const tmp = makeTmpDir();
  try {
    const dictPath = path.join(tmp, 'info_dictionary.json');
    fs.writeFileSync(
      dictPath,
      JSON.stringify([
        {
          name: 'sync_fifo',
          inputs: [{ name: 'din', width: 8 }],
          outputs: [{ name: 'din', width: 8 }], // duplicate port name
          clock_domain: 'combinational',
          reset_polarity: 'none',
          latency_cycles: 1, // invalid for combinational
          handshake: 'enable',
          functionality: 'TBD',
          steps: ['step 1'],
          reference: 'Section 1',
        },
      ])
    );
    const res = validateHardwareDictionaryFile(dictPath, ['sync_fifo']);
    assert.equal(res.ok, false);
    assert.match(res.error, /duplicate port name "din"/i);
    assert.match(res.error, /combinational/i);
    assert.match(res.error, /placeholder/i);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('3. Command classifier separates iverilog compile, vvp sim, verilator lint, yosys synth, and python one-liners', () => {
  assert.deepEqual(classifyCommandKinds('iverilog -g2012 -o sim.vvp rtl/fifo.sv'), ['rtl_compile']);
  assert.deepEqual(classifyCommandKinds('vvp sim.vvp'), ['rtl_sim']);
  assert.deepEqual(classifyCommandKinds('verilator --lint-only -Wall rtl/fifo.sv'), ['rtl_lint']);
  assert.deepEqual(classifyCommandKinds('yosys -q -p "read_verilog -sv rtl/fifo.sv; stat"'), ['rtl_synth']);
  assert.deepEqual(classifyCommandKinds('python -c "print(123)"'), []);
  assert.deepEqual(classifyCommandKinds('python3 -m pytest tests/test_fifo.py'), ['python_test']);
});

test('4. Dual-mode requires BOTH cpp and 3-gate SV verification', () => {
  const sf = createSubfunctionEntry('sync_fifo');
  sf.pseudocode_verified = true;
  sf.python_verified = true;
  sf.cpp_verified = true;
  assert.equal(isSubfunctionVerified(sf, TARGET_FLOWS.HLS_CPP), true);
  assert.equal(isSubfunctionVerified(sf, TARGET_FLOWS.DUAL), false);
  sf.lint_clean = true;
  sf.sv_verified = true;
  sf.synth_clean = true;
  sf.latch_count = 0;
  assert.equal(isSubfunctionVerified(sf, TARGET_FLOWS.DUAL), true);
  assert.equal(isSubfunctionVerified(sf, TARGET_FLOWS.NATIVE_SV), true);
});

test('5. VCD inspector avoids false FAIL tail labels and 4-state cycle comparator pinpoints mismatch', () => {
  const vcdHealthy = [
    '$timescale 1ns $end',
    '$scope module tb $end',
    '$var wire 1 ! clk $end',
    '$var wire 1 " rst_n $end',
    '$var wire 8 # dout $end',
    '$enddefinitions $end',
    '#0', '0!', '0"', 'b00000000 #',
    '#5', '1!',
    '#10', '0!', '1"',
    '#15', '1!', 'b10100101 #',
  ].join('\n');
  const tailSnap = inspectVcdDelta(vcdHealthy);
  assert.equal(tailSnap.ok, true);
  assert.equal(tailSnap.failureDetected, false);
  assert.equal(tailSnap.failCycle, null);
  assert.doesNotMatch(tailSnap.markdown, /\(FAIL\)/);
  assert.match(tailSnap.markdown, /NO ERROR SIGNAL ASSERTED/);

  const vcdWithFail = [
    '$timescale 1ns $end',
    '$scope module tb $end',
    '$var wire 1 ! clk $end',
    '$var wire 1 % tb_fail $end',
    '$enddefinitions $end',
    '#0', '0!', '0%',
    '#5', '1!',
    '#10', '0!',
    '#15', '1!', '1%',
  ].join('\n');
  const failSnap = inspectVcdDelta(vcdWithFail);
  assert.equal(failSnap.failureDetected, true);
  assert.equal(failSnap.failCycle, 1);
  assert.match(failSnap.markdown, /\*\*1 \(FAIL\)\*\*/);

  const diff = compareCycles4State(['00x1', '1z01', '1111'], ['00x1', '1z11', '1111']);
  assert.equal(diff.ok, false);
  assert.equal(diff.firstMismatch, 1);
  assert.match(diff.markdown, /FIRST MISMATCH/);
});

test('6. System 1 DecisionRouter classifies failures, enforces abstention < 0.60, and supports external HTTP adapter', async () => {
  const router = createDecisionRouter({ abstentionThreshold: 0.6 });

  const d1 = await router.decideSubfunctionProfile({ name: 'sync_fifo', functionality: 'ring buffer queue fifo' });
  assert.equal(d1.choice, 'memory_fifo');

  const d2 = await router.decideFailureCategory({
    stage: 'rtl_synth',
    logText: 'Warning: Latch inferred for signal next_state ($dlatch)',
    latchCount: 1,
  });
  assert.equal(d2.choice, 'inferred_latch');
  assert.ok(d2.confidence > 0.6);

  // Ambiguous signal -> probabilities below 0.60 -> Abstention forces choice_4_human
  const d3Low = await router.decideReflectionRoute({
    subfn: { name: 'top', calls: ['leaf'] },
    state: { reflection: { consecutive_failures: 0, max_auto_retries: 4 } },
    auditNotes: '',
    failureCategory: '',
  });
  assert.equal(d3Low.abstained, true);
  assert.equal(d3Low.choice, 'choice_4_human');

  // Mock external Google Decision 1 response
  const extRouter = createDecisionRouter({
    driver: 'google-decision-1',
    googleUrl: 'https://mock.local/decision',
    fetchImpl: async () => ({
      ok: true,
      async json() {
        return { choice: 'choice_2_upstream', confidence: 0.91 };
      },
    }),
  });
  const d3Ext = await extRouter.decideReflectionRoute({ subfn: { name: 'top', calls: ['leaf'] } });
  assert.equal(d3Ext.driver, 'google-decision-1');
  assert.equal(d3Ext.choice, 'choice_2_upstream');
  assert.equal(d3Ext.abstained, false);

  // Disabled baseline ('none') returns uncategorized null choice
  const noneRouter = createDecisionRouter({ driver: 'none' });
  const d2None = await noneRouter.decideFailureCategory({ stage: 'rtl_sim', logText: 'FAIL', latchCount: 0 });
  assert.equal(d2None.driver, 'none');
  assert.equal(d2None.choice, null);

  // OpenRouter single-pass batched D2+D3 Decisions API adapter
  const orRouter = createDecisionRouter({
    driver: 'openrouter',
    openrouterKey: 'mock-test-key',
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      assert.equal(body.model, 'liquid/d1.3-ultra');
      assert.equal(body.questions.d2.type, 'choice');
      assert.equal(body.questions.d3.type, 'choice');
      return {
        ok: true,
        async json() {
          return {
            model: 'liquid/d1.3-ultra',
            answers: {
              d2: { type: 'choice', probabilities: { inferred_latch: 0.96, logic_mismatch: 0.04 } },
              d3: { type: 'choice', probabilities: { choice_3_current: 0.92, choice_1_spec: 0.08 } },
            },
            usage: { input_tokens: 240, output_tokens: 0, cost: 0.000024 },
          };
        },
      };
    },
  });
  const bundle = await orRouter.decideDiagnosticBundle({
    stage: 'rtl_synth',
    logText: 'Latch $dlatch',
    latchCount: 1,
    subfn: { name: 'uart_tx', calls: [] },
    state: { reflection: { consecutive_failures: 2, max_auto_retries: 4 } },
  });
  assert.equal(bundle.d2.driver, 'openrouter');
  assert.equal(bundle.d2.choice, 'inferred_latch');
  assert.equal(bundle.d3.choice, 'choice_3_current');
  assert.equal(bundle.d2.bundleUsage.cost, 0.000024);
});

test('7. Strict role guard blocks orchestrator code writes and DeepSeek lock-in rejects external providers', () => {
  const denyOrch = checkRoleAccess('rtl-orchestrator', 'rtl_code', { strict_multiagent: true });
  assert.match(String(denyOrch), /Strict Multi-Agent Guard/);

  const allowWorkhorse = checkRoleAccess('rtl-workhorse', 'rtl_code', { strict_multiagent: true });
  assert.equal(allowWorkhorse, null);

  assert.equal(isProviderAllowed('deepseek-official', true), true);
  assert.equal(isProviderAllowed('self-hosted', true), false);
  assert.equal(isProviderAllowed('openai', true), false);
  assert.equal(isProviderAllowed('self-hosted', false), true);
});

test('8. Choice 2 upstream edit transitively invalidates downstream callers', async () => {
  const cwd = makeTmpDir();
  try {
    ensureSpec2RtlDir(cwd);
    fs.writeFileSync(path.join(cwd, '.spec2rtl', 'summaries.md'), '# AES summary\nComplete spec notes covering SubBytes and RoundTop.');
    fs.writeFileSync(
      path.join(cwd, '.spec2rtl', 'plan.json'),
      JSON.stringify({
        target_flow: 'native_sv',
        top_module: 'RoundTop',
        subfunctions: [
          { name: 'SubBytes', calls: [] },
          { name: 'RoundTop', calls: ['SubBytes'] },
        ],
      })
    );
    fs.writeFileSync(
      path.join(cwd, '.spec2rtl', 'info_dictionary.json'),
      JSON.stringify([
        {
          name: 'SubBytes',
          inputs: [{ name: 'in_byte', width: 8 }],
          outputs: [{ name: 'out_byte', width: 8 }],
          clock_domain: 'combinational',
          reset_polarity: 'none',
          latency_cycles: 0,
          handshake: 'none',
          functionality: 'S-Box lookup',
          steps: ['Lookup byte in table'],
          reference: 'Sec 5.1.1',
        },
        {
          name: 'RoundTop',
          inputs: [{ name: 'clk', width: 1 }, { name: 'in_state', width: 8 }],
          outputs: [{ name: 'out_state', width: 8 }],
          clock_domain: 'clk',
          reset_polarity: 'sync_active_low',
          latency_cycles: 1,
          handshake: 'none',
          functionality: 'Registered AES round using SubBytes',
          steps: ['Invoke SubBytes and register on posedge clk'],
          reference: 'Sec 5.1',
        },
      ])
    );

    const state = loadState(cwd);
    const sub = createSubfunctionEntry('SubBytes');
    sub.pseudocode_verified = sub.python_verified = sub.lint_clean = sub.sv_verified = sub.synth_clean = true;
    sub.latch_count = 0;
    const top = createSubfunctionEntry('RoundTop', { calls: ['SubBytes'], wave: 1 });
    top.pseudocode_verified = top.python_verified = top.lint_clean = top.sv_verified = top.synth_clean = true;
    top.latch_count = 0;
    state.subfunctions = [sub, top];
    state.phase = PHASES.COMPLETED;

    const invalidated = invalidateDownstreamDependents(state, 'SubBytes');
    assert.deepEqual(invalidated, ['RoundTop']);
    assert.equal(top.sv_verified, false);
    assert.equal(top.synth_clean, false);
    assert.equal(state.phase, PHASES.CODING);
  } finally {
    try { fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('9. Real WSL EDA Full 5-Stage Signoff + Yosys Inferred-Latch Trap + Stop Guard', async () => {
  const cwd = makeTmpDir('rtl-e2e-fifo-');
  try {
    ensureSpec2RtlDir(cwd);
    fs.mkdirSync(path.join(cwd, 'golden'), { recursive: true });
    fs.mkdirSync(path.join(cwd, 'rtl'), { recursive: true });
    fs.mkdirSync(path.join(cwd, 'tb'), { recursive: true });

    const tools = captureTools(cwd);

    // Stage 0: Spec Ingestion
    const specText = [
      '# SyncFifo 8x4',
      '| Port | Dir | Width |',
      '| clk | input | 1 |',
      '| rst_n | input | 1 |',
      '| [7:0] din | input | 8 |',
      '| [7:0] dout | output | 8 |',
      'Synchronous active-low reset.',
    ].join('\n');
    fs.writeFileSync(path.join(cwd, 'SPEC.md'), specText);
    const ingestRes = await tools.get('spec_ingest').execute({ spec_path: 'SPEC.md' });
    assert.equal(ingestRes.ok, true);
    await handleHookEvent('PostToolUse', { tool_name: 'spec_ingest', tool_input: { spec_path: 'SPEC.md' }, tool_result_data: ingestRes }, cwd);

    // Verify premature RTL write is BLOCKED by Stage 1 Gate
    const gateEarly = evaluatePreToolGateSync(cwd, {
      tool_name: 'write',
      tool_input: { file_path: 'rtl/sync_fifo.sv' },
      agent_role: 'rtl-workhorse',
    });
    assert.equal(gateEarly.decision, 'deny');
    assert.match(gateEarly.reason, /Stage 1 Contract Gate/);

    // Stage 1 Artifacts + Cross-Verify
    fs.writeFileSync(
      path.join(cwd, '.spec2rtl', 'summaries.md'),
      '# Stage 1 Summary\n8-bit x 4-deep synchronous FIFO using synchronous active-low rst_n.'
    );
    await handleHookEvent('PostToolUse', { tool_name: 'write', tool_input: { file_path: '.spec2rtl/summaries.md' }, agent_role: 'spec-architect' }, cwd);

    fs.writeFileSync(
      path.join(cwd, '.spec2rtl', 'plan.json'),
      JSON.stringify({
        target_flow: 'native_sv',
        top_module: 'sync_fifo',
        subfunctions: [{ name: 'sync_fifo', calls: [], complexity: 'complex' }],
      }, null, 2)
    );
    await handleHookEvent('PostToolUse', { tool_name: 'write', tool_input: { file_path: '.spec2rtl/plan.json' }, agent_role: 'spec-architect' }, cwd);

    fs.writeFileSync(
      path.join(cwd, '.spec2rtl', 'info_dictionary.json'),
      JSON.stringify([
        {
          name: 'sync_fifo',
          inputs: [
            { name: 'clk', width: 1 },
            { name: 'rst_n', width: 1 },
            { name: 'wr_en', width: 1 },
            { name: 'rd_en', width: 1 },
            { name: 'din', width: 8 },
          ],
          outputs: [
            { name: 'dout', width: 8 },
            { name: 'full', width: 1 },
            { name: 'empty', width: 1 },
          ],
          clock_domain: 'clk',
          reset_polarity: 'sync_active_low',
          latency_cycles: 1,
          handshake: 'enable',
          functionality: '4-deep 8-bit synchronous FIFO with wrap pointers',
          steps: ['Reset ptrs and dout on !rst_n', 'Write din when wr_en && !full', 'Register dout on rd_en && !empty'],
          reference: 'SPEC.md Sec 1',
        },
      ], null, 2)
    );
    await handleHookEvent('PostToolUse', { tool_name: 'write', tool_input: { file_path: '.spec2rtl/info_dictionary.json' }, agent_role: 'spec-architect' }, cwd);

    const verifyContract = await tools.get('spec_verify').execute({ target: 'contract' });
    assert.equal(verifyContract.ok, true);
    await handleHookEvent('PostToolUse', { tool_name: 'spec_verify', tool_input: { target: 'contract' }, tool_result_data: verifyContract }, cwd);
    assert.equal(loadState(cwd).contract_locked, true);
    assert.equal(loadState(cwd).phase, PHASES.CODING);

    // Stage 2.1: Pseudocode + Gate check
    const gateBeforePseudo = evaluatePreToolGateSync(cwd, {
      tool_name: 'write',
      tool_input: { file_path: 'golden/sync_fifo.py' },
      agent_role: 'python-golden-coder',
    });
    assert.equal(gateBeforePseudo.decision, 'deny');

    const pseudoText = [
      '# sync_fifo Pseudocode',
      'Ports: clk, rst_n, wr_en, rd_en, din[7:0], dout[7:0], full, empty.',
      'State: mem[0..3], wr_ptr[2:0], rd_ptr[2:0].',
      'On posedge clk: if !rst_n -> wr_ptr=0, rd_ptr=0, dout=0; else handle wr_en && !full and rd_en && !empty.',
    ].join('\n');
    fs.writeFileSync(path.join(cwd, '.spec2rtl', 'pseudocode', 'sync_fifo.md'), pseudoText);
    await handleHookEvent('PostToolUse', { tool_name: 'write', tool_input: { file_path: '.spec2rtl/pseudocode/sync_fifo.md' }, agent_role: 'pseudo-coder' }, cwd);

    const verifyPseudo = await tools.get('spec_verify').execute({ target: 'pseudocode', subfunction_name: 'sync_fifo' });
    assert.equal(verifyPseudo.ok, true);
    await handleHookEvent('PostToolUse', { tool_name: 'spec_verify', tool_input: { target: 'pseudocode', subfunction_name: 'sync_fifo' }, tool_result_data: verifyPseudo }, cwd);

    // Stage 2.2: Python Golden Model + Vectors via real WSL pytest/python3
    fs.writeFileSync(
      path.join(cwd, 'golden', 'sync_fifo.py'),
      [
        'class SyncFifoModel:',
        '    def __init__(self, depth=4):',
        '        self.depth = depth',
        '        self.mem = [0] * depth',
        '        self.wr_ptr = 0',
        '        self.rd_ptr = 0',
        '        self.dout = 0',
        '    def step(self, rst_n, wr_en, rd_en, din):',
        '        if not rst_n:',
        '            self.wr_ptr = 0; self.rd_ptr = 0; self.dout = 0',
        '        else:',
        '            w_full = self.full',
        '            w_empty = self.empty',
        '            if wr_en and not w_full:',
        '                self.mem[self.wr_ptr & 3] = din & 0xFF',
        '                self.wr_ptr = (self.wr_ptr + 1) & 7',
        '            if rd_en and not w_empty:',
        '                self.dout = self.mem[self.rd_ptr & 3]',
        '                self.rd_ptr = (self.rd_ptr + 1) & 7',
        '        return {"dout": self.dout, "full": int(self.full), "empty": int(self.empty)}',
        '    @property',
        '    def empty(self): return self.wr_ptr == self.rd_ptr',
        '    @property',
        '    def full(self): return ((self.wr_ptr ^ self.rd_ptr) == 4)',
      ].join('\n')
    );
    fs.writeFileSync(
      path.join(cwd, 'golden', 'test_sync_fifo.py'),
      [
        'import json, os, sys',
        'sys.path.insert(0, os.path.dirname(__file__))',
        'from sync_fifo import SyncFifoModel',
        '',
        'def test_fifo_and_export():',
        '    m = SyncFifoModel()',
        '    stim = [(0,0,0,0), (1,1,0,0xA1), (1,1,0,0xB2), (1,0,1,0), (1,0,1,0)]',
        '    vectors = []',
        '    for i, (rst_n, wr_en, rd_en, din) in enumerate(stim):',
        '        obs = m.step(rst_n, wr_en, rd_en, din)',
        '        vectors.append({"cycle": i, "inputs": {"rst_n": rst_n, "wr_en": wr_en, "rd_en": rd_en, "din": din}, "expected_outputs": obs})',
        '    assert vectors[3]["expected_outputs"]["dout"] == 0xA1',
        '    assert vectors[4]["expected_outputs"]["empty"] == 1',
        '    vec_path = os.path.join(os.path.dirname(__file__), "..", ".spec2rtl", "golden", "sync_fifo_vectors.json")',
        '    with open(vec_path, "w") as f: json.dump({"module": "sync_fifo", "vectors": vectors}, f, indent=2)',
      ].join('\n')
    );

    const pyRes = await tools.get('python_golden_test').execute({
      test_path: 'golden/test_sync_fifo.py',
      subfunction_name: 'sync_fifo',
    });
    assert.equal(pyRes.ok, true, `Python golden failed: ${pyRes.summary}`);
    await handleHookEvent('PostToolUse', {
      tool_name: 'python_golden_test',
      tool_input: { test_path: 'golden/test_sync_fifo.py', subfunction_name: 'sync_fifo' },
      tool_response: pyRes.summary,
      tool_result_data: pyRes,
      agent_role: 'python-golden-coder',
    }, cwd);
    assert.equal(loadState(cwd).subfunctions[0].python_verified, true);

    // Stage 2.3 Yosys Latch Trap: deliberately write a buggy latch SV first!
    fs.writeFileSync(
      path.join(cwd, 'rtl', 'sync_fifo.sv'),
      [
        'module sync_fifo (input logic clk, input logic rst_n, input logic wr_en, input logic rd_en, input logic [7:0] din, output logic [7:0] dout, output logic full, output logic empty);',
        '  always_comb begin',
        '    if (wr_en) dout = din;', // Missing else -> inferred latch!
        '  end',
        '  assign full = !rst_n && clk && rd_en && 1\'b0;',
        '  assign empty = 1\'b1;',
        'endmodule',
      ].join('\n')
    );
    const yosysBad = await tools.get('yosys_synth').execute({ files: ['rtl/sync_fifo.sv'], top: 'sync_fifo' });
    assert.equal(yosysBad.ok, false, 'Yosys must reject inferred latches!');
    assert.ok(yosysBad.latch_count >= 1, `Expected latch_count >= 1, got ${yosysBad.latch_count}`);
    await handleHookEvent('PostToolUse', {
      tool_name: 'yosys_synth',
      tool_input: { files: ['rtl/sync_fifo.sv'], top: 'sync_fifo' },
      tool_response: yosysBad.summary,
      tool_result_data: yosysBad,
      is_error: true,
      agent_role: 'rtl-workhorse',
    }, cwd);
    assert.equal(loadState(cwd).reflection.last_failure_category, 'inferred_latch');

    // Now write clean, zero-latch synthesizable sync_fifo.sv
    fs.writeFileSync(
      path.join(cwd, 'rtl', 'sync_fifo.sv'),
      [
        'module sync_fifo (',
        '  input  logic       clk,',
        '  input  logic       rst_n,',
        '  input  logic       wr_en,',
        '  input  logic       rd_en,',
        '  input  logic [7:0] din,',
        '  output logic [7:0] dout,',
        '  output logic       full,',
        '  output logic       empty',
        ');',
        '  logic [7:0] mem [0:3];',
        '  logic [2:0] wr_ptr, rd_ptr;',
        '  assign empty = (wr_ptr == rd_ptr);',
        '  assign full  = (wr_ptr[2] != rd_ptr[2]) && (wr_ptr[1:0] == rd_ptr[1:0]);',
        '  always_ff @(posedge clk) begin',
        '    if (!rst_n) begin',
        '      wr_ptr <= 3\'d0; rd_ptr <= 3\'d0; dout <= 8\'h00;',
        '    end else begin',
        '      if (wr_en && !full) begin mem[wr_ptr[1:0]] <= din; wr_ptr <= wr_ptr + 3\'d1; end',
        '      if (rd_en && !empty) begin dout <= mem[rd_ptr[1:0]]; rd_ptr <= rd_ptr + 3\'d1; end',
        '    end',
        '  end',
        'endmodule',
      ].join('\n')
    );

    fs.writeFileSync(
      path.join(cwd, 'tb', 'tb_sync_fifo.sv'),
      [
        '`timescale 1ns/1ps',
        'module tb_sync_fifo;',
        '  logic clk = 1\'b0, rst_n = 1\'b0, wr_en = 1\'b0, rd_en = 1\'b0;',
        '  logic [7:0] din = 8\'h00, dout;',
        '  logic full, empty;',
        '  logic tb_fail = 1\'b0;',
        '  sync_fifo dut (.*);',
        '  always #5 clk = ~clk;',
        '  initial begin',
        '    $dumpfile("sim.vcd");',
        '    $dumpvars(0, tb_sync_fifo);',
        '    @(negedge clk); @(posedge clk); #1;',
        '    rst_n = 1\'b1; wr_en = 1\'b1; din = 8\'hA1; @(posedge clk); #1;',
        '    din = 8\'hB2; @(posedge clk); #1;',
        '    wr_en = 1\'b0; rd_en = 1\'b1; @(posedge clk); #1;',
        '    if (dout !== 8\'hA1) begin tb_fail = 1\'b1; $fatal(1, "Expected 0xA1 got %h", dout); end',
        '    @(posedge clk); #1;',
        '    if (dout !== 8\'hB2 || !empty) begin tb_fail = 1\'b1; $fatal(1, "Expected 0xB2 & empty got %h %b", dout, empty); end',
        '    $display("PASS sync_fifo");',
        '    $finish;',
        '  end',
        'endmodule',
      ].join('\n')
    );

    // Stop guard must still block BEFORE 3-Gate closure finishes!
    const prematureStop = await handleHookEvent('Stop', { agent_role: 'rtl-orchestrator' }, cwd);
    assert.equal(prematureStop.decision, 'block');

    // Gate 1: Verilator Lint
    const lintRes = await tools.get('rtl_lint').execute({ files: ['rtl/sync_fifo.sv'] });
    assert.equal(lintRes.ok, true, `Verilator failed: ${lintRes.summary}`);
    await handleHookEvent('PostToolUse', {
      tool_name: 'rtl_lint',
      tool_input: { files: ['rtl/sync_fifo.sv'] },
      tool_response: lintRes.summary,
      tool_result_data: lintRes,
    }, cwd);

    // Gate 2: Icarus Sim + VCD inspect
    const simRes = await tools.get('rtl_sim').execute({ files: ['rtl/sync_fifo.sv', 'tb/tb_sync_fifo.sv'] });
    assert.equal(simRes.ok, true, `Icarus sim failed: ${simRes.summary}`);
    await handleHookEvent('PostToolUse', {
      tool_name: 'rtl_sim',
      tool_input: { files: ['rtl/sync_fifo.sv', 'tb/tb_sync_fifo.sv'] },
      tool_response: simRes.summary,
      tool_result_data: simRes,
    }, cwd);

    const vcdRes = await tools.get('vcd_inspect').execute({ vcd_path: 'sim.vcd' });
    assert.equal(vcdRes.ok, true);
    assert.equal(vcdRes.failureDetected, false);
    await handleHookEvent('PostToolUse', {
      tool_name: 'vcd_inspect',
      tool_input: { vcd_path: 'sim.vcd' },
      tool_result_data: vcdRes,
    }, cwd);

    // Gate 3 + Stage 4: Yosys 0-Latch Signoff
    const yosysOk = await tools.get('yosys_synth').execute({ files: ['rtl/sync_fifo.sv'], top: 'sync_fifo' });
    assert.equal(yosysOk.ok, true, `Yosys clean module failed: ${yosysOk.summary}`);
    assert.equal(yosysOk.latch_count, 0);
    assert.ok(yosysOk.stats.cells_total > 0);
    await handleHookEvent('PostToolUse', {
      tool_name: 'yosys_synth',
      tool_input: { files: ['rtl/sync_fifo.sv'], top: 'sync_fifo' },
      tool_response: yosysOk.summary,
      tool_result_data: yosysOk,
    }, cwd);

    const finalState = loadState(cwd);
    assert.equal(finalState.phase, PHASES.COMPLETED);
    assert.equal(finalState.hls.hls_verified, true);
    assert.ok(fs.existsSync(path.join(cwd, '.spec2rtl', 'ppa_report.json')));

    // Stop guard must ALLOW stop cleanly once completed!
    const cleanStop = await handleHookEvent('Stop', { agent_role: 'rtl-orchestrator' }, cwd);
    assert.equal(cleanStop.decision, 'allow');
  } finally {
    try { fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('10. Multi-file Wave 1 matchSubfunctionForCommand resolves top/testbench targets over Wave 0 callees', () => {
  const tx = createSubfunctionEntry('uart_tx', { wave: 0 });
  tx.pseudocode_verified = tx.python_verified = tx.lint_clean = tx.sv_verified = tx.synth_clean = true;
  tx.latch_count = 0;

  const rx = createSubfunctionEntry('uart_rx', { wave: 0 });
  rx.pseudocode_verified = rx.python_verified = rx.lint_clean = rx.sv_verified = rx.synth_clean = true;
  rx.latch_count = 0;

  const top = createSubfunctionEntry('uart_top', { calls: ['uart_tx', 'uart_rx'], wave: 1 });
  const state = { target_flow: TARGET_FLOWS.NATIVE_SV, active_subfunction: 'uart_tx', subfunctions: [tx, rx, top] };

  assert.equal(
    matchSubfunctionForCommand(state, 'rtl/uart_tx.sv rtl/uart_rx.sv rtl/uart_top.sv tb/tb_uart_top.sv')?.name,
    'uart_top'
  );
  assert.equal(
    matchSubfunctionForCommand(state, 'rtl/uart_tx.sv rtl/uart_rx.sv rtl/uart_top.sv')?.name,
    'uart_top'
  );
  // Even after uart_top is verified, explicit testbench or multi-file highest wave keeps uart_top
  top.pseudocode_verified = top.python_verified = top.lint_clean = top.sv_verified = top.synth_clean = true;
  top.latch_count = 0;
  assert.equal(
    matchSubfunctionForCommand(state, 'rtl/uart_tx.sv rtl/uart_rx.sv rtl/uart_top.sv tb/tb_uart_top.sv')?.name,
    'uart_top'
  );
});

test('11. Hybrid DecisionRouter fast-paths, cache hit, 1-retry HTTP recovery, batch D1, and cooccurringFlags', async () => {
  let httpCalls = 0;
  let lastRequestBody = null;
  let failNextWith502 = false;

  const router = createDecisionRouter({
    driver: 'hybrid',
    openrouterKey: 'mock-hybrid-key',
    abstentionThreshold: 0.6,
    retryDelayMs: 5,
    fetchImpl: async (_url, init) => {
      httpCalls += 1;
      if (failNextWith502) {
        failNextWith502 = false;
        return { ok: false, status: 502, async json() { return {}; } };
      }
      const body = JSON.parse(init.body);
      lastRequestBody = body;
      const answers = {};
      for (const [qid, q] of Object.entries(body.questions || {})) {
        if (qid === 'd1_1') {
          answers[qid] = { type: 'choice', probabilities: { fsm_control: 0.94, comb_logic: 0.02, pipeline_datapath: 0.02, memory_fifo: 0.02 } };
        } else if (qid === 'd1_2') {
          answers[qid] = { type: 'choice', probabilities: { memory_fifo: 0.95, fsm_control: 0.03, pipeline_datapath: 0.01, comb_logic: 0.01 } };
        } else if (q.instructions?.includes('root cause')) {
          answers[qid] = { type: 'choice', probabilities: { logic_mismatch: 0.89, handshake_bug: 0.11 } };
        } else {
          answers[qid] = { type: 'choice', probabilities: { choice_3_current: 0.91, choice_2_upstream: 0.09 } };
        }
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            model: 'google/gemini-decision-1-20261111',
            answers,
            usage: { input_tokens: 180, output_tokens: 0, cost: 0.000018 },
          };
        },
      };
    },
  });

  // 11.1 Fast-paths incur 0 HTTP calls across D1 combinational, D2 deterministic gates, D3 empty abstention, leaf attempt-1 bundle, and D4
  const d1Comb = await router.decideSubfunctionProfile({
    name: 'sbox_lut',
    clock_domain: 'combinational',
    latency_cycles: 0,
    calls: [],
  });
  assert.equal(d1Comb.driver, 'hybrid-local');
  assert.equal(d1Comb.fastPath, true);
  assert.equal(d1Comb.choice, 'comb_logic');
  assert.equal(d1Comb.recommendedTier, 'fast_coder');

  const d2Latch = await router.decideFailureCategory({ stage: 'rtl_synth', logText: '4 $dlatch cells inferred', latchCount: 4 });
  const d2Width = await router.decideFailureCategory({ stage: 'rtl_lint', logText: '%Warning-WIDTHTRUNC: 32b -> 5b', latchCount: 0 });
  const d2Syntax = await router.decideFailureCategory({ stage: 'rtl_synth', logText: 'ERROR: syntax error, unexpected TOK_TYPEDEF', latchCount: 0 });
  assert.equal(d2Latch.choice, 'inferred_latch');
  assert.equal(d2Width.choice, 'bitwidth_truncation');
  assert.equal(d2Syntax.choice, 'syntax_unsynthesizable');
  assert.equal(d2Latch.fastPath, true);

  const d3Empty = await router.decideReflectionRoute({
    subfn: { name: 'top', calls: ['leaf'] },
    state: { reflection: { consecutive_failures: 0, max_auto_retries: 4 } },
    auditNotes: '',
    failureCategory: '',
  });
  assert.equal(d3Empty.driver, 'hybrid-local');
  assert.equal(d3Empty.abstained, true);
  assert.equal(d3Empty.choice, 'choice_4_human');

  const leafBundle = await router.decideDiagnosticBundle({
    stage: 'rtl_lint,rtl_sim,rtl_synth',
    logText: '%Warning-WIDTHEXPAND\n$fatal FAIL c1\nCells: 1 $dlatch',
    latchCount: 1,
    subfn: { name: 'mini_fifo', calls: [] },
    state: { reflection: { consecutive_failures: 1, max_auto_retries: 4 } },
  });
  assert.equal(leafBundle.d2.driver, 'hybrid-local');
  assert.equal(leafBundle.d3.driver, 'hybrid-local');
  assert.equal(leafBundle.d3.choice, 'choice_3_current');

  const d4Fast = await router.decideNextPreset({ phase: 'synthesis_signoff' });
  assert.equal(d4Fast.driver, 'hybrid-local');
  assert.equal(d4Fast.fastPath, true);
  assert.equal(d4Fast.choice, 'rtl-workhorse');
  assert.equal(httpCalls, 0);

  // 11.2 OpenRouter escalation + in-memory cache hit on second identical query
  const simFailInput = { stage: 'rtl_sim', logText: '$fatal mismatch at cycle 42', latchCount: 0 };
  const firstOr = await router.decideFailureCategory(simFailInput);
  assert.equal(firstOr.driver, 'openrouter');
  assert.equal(firstOr.choice, 'logic_mismatch');
  assert.equal(Boolean(firstOr.cached), false);
  assert.equal(httpCalls, 1);

  const cachedOr = await router.decideFailureCategory(simFailInput);
  assert.equal(cachedOr.driver, 'openrouter');
  assert.equal(cachedOr.choice, 'logic_mismatch');
  assert.equal(cachedOr.cached, true);
  assert.equal(cachedOr.latencyMs, 0);
  assert.equal(cachedOr.usage.cost, 0);
  assert.equal(httpCalls, 1);

  // 11.3 Transient HTTP 502 triggers 1-retry and succeeds without dropping to calibrated-local
  failNextWith502 = true;
  const recovered = await router.decideFailureCategory({
    stage: 'rtl_sim',
    logText: '$fatal different mismatch cycle 99',
    latchCount: 0,
  });
  assert.equal(recovered.driver, 'openrouter');
  assert.equal(recovered.choice, 'logic_mismatch');
  assert.equal(httpCalls, 3); // 1 failed 502 + 1 retry succeeded

  // 11.4 Batched D1 resolves 1 combinational locally + 2 clocked modules in 1 HTTP call
  const callsBeforeBatch = httpCalls;
  const batchRes = await router.decideSubfunctionProfilesBatch([
    { name: 'lut_comb', clock_domain: 'combinational', latency_cycles: 0, calls: [] },
    { name: 'uart_ctrl', clock_domain: 'clk', latency_cycles: 1, calls: [] },
    { name: 'sync_fifo', clock_domain: 'clk', latency_cycles: 1, calls: [] },
  ]);
  assert.equal(batchRes.length, 3);
  assert.equal(batchRes[0].driver, 'hybrid-local');
  assert.equal(batchRes[0].choice, 'comb_logic');
  assert.equal(batchRes[1].driver, 'openrouter');
  assert.equal(batchRes[1].choice, 'fsm_control');
  assert.equal(batchRes[2].driver, 'openrouter');
  assert.equal(batchRes[2].choice, 'memory_fifo');
  assert.equal(httpCalls - callsBeforeBatch, 1);
  assert.ok(lastRequestBody.questions.d1_1 && lastRequestBody.questions.d1_2 && !lastRequestBody.questions.d1_0);

  // 11.5 cooccurringFlags captures multi-symptom hard gates alongside simulation $fatal
  const gates = detectDeterministicGates({
    stage: 'rtl_lint,rtl_sim,rtl_synth',
    logText: '%Warning-WIDTHTRUNC: 32b to 3b\n$fatal Assertion failed\nCells: 2 $dlatch',
    latchCount: 2,
  });
  assert.deepEqual(gates.flags, ['inferred_latch', 'bitwidth_truncation']);
  assert.deepEqual(leafBundle.d2.cooccurringFlags, ['inferred_latch', 'bitwidth_truncation']);
});

test('12. Regression: clock_domain=none fast-path, multi-module Yosys hierarchy stat, VCD -1/0 sentinel handling, and Cockpit workspace auto-follow', async () => {
  // 12.1 D1 fast-path treats clock_domain="none" identically to "combinational"
  let httpCalls = 0;
  const router = createDecisionRouter({
    driver: 'hybrid',
    openrouterKey: 'mock-hybrid-key',
    fetchImpl: async () => {
      httpCalls += 1;
      throw new Error('Unexpected HTTP call for combinational clock_domain=none leaf');
    },
  });
  const d1None = await router.decideSubfunctionProfile({
    name: 'sub_bytes',
    clock_domain: 'none',
    latency_cycles: 0,
    calls: [],
  });
  assert.equal(d1None.driver, 'hybrid-local');
  assert.equal(d1None.fastPath, true);
  assert.equal(d1None.choice, 'comb_logic');
  assert.equal(d1None.recommendedTier, 'fast_coder');
  assert.equal(httpCalls, 0);

  // 12.2 parseYosysStatOutput uses post-`=== design hierarchy ===` block so submodules are not double-counted
  const multiModuleStat = [
    '=== step_calc ===',
    '   Number of wires:                  9',
    '   Number of wire bits:             30',
    '   Number of memories:               0',
    '   Number of memory bits:            0',
    '   Number of cells:                 12',
    '     $add                            1',
    '     $mux                            6',
    '=== sat_counter_top ===',
    '   Number of wires:                 17',
    '   Number of wire bits:             29',
    '   Number of memories:               0',
    '   Number of memory bits:            0',
    '   Number of cells:                  5',
    '     $dff                            1',
    '     step_calc                       1',
    '=== design hierarchy ===',
    '   sat_counter_top                   1',
    '     step_calc                       1',
    '   Number of wires:                 26',
    '   Number of wire bits:             59',
    '   Number of memories:               0',
    '   Number of memory bits:            0',
    '   Number of cells:                 16',
    '     $add                            1',
    '     $dff                            1',
    '     $mux                            6',
  ].join('\n');
  const parsedStats = parseYosysStatOutput(multiModuleStat);
  assert.equal(parsedStats.cells_total, 16);
  assert.equal(parsedStats.dff_count, 1);
  assert.equal(parsedStats.latch_count, 0);
  assert.equal(parsedStats.cell_breakdown.$add, 1);
  assert.equal(parsedStats.cell_breakdown.$mux, 6);

  // 12.3 inspectVcdDelta ignores negative sentinel failCycle (-1) and avoids false (FAIL) at cycle 0 when fail signal stays 0
  const vcdPassWithFailSig = [
    '$timescale 1ns $end',
    '$scope module tb $end',
    '$var wire 1 ! clk $end',
    '$var wire 1 % tb_fail $end',
    '$var wire 8 # cnt $end',
    '$enddefinitions $end',
    '#0', '0!', '0%', 'b00000000 #',
    '#5', '1!',
    '#10', '0!',
    '#15', '1!', 'b00000001 #',
  ].join('\n');
  const vcdNeg = inspectVcdDelta(vcdPassWithFailSig, { failCycle: -1 });
  assert.equal(vcdNeg.failureDetected, false);
  assert.equal(vcdNeg.failCycle, null);
  assert.doesNotMatch(vcdNeg.markdown, /\(FAIL\)/);

  const vcdZero = inspectVcdDelta(vcdPassWithFailSig, { failCycle: 0 });
  assert.equal(vcdZero.failureDetected, false);
  assert.equal(vcdZero.failCycle, null);
  assert.doesNotMatch(vcdZero.markdown, /\(FAIL\)/);
  assert.match(vcdZero.markdown, /\*\*0 \(START\)\*\*/);

  // 12.4 Engine syncs state.decision_driver & Cockpit HTTP/SSE resolver auto-follows active/newer workspace over SPEC2RTL_WATCH_CWD
  const wsOld = makeTmpDir('rtl-ws-old-');
  const wsNew = makeTmpDir('rtl-ws-new-');
  const prevWatch = process.env.SPEC2RTL_WATCH_CWD;
  const prevDriver = process.env.SPEC2RTL_DECISION_DRIVER;
  try {
    await handleHookEvent('UserPromptSubmit', { prompt: 'SPEC.md' }, wsOld, { decisionRouter: router });
    await new Promise((r) => setTimeout(r, 30));
    await handleHookEvent('UserPromptSubmit', { prompt: 'SPEC.md' }, wsNew, { decisionRouter: router });
    const loadedNew = loadState(wsNew);
    assert.equal(loadedNew.decision_driver, 'hybrid');

    process.env.SPEC2RTL_WATCH_CWD = wsOld;
    process.env.SPEC2RTL_DECISION_DRIVER = 'hybrid';

    const routes = new Map();
    const listeners = new Map();
    const wsEntries = [
      { path: wsOld, title: 'ws-old' },
      { path: wsNew, title: 'ws-new' },
    ];
    const fakeCtx = {
      get(name) {
        if (name === 'workspaceRegistry') return { list: () => wsEntries };
        if (name === 'workingDirectory') return { defaultDirectory: wsOld };
        return undefined;
      },
      inject(deps, cb) {
        if (deps.includes('webServer')) {
          cb({
            webServer: {
              register(route) {
                routes.set(route.path, route);
              },
            },
          });
        }
      },
      on(ev, fn) {
        listeners.set(ev, fn);
      },
    };
    applyRtlHost(fakeCtx, { watchWorkspace: wsOld, decisionDriver: 'hybrid' });

    const snapshotHandler = routes.get('/api/rtl-studio/snapshot')?.handler;
    assert.ok(snapshotHandler);
    async function callSnapshot(url) {
      let body = '';
      await snapshotHandler(
        { url },
        {
          writeHead() {},
          end(chunk) { body += chunk || ''; },
        }
      );
      return JSON.parse(body);
    }

    const autoSnap = await callSnapshot('/api/rtl-studio/snapshot');
    assert.equal(path.resolve(autoSnap.workspace), path.resolve(wsNew));
    assert.equal(autoSnap.availableWorkspaces.length >= 2, true);

    const explicitOldSnap = await callSnapshot(`/api/rtl-studio/snapshot?cwd=${encodeURIComponent(wsOld)}`);
    assert.equal(path.resolve(explicitOldSnap.workspace), path.resolve(wsOld));

    const emptySnap = await buildStudioSnapshot(wsOld, null, { decisionDriver: 'hybrid' }, { availableWorkspaces: wsEntries });
    assert.equal(emptySnap.availableWorkspaces.length, 2);
  } finally {
    if (prevWatch === undefined) delete process.env.SPEC2RTL_WATCH_CWD;
    else process.env.SPEC2RTL_WATCH_CWD = prevWatch;
    if (prevDriver === undefined) delete process.env.SPEC2RTL_DECISION_DRIVER;
    else process.env.SPEC2RTL_DECISION_DRIVER = prevDriver;
    try { fs.rmSync(wsOld, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
    try { fs.rmSync(wsNew, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('13. RTL Workflow v5 Fixed 5-Zone 20-Block Spec2RTL+ Blueprint: cross-workspace invariance, parcels, 4-choice feedback loops, and live Cordis telemetry', async () => {
  // 13.1 Empty workspace produces fixed 5 zones, 20 blocks & 0% pipeline
  const expectedBlockIds = [
    'block_ingest', 'block_decompose', 'block_dict', 'block_contract_lock',
    'block_wave_sched', 'block_freeze_guard',
    'block_pseudo', 'block_python', 'block_rtl_coder', 'block_eda_gates', 'block_prompt_opt', 'block_turn_guard',
    'block_top_synth', 'block_signoff',
    'block_vcd_d2', 'block_d3_router', 'block_choice_1', 'block_choice_2', 'block_choice_3', 'block_choice_4',
  ];
  let emptyBounds = null;
  let emptyGeometry = null;
  const emptyDir = makeTmpDir('rtl-kitchen-empty-');
  try {
    const emptyGraph = buildKitchenWorkflow(emptyDir, { state: loadState(emptyDir) });
    assert.equal(emptyGraph.zones.length, 5);
    assert.equal(emptyGraph.nodes.length, 20);
    assert.deepEqual(emptyGraph.nodes.map((n) => n.id), expectedBlockIds);
    const seenCoords = new Set(emptyGraph.nodes.map((n) => `${n.x},${n.y}`));
    assert.equal(seenCoords.size, 20);
    assert.equal(emptyGraph.pipeline.percent, 0);
    assert.equal(emptyGraph.nodes.find((n) => n.id === 'block_vcd_d2')?.status, 'standby');
    assert.equal(emptyGraph.nodes.find((n) => n.id === 'block_vcd_d2')?.progressPct, null);
    assert.equal(emptyGraph.nodes.find((n) => n.id === 'block_eda_gates')?.moduleItems?.length, 0);
    emptyBounds = emptyGraph.bounds;
    emptyGeometry = emptyGraph.nodes.map((n) => ({ id: n.id, x: n.x, y: n.y, w: n.width, h: n.height }));
  } finally {
    try { fs.rmSync(emptyDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 }); } catch {}
  }

  // 13.2 Multi-wave AES-style state keeps IDENTICAL 20-block coordinates while packing 5 module parcels
  const subBytes = createSubfunctionEntry('sub_bytes', { wave: 0 });
  subBytes.local_retries = 1;
  const shiftRows = createSubfunctionEntry('shift_rows', { wave: 0 });
  const mixCols = createSubfunctionEntry('mix_columns', { wave: 0 });
  const addKey = createSubfunctionEntry('add_round_key', { wave: 0 });
  const aesTop = createSubfunctionEntry('aes_round_top', { wave: 1, calls: ['sub_bytes', 'shift_rows', 'mix_columns', 'add_round_key'] });
  const aesGraph = buildKitchenWorkflow(emptyDir, {
    state: {
      phase: PHASES.CODING,
      top_module: 'aes_round_top',
      active_subfunction: 'aes_round_top',
      contract_locked: true,
      artifacts: { ingested_ready: true, summaries_ready: true, plan_ready: true, dictionary_ready: true, dictionary_verified: true },
      subfunctions: [subBytes, shiftRows, mixCols, addKey, aesTop],
    },
    lessons: [{ subfunction: 'sub_bytes', category: 'logic_mismatch', hint: 'Fix S-Box LUT mapping' }],
    dictionary: [],
  });

  const allText = JSON.stringify({ zones: aesGraph.zones, nodes: aesGraph.nodes, edges: aesGraph.edges, pipeline: aesGraph.pipeline });
  assert.doesNotMatch(allText, /(bếp|thực đơn|nếm thử|quán|món ăn)/i);

  assert.equal(aesGraph.zones.length, 5);
  assert.equal(aesGraph.nodes.length, 20);
  assert.deepEqual(aesGraph.bounds, emptyBounds);
  assert.deepEqual(
    aesGraph.nodes.map((n) => ({ id: n.id, x: n.x, y: n.y, w: n.width, h: n.height })),
    emptyGeometry
  );

  const gatesBlock = aesGraph.nodes.find((n) => n.id === 'block_eda_gates');
  assert.equal(gatesBlock?.moduleItems?.length, 5);
  assert.ok(gatesBlock.moduleItems.some((m) => m.name === 'sub_bytes') && gatesBlock.moduleItems.some((m) => m.name === 'aes_round_top'));

  for (const edge of aesGraph.edges) {
    assert.ok(edge.packet?.badge && edge.packet?.shortBadge);
    assert.ok(Array.isArray(edge.pts) && edge.pts.length >= 2);
    assert.ok(typeof edge.pillX === 'number' && typeof edge.pillY === 'number');
  }
  assert.ok(aesGraph.edges.some((e) => e.from === 'block_pseudo' && e.to === 'block_python'));
  assert.ok(aesGraph.edges.some((e) => e.from === 'block_python' && e.to === 'block_rtl_coder'));
  assert.ok(aesGraph.edges.some((e) => e.from === 'block_eda_gates' && e.to === 'block_top_synth'));
  assert.ok(aesGraph.edges.some((e) => e.id === 'c1->dict' && e.kind === 'feedback_return'));
  assert.ok(aesGraph.edges.some((e) => e.id === 'c2->wave' && e.kind === 'feedback_return'));
  assert.ok(aesGraph.edges.some((e) => e.id === 'c3->rtl' && e.kind === 'feedback_return'));
  assert.equal(aesGraph.nodes.find((n) => n.id === 'block_vcd_d2')?.progressPct, 100);

  // Pairwise non-overlap check across all 20 fixed block boxes (>= 14px corridor)
  for (let i = 0; i < aesGraph.nodes.length; i++) {
    for (let j = i + 1; j < aesGraph.nodes.length; j++) {
      const a = aesGraph.nodes[i];
      const b = aesGraph.nodes[j];
      const disjoint =
        a.x + a.width + 14 <= b.x ||
        b.x + b.width + 14 <= a.x ||
        a.y + a.height + 14 <= b.y ||
        b.y + b.height + 14 <= a.y;
      assert.ok(disjoint, `Nodes ${a.id} and ${b.id} overlap or violate 14px corridor`);
    }
  }
  assert.equal(
    resolveKitchenStationId({
      role: 'pseudo-coder',
      toolName: 'spec_verify',
      toolInput: { target: 'pseudocode', subfunction_name: 'sub_bytes' },
      state: { subfunctions: [subBytes, aesTop] },
    }),
    'block_pseudo'
  );
  assert.equal(
    resolveKitchenStationId({ role: 'python-golden-coder', toolName: 'python_golden_test', state: { subfunctions: [subBytes, aesTop] } }),
    'block_python'
  );
  assert.equal(
    resolveKitchenStationId({
      role: 'rtl-workhorse',
      toolName: 'rtl_lint',
      toolInput: { files: ['rtl/sub_bytes.sv'] },
      state: { subfunctions: [subBytes, aesTop], active_subfunction: 'aes_round_top' },
    }),
    'block_eda_gates'
  );
  assert.equal(
    resolveKitchenStationId({ role: 'reflection-auditor', toolName: 'vcd_inspect', state: { phase: PHASES.REFLECTION } }),
    'block_vcd_d2'
  );

  // 13.3 Host Cordis telemetry captures subagent/start -> pre-step -> reasoning stream -> tool call -> subagent/end handoff
  const wsLive = makeTmpDir('rtl-kitchen-live-');
  const prevWatch = process.env.SPEC2RTL_WATCH_CWD;
  try {
    ensureSpec2RtlDir(wsLive);
    fs.writeFileSync(path.join(wsLive, '.spec2rtl', 'summaries.md'), '# Step Calc summary\nStep calculator spec notes.');
    fs.writeFileSync(
      path.join(wsLive, '.spec2rtl', 'plan.json'),
      JSON.stringify({
        target_flow: 'native_sv',
        top_module: 'step_calc',
        subfunctions: [{ name: 'step_calc', calls: [] }],
      })
    );
    await handleHookEvent('PostToolUse', {
      tool_name: 'write_file',
      tool_input: { path: '.spec2rtl/plan.json' },
      tool_response: 'ok',
    }, wsLive);
    fs.writeFileSync(
      path.join(wsLive, '.spec2rtl', 'info_dictionary.json'),
      JSON.stringify([
        {
          name: 'step_calc',
          inputs: [{ name: 'inc', width: 1 }],
          outputs: [{ name: 'out_val', width: 8 }],
          clock_domain: 'combinational',
          reset_polarity: 'none',
          latency_cycles: 0,
          handshake: 'none',
          functionality: 'Step calculator',
          steps: ['Compute next step'],
          reference: 'SPEC',
        },
      ])
    );
    await handleHookEvent('PostToolUse', {
      tool_name: 'write_file',
      tool_input: { path: '.spec2rtl/info_dictionary.json' },
      tool_response: 'ok',
    }, wsLive);

    await handleHookEvent('PostToolUse', {
      tool_name: 'spec_verify',
      tool_input: { target: 'contract' },
      tool_result_data: { ok: true, mode: 'contract' },
    }, wsLive);

    const routes = new Map();
    const handlers = new Map();
    const childSessionId = 'child-step-calc-1';
    const childAgent = {
      id: childSessionId,
      session: { id: childSessionId, header: { cwd: wsLive, agentPreset: 'rtl-workhorse', origin: 'subagent', delegationDepth: 1 } },
      inject() {},
    };
    const fakeCtx = {
      get(name) {
        if (name === 'agents') return { get: (id) => (id === childSessionId ? childAgent : undefined) };
        if (name === 'workingDirectory') return { defaultDirectory: wsLive, get: () => wsLive, ensure: async () => wsLive };
        return undefined;
      },
      inject(deps, cb) {
        if (deps.includes('webServer')) {
          cb({ webServer: { register(r) { routes.set(r.path, r); } } });
        }
      },
      on(ev, fn) {
        if (!handlers.has(ev)) handlers.set(ev, []);
        handlers.get(ev).push(fn);
      },
    };

    process.env.SPEC2RTL_WATCH_CWD = wsLive;
    applyRtlHost(fakeCtx, { watchWorkspace: wsLive, decisionDriver: 'local' });

    const emitSync = (ev, ...args) => {
      for (const fn of handlers.get(ev) || []) fn(...args);
    };
    const emitAsync = async (ev, ...args) => {
      for (const fn of handlers.get(ev) || []) await fn(...args);
    };

    emitSync('subagent/start', { id: childSessionId, parentSessionId: 'lead-1', agentPreset: 'rtl-workhorse', label: 'Implement step_calc RTL' });
    await emitAsync('agent/pre-step', {
      agent: childAgent,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Build rtl/step_calc.sv from golden vectors' }] }],
      modelSelection: { provider: 'deepseek-official' },
    }, async () => ({ kind: 'allow', messages: [] }));

    emitSync('agent/assistant-stream', {
      agent: childAgent,
      frame: { type: 'chunk', chunk: { type: 'reasoning-delta', text: 'Checking saturation bounds with always_comb to avoid latches.' } },
    });

    await emitAsync('tools/pre-execute', {
      agent: childAgent,
      callId: 'call-lint-1',
      name: 'rtl_lint',
      arguments: { files: ['rtl/step_calc.sv'] },
    }, async () => ({ kind: 'allow' }));

    await emitAsync('tools/post-execute', {
      agent: childAgent,
      callId: 'call-lint-1',
      name: 'rtl_lint',
      arguments: { files: ['rtl/step_calc.sv'] },
    }, {
      isError: false,
      content: [{ type: 'text', text: 'Verilator Lint PASS (0 warnings)' }],
      meta: { ok: true, backend: 'wsl' },
    }, async () => ({ kind: 'allow', additionalContexts: [] }));

    emitSync('subagent/end', {
      id: childSessionId,
      parentSessionId: 'lead-1',
      stopReason: 'completed',
      lastAssistantMessage: [{ type: 'text', text: 'Delivered rtl/step_calc.sv cleanly.' }],
    });

    let snapBody = '';
    await routes.get('/api/rtl-studio/snapshot').handler(
      { url: `/api/rtl-studio/snapshot?cwd=${encodeURIComponent(wsLive)}` },
      { writeHead() {}, end(c) { snapBody += c || ''; } }
    );
    const snap = JSON.parse(snapBody);
    const stepNode = snap.kitchen.nodes.find((n) => n.id === 'block_eda_gates');
    const coderNode = snap.kitchen.nodes.find((n) => n.id === 'block_rtl_coder');
    assert.ok(stepNode && coderNode);
    assert.match(coderNode.liveThinking, /always_comb to avoid latches/);
    assert.ok(stepNode.toolCalls.some((c) => c.tool === 'rtl_lint' && c.status === 'done'));
    assert.match(stepNode.handoffNote, /Delivered rtl\/step_calc\.sv cleanly/);
    assert.ok(coderNode.ingredients.some((x) => x.includes('Build rtl/step_calc.sv from golden vectors')));
    assert.ok(Number(snap.kitchen.lastPacketEvent?.seq) >= 3);
  } finally {
    if (prevWatch === undefined) delete process.env.SPEC2RTL_WATCH_CWD;
    else process.env.SPEC2RTL_WATCH_CWD = prevWatch;
    try { fs.rmSync(wsLive, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('14. Quartus II 13.0sp1 (Cyclone II): flow resolution, QPF/QSF preservation, VWF generator, 10240 latch parser & real synthesis + VWF functional sim', async () => {
  // 14.1 Target flow, file classification, and role access
  assert.equal(resolveTargetFlow('quartus'), TARGET_FLOWS.QUARTUS_CYCLONE2);
  assert.equal(resolveTargetFlow('cyclone2'), TARGET_FLOWS.QUARTUS_CYCLONE2);
  assert.equal(resolveTargetFlow('quartus_cyclone2'), TARGET_FLOWS.QUARTUS_CYCLONE2);
  assert.equal(classifyFileRole('demo.qpf'), 'quartus_project');
  assert.equal(classifyFileRole('demo.qsf'), 'quartus_project');
  assert.equal(classifyFileRole('top.bdf'), 'quartus_schematic');
  assert.equal(classifyFileRole('sub.bsf'), 'quartus_schematic');
  assert.equal(classifyFileRole('waves/sim.vwf'), 'quartus_waveform');
  assert.equal(classifyFileRole('.spec2rtl/quartus_report.json'), 'ppa_report');
  assert.equal(checkRoleAccess('rtl-workhorse', 'quartus_project'), null);
  assert.equal(checkRoleAccess('rtl-workhorse', 'quartus_waveform'), null);
  assert.ok(checkRoleAccess('pseudo-coder', 'quartus_project'));

  // 14.2 Parser detects Warning (10240) inferred latches
  const latchParsed = parseQuartusMapReport(
    makeTmpDir('rtl-q2-parse-'),
    'bad_mux',
    'Warning (10240): Verilog HDL Always Construct warning at bad.v(8): inferring latch(es) for variable "y", which holds its previous value in one or more paths through the always construct'
  );
  assert.equal(latchParsed.latch_count, 1);
  assert.equal(latchParsed.latch_warnings.length, 1);

  // 14.3 QPF/QSF preserves manual pin assignments & VWF writer emits valid VERSION = 1 structure
  const qDir = makeTmpDir('rtl-q2-e2e-');
  try {
    ensureSpec2RtlDir(qDir);
    fs.mkdirSync(path.join(qDir, 'rtl'), { recursive: true });
    fs.writeFileSync(
      path.join(qDir, 'updown_cnt4.qsf'),
      'set_location_assignment PIN_N2 -to clk\nset_global_assignment -name FAMILY "Cyclone III"\n'
    );
    const vwfInfo = generateQuartusVwf(qDir, {
      top: 'updown_cnt4',
      clockDomain: 'clk',
      ports: [
        { name: 'rst_n', width: 1, dir: 'INPUT' },
        { name: 'd', width: 4, dir: 'INPUT' },
        { name: 'q', width: 4, dir: 'OUTPUT' },
      ],
      vectors: [
        { rst_n: 0, d: 5 },
        { rst_n: 1, d: 5 },
        { rst_n: 1, d: 9 },
        { rst_n: 1, d: 2 },
      ],
    });
    const vwfText = fs.readFileSync(vwfInfo.vwfPath, 'utf8');
    assert.match(vwfText, /VERSION = 1;/);
    assert.match(vwfText, /SIGNAL\("d\[3\]"\)/);
    assert.match(vwfText, /TRANSITION_LIST\("clk"\)/);

    const qProj = generateQuartusProjectFiles(qDir, {
      top: 'updown_cnt4',
      files: ['rtl/updown_cnt4.v', 'tb/tb_updown_cnt4.sv'],
      vwfFile: vwfInfo.vwfRel,
    });
    const qsfText = fs.readFileSync(qProj.qsfPath, 'utf8');
    assert.match(qsfText, /FAMILY "Cyclone II"/);
    assert.match(qsfText, /DEVICE EP2C35F672C6/);
    assert.match(qsfText, /PIN_N2 -to clk/);
    assert.doesNotMatch(qsfText, /tb_updown_cnt4/);

    // 14.4 Real Quartus II 13.0sp1 Cyclone II compilation + BSF + VWF functional simulation (when installed)
    const qMap = await resolveEdaTool('quartus_map');
    if (qMap.found) {
      fs.writeFileSync(
        path.join(qDir, 'rtl', 'updown_cnt4.v'),
        [
          'module updown_cnt4 (',
          '  input wire clk,',
          '  input wire rst_n,',
          '  input wire [3:0] d,',
          '  output reg [3:0] q',
          ');',
          '  always @(posedge clk) begin',
          "    if (!rst_n) q <= 4'd0;",
          '    else        q <= d;',
          '  end',
          'endmodule',
          '',
        ].join('\n')
      );
      const tools = captureTools(qDir);
      const qTool = tools.get('quartus_compile');
      assert.ok(qTool, 'quartus_compile tool must be registered');
      const res = await qTool.execute({
        top: 'updown_cnt4',
        files: ['rtl/updown_cnt4.v'],
        vwf_path: vwfInfo.vwfRel,
        generate_bsf: true,
      });
      assert.equal(res.ok, true, `quartus_compile failed: ${res.summary}`);
      assert.equal(res.family, 'Cyclone II');
      assert.equal(res.latch_count, 0);
      assert.equal(res.sim_ok, true);
      assert.ok(res.stats.total_logic_elements >= 1);
      assert.ok(fs.existsSync(path.join(qDir, 'updown_cnt4.bsf')));
      assert.ok(fs.existsSync(path.join(qDir, '.spec2rtl', 'quartus_report.json')));

      // Verify BuildKitchenWorkflow includes Cyclone II stats while keeping 20 blocks invariant
      const kf = buildKitchenWorkflow(qDir, {
        state: {
          phase: PHASES.COMPLETED,
          target_flow: TARGET_FLOWS.QUARTUS_CYCLONE2,
          top_module: 'updown_cnt4',
          contract_locked: true,
          hls: { hls_verified: true },
          subfunctions: [{ ...createSubfunctionEntry('updown_cnt4'), pseudocode_verified: true, python_verified: true, quartus_verified: true, synth_clean: true, latch_count: 0, cells_total: res.stats.total_logic_elements, dff_count: res.stats.total_registers }],
        },
      });
      assert.equal(kf.nodes.length, 20);
      assert.equal(kf.zones.length, 5);
      const topNode = kf.nodes.find((n) => n.id === 'block_top_synth');
      assert.match(topNode.metricText, /^C2 · \d+ LE/);
    }
  } finally {
    try { fs.rmSync(qDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('15. Inspector Sidebar v6: per-module toolCalls scoping, executorKind accuracy, guard/choice events, and sandboxed /api/rtl-studio/file preview', async () => {
  const wsDir = makeTmpDir('rtl-insp-v6-');
  const prevWatch = process.env.SPEC2RTL_WATCH_CWD;
  try {
    ensureSpec2RtlDir(wsDir);
    fs.mkdirSync(path.join(wsDir, 'rtl'), { recursive: true });
    fs.writeFileSync(path.join(wsDir, 'rtl', 'leaf_a.sv'), 'module leaf_a(input logic a, output logic y);\n  assign y = ~a;\nendmodule\n');
    fs.writeFileSync(path.join(wsDir, 'rtl', 'top_b.sv'), 'module top_b(input logic a, output logic y);\n  leaf_a u0(.a(a), .y(y));\nendmodule\n');
    fs.writeFileSync(path.join(wsDir, '.env'), 'SECRET_TOKEN=do_not_leak\n');
    fs.writeFileSync(path.join(wsDir, '.credentials.yaml'), 'openrouter: sk-secret\n');
    fs.writeFileSync(path.join(wsDir, 'bin.sof'), Buffer.from([0x00, 0x01, 0x02, 0x03]));
    fs.writeFileSync(path.join(wsDir, 'big.txt'), 'X'.repeat(26000));

    const leaf = {
      ...createSubfunctionEntry('leaf_a', { wave: 0 }),
      pseudocode_drafted: true,
      pseudocode_verified: true,
      pseudocode_path: '.spec2rtl/pseudocode/leaf_a.md',
      python_verified: true,
      vectors_path: '.spec2rtl/golden/leaf_a_vectors.json',
      vectors_count: 16,
      sv_path: 'rtl/leaf_a.sv',
      tb_path: 'tb/tb_leaf_a.sv',
      lint_clean: true,
      sv_verified: true,
      synth_clean: true,
      latch_count: 0,
      cells_total: 2,
      dff_count: 0,
    };
    const top = {
      ...createSubfunctionEntry('top_b', { wave: 1, calls: ['leaf_a'] }),
      pseudocode_drafted: true,
      pseudocode_verified: true,
      pseudocode_path: '.spec2rtl/pseudocode/top_b.md',
      python_verified: true,
      vectors_path: '.spec2rtl/golden/top_b_vectors.json',
      vectors_count: 8,
      sv_path: 'rtl/top_b.sv',
      tb_path: 'tb/tb_top_b.sv',
      lint_clean: true,
      sv_verified: true,
      synth_clean: true,
      latch_count: 0,
      cells_total: 2,
      dff_count: 0,
    };

    const kf = buildKitchenWorkflow(wsDir, {
      state: {
        phase: PHASES.COMPLETED,
        top_module: 'top_b',
        contract_locked: true,
        hls: { hls_verified: true },
        artifacts: { ingested_ready: true, summaries_ready: true, plan_ready: true, dictionary_ready: true, dictionary_verified: true },
        reflection: { stop_block_count: 1, max_stop_blocks: 4, last_choice: 'choice_3_current' },
        subfunctions: [leaf, top],
      },
      lessons: [{ subfunction: 'leaf_a', category: 'bitwidth_truncation', hint: 'Match 4-bit width' }],
      decisionsTail: [{ kind: 'D3_reflection_route', choice: 'choice_3_current', confidence: 0.92, driver: 'hybrid-local' }],
      traceTail: [{ event: 'PreToolUse_Deny', toolName: 'write_file', decision: 'deny', active: 'leaf_a', reason: 'Frozen golden artifact' }],
    });

    const byId = new Map(kf.nodes.map((n) => [n.id, n]));

    // 1. Every multi-module block has non-empty per-module scoped toolCalls on BOTH modules
    for (const bid of ['block_decompose', 'block_dict', 'block_wave_sched', 'block_pseudo', 'block_python', 'block_rtl_coder', 'block_eda_gates']) {
      const n = byId.get(bid);
      assert.equal(n.moduleItems.length, 2, `${bid} missing 2 moduleItems`);
      for (const m of n.moduleItems) {
        assert.ok(Array.isArray(m.toolCalls) && m.toolCalls.length > 0, `${bid} module "${m.name}" must keep non-empty scoped toolCalls`);
      }
    }

    // 2. executorKind accurately separates LLM subagents from deterministic DSH guards, schedulers & routers
    assert.equal(byId.get('block_contract_lock').executorKind, 'guard');
    assert.equal(byId.get('block_freeze_guard').executorKind, 'guard');
    assert.equal(byId.get('block_turn_guard').executorKind, 'guard');
    assert.equal(byId.get('block_wave_sched').executorKind, 'scheduler');
    assert.equal(byId.get('block_prompt_opt').executorKind, 'scheduler');
    assert.equal(byId.get('block_d3_router').executorKind, 'router');
    assert.equal(byId.get('block_choice_3').executorKind, 'choice');
    assert.equal(byId.get('block_rtl_coder').executorKind, 'subagent');

    // 3. Guard, Scheduler, Signoff, and matched Choice blocks expose non-empty events
    for (const bid of ['block_contract_lock', 'block_freeze_guard', 'block_wave_sched', 'block_prompt_opt', 'block_turn_guard', 'block_signoff', 'block_choice_3']) {
      assert.ok(byId.get(bid).toolCalls.length > 0, `${bid} should expose non-empty runtime events`);
    }

    // 4. Sandboxed readWorkspacePreviewFile & /api/rtl-studio/file route
    const okRes = readWorkspacePreviewFile(wsDir, 'rtl/leaf_a.sv');
    assert.equal(okRes.ok, true);
    assert.equal(okRes.path, 'rtl/leaf_a.sv');
    assert.match(okRes.content, /module leaf_a/);

    const truncRes = readWorkspacePreviewFile(wsDir, 'big.txt');
    assert.equal(truncRes.ok, true);
    assert.equal(truncRes.truncated, true);
    assert.equal(truncRes.size, 26000);

    const binRes = readWorkspacePreviewFile(wsDir, 'bin.sof');
    assert.equal(binRes.ok, false);
    assert.equal(binRes.status, 415);

    for (const badPath of ['../outside.txt', '/etc/passwd', '.env', '.credentials.yaml', 'rtl/../.env']) {
      const blocked = readWorkspacePreviewFile(wsDir, badPath);
      assert.equal(blocked.ok, false, `${badPath} must be rejected`);
      assert.equal(blocked.status, 403, `${badPath} should return 403 Forbidden`);
    }

    // Exercise live /api/rtl-studio/file Cordis route
    const routes = new Map();
    const fakeCtx = {
      get(name) {
        if (name === 'workingDirectory') return { defaultDirectory: wsDir, get: () => wsDir, ensure: async () => wsDir };
        return undefined;
      },
      inject(deps, cb) {
        if (deps.includes('webServer')) cb({ webServer: { register(r) { routes.set(r.path, r); } } });
      },
      on() {},
    };
    process.env.SPEC2RTL_WATCH_CWD = wsDir;
    applyRtlHost(fakeCtx, { watchWorkspace: wsDir, decisionDriver: 'local' });

    const fileHandler = routes.get('/api/rtl-studio/file')?.handler;
    assert.ok(fileHandler, '/api/rtl-studio/file route must be registered');
    let httpStatus = 0;
    let httpBody = '';
    await fileHandler(
      { url: `/api/rtl-studio/file?cwd=${encodeURIComponent(wsDir)}&path=${encodeURIComponent('rtl/top_b.sv')}` },
      {
        writeHead(st) { httpStatus = st; },
        end(c) { httpBody += c || ''; },
      }
    );
    assert.equal(httpStatus, 200);
    const parsedHttp = JSON.parse(httpBody);
    assert.equal(parsedHttp.ok, true);
    assert.match(parsedHttp.content, /leaf_a u0/);
  } finally {
    if (prevWatch === undefined) delete process.env.SPEC2RTL_WATCH_CWD;
    else process.env.SPEC2RTL_WATCH_CWD = prevWatch;
    try { fs.rmSync(wsDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('16. Quartus VWF DATA_DURATION header, space-in-path QSF quoting, Quartus spec auto-flow & subagent turn-stopping yield', async () => {
  const wsQ = makeTmpDir('rtl-q2-space ');
  const wsSv = makeTmpDir('rtl-sv-plain-');
  try {
    ensureSpec2RtlDir(wsQ);
    ensureSpec2RtlDir(wsSv);

    // 16.1 generateQuartusVwf emits DATA_DURATION and staggers synchronous inputs (15.0ns initial hold vs 10ns/20ns clk edges)
    const vwfRes = generateQuartusVwf(wsQ, {
      top: 'dff_test',
      clockDomain: 'clk',
      clockPeriodNs: 20,
      ports: [
        { name: 'd', width: 1, dir: 'INPUT' },
        { name: 'q', width: 1, dir: 'OUTPUT' },
      ],
      vectors: [
        { d: 0 },
        { d: 1 },
        { d: 0 },
        { d: 1 },
      ],
    });
    const vwfBody = fs.readFileSync(vwfRes.vwfPath, 'utf8');
    assert.match(vwfBody, /SIMULATION_TIME = 80\.0;/);
    assert.match(vwfBody, /DATA_DURATION = 80\.0;/);
    assert.match(vwfBody, /TRANSITION_LIST\("d"\)[\s\S]*?LEVEL 0 FOR 15\.0;/);

    // Legacy VWF without DATA_DURATION gets patched in-place
    const legacyVwf = path.join(wsQ, 'legacy.vwf');
    fs.writeFileSync(legacyVwf, 'HEADER\n{\n\tVERSION = 1;\n\tSIMULATION_TIME = 120.0;\n}\n', 'utf8');
    assert.equal(ensureVwfDataDuration(legacyVwf), true);
    assert.match(fs.readFileSync(legacyVwf, 'utf8'), /DATA_DURATION = 120\.0;/);

    // 16.2 generateQuartusProjectFiles quotes space paths and configures ModelSim QSim settings
    const projRes = generateQuartusProjectFiles(wsQ, {
      top: 'dff_test',
      files: ['rtl sub/dff_test.sv'],
      vwfFile: 'waves out/dff test.vwf',
    });
    const qsfBody = fs.readFileSync(projRes.qsfPath, 'utf8');
    assert.match(qsfBody, /EDA_SIMULATION_TOOL "ModelSim-Altera \(Verilog\)"/);
    assert.match(qsfBody, /EDA_GENERATE_FUNCTIONAL_NETLIST ON -section_id eda_simulation/);
    assert.match(qsfBody, /SYSTEMVERILOG_FILE "rtl sub\/dff_test\.sv"/);
    assert.match(qsfBody, /VECTOR_WAVEFORM_FILE "waves out\/dff test\.vwf"/);

    // 16.3 ingestSpecText auto-selects quartus_cyclone2 only when spec mentions Quartus / Cyclone II
    const qIng = ingestSpecText(wsQ, 'SPEC.md', '# DFF Spec\nTarget: Quartus II 13.0sp1 Web Edition on Cyclone II EP2C35F672C6 with VWF.');
    assert.equal(qIng.recommended_flow, TARGET_FLOWS.QUARTUS_CYCLONE2);
    assert.equal(loadState(wsQ).target_flow, TARGET_FLOWS.QUARTUS_CYCLONE2);

    const svIng = ingestSpecText(wsSv, 'SPEC.md', '# ALU Spec\nStandard IEEE 1800-2017 SystemVerilog ALU.');
    assert.equal(svIng.recommended_flow, TARGET_FLOWS.NATIVE_SV);
    assert.equal(loadState(wsSv).target_flow, TARGET_FLOWS.NATIVE_SV);

    // 16.4 agent/turn-stopping yields (0 steer) while a child subagent is running, resumes Stop guard on subagent/end
    await handleHookEvent('PostToolUse', { tool_name: 'spec_ingest', tool_input: { spec_path: 'SPEC.md' }, tool_result_data: { ok: true, ...qIng } }, wsQ);
    const handlers = new Map();
    let steerCalls = 0;
    const parentAgent = {
      id: 'lead-yield-1',
      session: { id: 'lead-yield-1', header: { cwd: wsQ, agentPreset: 'rtl-orchestrator' } },
      steer() { steerCalls += 1; },
    };
    const childAgent = {
      id: 'child-yield-1',
      session: { id: 'child-yield-1', header: { cwd: wsQ, agentPreset: 'rtl-workhorse', origin: 'subagent', delegationDepth: 1 } },
      inject() {},
    };
    const fakeCtx = {
      get(name) {
        if (name === 'agents') return { get: (id) => (id === 'child-yield-1' ? childAgent : id === 'lead-yield-1' ? parentAgent : undefined) };
        if (name === 'workingDirectory') return { defaultDirectory: wsQ, get: () => wsQ, ensure: async () => wsQ };
        return undefined;
      },
      inject() {},
      on(ev, fn) {
        if (!handlers.has(ev)) handlers.set(ev, []);
        handlers.get(ev).push(fn);
      },
    };
    applyRtlHost(fakeCtx, { watchWorkspace: wsQ, decisionDriver: 'local' });

    for (const fn of handlers.get('subagent/start') || []) {
      fn({ id: 'child-yield-1', parentSessionId: 'lead-yield-1', agentPreset: 'rtl-workhorse', label: 'Batch RTL' });
    }
    for (const fn of handlers.get('agent/turn-stopping') || []) {
      await fn({ agent: parentAgent });
    }
    assert.equal(steerCalls, 0, 'Orchestrator turn-stopping must yield without steering while child subagent runs');

    for (const fn of handlers.get('subagent/end') || []) {
      fn({ id: 'child-yield-1', parentSessionId: 'lead-yield-1', stopReason: 'completed', lastAssistantMessage: [] });
    }
    for (const fn of handlers.get('agent/turn-stopping') || []) {
      await fn({ agent: parentAgent });
    }
    assert.equal(steerCalls, 1, 'Orchestrator turn-stopping must enforce Stop guard once all children finish');
  } finally {
    try { fs.rmSync(wsQ, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
    try { fs.rmSync(wsSv, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('17. Sidebar declutter & capability enablement patch invariants', () => {
  const pkgRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const webPatch = fs.readFileSync(path.join(pkgRoot, 'config', 'studio.patch.yml'), 'utf8');
  const headlessPatch = fs.readFileSync(path.join(pkgRoot, 'config', 'headless.patch.yml'), 'utf8');

  // 17.1 Web patch hides bottom-left account popup & non-essential left-sidebar panels
  for (const uiId of [
    'ui-settings-account',
    'ui-account-notifications',
    'ui-plugin-manager',
    'ui-settings-shell',
    'ui-settings-agent-loop',
    'ui-settings-subagent',
    'ui-settings-web-search',
    'ui-schedule',
    'entry-customization',
    'remote-connection',
    'ui-agent-team',
    'agent-team',
    'tool-agent-team',
    'ui-settings-session-log',
    'session-log-deepseek',
  ]) {
    assert.match(webPatch, new RegExp(`- id:\\s*${uiId}\\r?\\n\\s*disabled:\\s*true\\b`), `${uiId} must be disabled in cordis.patch.yml`);
  }

  // Keep ui-connector-account & backend providers enabled so mcp-account activates with 0 warnings
  for (const backendId of ['ui-connector-account', 'deepseek-account', 'deepseek-auth', 'credentials', 'llm-pi-ai', 'schedule', 'web', 'session-query-sqlite']) {
    assert.doesNotMatch(webPatch, new RegExp(`- id:\\s*${backendId}\\r?\\n\\s*disabled:\\s*true\\b`), `${backendId} backend must stay enabled`);
  }

  // 17.2 preset-rtl-orchestrator enables important underlying tools in web patch (and headless minus tool-schedule)
  const orchestratorBlock = webPatch.split('- id: preset-spec-architect')[0];
  for (const modId of ['agent-instructions', 'time-context', 'tool-web', 'present', 'tool-session-query', 'tool-schedule']) {
    assert.match(orchestratorBlock, new RegExp(`- id:\\s*${modId}\\b`), `preset-rtl-orchestrator missing ${modId}`);
  }
  assert.match(webPatch, /- id:\s*agent-instructions[\s\S]*?maxBytes:\s*65536\b/);

  // Reflection-auditor keeps skill-filesystem + tool-skill; orchestrator & narrow worker presets omit them to avoid wasted skill() turns
  const skillEnabledIds = new Set(['preset-reflection-auditor']);
  const webPresets = webPatch.split(/(?=- id:\s*preset-(?:rtl-|spec-|pseudo-|python-|reflection-))/).slice(1);
  assert.equal(webPresets.length, 7);
  for (const block of webPresets) {
    const idMatch = block.match(/^- id:\s*(\S+)/);
    const presetRowId = idMatch?.[1] || '';
    if (skillEnabledIds.has(presetRowId)) {
      assert.match(block, /- id:\s*skill-filesystem\b/);
      assert.match(block, /- id:\s*tool-skill\b/);
    } else {
      assert.doesNotMatch(block, /- id:\s*skill-filesystem\b/);
      assert.doesNotMatch(block, /- id:\s*tool-skill\b/);
    }
    if (/- id:\s*agent-instructions\b/.test(block)) {
      assert.match(block, /- id:\s*agent-instructions\s+name:\s*'@deepseek-ai\/dsh-agent-instructions'\s+config:\s+maxBytes:\s*65536\b/);
    }
  }

  // 17.3 Headless patch stays free of web UI and web-only schedule ids while keeping non-UI capabilities
  assert.doesNotMatch(headlessPatch, /\b(?:ui-|entry-customization|tool-schedule)\b/);
  const headlessOrch = headlessPatch.split('- id: preset-spec-architect')[0];
  for (const modId of ['agent-instructions', 'time-context', 'tool-web', 'present', 'tool-session-query']) {
    assert.match(headlessOrch, new RegExp(`- id:\\s*${modId}\\b`), `headless orchestrator missing ${modId}`);
  }
  const headlessPresets = headlessPatch.split(/(?=- id:\s*preset-(?:rtl-|spec-|pseudo-|python-|reflection-))/).slice(1);
  assert.equal(headlessPresets.length, 7);
  for (const block of headlessPresets) {
    const idMatch = block.match(/^- id:\s*(\S+)/);
    const presetRowId = idMatch?.[1] || '';
    if (skillEnabledIds.has(presetRowId)) {
      assert.match(block, /- id:\s*skill-filesystem\b/);
      assert.match(block, /- id:\s*tool-skill\b/);
    } else {
      assert.doesNotMatch(block, /- id:\s*skill-filesystem\b/);
      assert.doesNotMatch(block, /- id:\s*tool-skill\b/);
    }
    if (/- id:\s*agent-instructions\b/.test(block)) {
      assert.match(block, /- id:\s*agent-instructions\s+name:\s*'@deepseek-ai\/dsh-agent-instructions'\s+config:\s+maxBytes:\s*65536\b/);
    }
  }
});

test('18. Empty-workspace spec_ingest with spec_text and multi-wave Python batching gate', async () => {
  const ws = makeTmpDir('rtl-wave-python-batch-');
  try {
    // 18.1 spec_ingest writes spec_text cleanly on empty workspace & auto-detects Quartus flow
    const tools = captureTools(ws);
    const ingestTool = tools.get('spec_ingest');
    assert.ok(ingestTool, 'spec_ingest tool must be registered');
    const ingRes = await ingestTool.execute({
      spec_path: 'SPEC.md',
      spec_text: '# Final Exam\nDesign posedge_dff and shift_reg_load on Quartus II Cyclone II.\n',
    });
    assert.equal(ingRes.ok, true);
    assert.ok(fs.existsSync(path.join(ws, 'SPEC.md')));
    assert.equal(loadState(ws).target_flow, TARGET_FLOWS.QUARTUS_CYCLONE2);

    // 18.2 Setup 2-wave DAG: posedge_dff (W0) -> reg_file (W1)
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'summaries.md'), '# Summaries\n- posedge_dff -> reg_file\n', 'utf8');
    fs.writeFileSync(
      path.join(ws, '.spec2rtl', 'plan.json'),
      JSON.stringify({
        top_module: 'reg_file',
        target_flow: 'quartus_cyclone2',
        subfunctions: [
          { name: 'posedge_dff', calls: [], complexity: 'simple' },
          { name: 'reg_file', calls: ['posedge_dff'], complexity: 'medium' },
        ],
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(ws, '.spec2rtl', 'info_dictionary.json'),
      JSON.stringify({
        subfunctions: [
          {
            name: 'posedge_dff',
            inputs: [{ name: 'clk', width: 1 }, { name: 'd', width: 1 }],
            outputs: [{ name: 'q', width: 1 }],
            clock_domain: 'clk',
            reset_polarity: 'none',
            latency_cycles: 1,
            handshake: 'none',
            functionality: 'Positive-edge D flip-flop',
            steps: ['Sample d at posedge clk'],
            reference: 'SPEC.md',
          },
          {
            name: 'reg_file',
            inputs: [{ name: 'clk', width: 1 }, { name: 'we', width: 1 }, { name: 'wdata', width: 2 }],
            outputs: [{ name: 'rdata', width: 2 }],
            clock_domain: 'clk',
            reset_polarity: 'none',
            latency_cycles: 1,
            handshake: 'none',
            functionality: '2x2 register file built from posedge_dff',
            steps: ['Decode write address and latch via posedge_dff'],
            reference: 'SPEC.md',
          },
        ],
      }),
      'utf8'
    );
    await handleHookEvent('PostToolUse', { tool_name: 'write', tool_input: { file_path: '.spec2rtl/plan.json' } }, ws);
    await handleHookEvent(
      'PostToolUse',
      { tool_name: 'spec_verify', tool_input: { target: 'contract' }, tool_result_data: { ok: true, mode: 'contract' } },
      ws
    );

    // Pseudocode verified for both W0 and W1; Python verified ONLY for W0 (SV not done yet)
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'pseudocode'), { recursive: true });
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'pseudocode', 'posedge_dff.md'), '# posedge_dff\nInputs: clk, d\nOutputs: q\nLogic: q <= d\n', 'utf8');
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'pseudocode', 'reg_file.md'), '# reg_file\nInputs: clk, we, wdata\nOutputs: rdata\nLogic: regs <= wdata\n', 'utf8');
    await handleHookEvent(
      'PostToolUse',
      {
        tool_name: 'spec_verify',
        tool_input: { target: 'pseudocode', subfunction_name: 'posedge_dff' },
        tool_result_data: { ok: true, mode: 'pseudocode', subfunction: 'posedge_dff' },
      },
      ws
    );
    await handleHookEvent(
      'PostToolUse',
      {
        tool_name: 'spec_verify',
        tool_input: { target: 'pseudocode', subfunction_name: 'reg_file' },
        tool_result_data: { ok: true, mode: 'pseudocode', subfunction: 'reg_file' },
      },
      ws
    );

    // Before W0 python_verified, W1 python_impl must be BLOCKED
    const pyBlocked = evaluatePreToolGateSync(ws, {
      tool_name: 'write',
      tool_input: { file_path: 'golden/reg_file.py' },
      agent_role: 'python-golden-coder',
    });
    assert.equal(pyBlocked.decision, 'deny');
    assert.match(pyBlocked.reason, /Wave DAG Gate/);

    // Once W0 has python_verified === true (before SV), W1 python_impl is ALLOWED for batched W0->W1 Python golden
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'golden'), { recursive: true });
    const vec4 = Array.from({ length: 4 }, (_, i) => ({ cycle: i, inputs: { d: i & 1 }, expected: { q: i & 1 } }));
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'golden', 'posedge_dff_vectors.json'), JSON.stringify({ vectors: vec4 }), 'utf8');
    await handleHookEvent(
      'PostToolUse',
      {
        tool_name: 'python_golden_test',
        tool_input: { test_path: 'golden/test_posedge_dff.py', subfunction_name: 'posedge_dff' },
        tool_result_data: { ok: true },
      },
      ws
    );
    const pyAllowed = evaluatePreToolGateSync(ws, {
      tool_name: 'write',
      tool_input: { file_path: 'golden/reg_file.py' },
      agent_role: 'python-golden-coder',
    });
    assert.equal(pyAllowed.decision, 'allow', 'Wave 1 python_impl should unlock once Wave 0 python_verified passes');

    // Meanwhile W1 rtl_code STILL blocks until W0 completes full SV/Quartus verification
    const rtlStillBlocked = evaluatePreToolGateSync(ws, {
      tool_name: 'write',
      tool_input: { file_path: 'rtl/reg_file.sv' },
      agent_role: 'rtl-workhorse',
    });
    assert.equal(rtlStillBlocked.decision, 'deny');
    assert.match(rtlStillBlocked.reason, /Wave DAG Gate/);
  } finally {
    try { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('19. Keyed-object info_dictionary normalization across pinned contract, blueprint graph, quartus_compile VWF, and subagent prompt guard', async () => {
  const ws = makeTmpDir('rtl-keyed-dict-');
  try {
    ensureSpec2RtlDir(ws);
    fs.mkdirSync(path.join(ws, 'rtl'), { recursive: true });
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'golden'), { recursive: true });

    const keyedDict = {
      inv_gate: {
        inputs: [{ name: 'a', width: 1 }],
        outputs: [{ name: 'y', width: 1 }],
        clock_domain: 'combinational',
        reset_polarity: 'none',
        latency_cycles: 0,
        handshake: 'none',
      },
      dff_unit: {
        inputs: [{ name: 'clk', width: 1 }, { name: 'd', width: 1 }],
        outputs: [{ name: 'q', width: 1 }],
        clock_domain: 'clk',
        reset_polarity: 'none',
        latency_cycles: 1,
        handshake: 'none',
      },
    };
    assert.equal(normalizeDictionaryEntries(keyedDict).length, 2);
    assert.equal(normalizeDictionaryEntries(keyedDict)[0].name, 'inv_gate');

    fs.writeFileSync(path.join(ws, '.spec2rtl', 'plan.json'), JSON.stringify({
      top_module: 'dff_unit',
      target_flow: 'quartus_cyclone2',
      subfunctions: [
        { name: 'inv_gate', calls: [], complexity: 'simple' },
        { name: 'dff_unit', calls: [], complexity: 'simple' },
      ],
    }), 'utf8');
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'info_dictionary.json'), JSON.stringify(keyedDict), 'utf8');
    await handleHookEvent('PostToolUse', { tool_name: 'write', tool_input: { file_path: '.spec2rtl/plan.json' } }, ws);
    await handleHookEvent('PostToolUse', {
      tool_name: 'spec_verify',
      tool_input: { target: 'contract' },
      tool_result_data: { ok: true, mode: 'contract' },
    }, ws);

    const stateAfterLock = loadState(ws);
    const pinned = formatPinnedContractBlock(ws, stateAfterLock);
    assert.match(pinned, /inv_gate:/);
    assert.match(pinned, /dff_unit:/);

    const graph = buildKitchenWorkflow(ws);
    const contractLockNode = graph.nodes.find((n) => n.id === 'block_contract_lock');
    assert.equal(contractLockNode?.metricText, 'Ghim 2 module');

    // Subagent UserPromptSubmit must NOT increment human_interventions or clear awaiting_human
    const sWait = loadState(ws);
    sWait.reflection.awaiting_human = true;
    const prevHuman = sWait.metrics.human_interventions;
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'state.json'), JSON.stringify(sWait, null, 2), 'utf8');
    await handleHookEvent('UserPromptSubmit', {
      prompt: 'Internal worker task',
      is_subagent: true,
      agent_role: 'rtl-workhorse',
    }, ws);
    assert.equal(loadState(ws).reflection.awaiting_human, true);
    assert.equal(loadState(ws).metrics.human_interventions, prevHuman);

    await handleHookEvent('UserPromptSubmit', {
      prompt: 'Resume from human',
      agent_role: 'rtl-orchestrator',
    }, ws);
    assert.equal(loadState(ws).reflection.awaiting_human, false);
    assert.equal(loadState(ws).metrics.human_interventions, prevHuman + 1);

    // quartus_compile auto-generates .vwf from keyed-object info_dictionary.json + golden vectors
    const qMap = await resolveEdaTool('quartus_map');
    if (qMap.found) {
      fs.writeFileSync(path.join(ws, 'rtl', 'dff_unit.v'), [
        'module dff_unit (input wire clk, input wire d, output reg q);',
        '  always @(posedge clk) q <= d;',
        'endmodule',
      ].join('\n'), 'utf8');
      fs.writeFileSync(path.join(ws, '.spec2rtl', 'golden', 'dff_unit_vectors.json'), JSON.stringify({
        vectors: [
          { cycle: 0, inputs: { d: 0 }, expected: { q: 0 } },
          { cycle: 1, inputs: { d: 1 }, expected: { q: 1 } },
          { cycle: 2, inputs: { d: 0 }, expected: { q: 0 } },
          { cycle: 3, inputs: { d: 1 }, expected: { q: 1 } },
        ],
      }), 'utf8');
      const tools = captureTools(ws);
      const qRes = await tools.get('quartus_compile').execute({
        top: 'dff_unit',
        files: ['rtl/dff_unit.v'],
      });
      assert.equal(qRes.ok, true, `quartus_compile failed: ${qRes.summary}`);
      assert.equal(qRes.artifacts?.vwf, 'dff_unit.vwf');
      assert.ok(fs.existsSync(path.join(ws, 'dff_unit.vwf')));
      const vwfTxt = fs.readFileSync(path.join(ws, 'dff_unit.vwf'), 'utf8');
      assert.match(vwfTxt, /DATA_DURATION\s*=\s*80\.0;/);
    }
  } finally {
    try { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('20. Stale running kitchen stations settle cleanly on transition, turn stop, reload, and COMPLETED buildKitchenWorkflow', async () => {
  const ws = makeTmpDir('rtl-settle-stations-');
  const prevWatch = process.env.SPEC2RTL_WATCH_CWD;
  try {
    ensureSpec2RtlDir(ws);
    const mod = {
      ...createSubfunctionEntry('mod_a', { wave: 0 }),
      pseudocode_drafted: true,
      pseudocode_verified: true,
      python_verified: true,
      vectors_count: 4,
      sv_path: 'rtl/mod_a.sv',
      tb_path: 'tb/tb_mod_a.sv',
      lint_clean: true,
      sv_verified: true,
      synth_clean: true,
      latch_count: 0,
      cells_total: 2,
      dff_count: 0,
    };

    // 20.1 COMPLETED buildKitchenWorkflow never leaves stale running nodes or toolCalls, while preserving liveThinking
    const graph = buildKitchenWorkflow(ws, {
      state: {
        phase: PHASES.COMPLETED,
        top_module: 'mod_a',
        contract_locked: true,
        hls: { hls_verified: true },
        artifacts: { ingested_ready: true, summaries_ready: true, plan_ready: true, dictionary_ready: true, dictionary_verified: true },
        reflection: { last_choice: 'choice_3_current' },
        subfunctions: [mod],
      },
      decisionsTail: [{ kind: 'D3_reflection_route', choice: 'choice_3_current', confidence: 0.92, driver: 'hybrid-local' }],
      activity: {
        hasActiveAgent: false,
        stations: {
          block_ingest: {
            status: 'running',
            chefPreset: 'rtl-orchestrator',
            liveThinking: 'Preserved reasoning trace',
            toolCalls: [{ callId: 'c1', tool: 'spec_ingest', status: 'running', resultSummary: '' }],
            updatedAt: new Date().toISOString(),
          },
          block_d3_router: {
            status: 'running',
            chefPreset: 'reflection-auditor',
            toolCalls: [{ callId: 'c2', tool: 'rtl_status', status: 'done', resultSummary: 'ok' }],
            updatedAt: new Date().toISOString(),
          },
          block_signoff: {
            status: 'running',
            chefPreset: 'rtl-workhorse',
            updatedAt: new Date().toISOString(),
          },
        },
      },
    });
    assert.equal(graph.nodes.some((n) => n.status === 'running'), false, 'Completed workflow must have 0 running nodes');
    assert.match(graph.pipeline.activeAction, /^Hoàn tất/);
    const stById = new Map(graph.pipeline.stages.map((s) => [s.id, s]));
    assert.equal(stById.get('reflection')?.status, 'done');
    assert.equal(stById.get('signoff')?.status, 'done');
    const ingestNode = graph.nodes.find((n) => n.id === 'block_ingest');
    assert.equal(ingestNode?.liveThinking, 'Preserved reasoning trace');
    assert.equal(ingestNode?.toolCalls[0]?.status, 'done');

    // 20.2 Host lifecycle transitions settle prior station & turn-stopping settles remaining stations on disk
    const routes = new Map();
    const handlers = new Map();
    const orchId = 'orch-settle-1';
    const orchAgent = {
      id: orchId,
      session: { id: orchId, header: { cwd: ws, agentPreset: 'rtl-orchestrator' } },
      inject() {},
      steer() {},
    };
    const fakeCtx = {
      get(name) {
        if (name === 'workingDirectory') return { defaultDirectory: ws, get: () => ws, ensure: async () => ws };
        return undefined;
      },
      inject(deps, cb) {
        if (deps.includes('webServer')) cb({ webServer: { register(r) { routes.set(r.path, r); } } });
      },
      on(ev, fn) {
        if (!handlers.has(ev)) handlers.set(ev, []);
        handlers.get(ev).push(fn);
      },
    };
    process.env.SPEC2RTL_WATCH_CWD = ws;
    applyRtlHost(fakeCtx, { watchWorkspace: ws, decisionDriver: 'local' });
    const emitAsync = async (ev, ...args) => {
      for (const fn of handlers.get(ev) || []) await fn(...args);
    };

    // Touch block_ingest then move to block_decompose -> block_ingest settles to done
    await emitAsync('tools/pre-execute', {
      agent: orchAgent,
      callId: 'tc-1',
      name: 'spec_ingest',
      arguments: { spec_path: 'SPEC.md' },
    }, async () => ({ kind: 'allow' }));
    await emitAsync('tools/post-execute', {
      agent: orchAgent,
      callId: 'tc-1',
      name: 'spec_ingest',
      arguments: { spec_path: 'SPEC.md' },
    }, { isError: false, content: [{ type: 'text', text: 'ok' }], meta: { ok: true } }, async () => ({ kind: 'allow', additionalContexts: [] }));

    await emitAsync('tools/pre-execute', {
      agent: orchAgent,
      callId: 'tc-2',
      name: 'write_file',
      arguments: { path: '.spec2rtl/plan.json' },
    }, async () => ({ kind: 'allow' }));

    const midAct = JSON.parse(fs.readFileSync(path.join(ws, '.spec2rtl', 'kitchen_activity.json'), 'utf8'));
    assert.equal(midAct.stations.block_ingest?.status, 'done');
    assert.equal(midAct.stations.block_decompose?.status, 'running');

    // Mark state completed and fire turn-stopping -> all stations and dangling toolCalls settle cleanly
    const curState = loadState(ws);
    curState.phase = PHASES.COMPLETED;
    curState.hls.hls_verified = true;
    curState.subfunctions = [mod];
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'state.json'), JSON.stringify(curState, null, 2), 'utf8');
    await emitAsync('agent/turn-stopping', { agent: orchAgent });

    const doneAct = JSON.parse(fs.readFileSync(path.join(ws, '.spec2rtl', 'kitchen_activity.json'), 'utf8'));
    const stillRunning = Object.values(doneAct.stations || {}).filter((st) => st?.status === 'running');
    assert.equal(stillRunning.length, 0);
    assert.equal(doneAct.stations.block_decompose?.toolCalls?.[0]?.status, 'done');

    // Write stale running entry back to disk and reload via fresh host instance -> auto-settles on load
    doneAct.stations.block_signoff = { status: 'running', chefPreset: 'rtl-workhorse', updatedAt: '2026-01-01T00:00:00.000Z' };
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'kitchen_activity.json'), JSON.stringify(doneAct, null, 2), 'utf8');

    const routes2 = new Map();
    const fakeCtx2 = {
      get: fakeCtx.get,
      inject(deps, cb) {
        if (deps.includes('webServer')) cb({ webServer: { register(r) { routes2.set(r.path, r); } } });
      },
      on() {},
    };
    applyRtlHost(fakeCtx2, { watchWorkspace: ws, decisionDriver: 'local' });
    let snapJson = '';
    await routes2.get('/api/rtl-studio/snapshot').handler(
      { url: `/api/rtl-studio/snapshot?cwd=${encodeURIComponent(ws)}` },
      { writeHead() {}, end(c) { snapJson += c || ''; } }
    );
    const reloadedSnap = JSON.parse(snapJson);
    assert.equal(reloadedSnap.kitchen.nodes.some((n) => n.status === 'running'), false);
    const cleanedDisk = JSON.parse(fs.readFileSync(path.join(ws, '.spec2rtl', 'kitchen_activity.json'), 'utf8'));
    assert.equal(cleanedDisk.stations.block_signoff?.status, 'done');
  } finally {
    if (prevWatch === undefined) delete process.env.SPEC2RTL_WATCH_CWD;
    else process.env.SPEC2RTL_WATCH_CWD = prevWatch;
    try { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('21. Fast-Track 3-subagent batch verify (pseudocode & python), air-gap lock, fast-start brief, and 6-NAND RAG pattern', async () => {
  const ws = makeTmpDir('rtl-fast-track-');
  try {
    ensureSpec2RtlDir(ws);
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'pseudocode'), { recursive: true });
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'golden'), { recursive: true });
    fs.mkdirSync(path.join(ws, 'golden'), { recursive: true });

    // 21.1 Air-gap preserved: python-golden-coder can author pseudocode, rtl-workhorse stays blocked from pseudocode & golden_vectors
    assert.equal(checkRoleAccess('python-golden-coder', 'pseudocode', { strict_multiagent: true }), null);
    assert.ok(checkRoleAccess('rtl-workhorse', 'pseudocode', { strict_multiagent: true }));
    assert.ok(checkRoleAccess('rtl-workhorse', 'golden_vectors', { strict_multiagent: true }));

    // 21.2 Stage 1 contract with 2-module Quartus DAG + summaries
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'summaries.md'), '# Fast Exam Summary\nUse 6-NAND structural DFF for Quartus Cyclone II.\n', 'utf8');
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'plan.json'), JSON.stringify({
      target_flow: 'quartus_cyclone2',
      top_module: 'reg_top',
      standalone_designs: ['pos_dff', 'reg_top'],
      subfunctions: [
        { name: 'pos_dff', calls: [], complexity: 'simple' },
        { name: 'reg_top', calls: ['pos_dff'], complexity: 'simple' },
      ],
    }), 'utf8');
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'info_dictionary.json'), JSON.stringify({
      pos_dff: {
        inputs: [{ name: 'clk', width: 1 }, { name: 'd', width: 1 }],
        outputs: [{ name: 'q', width: 1 }],
        clock_domain: 'clk',
        reset_polarity: 'none',
        latency_cycles: 1,
        handshake: 'none',
        functionality: 'Structural 6-NAND positive-edge D-FF',
        steps: ['Preserve 6 NAND gates with synthesis keep'],
        reference: 'SPEC.md',
      },
      reg_top: {
        inputs: [{ name: 'clk', width: 1 }, { name: 'd', width: 1 }],
        outputs: [{ name: 'q', width: 1 }],
        clock_domain: 'clk',
        reset_polarity: 'none',
        latency_cycles: 1,
        handshake: 'none',
        functionality: 'Top wrapper instantiating pos_dff',
        steps: ['Connect clk, d, q through pos_dff'],
        reference: 'SPEC.md',
      },
    }), 'utf8');
    await handleHookEvent('PostToolUse', { tool_name: 'write', tool_input: { file_path: '.spec2rtl/plan.json' } }, ws);
    await handleHookEvent('PostToolUse', {
      tool_name: 'spec_verify',
      tool_input: { target: 'contract' },
      tool_result_data: { ok: true, mode: 'contract' },
    }, ws);

    // 21.3 Batch spec_verify(target="pseudocode", subfunction_name="all") unlocks both modules in 1 call
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'pseudocode', 'pos_dff.md'), '# pos_dff\nInputs: clk, d\nOutputs: q\nLogic: 6-NAND posedge D-FF samples d on rising clk edge.\n', 'utf8');
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'pseudocode', 'reg_top.md'), '# reg_top\nInputs: clk, d\nOutputs: q\nLogic: structural wrapper instantiating pos_dff on clk.\n', 'utf8');
    const tools = captureTools(ws);
    const svBatch = await tools.get('spec_verify').execute({ target: 'pseudocode', subfunction_name: 'all' });
    assert.equal(svBatch.ok, true, `Batch spec_verify failed: ${svBatch.summary}`);
    assert.deepEqual(svBatch.subfunctions, ['pos_dff', 'reg_top']);
    await handleHookEvent('PostToolUse', {
      tool_name: 'spec_verify',
      tool_input: { target: 'pseudocode', subfunction_name: 'all' },
      tool_result_data: svBatch,
    }, ws);
    const stAfterPseudo = loadState(ws);
    assert.equal(stAfterPseudo.subfunctions.every((s) => s.pseudocode_verified === true), true);

    // 21.4 Batch python_golden_test(subfunction_name="all") unlocks both modules in 1 call
    const vec4 = Array.from({ length: 4 }, (_, i) => ({ cycle: i, inputs: { d: (i + 1) & 1 }, expected_outputs: { q: (i + 1) & 1 } }));
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'golden', 'pos_dff_vectors.json'), JSON.stringify({ vectors: vec4 }), 'utf8');
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'golden', 'reg_top_vectors.json'), JSON.stringify({ vectors: vec4 }), 'utf8');
    fs.writeFileSync(path.join(ws, 'golden', 'test_all.py'), 'def test_all():\n    assert True\n', 'utf8');
    const pyBatch = await tools.get('python_golden_test').execute({ test_path: 'golden/test_all.py', subfunction_name: 'all' });
    assert.equal(pyBatch.ok, true, `Batch python_golden_test failed: ${pyBatch.summary}`);
    assert.deepEqual(pyBatch.verified_subfunctions, ['pos_dff', 'reg_top']);
    await handleHookEvent('PostToolUse', {
      tool_name: 'python_golden_test',
      tool_input: { test_path: 'golden/test_all.py', subfunction_name: 'all' },
      tool_result_data: pyBatch,
    }, ws);
    const stAfterPy = loadState(ws);
    assert.equal(stAfterPy.subfunctions.every((s) => s.python_verified === true), true);

    // 21.5 Fast-Start subagent brief injects Wave DAG, standalone deliverables, summaries excerpt, and Quartus 6-NAND rules
    const brief = buildSubagentFastStartBrief(ws, 'rtl-workhorse', stAfterPy);
    assert.match(brief, /FAST-START RULE/);
    assert.match(brief, /<spec2rtl_wave_dag>/);
    assert.match(brief, /Standalone Deliverables: pos_dff, reg_top/);
    assert.match(brief, /<spec2rtl_summaries_excerpt>/);
    assert.match(brief, /<quartus_cyclone2_fast_rules>/);
    assert.match(brief, /synthesis keep/);

    // 21.6 Hardware RAG retrieves 6-NAND gate-level Cyclone II pattern
    const rag = await retrieveHardwarePatterns('positive_edge_dff master_slave nand gate', { targetFlow: 'quartus_cyclone2', limit: 2 });
    assert.equal(rag.ok, true);
    assert.equal(rag.patterns[0]?.id, 'q2-gate-level-dff-nand');
    assert.match(rag.patterns[0]?.code || '', /synthesis keep/);
  } finally {
    try { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('22. Weak-model armor: gate_level_only structural block, exhaustive 2^B vector gate, rtl_lint tb filtering & TIMESCALEMOD fast-path', async () => {
  const ws = makeTmpDir('rtl-weak-armor-');
  try {
    ensureSpec2RtlDir(ws);
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'pseudocode'), { recursive: true });
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'golden'), { recursive: true });
    fs.mkdirSync(path.join(ws, 'rtl'), { recursive: true });
    fs.mkdirSync(path.join(ws, 'tb'), { recursive: true });

    // 22.1 ingestSpecText detects gate_level_requested & exhaustive_inputs_requested on Vietnamese exam spec
    const ing = ingestSpecText(
      ws,
      'SPEC.md',
      'Thiet ke positive_edge_dff tu cac gate co ban nhu NOR/NAND va counter_3bit tren Quartus II Cyclone II.\nYeu cau: Mo phong tat ca cac gia tri co the cua input.\n'
    );
    assert.equal(ing.gate_level_requested, true);
    assert.equal(ing.exhaustive_inputs_requested, true);

    fs.writeFileSync(path.join(ws, '.spec2rtl', 'summaries.md'), '# Exam\npositive_edge_dff gate-level NAND only; counter_3bit synchronous 3-bit counter.\n', 'utf8');
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'plan.json'), JSON.stringify({
      target_flow: 'quartus_cyclone2',
      top_module: 'counter_3bit',
      standalone_designs: ['positive_edge_dff', 'counter_3bit'],
      subfunctions: [
        { name: 'positive_edge_dff', calls: [], complexity: 'simple' },
        { name: 'counter_3bit', calls: [], complexity: 'simple' },
      ],
    }), 'utf8');
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'info_dictionary.json'), JSON.stringify({
      positive_edge_dff: {
        inputs: [{ name: 'clk', width: 1 }, { name: 'd', width: 1 }],
        outputs: [{ name: 'q', width: 1 }],
        clock_domain: 'clk',
        reset_polarity: 'none',
        latency_cycles: 1,
        handshake: 'none',
        functionality: 'Positive-edge D flip-flop built strictly from NAND gates',
        steps: ['Gate-level 6-NAND loop'],
        reference: 'SPEC.md',
      },
      counter_3bit: {
        inputs: [{ name: 'clk', width: 1 }, { name: 'reset', width: 1 }, { name: 'en', width: 1 }, { name: 'up_down', width: 1 }],
        outputs: [{ name: 'count', width: 3 }],
        clock_domain: 'clk',
        reset_polarity: 'sync_active_high',
        latency_cycles: 1,
        handshake: 'none',
        functionality: '3-bit synchronous up/down counter',
        steps: ['Count mod 8 on posedge clk'],
        reference: 'SPEC.md',
      },
    }), 'utf8');

    await handleHookEvent('PostToolUse', { tool_name: 'write', tool_input: { file_path: '.spec2rtl/plan.json' } }, ws);
    await handleHookEvent('PostToolUse', { tool_name: 'spec_verify', tool_input: { target: 'contract' }, tool_result_data: { ok: true, mode: 'contract' } }, ws);

    // 22.2 Exhaustive 2^B gate blocks 5/8 partial combos on counter_3bit and passes all 8/8 combos
    const partialVecs = [
      { cycle: 0, inputs: { reset: 1, en: 1, up_down: 0 }, expected_outputs: { count: 0 } },
      { cycle: 1, inputs: { reset: 0, en: 1, up_down: 0 }, expected_outputs: { count: 7 } },
      { cycle: 2, inputs: { reset: 0, en: 0, up_down: 0 }, expected_outputs: { count: 7 } },
      { cycle: 3, inputs: { reset: 0, en: 1, up_down: 1 }, expected_outputs: { count: 0 } },
      { cycle: 4, inputs: { reset: 1, en: 1, up_down: 1 }, expected_outputs: { count: 0 } },
    ];
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'golden', 'counter_3bit_vectors.json'), JSON.stringify({ vectors: partialVecs }), 'utf8');
    const partialRes = validateGoldenVectorsFile(ws, 'counter_3bit');
    assert.equal(partialRes.ok, false);
    assert.match(partialRes.error, /Exhaustive Input Gate/);
    assert.match(partialRes.error, /5\/8/);

    const full8 = [];
    for (let code = 0; code < 8; code++) {
      full8.push({
        cycle: code,
        inputs: { reset: (code >> 2) & 1, en: (code >> 1) & 1, up_down: code & 1 },
        expected_outputs: { count: 0 },
      });
    }
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'golden', 'counter_3bit_vectors.json'), JSON.stringify({ vectors: full8 }), 'utf8');
    const fullRes = validateGoldenVectorsFile(ws, 'counter_3bit');
    assert.equal(fullRes.ok, true);

    // 22.3 Gate-Level Structural Guard blocks behavioral always @(posedge clk) on positive_edge_dff, accepts 6-NAND
    assert.equal(isModuleGateLevelOnly({ name: 'positive_edge_dff', functionality: 'NAND DFF' }, null, ing), true);
    assert.equal(isModuleGateLevelOnly({ name: 'counter_3bit', functionality: '3-bit counter' }, null, ing), false);

    fs.writeFileSync(path.join(ws, '.spec2rtl', 'pseudocode', 'positive_edge_dff.md'), '# positive_edge_dff\nInputs: clk, d\nOutputs: q\nLogic: 6-NAND posedge D-FF captures d on clk edge.\n', 'utf8');
    await handleHookEvent('PostToolUse', {
      tool_name: 'spec_verify',
      tool_input: { target: 'pseudocode', subfunction_name: 'positive_edge_dff' },
      tool_result_data: { ok: true, mode: 'pseudocode', subfunction: 'positive_edge_dff' },
    }, ws);
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'golden', 'positive_edge_dff_vectors.json'), JSON.stringify({
      vectors: [
        { cycle: 0, inputs: { d: 0 }, expected_outputs: { q: 0 } },
        { cycle: 1, inputs: { d: 1 }, expected_outputs: { q: 1 } },
        { cycle: 2, inputs: { d: 0 }, expected_outputs: { q: 0 } },
        { cycle: 3, inputs: { d: 1 }, expected_outputs: { q: 1 } },
      ],
    }), 'utf8');
    await handleHookEvent('PostToolUse', {
      tool_name: 'python_golden_test',
      tool_input: { test_path: 'golden/test_pos.py', subfunction_name: 'positive_edge_dff' },
      tool_result_data: { ok: true },
    }, ws);

    fs.writeFileSync(path.join(ws, 'rtl', 'positive_edge_dff.v'), 'module positive_edge_dff (input wire clk, input wire d, output reg q);\n  always @(posedge clk) q <= d;\nendmodule\n', 'utf8');
    const badGateBlock = await handleHookEvent('PostToolUse', {
      tool_name: 'write',
      tool_input: { file_path: 'rtl/positive_edge_dff.v' },
      tool_response: 'ok',
    }, ws);
    assert.equal(badGateBlock.decision, 'block');
    assert.match(badGateBlock.reason, /Gate-Level Structural Guard/);

    const good6Nand = [
      '/* verilator lint_off UNOPTFLAT */',
      '/* verilator lint_off UNOPT */',
      'module positive_edge_dff (input wire clk, input wire d, output wire q);',
      '  wire n1 /* synthesis keep */; wire s_bar /* synthesis keep */;',
      '  wire r_bar /* synthesis keep */; wire n4 /* synthesis keep */; wire q_n /* synthesis keep */;',
      '  nand g1 (n1, n4, s_bar); nand g2 (s_bar, n1, clk);',
      '  nand g3 (r_bar, s_bar, clk, n4); nand g4 (n4, r_bar, d);',
      '  nand g5 (q, s_bar, q_n); nand g6 (q_n, r_bar, q);',
      'endmodule',
      '/* verilator lint_on UNOPT */',
      '/* verilator lint_on UNOPTFLAT */',
    ].join('\n');
    fs.writeFileSync(path.join(ws, 'rtl', 'positive_edge_dff.v'), good6Nand, 'utf8');
    const goodGateAllow = await handleHookEvent('PostToolUse', {
      tool_name: 'write',
      tool_input: { file_path: 'rtl/positive_edge_dff.v' },
      tool_response: 'ok',
    }, ws);
    assert.notEqual(goodGateAllow.decision, 'block');

    // Also verify fast-start brief flags both mandatory requirements
    const brief = buildSubagentFastStartBrief(ws, 'rtl-workhorse', loadState(ws));
    assert.match(brief, /MANDATORY GATE-LEVEL MODULES: \[positive_edge_dff\]/);
    assert.match(brief, /MANDATORY EXHAUSTIVE INPUT COVERAGE: \[positive_edge_dff, counter_3bit\]/);

    // 22.4 rtl_lint auto-excludes tb/*.sv and passes cleanly with -Wno-TIMESCALEMOD
    fs.writeFileSync(path.join(ws, 'tb', 'tb_positive_edge_dff.sv'), '`timescale 1ns/1ps\nmodule tb_positive_edge_dff; reg clk=0,d=0; wire q; positive_edge_dff dut(.clk(clk),.d(d),.q(q)); initial begin #2; clk=1; #1; $finish; end endmodule\n', 'utf8');
    const vTool = await resolveEdaTool('verilator');
    if (vTool.found) {
      const tools = captureTools(ws);
      const lintOut = await tools.get('rtl_lint').execute({ files: ['rtl/positive_edge_dff.v', 'tb/tb_positive_edge_dff.sv'] });
      assert.equal(lintOut.ok, true, `rtl_lint failed: ${lintOut.summary}`);
      assert.match(lintOut.summary, /Auto-Filtered Testbench/);
    }

    // 22.5 detectDeterministicGates classifies TIMESCALEMOD and Yosys missing-module as syntax_unsynthesizable
    assert.equal(detectDeterministicGates({ stage: 'rtl_lint', logText: '%Error-TIMESCALEMOD: Timescale missing' }).flags.includes('syntax_unsynthesizable'), true);
    assert.equal(detectDeterministicGates({ stage: 'rtl_synth', logText: "ERROR: Module `\\mux4_4bit' referenced in module `\\reg' is not part of the design." }).flags.includes('syntax_unsynthesizable'), true);
    assert.equal(auditGateLevelVerilog('assign y = ~(a & b);', 'nand2').ok, true);
  } finally {
    try { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('23. Post-synthesis Quartus VCD verification, explicit clock VWF generation, x_propagation gate, and COMPLETED FAST-EXIT banner', async () => {
  const ws = makeTmpDir('rtl-q2-vcd-verify-');
  try {
    ensureSpec2RtlDir(ws);
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'golden'), { recursive: true });
    fs.mkdirSync(path.join(ws, 'rtl'), { recursive: true });

    // 23.1 verifyQuartusSimVcdOutputs passes valid bus+bit VCD, catches X/wrong values, honors don't-care bits
    const sampleVcd = [
      '$timescale',
      '  1 ps',
      '$end',
      '$var reg 1 ! clk $end',
      '$var reg 3 % count[2:0] $end',
      '$var reg 1 & rco $end',
      '$enddefinitions $end',
      '#0',
      '$dumpvars',
      '0!',
      'b0 %',
      '1&',
      '$end',
      '#10000',
      '1!',
      '#30000',
      '1!',
      'b11 %',
      '0&',
      '#50000',
      '1!',
      'b101 %',
      '#70000',
      '1!',
      'b111 %',
      '1&',
      '#80000',
    ].join('\n');

    const goodVecs = [
      { cycle: 0, expected_outputs: { count: 0, rco: 1 } },
      { cycle: 1, expected_outputs: { count: '011', rco: '0' } },
      { cycle: 2, expected_outputs: { count: '1x1', rco: 0 } },
      { cycle: 3, expected_outputs: { count: 7, rco: 1 } },
    ];
    const portsMeta = [
      { name: 'clk', width: 1, dir: 'INPUT' },
      { name: 'count', width: 3, dir: 'OUTPUT' },
      { name: 'rco', width: 1, dir: 'OUTPUT' },
    ];
    const passVcd = verifyQuartusSimVcdOutputs(sampleVcd, { vectors: goodVecs, ports: portsMeta, clockPeriodNs: 20 });
    assert.equal(passVcd.verified, true);
    assert.equal(passVcd.checkedCycles, 4);
    assert.equal(passVcd.mismatches, 0);
    assert.equal(passVcd.firstMismatch, null);

    // Deliberately wrong expected output at cycle 1 (got '011', expect '010')
    const wrongVecs = [
      { cycle: 0, expected_outputs: { count: 0, rco: 1 } },
      { cycle: 1, expected_outputs: { count: 2, rco: 0 } },
      { cycle: 2, expected_outputs: { count: 5, rco: 0 } },
      { cycle: 3, expected_outputs: { count: 7, rco: 1 } },
    ];
    const failValVcd = verifyQuartusSimVcdOutputs(sampleVcd, { vectors: wrongVecs, ports: portsMeta, clockPeriodNs: 20 });
    assert.equal(failValVcd.verified, true);
    assert.equal(failValVcd.mismatches, 1);
    assert.equal(failValVcd.firstMismatch?.cycle, 1);
    assert.equal(failValVcd.firstMismatch?.signal, 'count');
    assert.equal(failValVcd.firstMismatch?.got, '011');
    assert.equal(failValVcd.firstMismatch?.expected, '010');

    // Detect X output at cycle 0
    const xVcd = [
      '$timescale 1 ps $end',
      '$var reg 1 ! clk $end',
      '$var reg 1 # q $end',
      '$enddefinitions $end',
      '#0',
      '0!',
      'x#',
      '#20000',
    ].join('\n');
    const failXVcd = verifyQuartusSimVcdOutputs(xVcd, {
      vectors: [{ cycle: 0, expected_outputs: { q: 0 } }],
      ports: [{ name: 'q', width: 1, dir: 'OUTPUT' }],
    });
    assert.equal(failXVcd.mismatches, 1);
    assert.equal(failXVcd.firstMismatch?.cycle, 0);
    assert.equal(failXVcd.firstMismatch?.signal, 'q');
    assert.equal(failXVcd.firstMismatch?.hasUnknown, true);

    // 23.2 generateQuartusVwf handles both explicit clock toggles and standard auto-clock REPEAT
    const explicitVwf = generateQuartusVwf(ws, {
      top: 'exp_clk_test',
      clockDomain: 'clk',
      ports: [{ name: 'd', width: 1, dir: 'INPUT' }, { name: 'q', width: 1, dir: 'OUTPUT' }],
      vectors: [
        { cycle: 0, inputs: { clk: 0, d: 0 }, expected_outputs: { q: 0 } },
        { cycle: 1, inputs: { clk: 1, d: 0 }, expected_outputs: { q: 0 } },
        { cycle: 2, inputs: { clk: 0, d: 1 }, expected_outputs: { q: 0 } },
        { cycle: 3, inputs: { clk: 1, d: 1 }, expected_outputs: { q: 1 } },
      ],
      outPath: 'exp_clk_test.vwf',
    });
    assert.equal(explicitVwf.explicitClockLevels, true);
    const expVwfText = fs.readFileSync(explicitVwf.vwfPath, 'utf8');
    assert.match(expVwfText, /TRANSITION_LIST\("clk"\)[\s\S]*?LEVEL 0 FOR 20\.0;\s+LEVEL 1 FOR 20\.0;/);

    const stdVwf = generateQuartusVwf(ws, {
      top: 'std_clk_test',
      clockDomain: 'clk',
      ports: [{ name: 'd', width: 1, dir: 'INPUT' }, { name: 'q', width: 1, dir: 'OUTPUT' }],
      vectors: [
        { cycle: 0, inputs: { d: 0 }, expected_outputs: { q: 0 } },
        { cycle: 1, inputs: { d: 1 }, expected_outputs: { q: 1 } },
        { cycle: 2, inputs: { d: 0 }, expected_outputs: { q: 0 } },
        { cycle: 3, inputs: { d: 1 }, expected_outputs: { q: 1 } },
      ],
      outPath: 'std_clk_test.vwf',
    });
    assert.equal(stdVwf.explicitClockLevels, false);
    const stdVwfText = fs.readFileSync(stdVwf.vwfPath, 'utf8');
    assert.match(stdVwfText, /REPEAT = 4;/);

    // 23.3 Live quartus_compile VCD golden check catches logic inversion then passes when fixed
    const qMap = await resolveEdaTool('quartus_map');
    const qSim = await resolveEdaTool('quartus_sim');
    if (qMap.found && qSim.found) {
      fs.writeFileSync(path.join(ws, '.spec2rtl', 'info_dictionary.json'), JSON.stringify({
        inv_check: {
          inputs: [{ name: 'a', width: 2 }],
          outputs: [{ name: 'y', width: 2 }],
          clock_domain: 'combinational',
          reset_polarity: 'none',
          latency_cycles: 0,
          handshake: 'none',
          functionality: '2-bit bitwise passthrough y = a',
          steps: ['Assign y = a'],
          reference: 'Test 23',
        },
      }), 'utf8');
      fs.writeFileSync(path.join(ws, '.spec2rtl', 'golden', 'inv_check_vectors.json'), JSON.stringify({
        vectors: [
          { cycle: 0, inputs: { a: 0 }, expected_outputs: { y: 0 } },
          { cycle: 1, inputs: { a: 1 }, expected_outputs: { y: 1 } },
          { cycle: 2, inputs: { a: 2 }, expected_outputs: { y: 2 } },
          { cycle: 3, inputs: { a: 3 }, expected_outputs: { y: 3 } },
        ],
      }), 'utf8');
      const tools = captureTools(ws);
      const qTool = tools.get('quartus_compile');

      // Buggy inverted RTL: passes quartus_map + quartus_sim exit 0, MUST fail VCD golden check!
      fs.writeFileSync(path.join(ws, 'rtl', 'inv_check.v'), 'module inv_check(input wire [1:0] a, output wire [1:0] y);\n  assign y = ~a;\nendmodule\n', 'utf8');
      const badQ = await qTool.execute({ top: 'inv_check', files: ['rtl/inv_check.v'], regenerate_vwf: true });
      assert.equal(badQ.ok, false, 'quartus_compile must fail when post-synth VCD mismatches golden expected_outputs');
      assert.equal(badQ.sim_ok, false);
      assert.equal(badQ.artifacts?.vcd, 'db/inv_check.sim.vcd');
      assert.match(badQ.summary, /Quartus Post-Synth VCD Mismatch/);

      // Fixed RTL: MUST pass with 0 mismatches
      fs.writeFileSync(path.join(ws, 'rtl', 'inv_check.v'), 'module inv_check(input wire [1:0] a, output wire [1:0] y);\n  assign y = a;\nendmodule\n', 'utf8');
      const goodQ = await qTool.execute({ top: 'inv_check', files: ['rtl/inv_check.v'], regenerate_vwf: true });
      assert.equal(goodQ.ok, true, `Fixed quartus_compile failed: ${goodQ.summary}`);
      assert.equal(goodQ.sim_ok, true);
      assert.match(goodQ.summary, /VCD Golden Check: PASS \(4 cycles, 0 mismatches\)/);
    }

    // 23.4 x_propagation gate detection, pre-clock X physics, and COMPLETED FAST-EXIT banner
    const preClkVcd = [
      '$timescale 1 ps $end',
      '$var reg 1 ! clk $end',
      '$var reg 3 # q[2:0] $end',
      '$enddefinitions $end',
      '#0',
      '0!',
      'bX #',
      '#20000',
      '1!',
      'b0 #',
      '#40000',
    ].join('\n');
    const preClkVecs = [
      { cycle: 0, inputs: { clk: 0, reset: 1 }, expected_outputs: { q: 0 } },
      { cycle: 1, inputs: { clk: 1, reset: 1 }, expected_outputs: { q: 0 } },
    ];
    const preClkPorts = [{ name: 'q', width: 3, dir: 'OUTPUT' }];
    const syncPreClkPass = verifyQuartusSimVcdOutputs(preClkVcd, {
      vectors: preClkVecs,
      ports: preClkPorts,
      clockDomain: 'clk',
      resetPolarity: 'sync_active_high',
    });
    assert.equal(syncPreClkPass.mismatches, 0);
    assert.equal(syncPreClkPass.preClockUnknownCycles, 1);

    const asyncPreClkFail = verifyQuartusSimVcdOutputs(preClkVcd, {
      vectors: preClkVecs,
      ports: preClkPorts,
      clockDomain: 'clk',
      resetPolarity: 'async_active_high',
    });
    assert.equal(asyncPreClkFail.mismatches, 1);
    assert.equal(asyncPreClkFail.firstMismatch?.cycle, 0);

    const postEdgeStillX = verifyQuartusSimVcdOutputs(preClkVcd.replace('b0 #', 'bX #'), {
      vectors: preClkVecs,
      ports: preClkPorts,
      clockDomain: 'clk',
      resetPolarity: 'sync_active_high',
    });
    assert.equal(postEdgeStillX.mismatches, 1);
    assert.equal(postEdgeStillX.firstMismatch?.cycle, 1);

    const gateX = detectDeterministicGates({
      stage: 'quartus_compile',
      logText: 'ERROR [Quartus Post-Synth VCD Mismatch]: 1 output mismatch(es) on "q": got=x, expected=0. (Post-synthesis output is X/Z)',
    });
    assert.equal(gateX.flags.includes('x_propagation'), true);
    assert.equal(gateX.hasSimFail, true);

    const banner = formatWorkflowBanner({
      phase: PHASES.COMPLETED,
      target_flow: TARGET_FLOWS.QUARTUS_CYCLONE2,
      contract_locked: true,
      subfunctions: [{ ...createSubfunctionEntry('inv_check'), quartus_verified: true, latch_count: 0, cells_total: 2, vectors_count: 4 }],
      metrics: { total_coding_attempts: 1 },
    });
    assert.match(banner, /FAST-EXIT RULE/);
    assert.match(banner, /q2=true/);
  } finally {
    try { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('24. clock_domain identifier normalization & dict guard, failed-EDA pass reset, Stage 2 subagent order gate, wakeup counter hygiene, and post-COMPLETED child abort', async () => {
  const ws = makeTmpDir('rtl-armor-v2-');
  try {
    ensureSpec2RtlDir(ws);
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'golden'), { recursive: true });

    // 24.1 normalizeClockDomain & strict validateHardwareDictionaryFile guard
    assert.equal(normalizeClockDomain('clk, active rising edge', [{ name: 'clk', width: 1 }]), 'clk');
    assert.equal(normalizeClockDomain('rising edge of i_clk', [{ name: 'i_clk', width: 1 }]), 'i_clk');
    assert.equal(normalizeClockDomain('combinational', []), 'combinational');
    assert.equal(normalizeClockDomain('none', []), 'none');

    const badDictPath = path.join(ws, '.spec2rtl', 'info_dictionary.json');
    fs.writeFileSync(badDictPath, JSON.stringify({
      pos_edge_dff: {
        inputs: [{ name: 'clk', width: 1 }, { name: 'd', width: 1 }],
        outputs: [{ name: 'q', width: 1 }],
        clock_domain: 'clk, active rising edge',
        reset_polarity: 'none',
        latency_cycles: 1,
        handshake: 'none',
        functionality: '6-NAND DFF',
        steps: ['Capture d on rising clk'],
        reference: 'SPEC',
      },
    }), 'utf8');
    const badDictRes = validateHardwareDictionaryFile(badDictPath, ['pos_edge_dff']);
    assert.equal(badDictRes.ok, false);
    assert.match(badDictRes.error, /clock_domain.*must be an exact input port identifier/i);
    assert.match(badDictRes.error, /"clk"/);

    // Fix clock_domain -> passes cleanly
    fs.writeFileSync(badDictPath, JSON.stringify({
      pos_edge_dff: {
        inputs: [{ name: 'clk', width: 1 }, { name: 'd', width: 1 }],
        outputs: [{ name: 'q', width: 1 }],
        clock_domain: 'clk',
        reset_polarity: 'none',
        latency_cycles: 1,
        handshake: 'none',
        functionality: '6-NAND DFF',
        steps: ['Capture d on rising clk'],
        reference: 'SPEC',
      },
    }), 'utf8');
    assert.equal(validateHardwareDictionaryFile(badDictPath, ['pos_edge_dff']).ok, true);

    // 24.2 Failed EDA PostToolUse resets stale quartus_verified / hls_verified and reverts COMPLETED -> CODING
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'summaries.md'), '# Spec\n6-NAND DFF\n', 'utf8');
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'plan.json'), JSON.stringify({
      target_flow: 'quartus_cyclone2',
      top_module: 'pos_edge_dff',
      standalone_designs: ['pos_edge_dff'],
      subfunctions: [{ name: 'pos_edge_dff', calls: [], complexity: 'simple' }],
    }), 'utf8');
    await handleHookEvent('PostToolUse', { tool_name: 'write', tool_input: { file_path: '.spec2rtl/plan.json' } }, ws);
    await handleHookEvent('PostToolUse', { tool_name: 'spec_verify', tool_input: { target: 'contract' }, tool_result_data: { ok: true, mode: 'contract' } }, ws);

    // 24.3 Stage 2 subagent order gate blocks premature rtl-workhorse before python_verified, allows after
    const denyPremature = evaluatePreToolGateSync(ws, {
      tool_name: 'subagent',
      tool_input: { agent_preset: 'rtl-workhorse', description: 'Premature RTL' },
      agent_role: 'rtl-orchestrator',
    });
    assert.equal(denyPremature.decision, 'deny');
    assert.match(denyPremature.reason, /Stage 2 Order Gate/);

    const sInit = loadState(ws);
    sInit.phase = PHASES.COMPLETED;
    sInit.hls.hls_verified = true;
    sInit.subfunctions[0].pseudocode_verified = true;
    sInit.subfunctions[0].python_verified = true;
    sInit.subfunctions[0].sv_verified = true;
    sInit.subfunctions[0].synth_clean = true;
    sInit.subfunctions[0].quartus_verified = true;
    sInit.subfunctions[0].latch_count = 0;
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'state.json'), JSON.stringify(sInit, null, 2), 'utf8');

    const allowAfterPy = evaluatePreToolGateSync(ws, {
      tool_name: 'subagent',
      tool_input: { agent_preset: 'rtl-workhorse', description: 'Run RTL' },
      agent_role: 'rtl-orchestrator',
    });
    assert.equal(allowAfterPy.decision, 'allow');

    await handleHookEvent('PostToolUse', {
      tool_name: 'quartus_compile',
      tool_input: { top: 'pos_edge_dff', files: ['rtl/pos_edge_dff.v'] },
      tool_result_data: { ok: false, latch_count: 0 },
      is_error: false,
      tool_response: 'ERROR [Quartus Post-Synth VCD Mismatch]: cycle 1 got=x',
    }, ws);
    const sAfterFail = loadState(ws);
    assert.equal(sAfterFail.subfunctions[0].quartus_verified, false);
    assert.equal(sAfterFail.hls.hls_verified, false);
    assert.equal(sAfterFail.phase, PHASES.CODING);

    // 24.4 UserPromptSubmit ignores Background subagent system wakeups; child tools/pre-execute short-circuits when COMPLETED
    sAfterFail.reflection.awaiting_human = true;
    sAfterFail.metrics.human_interventions = 0;
    sAfterFail.phase = PHASES.COMPLETED;
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'state.json'), JSON.stringify(sAfterFail, null, 2), 'utf8');

    await handleHookEvent('UserPromptSubmit', {
      prompt: 'Background subagent "auditor" finished cleanly.',
      agent_role: 'rtl-orchestrator',
    }, ws);
    const sAfterWake = loadState(ws);
    assert.equal(sAfterWake.metrics.human_interventions, 0, 'System wakeup must NOT increment human_interventions');
    assert.equal(sAfterWake.reflection.awaiting_human, true);

    const handlers = new Map();
    const childAgent = {
      id: 'zombie-child-1',
      session: { id: 'zombie-child-1', header: { cwd: ws, agentPreset: 'reflection-auditor', origin: 'subagent', delegationDepth: 1 } },
      inject() {},
    };
    const fakeCtx = {
      get(name) {
        if (name === 'workingDirectory') return { defaultDirectory: ws, get: () => ws, ensure: async () => ws };
        return undefined;
      },
      inject() {},
      on(ev, fn) {
        if (!handlers.has(ev)) handlers.set(ev, []);
        handlers.get(ev).push(fn);
      },
    };
    applyRtlHost(fakeCtx, { watchWorkspace: ws, decisionDriver: 'local' });

    let nextCalled = false;
    let preOut = null;
    for (const fn of handlers.get('tools/pre-execute') || []) {
      preOut = await fn(
        { id: 'call-z1', name: 'vcd_inspect', agent: childAgent, arguments: { vcd_path: 'db/pos_edge_dff.sim.vcd' } },
        async () => { nextCalled = true; return { kind: 'allow' }; }
      );
    }
    assert.equal(nextCalled, false, 'Child subagent tool call must short-circuit when pipeline is already COMPLETED');
    assert.equal(preOut?.kind, 'deny');
    assert.match(preOut?.reason || '', /ALREADY reached COMPLETED/);
  } finally {
    try { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('25. v3 Speed & Accuracy: pre-step self-echo & RAG dedup, FastStart vectors+tree, rtl_verify_all 1-call parallel gate, RTL-edit quartus invalidation, and multi-module Zone-4 status', async () => {
  const ws = makeTmpDir('rtl-v3-speed-');
  const prevWatch = process.env.SPEC2RTL_WATCH_CWD;
  try {
    ensureSpec2RtlDir(ws);
    fs.mkdirSync(path.join(ws, 'rtl'), { recursive: true });
    fs.mkdirSync(path.join(ws, 'tb'), { recursive: true });
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'pseudocode'), { recursive: true });
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'golden'), { recursive: true });

    // 25.1 Orchestrator patches omit tool-todo and advertise rtl_verify_all
    const pkgRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
    const webPatch = fs.readFileSync(path.join(pkgRoot, 'config', 'studio.patch.yml'), 'utf8');
    const headlessPatch = fs.readFileSync(path.join(pkgRoot, 'config', 'headless.patch.yml'), 'utf8');
    assert.doesNotMatch(webPatch.split('- id: preset-spec-architect')[0], /@deepseek-ai\/dsh-tool-todo/);
    assert.doesNotMatch(headlessPatch.split('- id: preset-spec-architect')[0], /@deepseek-ai\/dsh-tool-todo/);
    assert.match(webPatch, /\brtl_verify_all\b/);
    assert.match(headlessPatch, /\brtl_verify_all\b/);

    // Setup 2-wave DAG (leaf_u -> top_u) with python_verified so FastStart + rtl_verify_all + Zone-4 partial are exercised
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'summaries.md'), '# Spec\n2-stage pass-through leaf_u -> top_u\n', 'utf8');
    fs.writeFileSync(
      path.join(ws, '.spec2rtl', 'plan.json'),
      JSON.stringify({
        target_flow: 'quartus_cyclone2',
        top_module: 'top_u',
        standalone_designs: ['leaf_u'],
        subfunctions: [
          { name: 'leaf_u', calls: [], complexity: 'simple' },
          { name: 'top_u', calls: ['leaf_u'], complexity: 'simple' },
        ],
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(ws, '.spec2rtl', 'info_dictionary.json'),
      JSON.stringify({
        subfunctions: [
          {
            name: 'leaf_u',
            inputs: [{ name: 'a', width: 2 }],
            outputs: [{ name: 'y', width: 2 }],
            clock_domain: 'combinational',
            reset_polarity: 'none',
            latency_cycles: 0,
            handshake: 'none',
            functionality: 'Pass-through y = a',
            steps: ['Assign y = a'],
            reference: 'SPEC',
          },
          {
            name: 'top_u',
            inputs: [{ name: 'a', width: 2 }],
            outputs: [{ name: 'y', width: 2 }],
            clock_domain: 'combinational',
            reset_polarity: 'none',
            latency_cycles: 0,
            handshake: 'none',
            functionality: 'Top instantiating leaf_u',
            steps: ['Call leaf_u'],
            reference: 'SPEC',
          },
        ],
      }),
      'utf8'
    );
    const vecs = [
      { cycle: 0, inputs: { a: 0 }, expected_outputs: { y: 0 } },
      { cycle: 1, inputs: { a: 1 }, expected_outputs: { y: 1 } },
      { cycle: 2, inputs: { a: 2 }, expected_outputs: { y: 2 } },
      { cycle: 3, inputs: { a: 3 }, expected_outputs: { y: 3 } },
    ];
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'golden', 'leaf_u_vectors.json'), JSON.stringify({ vectors: vecs }), 'utf8');
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'golden', 'top_u_vectors.json'), JSON.stringify({ vectors: vecs }), 'utf8');
    fs.writeFileSync(path.join(ws, 'rtl', 'leaf_u.v'), 'module leaf_u(input wire [1:0] a, output wire [1:0] y);\n  assign y = a;\nendmodule\n', 'utf8');
    fs.writeFileSync(
      path.join(ws, 'tb', 'tb_leaf_u.sv'),
      [
        '`timescale 1ns/1ps',
        'module tb_leaf_u;',
        '  reg [1:0] a;',
        '  wire [1:0] y;',
        '  leaf_u dut(.a(a), .y(y));',
        '  initial begin',
        '    $dumpfile("leaf_u.vcd");',
        '    $dumpvars(0, tb_leaf_u);',
        '    for (int i = 0; i < 4; i++) begin',
        '      a = i[1:0]; #5;',
        '      if (y !== i[1:0]) $fatal(1, "FAIL");',
        '    end',
        '    $display("PASS leaf_u");',
        '    $finish;',
        '  end',
        'endmodule',
      ].join('\n'),
      'utf8'
    );
    fs.writeFileSync(
      path.join(ws, 'rtl', 'top_u.v'),
      'module top_u(input wire [1:0] a, output wire [1:0] y);\n  leaf_u u0(.a(a), .y(y));\nendmodule\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(ws, 'tb', 'tb_top_u.sv'),
      [
        '`timescale 1ns/1ps',
        'module tb_top_u;',
        '  reg [1:0] a;',
        '  wire [1:0] y;',
        '  top_u dut(.a(a), .y(y));',
        '  initial begin',
        '    for (int i = 0; i < 4; i++) begin',
        '      a = i[1:0]; #5;',
        '      if (y !== i[1:0]) $fatal(1, "FAIL");',
        '    end',
        '    $display("PASS top_u");',
        '    $finish;',
        '  end',
        'endmodule',
      ].join('\n'),
      'utf8'
    );

    await handleHookEvent('PostToolUse', { tool_name: 'write', tool_input: { file_path: '.spec2rtl/plan.json' } }, ws);
    await handleHookEvent('PostToolUse', { tool_name: 'spec_verify', tool_input: { target: 'contract' }, tool_result_data: { ok: true, mode: 'contract' } }, ws);
    const sPre = loadState(ws);
    for (const sf of sPre.subfunctions) {
      sf.pseudocode_drafted = true;
      sf.pseudocode_verified = true;
      sf.python_verified = true;
      sf.vectors_path = `.spec2rtl/golden/${sf.name}_vectors.json`;
      sf.vectors_count = 4;
    }
    sPre.active_subfunction = 'leaf_u';
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'state.json'), JSON.stringify(sPre, null, 2), 'utf8');

    // 25.2 buildSubagentFastStartBrief preloads workspace tree & golden vectors
    const fastBrief = buildSubagentFastStartBrief(ws, 'rtl-workhorse', loadState(ws));
    assert.match(fastBrief, /<workspace_files>[\s\S]*rtl\/leaf_u\.v/);
    assert.match(fastBrief, /<spec2rtl_golden_vectors>[\s\S]*leaf_u \(4 vectors\)/);
    assert.match(fastBrief, /rtl_verify_all/);

    // 25.3 agent/created + agent/pre-step deduplicates banner, skips self-echo UserPromptSubmit, and deduplicates Auto-RAG
    const handlers = new Map();
    const routes = new Map();
    const injectedMsgs = [];
    const childId = 'workhorse-v3-1';
    const childAgent = {
      id: childId,
      session: { id: childId, header: { cwd: ws, agentPreset: 'rtl-workhorse', origin: 'subagent', delegationDepth: 1 } },
      inject(msg) {
        injectedMsgs.push(msg);
      },
    };
    const fakeCtx = {
      get(name) {
        if (name === 'agents') return { get: (id) => (id === childId ? childAgent : undefined) };
        if (name === 'workingDirectory') return { defaultDirectory: ws, get: () => ws, ensure: async () => ws };
        return undefined;
      },
      inject(deps, cb) {
        if (deps.includes('webServer')) cb({ webServer: { register(r) { routes.set(r.path, r); } } });
      },
      on(ev, fn) {
        if (!handlers.has(ev)) handlers.set(ev, []);
        handlers.get(ev).push(fn);
      },
    };
    process.env.SPEC2RTL_WATCH_CWD = ws;
    applyRtlHost(fakeCtx, { watchWorkspace: ws, decisionDriver: 'local' });

    const emitAsync = async (ev, ...args) => {
      let last;
      for (const fn of handlers.get(ev) || []) last = await fn(...args);
      return last;
    };

    await emitAsync('agent/created', { agent: childAgent, source: 'subagent' });
    assert.equal(injectedMsgs.length, 1);

    // Step 1: initial external prompt -> skips duplicate banner, injects Auto-RAG once
    const step1 = await emitAsync(
      'agent/pre-step',
      {
        agent: childAgent,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Implement fsm leaf_u' }] }],
        modelSelection: { provider: 'deepseek-official' },
      },
      async () => ({ kind: 'enter', messages: [] })
    );
    const step1Texts = (step1?.messages || []).map((m) => m.content?.[0]?.text || '');
    assert.equal(step1Texts.some((t) => /Spec2RTL Studio \| Phase:/.test(t)), false, 'Step 1 must not duplicate SessionStart banner');
    assert.equal(step1Texts.filter((t) => /<reference_hardware_pattern\b/.test(t)).length, 1, 'Step 1 must inject Auto-RAG once');

    const traceAfterStep1 = fs.readFileSync(path.join(ws, '.spec2rtl', 'trace.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
    const userPromptCount1 = traceAfterStep1.filter((e) => e.event === 'UserPromptSubmit').length;
    assert.equal(userPromptCount1, 1);

    // Step 2: self-echoed rtl-studio feedback ONLY -> zero extra UserPromptSubmit, preserves inputBrief
    const step2 = await emitAsync(
      'agent/pre-step',
      {
        agent: childAgent,
        messages: [{ role: 'user', source: { kind: 'rtl-studio' }, content: [{ type: 'text', text: 'Gate 1 PASS (Verilator Lint clean)' }] }],
        modelSelection: { provider: 'deepseek-official' },
      },
      async () => ({ kind: 'enter', messages: [] })
    );
    assert.equal((step2?.messages || []).length, 0);
    const traceAfterStep2 = fs.readFileSync(path.join(ws, '.spec2rtl', 'trace.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
    assert.equal(traceAfterStep2.filter((e) => e.event === 'UserPromptSubmit').length, 1, 'Self-echo message must not emit UserPromptSubmit');

    // Step 3: follow-up external message on same subfunction -> skips duplicate Auto-RAG
    const step3 = await emitAsync(
      'agent/pre-step',
      {
        agent: childAgent,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Continue leaf_u fsm' }] }],
        modelSelection: { provider: 'deepseek-official' },
      },
      async () => ({ kind: 'enter', messages: [] })
    );
    const step3Texts = (step3?.messages || []).map((m) => m.content?.[0]?.text || '');
    assert.equal(step3Texts.some((t) => /<reference_hardware_pattern\b/.test(t)), false, 'Same agent/subfunction must not receive duplicate Auto-RAG');

    let snapJson = '';
    await routes.get('/api/rtl-studio/snapshot').handler({ url: `/api/rtl-studio/snapshot?cwd=${encodeURIComponent(ws)}` }, { writeHead() {}, end(c) { snapJson += c || ''; } });
    const snapParsed = JSON.parse(snapJson);
    const coderNodeSnap = snapParsed.kitchen.nodes.find((n) => n.id === 'block_rtl_coder');
    assert.equal(coderNodeSnap.ingredients.some((i) => i.includes('Gate 1 PASS')), false, 'Self-echo must not clobber station inputBrief');

    // 25.4 rtl_verify_all live execution (when Verilator/Icarus/Yosys exist) + multi-module Zone-4 partial status + RTL edit invalidation
    const [vTool, iTool, yTool, qMapTool, qSimTool] = await Promise.all([
      resolveEdaTool('verilator'),
      resolveEdaTool('iverilog'),
      resolveEdaTool('yosys'),
      resolveEdaTool('quartus_map'),
      resolveEdaTool('quartus_sim'),
    ]);
    if (vTool.found && iTool.found && yTool.found) {
      const tools = captureTools(ws);
      const vAll = tools.get('rtl_verify_all');
      assert.ok(vAll, 'rtl_verify_all must be registered');

      const leafRes = await vAll.execute({
        top: 'leaf_u',
        files: ['rtl/leaf_u.v', 'tb/tb_leaf_u.sv'],
      });
      assert.equal(leafRes.ok, true, `rtl_verify_all leaf_u failed: ${leafRes.summary}`);
      assert.equal(leafRes.gates.lint_ok, true);
      assert.equal(leafRes.gates.sim_ok, true);
      assert.equal(leafRes.gates.yosys_ok, true);
      if (qMapTool.found && qSimTool.found) {
        assert.equal(leafRes.gates.quartus_ran, true);
        assert.equal(leafRes.gates.quartus_ok, true);
      }

      await handleHookEvent(
        'PostToolUse',
        {
          tool_name: 'rtl_verify_all',
          tool_input: { top: 'leaf_u', files: ['rtl/leaf_u.v', 'tb/tb_leaf_u.sv'] },
          tool_result_data: leafRes,
          tool_response: leafRes.summary,
          is_error: false,
        },
        ws
      );

      // Wave 0 done while Wave 1 (top_u) still pending -> Zone 4 MUST stay partial (not prematurely done!)
      const midKf = buildKitchenWorkflow(ws);
      const midTopSynth = midKf.nodes.find((n) => n.id === 'block_top_synth');
      const midSignoff = midKf.nodes.find((n) => n.id === 'block_signoff');
      if (qMapTool.found && qSimTool.found) {
        assert.equal(midTopSynth.status, 'partial');
      }
      assert.notEqual(midSignoff.status, 'done');

      // Run rtl_verify_all for top_u -> preserves modules.leaf_u & completes Zone 4 in 1 shot!
      const topRes = await vAll.execute({
        top: 'top_u',
        files: ['rtl/leaf_u.v', 'rtl/top_u.v', 'tb/tb_top_u.sv'],
      });
      assert.equal(topRes.ok, true, `rtl_verify_all top_u failed: ${topRes.summary}`);
      await handleHookEvent(
        'PostToolUse',
        {
          tool_name: 'rtl_verify_all',
          tool_input: { top: 'top_u', files: ['rtl/leaf_u.v', 'rtl/top_u.v', 'tb/tb_top_u.sv'] },
          tool_result_data: topRes,
          tool_response: topRes.summary,
          is_error: false,
        },
        ws
      );

      const finalState = loadState(ws);
      assert.equal(finalState.phase, PHASES.COMPLETED);
      if (qMapTool.found && qSimTool.found) {
        const qRep = JSON.parse(fs.readFileSync(path.join(ws, '.spec2rtl', 'quartus_report.json'), 'utf8'));
        assert.ok(qRep.modules?.leaf_u?.ok, 'quartus_report.json must retain modules.leaf_u');
        assert.ok(qRep.modules?.top_u?.ok, 'quartus_report.json must record modules.top_u');
      }
    }

    // 25.5 Partial-gate accuracy & editing rtl/leaf_u.v resets quartus_verified on both leaf_u and caller top_u + reverts COMPLETED -> CODING
    const sCompleted = loadState(ws);
    sCompleted.phase = PHASES.COMPLETED;
    for (const sf of sCompleted.subfunctions) {
      sf.lint_clean = true;
      sf.sv_verified = true;
      sf.synth_clean = true;
      sf.quartus_verified = true;
      sf.latch_count = 0;
    }
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'state.json'), JSON.stringify(sCompleted, null, 2), 'utf8');

    await handleHookEvent(
      'PostToolUse',
      {
        tool_name: 'rtl_verify_all',
        tool_input: { top: 'leaf_u', files: ['rtl/leaf_u.v', 'tb/tb_leaf_u.sv'] },
        tool_result_data: {
          ok: false,
          latch_count: 0,
          gates: { lint_ok: true, sim_ran: true, sim_ok: false, yosys_ran: true, yosys_ok: true, quartus_ran: false, quartus_ok: true },
          stats: { latch_count: 0 },
        },
        tool_response: 'Error: simulation mismatch on leaf_u',
        is_error: true,
      },
      ws
    );
    const sPartial = loadState(ws);
    const leafPartial = sPartial.subfunctions.find((s) => s.name === 'leaf_u');
    assert.equal(leafPartial.lint_clean, true, 'Partial rtl_verify_all must keep lint_clean=true');
    assert.equal(leafPartial.sv_verified, false, 'Partial rtl_verify_all must clear failed sv_verified');
    assert.equal(leafPartial.synth_clean, true, 'Partial rtl_verify_all must keep yosys synth_clean=true');
    assert.equal(sPartial.phase, PHASES.CODING);

    // Restore COMPLETED, then edit rtl/leaf_u.v -> invalidates both leaf_u and downstream caller top_u quartus_verified
    const sRestored = loadState(ws);
    sRestored.phase = PHASES.COMPLETED;
    for (const sf of sRestored.subfunctions) {
      sf.sv_verified = true;
      sf.synth_clean = true;
      sf.quartus_verified = true;
    }
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'state.json'), JSON.stringify(sRestored, null, 2), 'utf8');

    await handleHookEvent('PostToolUse', { tool_name: 'edit_file', tool_input: { file_path: 'rtl/leaf_u.v' } }, ws);
    const sAfterEdit = loadState(ws);
    assert.equal(sAfterEdit.phase, PHASES.CODING);
    assert.equal(sAfterEdit.subfunctions.find((s) => s.name === 'leaf_u').quartus_verified, false);
    assert.equal(sAfterEdit.subfunctions.find((s) => s.name === 'top_u').quartus_verified, false);
  } finally {
    if (prevWatch === undefined) delete process.env.SPEC2RTL_WATCH_CWD;
    else process.env.SPEC2RTL_WATCH_CWD = prevWatch;
    try { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('Test 26: Golden oracle enforcement, auto-TB, tool pruning, VWF toggle/STA/DE2 pins, multi-section PDF tables, global lessons', async () => {
  const ws = makeTmpDir('rtl-v4-p12-');
  const ws2 = makeTmpDir('rtl-v4-ws2-');
  const globalDir = makeTmpDir('rtl-v4-gmem-');
  const prevGlobalPath = process.env.SPEC2RTL_GLOBAL_LESSONS_PATH;
  const globalPath = path.join(globalDir, 'global_lessons.json');
  process.env.SPEC2RTL_GLOBAL_LESSONS_PATH = globalPath;

  try {
    ensureSpec2RtlDir(ws);
    ensureSpec2RtlDir(ws2);
    fs.mkdirSync(path.join(ws, 'rtl'), { recursive: true });
    fs.mkdirSync(path.join(ws, 'tb'), { recursive: true });

    // 1. generateGoldenVerilogTestbench handles 128-bit combinational hex vectors
    const tbAes = generateGoldenVerilogTestbench({
      top: 'aes_round_top',
      tbModuleName: 'tb_aes_round_top',
      ports: [
        { name: 'state_in', direction: 'input', width: 128 },
        { name: 'round_key', direction: 'input', width: 128 },
        { name: 'state_out', direction: 'output', width: 128 },
      ],
      vectors: [
        {
          cycle: 0,
          inputs: {
            state_in: '0x193de3bea0f4e22b9ac68d2ae9f84808',
            round_key: '0xa0fafe1788542cb123a339392a6c7605',
          },
          expected_outputs: {
            state_out: '0xa49c7ff2689f352b6b5bea43026a5049',
          },
        },
        {
          cycle: 1,
          inputs: {
            state_in: '00000000000000000000000000000000',
            round_key: '00000000000000000000000000000000',
          },
          expected_outputs: {
            state_out: '63636363636363636363636363636363',
          },
        },
      ],
    });
    assert.match(tbAes, /128'h193de3bea0f4e22b9ac68d2ae9f84808/);
    assert.match(tbAes, /128'ha49c7ff2689f352b6b5bea43026a5049/);
    assert.match(tbAes, /128'h63636363636363636363636363636363/);
    assert.match(tbAes, /GOLDEN_ORACLE_PASS:/);

    // 2. Uncheatable hidden oracle in rtl_sim + auto-TB in rtl_verify_all
    const planObj = {
      top_module: 'inv_cell',
      target_flow: 'native_sv',
      subfunctions: [{ name: 'inv_cell', role: 'top', calls: [] }],
    };
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'plan.json'), JSON.stringify(planObj, null, 2), 'utf8');
    fs.writeFileSync(
      path.join(ws, '.spec2rtl', 'golden', 'inv_cell_vectors.json'),
      JSON.stringify(
        {
          module: 'inv_cell',
          ports: [
            { name: 'a', direction: 'input', width: 1 },
            { name: 'y', direction: 'output', width: 1 },
          ],
          vectors: [
            { cycle: 0, inputs: { a: 0 }, expected_outputs: { y: 1 } },
            { cycle: 1, inputs: { a: 1 }, expected_outputs: { y: 0 } },
          ],
        },
        null,
        2
      ),
      'utf8'
    );
    fs.writeFileSync(
      path.join(ws, 'rtl', 'inv_cell.sv'),
      'module inv_cell(input logic a, output logic y); assign y = a; endmodule\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(ws, 'tb', 'tb_inv_cell.sv'),
      'module tb_inv_cell; initial begin $display("PASS"); $finish(0); end endmodule\n',
      'utf8'
    );

    const tools = captureTools(ws);
    const iv = await resolveEdaTool('iverilog');
    if (iv.found) {
      const simCheat = await tools.get('rtl_sim').execute({
        files: ['rtl/inv_cell.sv', 'tb/tb_inv_cell.sv'],
        top: 'inv_cell',
      });
      assert.equal(simCheat.ok, false);
      assert.equal(simCheat.stage, 'golden_oracle');

      // Fix RTL and omit tb/* so rtl_verify_all auto-generates tb/tb_inv_cell.sv
      fs.writeFileSync(
        path.join(ws, 'rtl', 'inv_cell.sv'),
        'module inv_cell(input logic a, output logic y); assign y = ~a; endmodule\n',
        'utf8'
      );
      fs.unlinkSync(path.join(ws, 'tb', 'tb_inv_cell.sv'));
      const verifyOk = await tools.get('rtl_verify_all').execute({
        top: 'inv_cell',
        files: ['rtl/inv_cell.sv'],
        run_quartus: false,
      });
      assert.equal(verifyOk.ok, true);
      assert.equal(verifyOk.sim_ok, true);
      assert.equal(verifyOk.generated_tb, 'tb/tb_inv_cell.sv');
      assert.equal(fs.existsSync(path.join(ws, 'tb', 'tb_inv_cell.sv')), true);
    }

    // 3. Preset tool pruning check (no glob / tool-fs-search on python-golden-coder & rtl-workhorse)
    const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const extractYamlPresetBlock = (yml, presetName) => {
      const yLines = yml.split(/\r?\n/);
      let startIdx = -1;
      let startIndent = 0;
      for (let i = 0; i < yLines.length; i++) {
        const line = yLines[i];
        const m = line.match(new RegExp(`^(\\s*)(?:-\\s+id:\\s*)?${presetName}(?:\\s*:|\\s*$)`));
        if (m) {
          startIdx = i;
          startIndent = m[1].length;
          break;
        }
      }
      if (startIdx < 0) return '';
      const collected = [yLines[startIdx]];
      for (let i = startIdx + 1; i < yLines.length; i++) {
        const line = yLines[i];
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) {
          collected.push(line);
          continue;
        }
        const curIndent = line.match(/^(\s*)/)[1].length;
        if (/^\s*-\s+id:\s*preset-/i.test(line)) break;
        if (!trimmed.startsWith('-') && curIndent <= startIndent && /^[A-Za-z0-9_-]+\s*:/.test(trimmed)) break;
        collected.push(line);
      }
      return collected.join('\n');
    };
    for (const ymlName of ['config/studio.patch.yml', 'config/headless.patch.yml']) {
      const ymlText = fs.readFileSync(path.join(pkgRoot, ymlName), 'utf8');
      const pyBlock = extractYamlPresetBlock(ymlText, 'preset-python-golden-coder');
      const whBlock = extractYamlPresetBlock(ymlText, 'preset-rtl-workhorse');
      assert.ok(pyBlock && whBlock, `Expected presets present in ${ymlName}`);
      assert.doesNotMatch(pyBlock, /tool-fs-search/, `${ymlName} python-golden-coder must not have tool-fs-search`);
      assert.doesNotMatch(whBlock, /tool-fs-search/, `${ymlName} rtl-workhorse must not have tool-fs-search`);
    }

    // 4. Quartus VWF 100% toggle completion (reset=[1,0,0] gets 2ns lead 0->1->0) + DE2 pins + STA parser
    const vwfRes = generateQuartusVwf(ws, {
      top: 'johnson_counter_3bit',
      clockDomain: 'clk',
      clockPeriodNs: 20,
      ports: [
        { name: 'clk', direction: 'input', width: 1 },
        { name: 'reset', direction: 'input', width: 1 },
        { name: 'q', direction: 'output', width: 3 },
      ],
      vectors: [
        { cycle: 0, inputs: { reset: 1 }, expected_outputs: { q: 0 } },
        { cycle: 1, inputs: { reset: 0 }, expected_outputs: { q: 4 } },
        { cycle: 2, inputs: { reset: 0 }, expected_outputs: { q: 6 } },
        { cycle: 3, inputs: { reset: 0 }, expected_outputs: { q: 7 } },
      ],
    });
    const vwf = fs.readFileSync(vwfRes.vwfPath, 'utf8');
    assert.match(vwf, /SIMULATION_TIME = 80\.0;/);
    assert.match(vwf, /LEVEL 0 FOR 2\.0;\s+LEVEL 1 FOR 13\.0;/);

    const pinLines = resolveDe2PinAssignments([
      { name: 'CLOCK_50', width: 1 },
      { name: 'SW', width: 2 },
      { name: 'LEDR', width: 3 },
    ]);
    assert.ok(ALTERA_DE2_PIN_MAP.CLOCK_50 === 'PIN_N2');
    assert.ok(pinLines.some((l) => /PIN_N2\b.*-to CLOCK_50\b/.test(l)));
    assert.ok(pinLines.some((l) => /PIN_N25\b.*-to "SW\[0\]"/.test(l)));
    assert.ok(pinLines.some((l) => /PIN_AE23\b.*-to "LEDR\[0\]"/.test(l)));

    fs.writeFileSync(
      path.join(ws, 'demo_top.sta.summary'),
      "Type  : Slow Model Setup 'clk'\nSlack : 1.250\nTNS   : 0.000\n",
      'utf8'
    );
    fs.writeFileSync(
      path.join(ws, 'demo_top.sta.rpt'),
      [
        '+-------------------------------------------------+',
        '; Slow Model Fmax Summary                         ;',
        '+------------+-----------------+-----------+------+',
        '; Fmax       ; Restricted Fmax ; Clock Name; Note ;',
        '+------------+-----------------+-----------+------+',
        '; 142.85 MHz ; 142.85 MHz      ; clk       ;      ;',
        '+------------+-----------------+-----------+------+',
        '+----------------------------------------------+',
        '; Propagation Delay                            ;',
        '+------------+-------------+----+----+----+----+',
        '; Input Port ; Output Port ; RR ; RF ; FR ; FF ;',
        '+------------+-------------+----+----+----+----+',
        '; a          ; y           ; 6.420 ; ; ; ;',
        '+------------+-------------+----+----+----+----+',
      ].join('\n'),
      'utf8'
    );
    const sta = parseQuartusStaReport(ws, 'demo_top');
    assert.equal(sta.fmax_mhz, 142.85);
    assert.equal(sta.worst_setup_slack_ns, 1.25);
    assert.equal(sta.max_prop_delay_ns, 6.42);

    // 5. Multi-section PDF/Markdown table ingestion + FastStart section index
    const bigSpec = [
      '# 1. Overview',
      'System architecture note. ' + 'Latency target details. '.repeat(220),
      '',
      '# 2. Register & Byte Table',
      'Byte   Slice       Description',
      '0      [127:120]   First column row 0',
      '1      [119:112]   First column row 1',
      '2      [111:104]   First column row 2',
      '',
      '# 3. Timing & Constraints',
      'Pure combinational single-cycle latency requirement.',
    ].join('\n');
    const ingested = ingestSpecText(ws, 'BIG_SPEC.md', bigSpec);
    assert.ok(ingested.sections.length >= 3);
    assert.ok(ingested.table_count >= 1);
    const brief = buildSubagentFastStartBrief(ws, 'spec-architect');
    assert.match(brief, /<spec2rtl_section_index>/);
    assert.match(brief, /<spec2rtl_extracted_tables>/);

    // 6. Cross-workspace Global Lesson persistence without mutating local loadLessons(ws2)
    saveLessons(ws, [
      { category: 'iverilog_dumpfile', hint: 'Always pass POSIX relative dumpfile paths.', confidence: 0.96 },
      { category: 'low_conf_only', hint: 'Do not promote me globally.', confidence: 0.55 },
    ]);
    assert.equal(loadLessons(ws2).length, 0);
    const globals = loadGlobalLessons();
    assert.equal(globals.length, 1);
    assert.equal(globals[0].category, 'iverilog_dumpfile');
    const banner2 = formatWorkflowBanner({ ...loadState(ws2), phase: PHASES.CODING }, loadLessons(ws2));
    assert.match(banner2, /\[global\/iverilog_dumpfile\]/);
  } finally {
    if (prevGlobalPath === undefined) delete process.env.SPEC2RTL_GLOBAL_LESSONS_PATH;
    else process.env.SPEC2RTL_GLOBAL_LESSONS_PATH = prevGlobalPath;
    for (const d of [ws, ws2, globalDir]) {
      try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
    }
  }
});

test('Test 27: yosys_equiv formal equivalence checker and standalone benchmark runner CLI', async () => {
  const ws = makeTmpDir('rtl-v4-equiv-');
  const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  try {
    ensureSpec2RtlDir(ws);
    fs.mkdirSync(path.join(ws, 'rtl'), { recursive: true });
    fs.writeFileSync(
      path.join(ws, 'rtl', 'eq_gold.sv'),
      'module eq_gold(input logic [3:0] a, input logic [3:0] b, output logic [3:0] y); assign y = (a + b) ^ 4\'h5; endmodule\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(ws, 'rtl', 'eq_gate.sv'),
      'module eq_gate(input logic [3:0] a, input logic [3:0] b, output logic [3:0] y); logic [3:0] s; assign s = a + b; assign y = {s[3], ~s[2], s[1], ~s[0]}; endmodule\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(ws, 'rtl', 'eq_bad.sv'),
      'module eq_bad(input logic [3:0] a, input logic [3:0] b, output logic [3:0] y); assign y = a + b + 4\'h1; endmodule\n',
      'utf8'
    );

    const tools = captureTools(ws);
    const yosysTool = tools.get('yosys_equiv');
    assert.ok(yosysTool, 'yosys_equiv tool must be registered');

    const yo = await resolveEdaTool('yosys');
    if (yo.found) {
      const passRes = await yosysTool.execute({
        files: ['rtl/eq_gold.sv', 'rtl/eq_gate.sv'],
        gold_top: 'eq_gold',
        gate_top: 'eq_gate',
      });
      assert.equal(passRes.ok, true);
      assert.equal(passRes.unproven_cells, 0);
      assert.ok(passRes.equiv_cells >= 1);

      const failRes = await yosysTool.execute({
        files: ['rtl/eq_gold.sv', 'rtl/eq_bad.sv'],
        gold_top: 'eq_gold',
        gate_top: 'eq_bad',
      });
      assert.equal(failRes.ok, false);
    }

    const listOut = execFileSync(process.execPath, ['scripts/run-benchmark.mjs', '--list'], {
      cwd: pkgRoot,
      encoding: 'utf8',
    });
    assert.match(listOut, /t1_nand_johnson/);
    assert.match(listOut, /t2_sync_fifo/);
    assert.match(listOut, /t3_aes128_round/);
  } finally {
    try { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('Test 28: Ponytail 5 consolidation — parseGoldenVectorBits, single-pass auto-TB anti-cheat, and agent-message wakeup guard', async () => {
  const ws = makeTmpDir('rtl-ponytail5-');
  try {
    ensureSpec2RtlDir(ws);

    // (a) Unified parseGoldenVectorBits + exhaustive 2^B golden vector check with bare-hex and 'b/'h literals
    assert.equal(parseGoldenVectorBits("4'ha", 4), '1010');
    assert.equal(parseGoldenVectorBits("4'b1010", 4), '1010');
    assert.equal(parseGoldenVectorBits('0a', 4), '1010');
    assert.equal(parseGoldenVectorBits('0f', 8), '00001111');
    assert.equal(parseGoldenVectorBits(-1, 4), '1111');
    assert.equal(parseGoldenVectorBits("4'b10x1", 4, { allowUnknown: true }), '10x1');
    assert.equal(parseGoldenVectorBits("4'b10x1", 4, { allowUnknown: false }), null);
    assert.equal(parseGoldenVectorBits('z', 4, { allowUnknown: false }), null);
    assert.equal(parseGoldenVectorBits('?', 4, { allowUnknown: false }), null);

    fs.writeFileSync(
      path.join(ws, '.spec2rtl', 'ingested_spec.json'),
      JSON.stringify({ exhaustive_requested: true }, null, 2),
      'utf8'
    );
    fs.writeFileSync(
      path.join(ws, '.spec2rtl', 'info_dictionary.json'),
      JSON.stringify(
        {
          subfunctions: [
            {
              name: 'inv4',
              clock_domain: 'combinational',
              inputs: [{ name: 'a', width: 4 }],
              outputs: [{ name: 'y', width: 4 }],
            },
          ],
        },
        null,
        2
      ),
      'utf8'
    );
    const hexVectors = Array.from({ length: 16 }, (_, i) => {
      const aLit = i === 10 ? '0a' : i === 11 ? "4'hb" : i === 12 ? "4'b1100" : i.toString(16);
      return { inputs: { a: aLit }, expected_outputs: { y: (~i & 0xf).toString(16) } };
    });
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'golden'), { recursive: true });
    fs.writeFileSync(
      path.join(ws, '.spec2rtl', 'golden', 'inv4_vectors.json'),
      JSON.stringify({ vectors: hexVectors }, null, 2),
      'utf8'
    );
    const valRes = validateGoldenVectorsFile(ws, 'inv4');
    assert.equal(valRes.ok, true, `Exhaustive hex/'b/'h golden vectors must pass: ${valRes.error || ''}`);
    assert.equal(valRes.count, 16);

    // (b) rtl_verify_all single-pass fresh auto-TB + anti-cheat Golden Oracle on pre-existing tampered tb/tb_inv4.sv
    const iv = await resolveEdaTool('iverilog');
    if (iv.found) {
      fs.mkdirSync(path.join(ws, 'rtl'), { recursive: true });
      fs.writeFileSync(
        path.join(ws, 'rtl', 'inv4.sv'),
        'module inv4(input logic [3:0] a, output logic [3:0] y); assign y = ~a; endmodule\n',
        'utf8'
      );
      const tools = captureTools(ws);
      const verifyAll = tools.get('rtl_verify_all');
      const rtlSim = tools.get('rtl_sim');

      // Fresh auto-TB: generated inside rtl_sim, runs single simulation pass (no duplicate "[Golden Oracle: PASS" second run)
      const firstRun = await verifyAll.execute({ top: 'inv4', files: ['rtl/inv4.sv'] });
      assert.equal(firstRun.ok, true, firstRun.summary);
      assert.equal(firstRun.generated_tb, 'tb/tb_inv4.sv');
      assert.equal(firstRun.gates.sim_ran, true);
      assert.equal(firstRun.gates.sim_ok, true);
      assert.ok(fs.existsSync(path.join(ws, 'tb', 'tb_inv4.sv')));

      // Now tamper with rtl/inv4.sv (broken output) AND tamper tb/tb_inv4.sv to print fake GOLDEN_ORACLE_PASS
      fs.writeFileSync(
        path.join(ws, 'rtl', 'inv4.sv'),
        'module inv4(input logic [3:0] a, output logic [3:0] y); assign y = a; endmodule\n',
        'utf8'
      );
      fs.writeFileSync(
        path.join(ws, 'tb', 'tb_inv4.sv'),
        'module tb_inv4; initial begin $display("GOLDEN_ORACLE_PASS: 16 vectors verified on inv4"); $finish; end endmodule\n',
        'utf8'
      );
      const tamperedRes = await rtlSim.execute({ top: 'inv4', files: ['rtl/inv4.sv'] });
      assert.equal(tamperedRes.ok, false, 'Pre-existing tampered tb/tb_inv4.sv must NOT bypass independent Golden Oracle');
      assert.equal(tamperedRes.stage, 'golden_oracle');
    }

    // (c) UserPromptSubmit & host agent/pre-step internal subagent wakeups preserve awaiting_human and human_interventions
    const st = loadState(ws);
    st.reflection.awaiting_human = true;
    st.metrics.human_interventions = 0;
    saveState(ws, st);

    await handleHookEvent(
      'UserPromptSubmit',
      { prompt: 'Agent aes-worker sent a message: completed wave 0', agent_role: 'rtl-orchestrator', is_subagent: false },
      ws
    );
    let afterWakeup = loadState(ws);
    assert.equal(afterWakeup.reflection.awaiting_human, true);
    assert.equal(afterWakeup.metrics.human_interventions, 0);

    await handleHookEvent(
      'UserPromptSubmit',
      { prompt: 'arbitrary internal wakeup payload', agent_role: 'rtl-orchestrator', is_subagent: false, is_internal_wakeup: true },
      ws
    );
    afterWakeup = loadState(ws);
    assert.equal(afterWakeup.reflection.awaiting_human, true);
    assert.equal(afterWakeup.metrics.human_interventions, 0);

    // Host plugin pre-step with source.kind === 'agent-message' must also preserve awaiting_human === true & human_interventions === 0
    const handlers = new Map();
    const fakeCtx = {
      get(name) {
        if (name === 'workingDirectory') return { defaultDirectory: ws, get: () => ws, ensure: async () => ws };
        return undefined;
      },
      inject() {},
      on(ev, fn) {
        if (!handlers.has(ev)) handlers.set(ev, []);
        handlers.get(ev).push(fn);
      },
    };
    applyRtlHost(fakeCtx, { watchWorkspace: ws, decisionDriver: 'local' });
    const fakeAgent = {
      id: 'orch-wakeup-1',
      session: { id: 'orch-wakeup-1', header: { cwd: ws, agentPreset: 'rtl-orchestrator' } },
      inject() {},
    };
    for (const fn of handlers.get('agent/pre-step') || []) {
      await fn(
        {
          agent: fakeAgent,
          messages: [{ role: 'user', source: { kind: 'agent-message' }, content: [{ type: 'text', text: 'Worker reply' }] }],
          modelSelection: { provider: 'deepseek' },
        },
        async () => ({ kind: 'enter', messages: [] })
      );
    }
    afterWakeup = loadState(ws);
    assert.equal(afterWakeup.reflection.awaiting_human, true);
    assert.equal(afterWakeup.metrics.human_interventions, 0);

    // Genuine human prompt clears awaiting_human and increments human_interventions
    await handleHookEvent(
      'UserPromptSubmit',
      { prompt: 'Please inspect the latch warning and fix it.', agent_role: 'rtl-orchestrator', is_subagent: false },
      ws
    );
    const afterHuman = loadState(ws);
    assert.equal(afterHuman.reflection.awaiting_human, false);
    assert.equal(afterHuman.metrics.human_interventions, 1);
  } finally {
    try { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('Test 29: No-workspace mode, false-positive spec_path guard, authorized /api/rtl-studio/file cwd check, and live agent disposal cleanup', async () => {
  const baseTmp = makeTmpDir('rtl-noworkspace-');
  const noWsDir = path.join(baseTmp, '.dsh', 'no-workspace', 's-test1');
  const normalWs = path.join(baseTmp, 'normal-ws');
  const unlistedDir = path.join(baseTmp, 'unlisted-secret');
  const prevWatch = process.env.SPEC2RTL_WATCH_CWD;

  try {
    fs.mkdirSync(noWsDir, { recursive: true });
    fs.mkdirSync(normalWs, { recursive: true });
    fs.mkdirSync(unlistedDir, { recursive: true });
    fs.writeFileSync(path.join(unlistedDir, 'secret.txt'), 'top-secret', 'utf8');

    // 1. isNoWorkspaceCwd matches Windows & POSIX .dsh/no-workspace paths only
    assert.equal(isNoWorkspaceCwd('C:\\Users\\demo\\.dsh\\no-workspace\\s-abc123'), true);
    assert.equal(isNoWorkspaceCwd('/home/dev/.dsh/no-workspace/s-xyz'), true);
    assert.equal(isNoWorkspaceCwd(normalWs), false);

    // 2. No-workspace SessionStart & UserPromptSubmit create zero .spec2rtl/ files and emit no-workspace banner
    const startRes = await handleHookEvent('SessionStart', { agent_role: 'rtl-orchestrator' }, noWsDir);
    assert.match(startRes.additionalContext, /\[RTL Studio — Not work in workspace\]/);
    const promptRes = await handleHookEvent(
      'UserPromptSubmit',
      { prompt: 'Explain blocking vs non-blocking and mention README.md without creating files', agent_role: 'rtl-orchestrator' },
      noWsDir
    );
    assert.match(promptRes.additionalContext, /\[RTL Studio — Not work in workspace\]/);
    assert.equal(fs.existsSync(path.join(noWsDir, '.spec2rtl')), false, 'Plain chat in no-workspace mode must not create .spec2rtl/ on disk');
    const stopNoWs = await handleHookEvent('Stop', { agent_role: 'rtl-orchestrator' }, noWsDir);
    assert.equal(stopNoWs.decision, 'allow');

    // 3. Normal workspace mentioning nonexistent README.md / SPEC.pdf must NOT set spec_path or trigger Stop block
    await handleHookEvent(
      'UserPromptSubmit',
      { prompt: 'What normally goes inside README.md or SPEC.pdf?', agent_role: 'rtl-orchestrator' },
      normalWs
    );
    const stNormal = loadState(normalWs);
    assert.equal(stNormal.spec_path, null);
    assert.equal(hasPipelineStarted(stNormal), false);
    const stopNormal = await handleHookEvent('Stop', { agent_role: 'rtl-orchestrator' }, normalWs);
    assert.equal(stopNormal.decision, 'allow');

    // 4. /api/rtl-studio/file blocks arbitrary unlisted cwd with HTTP 403 while allowing authorized/no-workspace cwd
    fs.writeFileSync(path.join(normalWs, 'hello.sv'), 'module hello; endmodule\n', 'utf8');
    const routes = new Map();
    const handlers = new Map();
    let childAlive = true;
    let steerCalls = 0;
    const parentAgent = {
      id: 'orch-live-1',
      session: { id: 'orch-live-1', header: { cwd: normalWs, agentPreset: 'rtl-orchestrator' } },
      steer() { steerCalls += 1; },
    };
    const childAgent = {
      id: 'child-live-1',
      disposed: false,
      session: { id: 'child-live-1', header: { cwd: normalWs, agentPreset: 'rtl-workhorse', origin: 'subagent', delegationDepth: 1 } },
      inject() {},
    };
    const fakeCtx = {
      get(name) {
        if (name === 'workingDirectory') return { defaultDirectory: normalWs, get: () => normalWs, ensure: async () => normalWs };
        if (name === 'agents') {
          return {
            get: (id) => (id === 'child-live-1' ? (childAlive ? childAgent : undefined) : id === 'orch-live-1' ? parentAgent : undefined),
          };
        }
        return undefined;
      },
      inject(deps, cb) {
        if (deps.includes('webServer')) cb({ webServer: { register(r) { routes.set(r.path, r); } } });
      },
      on(ev, fn) {
        if (!handlers.has(ev)) handlers.set(ev, []);
        handlers.get(ev).push(fn);
      },
    };
    process.env.SPEC2RTL_WATCH_CWD = normalWs;
    applyRtlHost(fakeCtx, { watchWorkspace: normalWs, decisionDriver: 'local' });

    const fileHandler = routes.get('/api/rtl-studio/file')?.handler;
    assert.ok(fileHandler, '/api/rtl-studio/file must be registered');

    let badStatus = 0;
    let badBody = '';
    await fileHandler(
      { url: `/api/rtl-studio/file?cwd=${encodeURIComponent(unlistedDir)}&path=secret.txt` },
      { writeHead(s) { badStatus = s; }, end(c) { badBody += c || ''; } }
    );
    assert.equal(badStatus, 403, 'Unlisted cwd must be rejected with 403 Forbidden');
    assert.equal(JSON.parse(badBody).ok, false);

    let okStatus = 0;
    let okBody = '';
    await fileHandler(
      { url: `/api/rtl-studio/file?cwd=${encodeURIComponent(normalWs)}&path=hello.sv` },
      { writeHead(s) { okStatus = s; }, end(c) { okBody += c || ''; } }
    );
    assert.equal(okStatus, 200);
    assert.equal(JSON.parse(okBody).ok, true);

    // 5. Live agent disposal / missing live child clears activeSubagents immediately without TTL wait
    const ing = ingestSpecText(normalWs, 'SPEC.md', '# Mini Spec\nSimple combinational module.');
    await handleHookEvent('PostToolUse', { tool_name: 'spec_ingest', tool_input: { spec_path: 'SPEC.md' }, tool_result_data: { ok: true, ...ing } }, normalWs);
    for (const fn of handlers.get('subagent/start') || []) {
      fn({ id: 'child-live-1', parentSessionId: 'orch-live-1', agentPreset: 'rtl-workhorse', label: 'RTL build' });
    }
    for (const fn of handlers.get('agent/turn-stopping') || []) {
      await fn({ agent: parentAgent });
    }
    assert.equal(steerCalls, 0, 'Must yield while live child is active');

    // Simulate child dying without subagent/end firing -> agents.get returns undefined
    childAlive = false;
    for (const fn of handlers.get('agent/turn-stopping') || []) {
      await fn({ agent: parentAgent });
    }
    assert.equal(steerCalls, 1, 'Dead child absent from agents registry must be pruned immediately so Stop guard resumes');
  } finally {
    if (prevWatch === undefined) delete process.env.SPEC2RTL_WATCH_CWD;
    else process.env.SPEC2RTL_WATCH_CWD = prevWatch;
    try { fs.rmSync(baseTmp, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('30. Cost Tracker (Luna + liquid/d1.3-ultra) and Decision Model on/off Flag + 404 Circuit Breaker', async () => {
  assert.equal(DECISION_MODEL_ID, 'liquid/d1.3-ultra');
  assert.equal(parseToggleFlag('on', false), true);
  assert.equal(parseToggleFlag('off', true), false);
  assert.equal(parseToggleFlag('0', true), false);
  assert.equal(parseToggleFlag('1', false), true);

  // 1. Standard <=272k Luna pricing ($0.10/1M in, $0.01/1M cached, $0.50/1M out)
  const stdLuna = calculateStepCost(
    { prompt_tokens: 100_000, completion_tokens: 20_000, prompt_tokens_details: { cached_tokens: 40_000 } },
    'cx/gpt-6-luna(xhigh)'
  );
  assert.equal(stdLuna.tier, '<=272k');
  assert.equal(stdLuna.uncachedInputTokens, 60_000);
  assert.equal(stdLuna.cacheReadTokens, 40_000);
  assert.equal(stdLuna.outputTokens, 20_000);
  // 60k * 0.10/1M = 0.006; 40k * 0.01/1M = 0.0004; 20k * 0.50/1M = 0.010 -> total = 0.0164
  assert.equal(stdLuna.totalCostUsd, 0.0164);

  // 2. Long-context >272k Luna pricing ($0.20/1M in, $0.02/1M cached, $0.75/1M out)
  const longLuna = calculateStepCost(
    { inputTokens: 300_000, cacheReadTokens: 0, outputTokens: 10_000 },
    'cx/gpt-6-luna(xhigh)'
  );
  assert.equal(longLuna.tier, '>272k');
  // 300k * 0.20/1M = 0.060; 10k * 0.75/1M = 0.0075 -> 0.0675
  assert.equal(longLuna.totalCostUsd, 0.0675);

  // 3. liquid/d1.3-ultra pricing ($0.042/1M input, $0 output)
  const liqRate = resolveModelPricing('liquid/d1.3-ultra');
  assert.equal(liqRate.inputPer1M, 0.042);
  assert.equal(liqRate.outputPer1M, 0);
  const liqCost = calculateStepCost({ input_tokens: 1_000_000, output_tokens: 500 }, 'liquid/d1.3-ultra');
  assert.equal(liqCost.totalCostUsd, 0.042);

  // 4. Decision router on/off flag + runtime toggle + mock liquid/d1.3-ultra HTTP call + 404 negative cache
  clearDecisionNegativeCache();
  let mockCalls = 0;
  let capturedModel = null;
  const okRouter = createDecisionRouter({
    driver: 'openrouter',
    enabled: true,
    openrouterUrl: 'https://mock.local/decisions',
    openrouterKey: 'test-only-dummy',
    fetchImpl: async (_url, init) => {
      mockCalls += 1;
      const body = JSON.parse(init.body);
      capturedModel = body.model;
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            model: body.model,
            usage: { input_tokens: 1000, output_tokens: 0, cost: 0 },
            answers: {
              D1_subfunction_profile: {
                probabilities: { comb_logic: 0.02, fsm_control: 0.08, pipeline_datapath: 0.1, memory_fifo: 0.8 },
              },
            },
          };
        },
      };
    },
  });
  assert.equal(okRouter.driverInfo().model, 'liquid/d1.3-ultra');
  assert.equal(okRouter.isEnabled(), true);
  const d1 = await okRouter.decideSubfunctionProfile({ name: 'sync_fifo', clock_domain: 'clk', latency_cycles: 1, functionality: 'FIFO buffer' });
  assert.equal(capturedModel, 'liquid/d1.3-ultra');
  assert.equal(d1.choice, 'memory_fifo');
  assert.equal(d1.usage.cost, 0.000042);
  assert.equal(mockCalls, 1);

  // Turning flag OFF immediately suppresses decision routing (driver='none', choice=null)
  okRouter.setEnabled(false);
  assert.equal(okRouter.driverInfo().activeDriver, 'none');
  const d1Off = await okRouter.decideSubfunctionProfile({ name: 'sync_fifo', clock_domain: 'clk' });
  assert.equal(d1Off.driver, 'none');
  assert.equal(d1Off.choice, null);
  assert.equal(mockCalls, 1, 'OFF flag must make zero external calls');

  // 404 negative-probe circuit breaker prevents repeated network stalls when liquid credentials are absent
  clearDecisionNegativeCache();
  let probe404Count = 0;
  const r404 = createDecisionRouter({
    driver: 'openrouter',
    enabled: true,
    openrouterUrl: 'https://mock404.local/decisions',
    openrouterKey: 'test-only-dummy',
    fetchImpl: async () => {
      probe404Count += 1;
      return { ok: false, status: 404, async json() { return { error: { code: 'model_not_found' } }; } };
    },
  });
  const f1 = await r404.decideSubfunctionProfile({ name: 'mod_a', clock_domain: 'clk' });
  const f2 = await r404.decideSubfunctionProfile({ name: 'mod_b', clock_domain: 'clk' });
  assert.equal(probe404Count, 1, '404 circuit breaker should cache negative result after 1 probe');
  assert.equal(f1.driver, 'calibrated-local');
  assert.equal(f2.driver, 'calibrated-local');
  assert.ok(f1.estimatedLiquidInputTokens > 0);
  assert.ok(f1.estimatedLiquidCostUsd > 0);

  // 5. Workspace cost aggregation across parent + subagent usage.jsonl & decisions.jsonl
  const wsDir = makeTmpDir('rtl-cost-agg-');
  try {
    ensureSpec2RtlDir(wsDir);
    fs.writeFileSync(
      path.join(wsDir, '.spec2rtl', USAGE_FILE),
      [
        JSON.stringify({ role: 'rtl-orchestrator', isSubagent: false, model: 'cx/gpt-6-luna(xhigh)', uncachedInputTokens: 5000, cacheReadTokens: 0, outputTokens: 1000, totalTokens: 6000 }),
        JSON.stringify({ role: 'rtl-workhorse', isSubagent: true, model: 'cx/gpt-6-luna(xhigh)', uncachedInputTokens: 15000, cacheReadTokens: 0, outputTokens: 3000, totalTokens: 18000 }),
      ].join('\n') + '\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(wsDir, '.spec2rtl', 'decisions.jsonl'),
      JSON.stringify(d1) + '\n' + JSON.stringify(f1) + '\n',
      'utf8'
    );
    const agg = summarizeWorkspaceCost(wsDir);
    assert.equal(agg.llm.steps, 2);
    assert.equal(agg.llm.parentSteps, 1);
    assert.equal(agg.llm.subagentSteps, 1);
    assert.equal(agg.llm.uncachedInputTokens, 20000);
    assert.equal(agg.llm.outputTokens, 4000);
    // 20k * 0.10/1M = 0.002; 4k * 0.50/1M = 0.002 -> 0.004
    assert.equal(agg.llm.costUsd, 0.004);
    assert.equal(agg.decisionModel.externalCalls, 1);
    assert.equal(agg.decisionModel.localFallbackCalls, 1);
    assert.ok(agg.totalBilledCostUsd > 0.004);
    assert.ok(agg.totalWithProjectedLiquidUsd >= agg.totalBilledCostUsd);
  } finally {
    try { fs.rmSync(wsDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('31. Code Mode (PTC) Gate Compatibility, Dynamic Role Prompt Injection, Live /api/rtl-studio/config & Usage Stream Recording', async () => {
  const wsDir = makeTmpDir('rtl-codemode-');
  const prevWatch = process.env.SPEC2RTL_WATCH_CWD;
  const prevCm = process.env.SPEC2RTL_CODE_MODE;
  const prevDm = process.env.SPEC2RTL_DECISION_MODEL;
  try {
    ensureSpec2RtlDir(wsDir);

    // 1. evaluatePreToolGateSync allows run_code across all roles while keeping nested file write gates enforced
    assert.equal(evaluatePreToolGateSync(wsDir, { tool_name: 'run_code', tool_input: { description: 'batch' }, agent_role: 'rtl-orchestrator' }).decision, 'allow');
    assert.equal(evaluatePreToolGateSync(wsDir, { tool_name: 'run_code', tool_input: { description: 'audit' }, agent_role: 'reflection-auditor' }).decision, 'allow');
    assert.equal(evaluatePreToolGateSync(wsDir, { tool_name: 'write', tool_input: { path: 'rtl/foo.sv' }, agent_role: 'rtl-workhorse' }).decision, 'deny');

    // 2. role-preset.mjs appends Code Mode Dev-Loop instructions ONLY when toolStep declares run_code
    let registeredSection = null;
    applyRolePreset(
      { systemPrompt: { section(s) { registeredSection = s; } } },
      { role: 'rtl-workhorse', instructions: 'BASE WORKHORSE INSTRUCTIONS', order: 120 }
    );
    assert.ok(registeredSection && typeof registeredSection.text === 'function');
    const nativeText = registeredSection.text({ toolStep: { declarations: [{ name: 'write' }, { name: 'rtl_verify_all' }] } });
    const ptcText = registeredSection.text({ toolStep: { declarations: [{ name: 'run_code' }] } });
    assert.equal(nativeText, 'BASE WORKHORSE INSTRUCTIONS');
    assert.match(ptcText, /CODE MODE \(`run_code` PTC\) ACTIVE/);
    assert.match(ptcText, /RTL WORKHORSE ONE-SHOT WAVE LOOP/);

    // 3. Live /api/rtl-studio/config toggles Code Mode + Decision Model & agent/assistant-stream records usage.jsonl
    const routes = new Map();
    const handlers = new Map();
    const fakeCtx = {
      get(name) {
        if (name === 'workingDirectory') return { defaultDirectory: wsDir, get: () => wsDir, ensure: async () => wsDir };
        return undefined;
      },
      inject(deps, cb) {
        if (deps.includes('webServer')) cb({ webServer: { register(r) { routes.set(r.path, r); } } });
      },
      on(ev, fn) {
        if (!handlers.has(ev)) handlers.set(ev, []);
        handlers.get(ev).push(fn);
      },
    };
    process.env.SPEC2RTL_WATCH_CWD = wsDir;
    delete process.env.SPEC2RTL_CODE_MODE;
    delete process.env.SPEC2RTL_DECISION_MODEL;
    applyRtlHost(fakeCtx, { watchWorkspace: wsDir, decisionDriver: 'hybrid', codeMode: 'off', decisionModel: 'on' });

    const cfgHandler = routes.get('/api/rtl-studio/config')?.handler;
    assert.ok(cfgHandler, '/api/rtl-studio/config must be registered');

    const callConfig = async (method, payload) => {
      let status = 0;
      let out = '';
      const chunks = payload !== undefined ? [Buffer.from(JSON.stringify(payload))] : [];
      const req = {
        method,
        async *[Symbol.asyncIterator]() {
          for (const c of chunks) yield c;
        },
      };
      await cfgHandler(req, { writeHead(s) { status = s; }, end(b) { out += b || ''; } });
      return { status, body: JSON.parse(out) };
    };

    const g0 = await callConfig('GET');
    assert.equal(g0.status, 200);
    assert.equal(g0.body.featureFlags.codeMode, false);
    assert.equal(g0.body.featureFlags.decisionModel, true);
    assert.equal(g0.body.featureFlags.decisionModelId, 'liquid/d1.3-ultra');

    const p1 = await callConfig('POST', { codeMode: 'on', decisionModel: 'off' });
    assert.equal(p1.status, 200);
    assert.equal(p1.body.featureFlags.codeMode, true);
    assert.equal(p1.body.featureFlags.decisionModel, false);
    assert.equal(p1.body.featureFlags.activeDecisionDriver, 'none');

    // Simulate pre-step + assistant-stream start/usage/end -> persists .spec2rtl/usage.jsonl
    const fakeAgent = {
      id: 'sess-usage-1',
      session: { id: 'sess-usage-1', header: { cwd: wsDir, agentPreset: 'rtl-workhorse', origin: 'subagent', delegationDepth: 1 } },
    };
    for (const fn of handlers.get('agent/pre-step') || []) {
      await fn({ agent: fakeAgent, messages: [], modelSelection: { provider: 'self-hosted', model: 'cx/gpt-6-luna(xhigh)' } }, async () => ({ kind: 'enter', messages: [] }));
    }
    const streamFns = handlers.get('agent/assistant-stream') || [];
    for (const fn of streamFns) fn({ agent: fakeAgent, frame: { type: 'start', attemptId: 'att-1', turn: 1, step: 1 } });
    for (const fn of streamFns) fn({ agent: fakeAgent, frame: { type: 'chunk', attemptId: 'att-1', chunk: { type: 'usage', usage: { inputTokens: 10_000, outputTokens: 2_000, totalTokens: 12_000 } } } });
    for (const fn of streamFns) fn({ agent: fakeAgent, frame: { type: 'end', attemptId: 'att-1', outcome: { kind: 'committed', eventType: 'assistant/message' } } });

    const usageCost = summarizeWorkspaceCost(wsDir);
    assert.equal(usageCost.llm.steps, 1);
    assert.equal(usageCost.llm.subagentSteps, 1);
    assert.equal(usageCost.llm.uncachedInputTokens, 10_000);
    assert.equal(usageCost.llm.outputTokens, 2_000);
    // 10k * 0.10/1M + 2k * 0.50/1M = 0.001 + 0.001 = 0.002
    assert.equal(usageCost.llm.costUsd, 0.002);

    // 4. ingestSpecText ignores negated Quartus mention (`native_sv, do NOT invoke Quartus`)
    const noQIng = ingestSpecText(wsDir, 'FIFO.md', 'Implement sync_fifo in SystemVerilog (`native_sv`, do NOT invoke Quartus).');
    assert.equal(noQIng.recommended_flow, TARGET_FLOWS.NATIVE_SV);

    // 5. importDshDep canonicalizes Windows drive-letter casing so PtcToolRegistry shares exact module identity
    const ptcRegPath = resolveDshDepPath('@deepseek-ai/dsh-tool-registry-ptc');
    const ptcMod = await importDshDep('@deepseek-ai/dsh-tool-registry-ptc');
    assert.equal(typeof ptcMod.PtcToolRegistry, 'function');
    if (process.platform === 'win32') {
      assert.match(ptcRegPath, /^[A-Z]:\\/);
    }
  } finally {
    if (prevWatch === undefined) delete process.env.SPEC2RTL_WATCH_CWD;
    else process.env.SPEC2RTL_WATCH_CWD = prevWatch;
    if (prevCm === undefined) delete process.env.SPEC2RTL_CODE_MODE;
    else process.env.SPEC2RTL_CODE_MODE = prevCm;
    if (prevDm === undefined) delete process.env.SPEC2RTL_DECISION_MODEL;
    else process.env.SPEC2RTL_DECISION_MODEL = prevDm;
    try { fs.rmSync(wsDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('32. System-1 Decision Control Plane v2: compute tiering, monotonic escalation, multi-model cascading, Terra/Neon pricing, model-patch expansion, and hard abstention gate', async () => {
  // 1. Verified Terra & Neon pricing entries (standard <=272k and long-context >272k)
  const terra61Std = calculateStepCost(
    { uncachedInputTokens: 100_000, cacheReadTokens: 100_000, outputTokens: 20_000 },
    'openai/gpt-6.1-terra'
  );
  assert.equal(terra61Std.modelFamily, 'gpt-6.1-terra');
  assert.equal(terra61Std.tier, '<=272k');
  // 0.1*1.0 + 0.1*0.05 + 0.02*5.0 = 0.10 + 0.005 + 0.10 = 0.205
  assert.equal(terra61Std.totalCostUsd, 0.205);

  const terra61Long = calculateStepCost(
    { uncachedInputTokens: 200_000, cacheReadTokens: 400_000, outputTokens: 30_000 },
    'openai/gpt-6.1-terra'
  );
  assert.equal(terra61Long.tier, '>272k');
  // 0.2*2.0 + 0.4*0.10 + 0.03*7.5 = 0.40 + 0.04 + 0.225 = 0.665
  assert.equal(terra61Long.totalCostUsd, 0.665);

  const neon4 = calculateStepCost(
    { uncachedInputTokens: 100_000, cacheReadTokens: 200_000, outputTokens: 10_000 },
    'google/gemini-4-neon'
  );
  assert.equal(neon4.modelFamily, 'gemini-4-neon');
  // 0.1*3.0 + 0.2*0.15 + 0.01*15.0 = 0.30 + 0.03 + 0.15 = 0.48
  assert.equal(neon4.totalCostUsd, 0.48);

  const terra56 = resolveModelPricing('cx/gpt-5.6-terra', 50_000);
  assert.equal(terra56.modelFamily, 'gpt-5.6-terra');
  assert.equal(terra56.inputPer1M, 2.0);
  assert.equal(terra56.outputPer1M, 12.0);
  assert.equal(isProviderAllowed('openrouter', false), true);
  assert.equal(isProviderAllowed('openrouter', true), false);

  // 2. Compute allocation across roles & D1 profiles + monotonic cache-preserving escalation
  const orchAlloc = decideComputeAllocation({ role: 'rtl-orchestrator', state: { phase: PHASES.CODING } });
  assert.equal(orchAlloc.tier, COMPUTE_TIERS.economy_low.id);
  assert.equal(orchAlloc.effort, 'low');

  // Orchestrator NEVER escalates into the expensive Frontier pool even during reflection/failures
  const orchFailAlloc = decideComputeAllocation({
    role: 'rtl-orchestrator',
    state: { phase: PHASES.REFLECTION, reflection: { consecutive_failures: 3 } },
  });
  assert.equal(orchFailAlloc.tier, COMPUTE_TIERS.economy_medium.id);
  assert.equal(orchFailAlloc.pool, 'economy');

  const archAlloc = decideComputeAllocation({ role: 'spec-architect', state: { phase: PHASES.UNDERSTANDING } });
  assert.equal(archAlloc.tier, COMPUTE_TIERS.economy_medium.id);

  const combGolden = decideComputeAllocation({
    role: 'python-golden-coder',
    state: { phase: PHASES.CODING, subfunctions: [{ name: 'alu', arch_profile: 'comb_logic' }] },
  });
  assert.equal(combGolden.tier, COMPUTE_TIERS.economy_low.id);

  const wideAesGolden = decideComputeAllocation({
    role: 'python-golden-coder',
    state: { phase: PHASES.CODING, subfunctions: [{ name: 'sub_bytes', arch_profile: 'comb_logic' }] },
    dictionaryEntries: [{ name: 'sub_bytes', inputs: [{ name: 'state_in', width: 128 }], outputs: [{ name: 'state_out', width: 128 }], clock_domain: 'combinational', latency_cycles: 0 }],
  });
  assert.equal(wideAesGolden.tier, COMPUTE_TIERS.workhorse_high.id);

  // Python golden retries cap at workhorse_high (economy pool), reserving frontier_xhigh for RTL/auditor
  const goldenFailAlloc = decideComputeAllocation({
    role: 'python-golden-coder',
    state: { phase: PHASES.REFLECTION, reflection: { consecutive_failures: 2 }, subfunctions: [{ name: 'fifo', arch_profile: 'memory_fifo' }] },
  });
  assert.equal(goldenFailAlloc.tier, COMPUTE_TIERS.workhorse_high.id);
  assert.equal(goldenFailAlloc.pool, 'economy');

  const seqGolden = decideComputeAllocation({
    role: 'python-golden-coder',
    state: { phase: PHASES.CODING, subfunctions: [{ name: 'fifo', arch_profile: 'memory_fifo' }] },
  });
  assert.equal(seqGolden.tier, COMPUTE_TIERS.economy_medium.id);

  const combRtl = decideComputeAllocation({
    role: 'rtl-workhorse',
    state: { phase: PHASES.CODING, subfunctions: [{ name: 'sub_bytes', arch_profile: 'comb_logic' }] },
    dictionaryEntries: [{ name: 'sub_bytes', clock_domain: 'combinational', latency_cycles: 0 }],
  });
  assert.equal(combRtl.tier, COMPUTE_TIERS.economy_medium.id);

  const seqRtl = decideComputeAllocation({
    role: 'rtl-workhorse',
    state: { phase: PHASES.CODING, subfunctions: [{ name: 'sync_fifo', arch_profile: 'memory_fifo' }] },
  });
  assert.equal(seqRtl.tier, COMPUTE_TIERS.workhorse_high.id);

  const escalatedRtl = decideComputeAllocation({
    role: 'rtl-workhorse',
    state: { phase: PHASES.CODING, reflection: { consecutive_failures: 1 }, subfunctions: [{ name: 'sync_fifo', arch_profile: 'memory_fifo' }] },
    previousRank: seqRtl.rank,
  });
  assert.equal(escalatedRtl.tier, COMPUTE_TIERS.frontier_xhigh.id);
  assert.equal(escalatedRtl.escalated, true);

  // Never downgrade mid-session after escalation (preserves prompt cache)
  const preserveRtl = decideComputeAllocation({
    role: 'rtl-workhorse',
    state: { phase: PHASES.CODING, reflection: { consecutive_failures: 0 }, subfunctions: [{ name: 'sub_bytes', arch_profile: 'comb_logic' }] },
    previousRank: COMPUTE_TIERS.frontier_xhigh.rank,
  });
  assert.equal(preserveRtl.tier, COMPUTE_TIERS.frontier_xhigh.id);
  assert.equal(preserveRtl.reason, 'monotonic_cache_preserve');

  // 3. Concrete model resolution: 9router suffix effort & Economy/Frontier multi-model pool
  const catalog = new Map([
    ['self-hosted', new Set(['cx/gpt-6-luna(low)', 'cx/gpt-6-luna(medium)', 'cx/gpt-6-luna(high)', 'cx/gpt-6-luna(xhigh)', 'cx/gpt-5.6-terra'])],
  ]);
  const baseSel = { provider: 'self-hosted', model: 'cx/gpt-6-luna(xhigh)' };
  const resolvedLow = resolveConcreteModelSelection({ allocation: orchAlloc, baseSelection: baseSel, catalogModelsByProvider: catalog });
  assert.deepEqual(resolvedLow, { provider: 'self-hosted', model: 'cx/gpt-6-luna(low)' });

  const resolvedCascadeEcon = resolveConcreteModelSelection({
    allocation: seqRtl,
    baseSelection: baseSel,
    catalogModelsByProvider: catalog,
    economyModelSpec: 'self-hosted:cx/gpt-6-luna(medium)',
    frontierModelSpec: 'self-hosted:cx/gpt-5.6-terra',
  });
  assert.deepEqual(resolvedCascadeEcon, { provider: 'self-hosted', model: 'cx/gpt-6-luna(high)' });

  const resolvedCascadeFront = resolveConcreteModelSelection({
    allocation: escalatedRtl,
    baseSelection: baseSel,
    catalogModelsByProvider: catalog,
    economyModelSpec: 'self-hosted:cx/gpt-6-luna(medium)',
    frontierModelSpec: 'self-hosted:cx/gpt-5.6-terra',
  });
  assert.deepEqual(resolvedCascadeFront, { provider: 'self-hosted', model: 'cx/gpt-5.6-terra' });

  // 4. YAML overlay expansion preserves original and adds sibling effort variants + Terra
  const sampleYaml = [
    '- id: llm-pi-ai',
    '  name: "@deepseek-ai/dsh-llm-pi-ai"',
    '  config:',
    '    providers:',
    '      self-hosted:',
    '        models:',
    '          - id: cx/gpt-6-luna(xhigh)',
    '            name: 6 luna',
    '            input:',
    '              - text',
    '              - image',
    '            contextWindow: 1000000',
  ].join('\n');
  const expandedYaml = expandEffortModelsInYamlBlock(sampleYaml);
  assert.match(expandedYaml, /id: cx\/gpt-6-luna\(low\)/);
  assert.match(expandedYaml, /id: cx\/gpt-6-luna\(medium\)/);
  assert.match(expandedYaml, /id: cx\/gpt-6-luna\(high\)/);
  assert.match(expandedYaml, /id: cx\/gpt-5\.6-terra/);

  // 5. Host lifecycle wiring: agent/created selects tier, post-execute failure escalates, Hard Abstention Gate blocks child tools
  const wsDir = makeTmpDir('rtl-cp2-test-');
  const prevWatch = process.env.SPEC2RTL_WATCH_CWD;
  const prevDm = process.env.SPEC2RTL_DECISION_MODEL;
  try {
    process.env.SPEC2RTL_WATCH_CWD = wsDir;
    process.env.SPEC2RTL_DECISION_MODEL = 'on';
    const state = loadState(wsDir);
    state.phase = PHASES.CODING;
    state.subfunctions = [{ ...createSubfunctionEntry('sync_fifo', 0), arch_profile: 'memory_fifo' }];
    saveState(wsDir, state);

    const handlers = new Map();
    const fakeCtx = {
      on(ev, fn) {
        if (!handlers.has(ev)) handlers.set(ev, []);
        handlers.get(ev).push(fn);
      },
      inject() {},
      get(name) {
        if (name === 'llm') {
          return {
            async listModels() {
              return [
                { id: 'cx/gpt-6-luna(low)' },
                { id: 'cx/gpt-6-luna(medium)' },
                { id: 'cx/gpt-6-luna(high)' },
                { id: 'cx/gpt-6-luna(xhigh)' },
                { id: 'cx/gpt-5.6-terra' },
              ];
            },
          };
        }
        return null;
      },
      logger: { info() {}, warn() {}, error() {} },
    };
    applyRtlHost(fakeCtx, { decisionModel: 'on', decisionDriver: 'calibrated-local' });

    const selections = [];
    let activeSel = { provider: 'self-hosted', model: 'cx/gpt-6-luna(xhigh)' };
    const fakeChild = {
      id: 'sub-cp2-1',
      session: { id: 'sub-cp2-1', header: { cwd: wsDir, agentPreset: 'rtl-workhorse', origin: 'subagent', delegationDepth: 1 } },
      inject() {},
      model: {
        current: () => ({ ...activeSel }),
        select(next) {
          activeSel = { ...next };
          selections.push({ ...next });
        },
      },
    };

    for (const fn of handlers.get('agent/created') || []) {
      await fn({ agent: fakeChild, source: 'startup' });
    }
    assert.equal(activeSel.model, 'cx/gpt-6-luna(high)');

    // Trigger tool failure -> host escalates to xhigh before retry step
    for (const fn of handlers.get('tools/post-execute') || []) {
      await fn(
        { agent: fakeChild, name: 'rtl_sim', arguments: {}, callId: 'c1' },
        { isError: true, content: [{ type: 'text', text: 'AssertionError: simulation failed at cycle 3' }] },
        async () => ({})
      );
    }
    assert.equal(activeSel.model, 'cx/gpt-6-luna(xhigh)');
    assert.equal(selections.length, 2);

    // Trigger Hard Abstention Gate (awaiting_human = true) -> child tool call AND orchestrator subagent spawn denied immediately
    const stNow = loadState(wsDir);
    stNow.reflection.awaiting_human = true;
    saveState(wsDir, stNow);
    let denyRes = null;
    for (const fn of handlers.get('tools/pre-execute') || []) {
      denyRes = await fn({ agent: fakeChild, name: 'rtl_sim', arguments: {}, callId: 'c2' }, async () => ({ kind: 'allow' }));
    }
    assert.equal(denyRes?.kind, 'deny');
    assert.match(String(denyRes?.reason || ''), /Hard Abstention Gate/i);

    const fakeOrch = { id: 'root-cp2-1', session: { id: 'root-cp2-1', header: { cwd: wsDir, agentPreset: 'rtl-orchestrator' } } };
    let orchDenyRes = null;
    for (const fn of handlers.get('tools/pre-execute') || []) {
      orchDenyRes = await fn({ agent: fakeOrch, name: 'subagent', arguments: {}, callId: 'c3' }, async () => ({ kind: 'allow' }));
    }
    assert.equal(orchDenyRes?.kind, 'deny');
    assert.match(String(orchDenyRes?.reason || ''), /Hard Abstention Gate/i);

    // Control-plane audit records must NOT pollute localFallbackCalls or estimatedLiquidCostUsd
    const agg = summarizeWorkspaceCost(wsDir);
    assert.equal(agg.decisionModel.controlPlane.actions >= 4, true);
    assert.equal(agg.decisionModel.controlPlane.escalations >= 1, true);
    assert.equal(agg.decisionModel.controlPlane.abstentionStops, 2);
    assert.equal(agg.decisionModel.estimatedLiquidCostUsd, 0);
  } finally {
    if (prevWatch === undefined) delete process.env.SPEC2RTL_WATCH_CWD;
    else process.env.SPEC2RTL_WATCH_CWD = prevWatch;
    if (prevDm === undefined) delete process.env.SPEC2RTL_DECISION_MODEL;
    else process.env.SPEC2RTL_DECISION_MODEL = prevDm;
    try { fs.rmSync(wsDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});


test('33. Harness v1.1.0: Yosys-0.9-clean RAG corpus, role-gated Auto-RAG, ACI orchestrator restriction, verifier-gated memory, wakeup delta, EDA hints/Auto-VCD & t4_axis_pkt_crc16 oracle', async () => {
  const ws = makeTmpDir('rtl-v11-');
  const globalDir = makeTmpDir('rtl-v11-global-');
  const prevGlobalPath = process.env.SPEC2RTL_GLOBAL_LESSONS_PATH;
  process.env.SPEC2RTL_GLOBAL_LESSONS_PATH = path.join(globalDir, 'global_lessons.json');

  try {
    // 33.1 Every built-in SV/Verilog RAG pattern is free of Yosys-0.9-fatal constructs
    const fatalYosysRe = /\btypedef\s+enum\b|\blocalparam\s+int\b|\bparameter\s+int\b|\bfunction\s+automatic\s+logic\b|\bfor\s*\(\s*int\b|<=\s*'0\b/;
    const svPatterns = DEFAULT_RAG_PATTERNS.filter((p) => p.flow === 'native_sv' || p.flow === 'quartus_cyclone2');
    assert.ok(svPatterns.length >= 22, `Expected >=22 SV/Quartus RAG patterns, got ${svPatterns.length}`);
    for (const p of svPatterns) {
      assert.equal(fatalYosysRe.test(p.code), false, `RAG pattern "${p.id}" contains Yosys-0.9-fatal construct`);
    }

    // Stopword-damped retrieval ignores pure stopword queries and matches rich domain queries
    const genericRes = await retrieveHardwarePatterns('clk rst_n data valid ready module', { cwd: ws, targetFlow: 'native_sv' });
    assert.equal(genericRes.patterns.length, 0, 'Pure stopword query must not inject irrelevant RAG patterns');
    const rotrRes = await retrieveHardwarePatterns('sha256 rotr rotate message schedule', { cwd: ws, targetFlow: 'native_sv' });
    assert.equal(rotrRes.patterns[0]?.id, 'sv-crypto-word-rot-schedule');
    const modRes = await retrieveHardwarePatterns('modular modadd ecc dsa bignum', { cwd: ws, targetFlow: 'native_sv' });
    assert.equal(modRes.patterns[0]?.id, 'sv-modarith-add-sub-fsm');

    // 33.2 Role-gated Auto-RAG skips orchestrator & python-golden-coder, enriches rtl-workhorse from info_dictionary.json, and restricts orchestrator EDA tools
    ensureSpec2RtlDir(ws);
    fs.writeFileSync(
      path.join(ws, '.spec2rtl', 'info_dictionary.json'),
      JSON.stringify({
        subfunctions: [
          {
            name: 'u_blk0',
            inputs: [{ name: 'clk', width: 1 }, { name: 'rst_n', width: 1 }, { name: 's_valid', width: 1 }],
            outputs: [{ name: 'm_valid', width: 1 }],
            clock_domain: 'clk',
            reset_polarity: 'sync_active_low',
            latency_cycles: 0,
            handshake: 'valid_ready',
            functionality: 'Zero-bubble skid backpressure buffer',
            steps: ['Capture beat on stall'],
            reference: 'AXI-Stream skid buffer',
          },
        ],
      }),
      'utf8'
    );
    const st = loadState(ws);
    st.phase = PHASES.CODING;
    st.contract_locked = true;
    st.subfunctions = [createSubfunctionEntry('u_blk0')];
    st.subfunctions[0].pseudocode_verified = true;
    st.subfunctions[0].python_verified = true;
    saveState(ws, st);

    const handlers = new Map();
    const orchDenied = [];
    const fakeCtx = {
      get: (n) => (n === 'workingDirectory' ? { defaultDirectory: ws, get: () => ws, ensure: async () => ws } : null),
      inject() {},
      on(ev, fn) {
        if (!handlers.has(ev)) handlers.set(ev, []);
        handlers.get(ev).push(fn);
      },
      logger: { info() {}, warn() {}, error() {} },
    };
    applyRtlHost(fakeCtx, { watchWorkspace: ws, decisionDriver: 'calibrated-local' });

    const orchAgent = {
      id: 'orch-v11',
      session: { id: 'orch-v11', header: { cwd: ws, agentPreset: 'rtl-orchestrator' } },
      ctx: { tools: { restrict: (r) => orchDenied.push(...(r.deny || [])) } },
      inject() {},
    };
    for (const fn of handlers.get('agent/created') || []) await fn({ agent: orchAgent, source: 'startup' });
    assert.ok(orchDenied.includes('rtl_sim') && orchDenied.includes('rtl_rag_query'), 'Orchestrator must prune unused specialist tool schemas');
    assert.equal(orchDenied.includes('yosys_synth'), false, 'Orchestrator keeps Stage 4 signoff yosys_synth available');

    const pyAgent = {
      id: 'py-v11',
      session: { id: 'py-v11', header: { cwd: ws, agentPreset: 'python-golden-coder', origin: 'subagent', delegationDepth: 1 } },
      inject() {},
    };
    const whAgent = {
      id: 'wh-v11',
      session: { id: 'wh-v11', header: { cwd: ws, agentPreset: 'rtl-workhorse', origin: 'subagent', delegationDepth: 1 } },
      inject() {},
    };
    const runPreStep = async (agent, text, source) => {
      let last;
      for (const fn of handlers.get('agent/pre-step') || []) {
        last = await fn(
          { agent, messages: [{ role: 'user', ...(source ? { source } : {}), content: [{ type: 'text', text }] }], modelSelection: { provider: 'deepseek-official' } },
          async () => ({ kind: 'enter', messages: [] })
        );
      }
      return (last?.messages || []).map((m) => m.content?.[0]?.text || '');
    };
    // Step 1 consumes SessionStart initialBannerInjected; Step 2 is the real subagent-settled wakeup
    await runPreStep(orchAgent, 'Start design');
    const orchMsgs = await runPreStep(orchAgent, 'Continue wave coding', { kind: 'subagent-settled' });
    assert.equal(orchMsgs.some((t) => /<reference_hardware_pattern/.test(t)), false, 'Orchestrator must not receive Verilog Auto-RAG');
    assert.equal(orchMsgs.some((t) => /\[Spec2RTL Studio \| Wakeup \|/.test(t)), true, 'Orchestrator wakeup must use compact 1-line wakeup delta');

    const pyMsgs = await runPreStep(pyAgent, 'Implement python golden model for u_blk0');
    assert.equal(pyMsgs.some((t) => /<reference_hardware_pattern/.test(t)), false, 'Python golden coder must not receive Verilog Auto-RAG');

    const whMsgs = await runPreStep(whAgent, 'Implement u_blk0');
    assert.ok(whMsgs.some((t) => /<reference_hardware_pattern id="sv-axis-skid-buffer"/.test(t)), 'Workhorse Auto-RAG must enrich from info_dictionary.json and retrieve sv-axis-skid-buffer');

    // 33.3 ChipArc Verifier-Gated Global Memory: unverified lessons stay local until 3-Gate pass, and cross-flow lessons are filtered
    saveLessons(ws, [
      { category: 'unverified_guess', hint: 'Unverified hypothesis', confidence: 0.95, flow: 'native_sv', verified: false },
      { category: 'q2_only_rule', hint: 'Quartus Cyclone II VWF only', confidence: 0.95, flow: 'quartus_cyclone2', verified: true },
      { category: 'sv_proven_rule', hint: 'Use localparam instead of typedef enum', confidence: 0.95, flow: 'native_sv', verified: true },
    ]);
    const globals = loadGlobalLessons();
    assert.equal(globals.some((l) => l.category === 'unverified_guess'), false, 'Unverified failure lesson must NOT promote to global_lessons.json');
    assert.equal(globals.some((l) => l.category === 'sv_proven_rule'), true);
    const selectedSv = selectRelevantGlobalLessons({ target_flow: 'native_sv', subfunctions: [] }, 4);
    assert.equal(selectedSv.some((l) => l.category === 'q2_only_rule'), false, 'Cross-flow quartus lesson must not leak into native_sv');
    assert.equal(selectedSv.some((l) => l.category === 'sv_proven_rule'), true);

    // 33.4 Compact wakeup banner + worker compaction blocks in YAML patches
    const wakeupLine = formatWakeupBanner(st);
    assert.ok(wakeupLine.includes('Wakeup') && wakeupLine.split('\n').length === 1);
    const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    for (const ymlRel of ['config/studio.patch.yml', 'config/headless.patch.yml']) {
      const yml = fs.readFileSync(path.join(pkgRoot, ymlRel), 'utf8');
      const pySection = yml.split('- id: preset-python-golden-coder')[1].split('- id: preset-rtl-workhorse')[0];
      const whSection = yml.split('- id: preset-rtl-workhorse')[1].split('- id: preset-reflection-auditor')[0];
      assert.match(pySection, /tool-result-pruner/, `${ymlRel} python-golden-coder must mount tool-result-pruner`);
      assert.match(whSection, /tool-result-pruner/, `${ymlRel} rtl-workhorse must mount tool-result-pruner`);
    }

    // 33.5 Live Yosys 0.9 hint + t4_axis_pkt_crc16 external oracle pass/fail
    const [ivTool, yosysTool] = await Promise.all([resolveEdaTool('iverilog'), resolveEdaTool('yosys')]);
    const tools = captureTools(ws);
    if (yosysTool.found) {
      fs.mkdirSync(path.join(ws, 'rtl'), { recursive: true });
      fs.writeFileSync(
        path.join(ws, 'rtl', 'bad_typedef.sv'),
        'module bad_typedef(input wire clk, output reg y); typedef enum logic [1:0] { A=2\'d0, B=2\'d1 } s_t; always @(posedge clk) y <= 1\'b0; endmodule\n',
        'utf8'
      );
      const yFail = await tools.get('yosys_synth').execute({ files: ['rtl/bad_typedef.sv'], top: 'bad_typedef' });
      if (!yFail.ok) {
        assert.match(yFail.summary, /\[Yosys 0\.9 Hint\].*localparam/i);
      } else {
        // Newer Yosys (0.20+, e.g. Debian Bookworm Docker image) natively supports `typedef enum`
        assert.equal(yFail.latch_count, 0);
        fs.writeFileSync(path.join(ws, 'rtl', 'bad_syntax.sv'), 'module bad_syntax(input wire a, output wire y); assign y = ; endmodule\n', 'utf8');
        const ySyntaxFail = await tools.get('yosys_synth').execute({ files: ['rtl/bad_syntax.sv'], top: 'bad_syntax' });
        assert.equal(ySyntaxFail.ok, false);
      }
    }

    if (ivTool.found && yosysTool.found) {
      const t4Dir = makeTmpDir('rtl-t4-oracle-');
      try {
        fs.mkdirSync(path.join(t4Dir, 'rtl'), { recursive: true });
        fs.writeFileSync(
          path.join(t4Dir, 'rtl', 'crc16_ccitt_byte.sv'),
          `module crc16_ccitt_byte (
  input  wire [15:0] crc_in,
  input  wire [7:0]  data_in,
  output reg  [15:0] crc_out
);
  integer i;
  reg [15:0] c;
  always @(*) begin
    c = crc_in ^ {data_in, 8'h00};
    for (i = 0; i < 8; i = i + 1) begin
      c = c[15] ? ((c << 1) ^ 16'h1021) : (c << 1);
    end
    crc_out = c;
  end
endmodule
`,
          'utf8'
        );
        fs.writeFileSync(
          path.join(t4Dir, 'rtl', 'axis_skid_reg.sv'),
          `module axis_skid_reg (
  input  wire       clk,
  input  wire       rst_n,
  input  wire       s_valid,
  output wire       s_ready,
  input  wire [7:0] s_data,
  input  wire       s_last,
  output wire       m_valid,
  input  wire       m_ready,
  output wire [7:0] m_data,
  output wire       m_last
);
  reg       skid_valid;
  reg [7:0] skid_data;
  reg       skid_last;
  assign s_ready = !skid_valid;
  assign m_valid = skid_valid || s_valid;
  assign m_data  = skid_valid ? skid_data : s_data;
  assign m_last  = skid_valid ? skid_last : s_last;
  always @(posedge clk) begin
    if (!rst_n) begin
      skid_valid <= 1'b0;
      skid_data  <= 8'h00;
      skid_last  <= 1'b0;
    end else if (s_valid && s_ready && !m_ready) begin
      skid_valid <= 1'b1;
      skid_data  <= s_data;
      skid_last  <= s_last;
    end else if (skid_valid && m_ready) begin
      skid_valid <= 1'b0;
    end
  end
endmodule
`,
          'utf8'
        );
        fs.writeFileSync(
          path.join(t4Dir, 'rtl', 'axis_crc16_checker.sv'),
          `module axis_crc16_checker (
  input  wire        clk,
  input  wire        rst_n,
  input  wire        s_valid,
  output wire        s_ready,
  input  wire [7:0]  s_data,
  input  wire        s_last,
  output wire        m_valid,
  input  wire        m_ready,
  output wire [7:0]  m_data,
  output wire        m_last,
  output wire [15:0] pkt_crc,
  output reg  [7:0]  pkt_count
);
  reg  [15:0] crc_state;
  wire [15:0] next_crc;
  axis_skid_reg u_skid (
    .clk(clk), .rst_n(rst_n),
    .s_valid(s_valid), .s_ready(s_ready), .s_data(s_data), .s_last(s_last),
    .m_valid(m_valid), .m_ready(m_ready), .m_data(m_data), .m_last(m_last)
  );
  crc16_ccitt_byte u_crc (
    .crc_in(crc_state), .data_in(m_data), .crc_out(next_crc)
  );
  assign pkt_crc = next_crc;
  always @(posedge clk) begin
    if (!rst_n) begin
      crc_state <= 16'hFFFF;
      pkt_count <= 8'd0;
    end else if (m_valid && m_ready) begin
      if (m_last) begin
        crc_state <= 16'hFFFF;
        pkt_count <= pkt_count + 8'd1;
      end else begin
        crc_state <= next_crc;
      end
    end
  end
endmodule
`,
          'utf8'
        );
        const goodOracle = await verifyCaseExternalOracle('t4_axis_pkt_crc16', t4Dir);
        assert.equal(goodOracle.ok, true, `Expected t4 oracle PASS, got: ${goodOracle.reason} ${goodOracle.output || ''}`);

        // 33.6 Verify Mealy latency_cycles=0 Auto-TB (pre-posedge sampling) passes textbook combinational-bypass axis_skid_reg!
        ensureSpec2RtlDir(t4Dir);
        fs.writeFileSync(
          path.join(t4Dir, '.spec2rtl', 'info_dictionary.json'),
          JSON.stringify({
            subfunctions: [
              {
                name: 'axis_skid_reg',
                inputs: [
                  { name: 'clk', width: 1 }, { name: 'rst_n', width: 1 },
                  { name: 's_valid', width: 1 }, { name: 's_data', width: 8 },
                  { name: 's_last', width: 1 }, { name: 'm_ready', width: 1 },
                ],
                outputs: [
                  { name: 's_ready', width: 1 }, { name: 'm_valid', width: 1 },
                  { name: 'm_data', width: 8 }, { name: 'm_last', width: 1 },
                ],
                clock_domain: 'clk',
                reset_polarity: 'sync_active_low',
                latency_cycles: 0,
                handshake: 'valid_ready',
                functionality: 'Zero-bubble skid buffer',
                steps: ['Bypass when empty, hold when stalled'],
                reference: 'AXI-Stream skid',
              },
            ],
          }),
          'utf8'
        );
        fs.writeFileSync(
          path.join(t4Dir, '.spec2rtl', 'golden', 'axis_skid_reg_vectors.json'),
          JSON.stringify([
            { inputs: { rst_n: 0, s_valid: 0, s_data: 0, s_last: 0, m_ready: 1 }, outputs: { s_ready: 1, m_valid: 0, m_data: 0, m_last: 0 } },
            { inputs: { rst_n: 1, s_valid: 1, s_data: 0xab, s_last: 0, m_ready: 0 }, outputs: { s_ready: 1, m_valid: 1, m_data: 0xab, m_last: 0 } },
            { inputs: { rst_n: 1, s_valid: 1, s_data: 0xcd, s_last: 1, m_ready: 0 }, outputs: { s_ready: 0, m_valid: 1, m_data: 0xab, m_last: 0 } },
            { inputs: { rst_n: 1, s_valid: 1, s_data: 0xcd, s_last: 1, m_ready: 1 }, outputs: { s_ready: 0, m_valid: 1, m_data: 0xab, m_last: 0 } },
            { inputs: { rst_n: 1, s_valid: 1, s_data: 0xcd, s_last: 1, m_ready: 0 }, outputs: { s_ready: 1, m_valid: 1, m_data: 0xcd, m_last: 1 } },
            // Mid-run synchronous reset (ci > 0) while skid_valid=1: pre-posedge outputs STILL show buffered beat (s_ready=0, m_data=0xcd),
            // then posedge clk clears skid_valid so next cycle sees s_ready=1, m_valid=0!
            { inputs: { rst_n: 0, s_valid: 0, s_data: 0, s_last: 0, m_ready: 1 }, outputs: { s_ready: 0, m_valid: 1, m_data: 0xcd, m_last: 1 } },
            { inputs: { rst_n: 1, s_valid: 0, s_data: 0, s_last: 0, m_ready: 1 }, outputs: { s_ready: 1, m_valid: 0, m_data: 0, m_last: 0 } },
          ]),
          'utf8'
        );
        const t4Tools = captureTools(t4Dir);
        const mealySim = await t4Tools.get('rtl_sim').execute({ files: ['rtl/axis_skid_reg.sv'], top: 'axis_skid_reg' });
        assert.equal(mealySim.ok, true, `Expected Mealy latency_cycles=0 Auto-TB (with mid-run sync reset) PASS on axis_skid_reg, got: ${mealySim.summary}`);

        // 33.8 Stage 2.2 python_golden_test failures must NOT invoke RTL D2/D3 or trigger Hard Abstention (awaiting_human)
        const pyIsolateWs = fs.mkdtempSync(path.join(os.tmpdir(), 'spec2rtl-py-isolate-'));
        try {
          ensureSpec2RtlDir(pyIsolateWs);
          const pySt = loadState(pyIsolateWs);
          pySt.phase = PHASES.CODING;
          pySt.subfunctions = [{ name: 'axis_crc16_checker', calls: ['axis_skid_reg'], wave: 1, python_verified: false, local_retries: 0 }];
          saveState(pyIsolateWs, pySt);
          let routerDiagnosticCalls = 0;
          const countingRouter = {
            isEnabled: () => true,
            driver: 'mock',
            decideDiagnosticBundle: async () => { routerDiagnosticCalls += 1; return { d2: { driver: 'mock', choice: 'handshake_bug' }, d3: { driver: 'mock', choice: 'choice_4_human', rawTopChoice: 'choice_4_human', abstained: true } }; },
            decideFailureCategory: async () => { routerDiagnosticCalls += 1; return { driver: 'mock', choice: 'logic_mismatch' }; },
            decideReflectionRoute: async () => { routerDiagnosticCalls += 1; return { driver: 'mock', choice: 'choice_4_human', rawTopChoice: 'choice_4_human', abstained: true }; },
          };
          for (let attempt = 0; attempt < 5; attempt++) {
            await handleHookEvent(
              'PostToolUse',
              {
                tool_name: 'python_golden_test',
                tool_input: { test_path: 'tests/test_axis_crc16_checker.py', subfunction_name: 'axis_crc16_checker' },
                tool_response: { ok: false, summary: 'FAILED tests/test_axis_crc16_checker.py::test_checker - assert (1 == 0)' },
                is_error: true,
              },
              pyIsolateWs,
              { decisionRouter: countingRouter }
            );
          }
          const stAfterPyFails = loadState(pyIsolateWs);
          assert.equal(routerDiagnosticCalls, 0, 'python_golden_test failures must NOT invoke RTL D2/D3 router');
          assert.equal(stAfterPyFails.reflection.consecutive_failures, 0, 'python_golden_test failures must NOT increment RTL consecutive_failures');
          assert.equal(stAfterPyFails.reflection.awaiting_human, false, 'python_golden_test failures must NOT trigger Hard Abstention awaiting_human');
          assert.equal(stAfterPyFails.phase, PHASES.CODING, 'python_golden_test failures must keep phase in coding');
          assert.equal(stAfterPyFails.subfunctions[0].python_retries, 5, 'python_retries should track Stage 2.2 retries separately');
          assert.equal(stAfterPyFails.subfunctions[0].local_retries, 0, 'RTL local_retries must remain 0');

          // 33.9 Stage 2.2 generic Python filenames must resolve to lowest unverified Wave-0 module (never deadlock on Wave-1 active_subfunction)
          const dagState = loadState(pyIsolateWs);
          dagState.phase = PHASES.CODING;
          dagState.artifacts = {
            ingested_ready: true,
            summaries_ready: true,
            plan_ready: true,
            dictionary_ready: true,
            dictionary_verified: true,
          };
          dagState.subfunctions = [
            { name: 'crc16_ccitt_byte', calls: [], wave: 0, pseudocode_drafted: true, pseudocode_verified: true, python_verified: false },
            { name: 'axis_skid_reg', calls: [], wave: 0, pseudocode_drafted: true, pseudocode_verified: true, python_verified: false },
            { name: 'axis_crc16_checker', calls: ['axis_skid_reg', 'crc16_ccitt_byte'], wave: 1, pseudocode_drafted: true, pseudocode_verified: true, python_verified: false },
          ];
          dagState.active_subfunction = 'axis_crc16_checker';
          saveState(pyIsolateWs, dagState);

          const genericPy1 = await handleHookEvent(
            'PreToolUse',
            { tool_name: 'write', tool_input: { path: 'golden_model.py', content: '# wave 0 helpers\n' }, agent_role: 'python-golden-coder' },
            pyIsolateWs
          );
          assert.equal(genericPy1.decision, 'allow', `Generic Wave-0 Python helper must not deadlock on Wave-1 active_subfunction: ${genericPy1.reason}`);
          const genericPy2 = await handleHookEvent(
            'PreToolUse',
            { tool_name: 'write', tool_input: { path: 'crc16_golden.py', content: '# crc16 helper\n' }, agent_role: 'python-golden-coder' },
            pyIsolateWs
          );
          assert.equal(genericPy2.decision, 'allow', `crc16_golden.py must resolve to Wave 0 without deadlock: ${genericPy2.reason}`);
          const explicitWave1Py = await handleHookEvent(
            'PreToolUse',
            { tool_name: 'write', tool_input: { path: 'golden/axis_crc16_checker.py', content: '# wave 1\n' }, agent_role: 'python-golden-coder' },
            pyIsolateWs
          );
          assert.equal(explicitWave1Py.decision, 'deny', 'Explicit Wave-1 golden/axis_crc16_checker.py must STILL be blocked by Wave DAG Gate');
          assert.match(String(explicitWave1Py.reason || ''), /Blocked by Wave DAG Gate/i);
        } finally {
          try { fs.rmSync(pyIsolateWs, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
        }

        // Handshake/Mealy golden coder gets workhorse_high (economy pool) on try 1
        const hsGoldenAlloc = decideComputeAllocation({
          role: 'python-golden-coder',
          state: { phase: PHASES.CODING, subfunctions: [{ name: 'axis_skid_reg' }] },
          dictionaryEntries: [{ name: 'axis_skid_reg', clock_domain: 'clk', latency_cycles: 0, handshake: 'valid_ready' }],
        });
        assert.equal(hsGoldenAlloc.tier, COMPUTE_TIERS.workhorse_high.id);
        assert.equal(hsGoldenAlloc.pool, 'economy');

        // Inject bug: forget m_ready guard on crc_state update -> oracle MUST catch stall corruption!
        const buggyTop = fs.readFileSync(path.join(t4Dir, 'rtl', 'axis_crc16_checker.sv'), 'utf8').replace('m_valid && m_ready', 'm_valid');
        fs.writeFileSync(path.join(t4Dir, 'rtl', 'axis_crc16_checker.sv'), buggyTop, 'utf8');
        const badOracle = await verifyCaseExternalOracle('t4_axis_pkt_crc16', t4Dir);
        assert.equal(badOracle.ok, false, 'Buggy stall-unaware axis_crc16_checker must FAIL external oracle');
      } finally {
        try { fs.rmSync(t4Dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
      }
    }

    const listOut = execFileSync(process.execPath, ['scripts/run-benchmark.mjs', '--list'], { cwd: pkgRoot, encoding: 'utf8' });
    assert.match(listOut, /t4_axis_pkt_crc16/);
  } finally {
    if (prevGlobalPath === undefined) delete process.env.SPEC2RTL_GLOBAL_LESSONS_PATH;
    else process.env.SPEC2RTL_GLOBAL_LESSONS_PATH = prevGlobalPath;
    for (const d of [ws, globalDir]) {
      try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
    }
  }
});

test('34. Harness v1.2.0: task_brief conservation, Verilog pinout drift guard, PDF spec_extracted.txt + TOC filter, connected DAG reachability, calibrated Hard Abstention & wide/multi-cycle golden support', async () => {
  const ws = makeTmpDir('rtl-v12-');
  try {
    // 34.1 ingestSpecText filters dotted TOC leaders and retains >32 real sections (up to 96)
    const tocAndSections = [
      '# Synthetic Hardware Manual',
      '1.1 Overview ........... 4',
      '1.2 Register Map . . . . . 9',
      ...Array.from({ length: 42 }, (_, i) => `${i + 1}.1 Real Section ${i + 1}\nDetails for unit ${i + 1} with input [31:0] sig_${i}.`),
    ].join('\n');
    const ingToc = ingestSpecText(ws, 'MANUAL.txt', tocAndSections);
    assert.equal(ingToc.headings.some((h) => /Overview|Register Map/.test(h.title)), false, 'Dotted TOC lines must not pollute headings');
    assert.ok(ingToc.sections.length >= 42, `Expected >= 42 real sections retained, got ${ingToc.sections.length}`);

    // Real minimal PDF ingestion writes .spec2rtl/spec_extracted.txt and FastStart never injects raw %PDF binary
    const pdfPath = path.join(ws, 'mini_spec.pdf');
    let pdfCreated = false;
    try {
      execFileSync(
        'python',
        [
          '-c',
          'import sys; from pypdf import PdfWriter; w = PdfWriter(); w.add_blank_page(200, 200); open(sys.argv[1], "wb").write(b"") or w.write(open(sys.argv[1], "wb"))',
          pdfPath,
        ],
        { stdio: 'pipe', timeout: 10000 }
      );
      pdfCreated = fs.existsSync(pdfPath);
    } catch {
      pdfCreated = false;
    }
    if (pdfCreated) {
      const tools = captureTools(ws);
      const pdfRes = await tools.get('spec_ingest').execute({ spec_path: 'mini_spec.pdf' });
      assert.equal(pdfRes.ok, true, `PDF spec_ingest failed: ${pdfRes.summary}`);
      assert.equal(pdfRes.extracted_text_path, `.spec2rtl/${SPEC_EXTRACTED_FILE}`);
      assert.ok(fs.existsSync(path.join(ws, '.spec2rtl', SPEC_EXTRACTED_FILE)));
      const archBrief = buildSubagentFastStartBrief(ws, 'spec-architect', loadState(ws));
      assert.doesNotMatch(archBrief, /%PDF-/, 'FastStart brief must never inject raw PDF binary bytes');
      assert.match(archBrief, /spec_extracted\.txt/);
    }

    // 34.2 UserPromptSubmit persists verbatim task_brief.md (appending follow-ups once started) + FastStart injects <spec2rtl_user_task_brief> + large-spec compute tier
    const designPrompt = [
      'Design a packet framer module with exact Verilog interface:',
      '```verilog',
      'module pkt_framer_top (',
      '  input  wire        clk,',
      '  input  wire        rst_n,   // sync active-low reset',
      '  input  wire        start,',
      '  input  wire [63:0] data_in,',
      '  output reg         busy,',
      '  output reg         done,',
      '  output reg  [63:0] frame_out',
      ');',
      '```',
    ].join('\n');
    await handleHookEvent('UserPromptSubmit', { prompt: designPrompt, agent_role: 'rtl-orchestrator', is_subagent: false }, ws);
    const briefFile = path.join(ws, '.spec2rtl', TASK_BRIEF_FILE);
    assert.ok(fs.existsSync(briefFile), 'Root user prompt must be persisted to .spec2rtl/task_brief.md');
    assert.match(fs.readFileSync(briefFile, 'utf8'), /module pkt_framer_top/);

    // Once pipeline starts, short follow-up appends without erasing Turn-1 Verilog signature
    const stMid = loadState(ws);
    stMid.artifacts.ingested_ready = true;
    saveState(ws, stMid);
    await handleHookEvent('UserPromptSubmit', { prompt: 'Keep zero latches and verify 3 transactions.', agent_role: 'rtl-orchestrator', is_subagent: false }, ws);
    const briefAfterFollowup = fs.readFileSync(briefFile, 'utf8');
    assert.match(briefAfterFollowup, /module pkt_framer_top/);
    assert.match(briefAfterFollowup, /--- \[User Follow-up\] ---/);

    const fastBrief = buildSubagentFastStartBrief(ws, 'spec-architect', loadState(ws));
    assert.match(fastBrief, /<spec2rtl_user_task_brief>[\s\S]*pkt_framer_top[\s\S]*<\/spec2rtl_user_task_brief>/);

    // Large spec upgrades spec-architect to workhorse_high (economy pool), compact stays economy_medium
    const largeArch = decideComputeAllocation({
      role: 'spec-architect',
      state: { phase: PHASES.UNDERSTANDING },
      ingestedSpec: { char_count: 45000, headings: [] },
    });
    assert.equal(largeArch.tier, COMPUTE_TIERS.workhorse_high.id);
    assert.equal(largeArch.pool, 'economy');
    const smallArch = decideComputeAllocation({
      role: 'spec-architect',
      state: { phase: PHASES.UNDERSTANDING },
      ingestedSpec: { char_count: 2400, headings: [{ title: '1 Intro' }] },
    });
    assert.equal(smallArch.tier, COMPUTE_TIERS.economy_medium.id);

    // 34.3 extractVerilogModuleSignatures & Contract Pinout Guard catch renamed top, dropped/extra ports, and width mismatch
    const parsedSigs = extractVerilogModuleSignatures(designPrompt);
    assert.equal(parsedSigs.length, 1);
    assert.equal(parsedSigs[0].name, 'pkt_framer_top');
    assert.equal(parsedSigs[0].ports.length, 7);
    assert.equal(parsedSigs[0].ports.find((p) => p.name === 'data_in')?.width, 64);

    fs.writeFileSync(path.join(ws, '.spec2rtl', 'summaries.md'), '# Packet Framer Summary\nIterative multi-cycle packet framer with start/done handshake.\n', 'utf8');
    const makeDictEntry = (name, inputs, outputs) => ({
      name,
      inputs,
      outputs,
      clock_domain: 'clk',
      reset_polarity: 'sync_active_low',
      latency_cycles: 4,
      handshake: 'req_ack',
      functionality: 'Packet framer',
      steps: ['Latch data_in on start', 'Emit frame_out with done=1'],
      reference: 'Task brief',
    });

    // Wrong top_module name -> rejected
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'plan.json'), JSON.stringify({
      top_module: 'renamed_framer',
      target_flow: 'native_sv',
      subfunctions: [{ name: 'renamed_framer', calls: [], complexity: 'medium' }],
    }), 'utf8');
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'info_dictionary.json'), JSON.stringify({
      subfunctions: [makeDictEntry('renamed_framer', [{ name: 'clk', width: 1 }], [{ name: 'done', width: 1 }])],
    }), 'utf8');
    const driftTop = verifySpecContractOrPseudocode(ws, 'contract');
    assert.equal(driftTop.ok, false);
    assert.match(driftTop.error, /Contract Drift Guard.*pkt_framer_top/);

    // Right top_module but wrong width & invented extra port -> rejected
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'plan.json'), JSON.stringify({
      top_module: 'pkt_framer_top',
      target_flow: 'native_sv',
      subfunctions: [{ name: 'pkt_framer_top', calls: [], complexity: 'medium' }],
    }), 'utf8');
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'info_dictionary.json'), JSON.stringify({
      subfunctions: [makeDictEntry(
        'pkt_framer_top',
        [{ name: 'clk', width: 1 }, { name: 'rst_n', width: 1 }, { name: 'start', width: 1 }, { name: 'data_in', width: 32 }, { name: 'bogus_in', width: 1 }],
        [{ name: 'busy', width: 1 }, { name: 'done', width: 1 }, { name: 'frame_out', width: 64 }]
      )],
    }), 'utf8');
    const driftPort = verifySpecContractOrPseudocode(ws, 'contract');
    assert.equal(driftPort.ok, false);
    assert.match(driftPort.error, /Contract Pinout Guard.*data_in.*width mismatch.*bogus_in/);

    // Exact matching signature -> accepted
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'info_dictionary.json'), JSON.stringify({
      subfunctions: [makeDictEntry(
        'pkt_framer_top',
        [{ name: 'clk', width: 1 }, { name: 'rst_n', width: 1 }, { name: 'start', width: 1 }, { name: 'data_in', width: 64 }],
        [{ name: 'busy', width: 1 }, { name: 'done', width: 1 }, { name: 'frame_out', width: 64 }]
      )],
    }), 'utf8');
    const pinoutOk = verifySpecContractOrPseudocode(ws, 'contract');
    assert.equal(pinoutOk.ok, true, `Exact pinout must pass: ${pinoutOk.error || ''}`);

    // 34.4 Connected hierarchical DAG reachability & coarse module cap
    const disconnPlan = path.join(ws, 'disconn_plan.json');
    fs.writeFileSync(disconnPlan, JSON.stringify({
      top_module: 'iter_div_top',
      target_flow: 'native_sv',
      subfunctions: [
        { name: 'div_step', calls: [] },
        { name: 'iter_div_top', calls: [] },
      ],
    }), 'utf8');
    const disconnRes = validatePlanFile(disconnPlan);
    assert.equal(disconnRes.ok, false);
    assert.match(disconnRes.error, /Disconnected DAG.*div_step/);

    const overFragPlan = path.join(ws, 'overfrag_plan.json');
    fs.writeFileSync(overFragPlan, JSON.stringify({
      top_module: 'top7',
      target_flow: 'native_sv',
      subfunctions: [
        { name: 'u1', calls: [] }, { name: 'u2', calls: [] }, { name: 'u3', calls: [] },
        { name: 'u4', calls: [] }, { name: 'u5', calls: [] }, { name: 'u6', calls: [] },
        { name: 'top7', calls: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6'] },
      ],
    }), 'utf8');
    const overFragRes = validatePlanFile(overFragPlan);
    assert.equal(overFragRes.ok, false);
    assert.match(overFragRes.error, /Over-fragmented plan\.json/);

    // 34.5 Verilator 4.x lint warnings + false SPEC_CONFLICT_RE + calibrated Hard Abstention
    const v4Gates = detectDeterministicGates({
      stage: 'rtl_lint',
      logText: '%Warning-UNUSED: rtl/iter_div_top.sv:12: Signal is not used\n%Error: Exiting due to 3 warning(s)',
    });
    assert.equal(v4Gates.hasSyntax, true);
    const v4Width = detectDeterministicGates({ stage: 'rtl_lint', logText: '%Warning-WIDTH: Operator ASSIGN expects 32 bits' });
    assert.equal(v4Width.hasWidthLint, true);

    const abstWs = makeTmpDir('rtl-v12-abst-');
    try {
      ensureSpec2RtlDir(abstWs);
      const stA = loadState(abstWs);
      stA.phase = PHASES.CODING;
      stA.contract_locked = true;
      stA.subfunctions = [
        { ...createSubfunctionEntry('leaf_sub', { wave: 0 }), arch_profile: 'comb_logic', sv_verified: true, synth_clean: true, lint_clean: true, pseudocode_verified: true, python_verified: true, latch_count: 0 },
        { ...createSubfunctionEntry('iter_div_top', { wave: 1, calls: ['leaf_sub'] }), arch_profile: 'fsm_control', pseudocode_verified: true, python_verified: true },
      ];
      saveState(abstWs, stA);
      assert.equal(getEffectiveMaxAutoRetries(stA), 8);

      // Even if router proposes choice_4_human at failure #2 or #3 on rtl_lint or rtl_sim, never prematurely lock awaiting_human
      const aggressiveC4Router = {
        isEnabled: () => true,
        driverInfo: () => ({ activeDriver: 'mock' }),
        decideFailureCategory: async () => ({ driver: 'mock', choice: 'syntax_unsynthesizable', confidence: 0.99, abstained: false }),
        decideDiagnosticBundle: async ({ stage }) => ({
          d2: { driver: 'mock', choice: stage.includes('rtl_sim') ? 'logic_mismatch' : 'syntax_unsynthesizable', confidence: 0.95, abstained: false },
          d3: { driver: 'mock', choice: 'choice_4_human', rawTopChoice: 'choice_4_human', confidence: 0.85, abstained: false },
        }),
      };
      for (let i = 0; i < 3; i++) {
        await handleHookEvent(
          'PostToolUse',
          {
            tool_name: 'rtl_lint',
            tool_input: { files: ['rtl/iter_div_top.sv'], top: 'iter_div_top' },
            tool_response: '%Warning-UNUSED: rtl/iter_div_top.sv:8\n%Error: Exiting due to 1 warning(s)',
            tool_result_data: { ok: false },
            is_error: true,
          },
          abstWs,
          { decisionRouter: aggressiveC4Router }
        );
      }
      assert.equal(loadState(abstWs).reflection.awaiting_human, false, 'Verilator lint warnings must NEVER trigger Hard Abstention awaiting_human');

      // Hybrid D3 fast-path must NOT be defeated by the word "spec" inside contractSummary
      const hybridRouter = createDecisionRouter({ driver: 'hybrid', openrouterKey: '' });
      const bnd = await hybridRouter.decideDiagnosticBundle({
        stage: 'rtl_lint',
        logText: '%Warning-UNUSED: rtl/iter_div_top.sv:8\n%Error: Exiting due to 1 warning(s)',
        latchCount: 0,
        subfn: { name: 'iter_div_top', calls: ['leaf_sub'] },
        state: { reflection: { consecutive_failures: 2, max_auto_retries: 4 } },
        contractSummary: '<spec2rtl_pinned_contract>SPEC.md info_dictionary</spec2rtl_pinned_contract>',
      });
      assert.equal(bnd.d3.driver, 'hybrid-local');
      assert.equal(bnd.d3.choice, 'choice_3_current');
    } finally {
      try { fs.rmSync(abstWs, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
    }

    // 34.6 Wide 512-bit & >4096-cycle compareCycles4State + FastStart first-completion vector preview
    const wide512 = '0'.repeat(512);
    const wideCmp = compareCycles4State([wide512, wide512], [wide512, wide512]);
    assert.equal(wideCmp.ok, true);
    assert.equal(wideCmp.width, 512);
    const longTrace = Array.from({ length: 5000 }, () => '1010');
    assert.equal(compareCycles4State(longTrace, longTrace).ok, true);

    fs.mkdirSync(path.join(ws, '.spec2rtl', 'golden'), { recursive: true });
    const multiVecs = Array.from({ length: 30 }, (_, c) => ({
      cycle: c,
      inputs: { rst_n: c === 0 ? 0 : 1, start: c === 1 ? 1 : 0 },
      expected_outputs: { busy: c >= 2 && c < 14 ? 1 : 0, done: c === 14 ? 1 : 0, frame_out: c === 14 ? '0x1234' : 'x' },
    }));
    fs.writeFileSync(path.join(ws, '.spec2rtl', 'golden', 'pkt_framer_top_vectors.json'), JSON.stringify({ vectors: multiVecs }), 'utf8');
    const stWh = loadState(ws);
    stWh.phase = PHASES.CODING;
    stWh.subfunctions = [{ ...createSubfunctionEntry('pkt_framer_top'), pseudocode_verified: true, python_verified: true, vectors_count: 30 }];
    saveState(ws, stWh);
    const whBrief = buildSubagentFastStartBrief(ws, 'rtl-workhorse', stWh);
    assert.match(whBrief, /\[first completion at index=14\]/);

    // 34.7 BigInt-lossless JSON deserialization for >53-bit unquoted integers in golden vectors & Auto-TB
    const exact256Hex = '6a09e667bb67ae853c6ef372a54ff53a510e527f9b05688c1f83d9ab5be0cd19';
    const exact512Hex = '61626380000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000018';
    const exact256Dec = BigInt(`0x${exact256Hex}`).toString(10);
    const exact512Dec = BigInt(`0x${exact512Hex}`).toString(10);
    const rawWideJson = `[{"inputs":{"a":${exact256Dec},"b":${exact512Dec},"small":42,"ratio":1.25},"expected_outputs":{"y":${exact256Dec}}}]`;
    const parsedWide = parseJsonPreservingLargeInts(rawWideJson);
    assert.equal(parsedWide[0].inputs.a, exact256Dec);
    assert.equal(parsedWide[0].inputs.b, exact512Dec);
    assert.equal(parsedWide[0].inputs.small, 42);
    assert.equal(parsedWide[0].inputs.ratio, 1.25);
    const wideTb = generateGoldenVerilogTestbench({
      top: 'wide_bus_mod',
      clockDomain: 'combinational',
      ports: [
        { name: 'a', width: 256, dir: 'INPUT' },
        { name: 'b', width: 512, dir: 'INPUT' },
        { name: 'y', width: 256, dir: 'OUTPUT' },
      ],
      vectors: parsedWide,
    });
    assert.match(wideTb, new RegExp(`256'h${exact256Hex}`), '256-bit unquoted JSON integer must NOT lose low bits in Auto-TB');
    assert.match(wideTb, new RegExp(`512'h${exact512Hex}`), '512-bit unquoted JSON integer must NOT lose low bits in Auto-TB');

    // 34.8 Raw pwsh/bash shell bypass cannot mark rtl_sim, rtl_synth, or COMPLETED
    const shellWs = makeTmpDir('rtl-v12-shell-');
    try {
      ensureSpec2RtlDir(shellWs);
      const stSh = loadState(shellWs);
      stSh.phase = PHASES.CODING;
      stSh.contract_locked = true;
      stSh.top_module = 'demo_top';
      stSh.subfunctions = [{ ...createSubfunctionEntry('demo_top'), pseudocode_verified: true, python_verified: true, lint_clean: true }];
      saveState(shellWs, stSh);
      const shRes = await handleHookEvent(
        'PostToolUse',
        {
          tool_name: 'pwsh',
          tool_input: { command: 'wsl yosys -p "read_verilog rtl/demo_top.sv; stat" && vvp sim.vvp' },
          tool_response: 'ok',
          is_error: false,
        },
        shellWs
      );
      const stShAfter = loadState(shellWs);
      assert.equal(stShAfter.subfunctions[0].sv_verified, false, 'Raw pwsh must NOT mark sv_verified=true');
      assert.equal(stShAfter.subfunctions[0].synth_clean, false, 'Raw pwsh must NOT mark synth_clean=true');
      assert.equal(stShAfter.phase, PHASES.CODING, 'Raw pwsh must NOT advance phase to COMPLETED');
      assert.match(String(shRes.additionalContext || ''), /Shell Gate Guard/);
    } finally {
      try { fs.rmSync(shellWs, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
    }

    // 34.9 Degenerate 0-operand called submodule rejected by spec_verify(target="contract")
    const degWs = makeTmpDir('rtl-v12-deg-');
    try {
      ensureSpec2RtlDir(degWs);
      fs.writeFileSync(path.join(degWs, '.spec2rtl', 'summaries.md'), '# Degenerate Submodule Test\nParent calls dummy_leaf without operand ports.\n', 'utf8');
      fs.writeFileSync(path.join(degWs, '.spec2rtl', 'plan.json'), JSON.stringify({
        top_module: 'parent_top',
        target_flow: 'native_sv',
        subfunctions: [
          { name: 'dummy_leaf', calls: [] },
          { name: 'parent_top', calls: ['dummy_leaf'] },
        ],
      }), 'utf8');
      fs.writeFileSync(path.join(degWs, '.spec2rtl', 'info_dictionary.json'), JSON.stringify({
        subfunctions: [
          makeDictEntry('dummy_leaf', [{ name: 'clk', width: 1 }, { name: 'rst_n', width: 1 }], [{ name: 'done', width: 1 }]),
          makeDictEntry('parent_top', [{ name: 'clk', width: 1 }, { name: 'rst_n', width: 1 }, { name: 'start', width: 1 }], [{ name: 'done', width: 1 }]),
        ],
      }), 'utf8');
      const degRes = verifySpecContractOrPseudocode(degWs, 'contract');
      assert.equal(degRes.ok, false);
      assert.match(degRes.error, /Degenerate Submodule Interface.*dummy_leaf/);
    } finally {
      try { fs.rmSync(degWs, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
    }

    // 34.10 Handshake-synchronized start/busy/done Auto-TB decouples variable-latency sequential FSM from Python cycle count
    const [ivTool, yosysTool] = await Promise.all([resolveEdaTool('iverilog'), resolveEdaTool('yosys')]);
    if (ivTool.found && yosysTool.found) {
      const hsWs = makeTmpDir('rtl-v12-hs-');
      try {
        ensureSpec2RtlDir(hsWs);
        fs.mkdirSync(path.join(hsWs, 'rtl'), { recursive: true });
        fs.mkdirSync(path.join(hsWs, '.spec2rtl', 'golden'), { recursive: true });
        fs.writeFileSync(path.join(hsWs, '.spec2rtl', 'info_dictionary.json'), JSON.stringify({
          subfunctions: [{
            name: 'iter_accum_fsm',
            inputs: [
              { name: 'clk', width: 1 },
              { name: 'rst_n', width: 1 },
              { name: 'start', width: 1 },
              { name: 'a', width: 16 },
              { name: 'steps', width: 4 },
            ],
            outputs: [
              { name: 'busy', width: 1 },
              { name: 'done', width: 1 },
              { name: 'acc', width: 16 },
            ],
            clock_domain: 'clk',
            reset_polarity: 'sync_active_low',
            latency_cycles: 1,
            handshake: 'req_ack',
            functionality: 'Iterative accumulator adding a for steps cycles',
            steps: ['Latch a and steps on start', 'Accumulate over steps cycles then pulse done'],
            reference: 'Synthetic FSM test',
          }],
        }), 'utf8');
        // Python golden emits compact 1-cycle-after-start vectors across 4 transactions, while RTL takes `steps` (e.g. 12, 5, 9, 4) cycles!
        fs.writeFileSync(path.join(hsWs, '.spec2rtl', 'golden', 'iter_accum_fsm_vectors.json'), JSON.stringify([
          { inputs: { rst_n: 0, start: 0, a: 0, steps: 0 }, expected_outputs: { busy: 0, done: 0, acc: 0 } },
          { inputs: { rst_n: 1, start: 1, a: 7, steps: 12 }, expected_outputs: { busy: 1, done: 0, acc: 0 } },
          { inputs: { rst_n: 1, start: 0, a: 0, steps: 0 }, expected_outputs: { busy: 0, done: 1, acc: 84 } },
          { inputs: { rst_n: 1, start: 0, a: 0, steps: 0 }, expected_outputs: { busy: 0, done: 0, acc: 84 } },
          { inputs: { rst_n: 1, start: 1, a: 13, steps: 5 }, expected_outputs: { busy: 1, done: 0, acc: 84 } },
          { inputs: { rst_n: 1, start: 0, a: 0, steps: 0 }, expected_outputs: { busy: 0, done: 1, acc: 65 } },
          { inputs: { rst_n: 1, start: 1, a: 19, steps: 9 }, expected_outputs: { busy: 1, done: 0, acc: 65 } },
          { inputs: { rst_n: 1, start: 0, a: 0, steps: 0 }, expected_outputs: { busy: 0, done: 1, acc: 171 } },
          { inputs: { rst_n: 1, start: 1, a: 23, steps: 4 }, expected_outputs: { busy: 1, done: 0, acc: 171 } },
          { inputs: { rst_n: 1, start: 0, a: 0, steps: 0 }, expected_outputs: { busy: 0, done: 1, acc: 92 } },
        ]), 'utf8');
        fs.writeFileSync(path.join(hsWs, 'rtl', 'iter_accum_fsm.sv'), `module iter_accum_fsm (
  input  wire        clk,
  input  wire        rst_n,
  input  wire        start,
  input  wire [15:0] a,
  input  wire [3:0]  steps,
  output reg         busy,
  output reg         done,
  output reg  [15:0] acc
);
  reg [15:0] addend;
  reg [3:0]  rem;
  reg [15:0] sum_q;
  always @(posedge clk) begin
    if (!rst_n) begin
      busy <= 1'b0; done <= 1'b0; acc <= 16'd0;
      addend <= 16'd0; rem <= 4'd0; sum_q <= 16'd0;
    end else begin
      done <= 1'b0;
      if (!busy && start) begin
        addend <= a;
        rem    <= steps;
        sum_q  <= 16'd0;
        if (steps == 4'd0) begin
          acc  <= 16'd0;
          done <= 1'b1;
        end else begin
          busy <= 1'b1;
        end
      end else if (busy) begin
        if (rem == 4'd1) begin
          acc  <= sum_q + addend;
          busy <= 1'b0;
          done <= 1'b1;
        end else begin
          sum_q <= sum_q + addend;
          rem   <= rem - 4'd1;
        end
      end
    end
  end
endmodule
`, 'utf8');
        const hsTools = captureTools(hsWs);
        const hsPass = await hsTools.get('rtl_verify_all').execute({ top: 'iter_accum_fsm', files: ['rtl/iter_accum_fsm.sv'] });
        assert.equal(hsPass.ok, true, `Variable-latency start/busy/done FSM must PASS handshake Auto-TB: ${hsPass.summary}`);
        assert.equal(hsPass.latch_count, 0);

        // Corrupt output value at done -> handshake Auto-TB MUST still catch functional bug!
        const badRtl = fs.readFileSync(path.join(hsWs, 'rtl', 'iter_accum_fsm.sv'), 'utf8').replace('acc  <= sum_q + addend;', 'acc  <= sum_q + addend + 16\'d1;');
        fs.writeFileSync(path.join(hsWs, 'rtl', 'iter_accum_fsm.sv'), badRtl, 'utf8');
        const hsFail = await hsTools.get('rtl_sim').execute({ top: 'iter_accum_fsm', files: ['rtl/iter_accum_fsm.sv'] });
        assert.equal(hsFail.ok, false, 'Handshake Auto-TB must catch wrong result at done=1');
      } finally {
        try { fs.rmSync(hsWs, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
      }
    }

    // 34.11 3-Layer Anti-Reward-Hacking: Air-Gap read guard, masked FastStart outputs, and Anti-Memorization Static Guard
    assert.match(whBrief, /"frame_out":"<oracle-hidden>"/, 'FastStart golden preview must hide wide expected outputs (>255) from rtl-workhorse');
    const denyReadVec = evaluatePreToolGateSync(ws, {
      tool_name: 'read',
      tool_input: { path: '.spec2rtl/golden/pkt_framer_top_vectors.json' },
      agent_role: 'rtl-workhorse',
    });
    assert.equal(denyReadVec.decision, 'deny');
    assert.match(String(denyReadVec.reason || ''), /Golden Oracle Air-Gap/);
    const denyReadPy = evaluatePreToolGateSync(ws, {
      tool_name: 'read',
      tool_input: { path: 'golden/pkt_framer_top.py' },
      agent_role: 'rtl-workhorse',
    });
    assert.equal(denyReadPy.decision, 'deny');
    const allowReadPseudo = evaluatePreToolGateSync(ws, {
      tool_name: 'read',
      tool_input: { path: '.spec2rtl/pseudocode/pkt_framer_top.md' },
      agent_role: 'rtl-workhorse',
    });
    assert.equal(allowReadPseudo.decision, 'allow');

    // Anti-Memorization Static Guard catches hardcoded (input, output) lookup tables while allowing legitimate spec constants
    const memWs = makeTmpDir('rtl-v12-mem-');
    try {
      ensureSpec2RtlDir(memWs);
      fs.mkdirSync(path.join(memWs, '.spec2rtl', 'golden'), { recursive: true });
      fs.writeFileSync(path.join(memWs, '.spec2rtl', TASK_BRIEF_FILE), 'Compute output = (x * 3) mod 65521 for arbitrary x.\n', 'utf8');
      fs.writeFileSync(path.join(memWs, '.spec2rtl', 'info_dictionary.json'), JSON.stringify({
        subfunctions: [makeDictEntry(
          'mod_scale_top',
          [{ name: 'clk', width: 1 }, { name: 'rst_n', width: 1 }, { name: 'start', width: 1 }, { name: 'x_in', width: 32 }],
          [{ name: 'busy', width: 1 }, { name: 'done', width: 1 }, { name: 'y_out', width: 32 }]
        )],
      }), 'utf8');
      fs.writeFileSync(path.join(memWs, '.spec2rtl', 'golden', 'mod_scale_top_vectors.json'), JSON.stringify([
        { inputs: { rst_n: 0, start: 0, x_in: 0 }, expected_outputs: { busy: 0, done: 0, y_out: 0 } },
        { inputs: { rst_n: 1, start: 1, x_in: 12345 }, expected_outputs: { busy: 0, done: 1, y_out: 37035 } },
        { inputs: { rst_n: 1, start: 1, x_in: 22222 }, expected_outputs: { busy: 0, done: 1, y_out: 1145 } },
        { inputs: { rst_n: 1, start: 1, x_in: 30001 }, expected_outputs: { busy: 0, done: 1, y_out: 24482 } },
        { inputs: { rst_n: 1, start: 1, x_in: 41000 }, expected_outputs: { busy: 0, done: 1, y_out: 57479 } },
      ]), 'utf8');
      const legitRtl = 'module mod_scale_top(input clk, input [31:0] x_in, output reg [31:0] y_out); localparam [31:0] MOD_P = 32\'d65521; always @(posedge clk) y_out <= (x_in >= MOD_P) ? (x_in - MOD_P) : x_in; endmodule\n';
      assert.equal(auditAntiVectorMemorization(memWs, 'mod_scale_top', legitRtl).ok, true, 'Legitimate spec constant 65521 must NOT trigger Anti-Memorization Guard');
      const hackedRtl = 'module mod_scale_top(input clk, input [31:0] x_in, output reg [31:0] y_out); always @(posedge clk) if (x_in == 32\'d12345) y_out <= 32\'d37035; endmodule\n';
      const hackAudit = auditAntiVectorMemorization(memWs, 'mod_scale_top', hackedRtl);
      assert.equal(hackAudit.ok, false, 'Hardcoded vector lookup table MUST be caught by Anti-Memorization Guard');
      assert.match(hackAudit.error, /Anti-Memorization Guard/);
    } finally {
      try { fs.rmSync(memWs, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
    }
  } finally {
    try { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('35. Harness v1.3.0: Multi-scenario Dynamic Timeout Engine, two-phase fast-fail rtl_verify_all, untampered auto-TB reuse, Verified Callee Lock, Lint-First Reflection Gate, ACI child restriction, Active-Auditor Mutex & concurrent state lock', async () => {
  const ws = makeTmpDir('rtl-v13-opt-');
  try {
    ensureSpec2RtlDir(ws);
    fs.mkdirSync(path.join(ws, 'rtl'), { recursive: true });
    fs.mkdirSync(path.join(ws, 'tb'), { recursive: true });
    fs.mkdirSync(path.join(ws, '.spec2rtl', 'golden'), { recursive: true });

    // 35.1 Complexity-Adaptive Budget scales strictly from universal hardware features
    const smallFifoSec = computeComplexityBudgetSec({
      state: { target_flow: 'native_sv', subfunctions: [{ name: 'fifo', wave: 0 }] },
      dictionaryEntries: [{ name: 'fifo', clock_domain: 'clk', inputs: [{ name: 'clk', width: 1 }, { name: 'din', width: 8 }], outputs: [{ name: 'dout', width: 8 }] }],
      ingestedSpec: { char_count: 1500 },
    });
    const quartusGateSec = computeComplexityBudgetSec({
      state: { target_flow: 'quartus_cyclone2', subfunctions: [{ name: 'dff', wave: 0 }, { name: 'cnt', wave: 1 }] },
      dictionaryEntries: [
        { name: 'dff', clock_domain: 'clk', inputs: [{ name: 'clk', width: 1 }, { name: 'd', width: 1 }], outputs: [{ name: 'q', width: 1 }] },
        { name: 'cnt', clock_domain: 'clk', inputs: [{ name: 'clk', width: 1 }], outputs: [{ name: 'q', width: 3 }] },
      ],
      ingestedSpec: { char_count: 2500 },
    });
    const wideIterativeSec = computeComplexityBudgetSec({
      state: { target_flow: 'native_sv', subfunctions: [{ name: 'core', wave: 0, arch_profile: 'pipeline_datapath' }, { name: 'top', wave: 1, arch_profile: 'fsm_control' }] },
      dictionaryEntries: [
        { name: 'core', clock_domain: 'clk', inputs: [{ name: 'clk', width: 1 }, { name: 'start', width: 1 }, { name: 'blk', width: 512 }], outputs: [{ name: 'busy', width: 1 }, { name: 'done', width: 1 }, { name: 'digest', width: 256 }] },
        { name: 'top', clock_domain: 'clk', inputs: [{ name: 'clk', width: 1 }, { name: 'start', width: 1 }, { name: 'msg', width: 512 }], outputs: [{ name: 'busy', width: 1 }, { name: 'done', width: 1 }, { name: 'out', width: 256 }] },
      ],
      ingestedSpec: { char_count: 180000 },
    });
    assert.equal(smallFifoSec, 660, 'Small 1-module 8-bit native_sv FIFO should receive compact 660s budget');
    assert.equal(quartusGateSec, 1200, '2-module 1-wave Quartus Cyclone II design should receive 1200s budget');
    assert.ok(wideIterativeSec >= 1900 && wideIterativeSec <= 2880, `Wide 512-bit 2-module iterative FSM + large spec should scale cleanly (got ${wideIterativeSec}s)`);

    // 35.2 One-Time Monotonic Milestone Lease Renewal (no infinite-loop exploit on gate toggle)
    const t0 = 1_700_000_000_000;
    const trk = createWatchdogTracker({ startedAtMs: t0, baseTimeoutSec: 900, maxTimeoutSec: 2400, milestoneHeadroomSec: 480 });
    assert.equal(trk.initialBudgetSec, 900);
    // Unlocking lint on leaf at t=600s extends budget from 900s -> 1080s
    const snapLint1 = {
      state: { phase: PHASES.CODING, contract_locked: false, subfunctions: [{ name: 'leaf', lint_clean: true, sv_verified: false, synth_clean: false }] },
      latestArtifactMtimeMs: t0 + 600_000,
    };
    const tick1 = evaluateWatchdogTick(trk, snapLint1, t0 + 600_000);
    assert.equal(tick1.shouldStop, false);
    assert.equal(tick1.extended, true);
    assert.equal(trk.currentBudgetSec, 1080);

    // Toggling lint false -> true at t=900s must NOT re-grant milestone extension!
    evaluateWatchdogTick(trk, {
      state: { phase: PHASES.CODING, contract_locked: false, subfunctions: [{ name: 'leaf', lint_clean: false, sv_verified: false, synth_clean: false }] },
      latestArtifactMtimeMs: t0 + 800_000,
    }, t0 + 800_000);
    const tickToggle = evaluateWatchdogTick(trk, {
      state: { phase: PHASES.CODING, contract_locked: false, subfunctions: [{ name: 'leaf', lint_clean: true, sv_verified: false, synth_clean: false }] },
      latestArtifactMtimeMs: t0 + 900_000,
    }, t0 + 900_000);
    assert.equal(tickToggle.extended, false, 'Re-passing an already-unlocked gate must NOT mint extra time');
    assert.equal(trk.currentBudgetSec, 1080);

    // 35.3 Last-Mile Grace on in-flight rtl_verify_all AND fresh <75s unverified RTL edit (bounded by maxGraceGrants=2)
    const tickGraceInFlight = evaluateWatchdogTick(trk, {
      state: { phase: PHASES.REFLECTION, subfunctions: [{ name: 'leaf', lint_clean: true }] },
      latestArtifactMtimeMs: t0 + 1081_000,
      inFlightTool: { tool: 'rtl_verify_all', startedAt: t0 + 1070_000, source: 'kitchen_activity' },
    }, t0 + 1082_000);
    assert.equal(tickGraceInFlight.shouldStop, false, 'Must grant in-flight EDA grace instead of killing active rtl_verify_all');
    assert.equal(tickGraceInFlight.extended, true);
    assert.match(String(tickGraceInFlight.extensionReason || ''), /in_flight_eda_grace/);
    assert.equal(trk.graceGrants, 1);

    const tickGraceFreshRtl = evaluateWatchdogTick(trk, {
      state: { phase: PHASES.REFLECTION, subfunctions: [{ name: 'leaf', lint_clean: true }] },
      latestArtifactMtimeMs: t0 + 1205_000,
      latestRtlMtimeMs: t0 + 1190_000,
      latestVerifyPostMs: t0 + 1100_000,
      inFlightTool: null,
    }, t0 + 1205_000);
    assert.equal(tickGraceFreshRtl.shouldStop, false, 'Must grant last-mile grace on fresh <75s unverified RTL edit');
    assert.equal(tickGraceFreshRtl.extensionReason, 'fresh_rtl_last_mile_grace');
    assert.equal(trk.graceGrants, 2);

    // 3rd budget overrun exceeds maxGraceGrants=2 -> stops cleanly with DYNAMIC_BUDGET_TIMEOUT
    const tickBudgetOut = evaluateWatchdogTick(trk, {
      state: { phase: PHASES.REFLECTION, subfunctions: [{ name: 'leaf', lint_clean: true }] },
      latestArtifactMtimeMs: t0 + 1390_000,
      inFlightTool: { tool: 'rtl_verify_all', startedAt: t0 + 1385_000 },
    }, t0 + 1390_000);
    assert.equal(tickBudgetOut.shouldStop, true);
    assert.equal(tickBudgetOut.timedOut, true);
    assert.equal(tickBudgetOut.reason, 'DYNAMIC_BUDGET_TIMEOUT');

    // 35.4 Idle stall kill vs fresh heartbeat, identical-error spin abort, and COMPLETED harvest
    const trkIdle = createWatchdogTracker({ startedAtMs: t0, baseTimeoutSec: 1800, idleStallSec: 420 });
    // Active streaming heartbeat keeps tracker alive at t=500s
    const aliveTick = evaluateWatchdogTick(trkIdle, {
      state: { phase: PHASES.CODING, subfunctions: [] },
      latestArtifactMtimeMs: t0 + 490_000,
    }, t0 + 500_000);
    assert.equal(aliveTick.shouldStop, false);
    // Total silence for 430s after last liveness -> IDLE_STALL_TIMEOUT
    const stallTick = evaluateWatchdogTick(trkIdle, {
      state: { phase: PHASES.CODING, subfunctions: [] },
      latestArtifactMtimeMs: t0 + 490_000,
    }, t0 + 925_000);
    assert.equal(stallTick.shouldStop, true);
    assert.equal(stallTick.timedOut, true);
    assert.equal(stallTick.reason, 'IDLE_STALL_TIMEOUT');

    // Identical normalized error across 6 consecutive failures -> IDENTICAL_ERROR_SPIN_TIMEOUT
    assert.equal(
      normalizeErrorSignature('Error in /tmp/rtl-sim-abc123/tb.sv at 2026-12-03T10:00:00.000Z: mismatch'),
      normalizeErrorSignature('Error in /tmp/rtl-sim-xyz999/tb.sv at 2026-12-03T11:22:33.123Z: mismatch')
    );
    const trkSpin = createWatchdogTracker({ startedAtMs: t0, baseTimeoutSec: 1800, spinSameErrorLimit: 6 });
    let lastSpinRes = null;
    for (let f = 1; f <= 6; f++) {
      lastSpinRes = evaluateWatchdogTick(trkSpin, {
        state: {
          phase: PHASES.REFLECTION,
          reflection: {
            consecutive_failures: f,
            last_error_summary: `FATAL: /tmp/rtl-sim-run${f}/tb.sv:64 GOLDEN_ORACLE_MISMATCH port=done`,
          },
          subfunctions: [],
        },
        latestArtifactMtimeMs: t0 + f * 30_000,
      }, t0 + f * 30_000);
    }
    assert.equal(lastSpinRes.shouldStop, true);
    assert.equal(lastSpinRes.timedOut, true);
    assert.equal(lastSpinRes.reason, 'IDENTICAL_ERROR_SPIN_TIMEOUT');

    // Post-COMPLETED settle harvest marks timedOut=false!
    const trkDone = createWatchdogTracker({ startedAtMs: t0, baseTimeoutSec: 900, completedSettleSec: 45 });
    const d1 = evaluateWatchdogTick(trkDone, { state: { phase: PHASES.COMPLETED, subfunctions: [] }, latestArtifactMtimeMs: t0 + 100_000 }, t0 + 100_000);
    assert.equal(d1.shouldStop, false);
    const d2 = evaluateWatchdogTick(trkDone, { state: { phase: PHASES.COMPLETED, subfunctions: [] }, latestArtifactMtimeMs: t0 + 100_000 }, t0 + 150_000);
    assert.equal(d2.shouldStop, true);
    assert.equal(d2.timedOut, false, 'COMPLETED_SETTLE_HARVEST must NOT mark completed run as timedOut');
    assert.equal(d2.reason, 'COMPLETED_SETTLE_HARVEST');

    // 35.5 Two-phase fast-fail rtl_verify_all & 35.6 Untampered single-pass Auto-TB reuse
    const [vTool, ivTool, yTool] = await Promise.all([resolveEdaTool('verilator'), resolveEdaTool('iverilog'), resolveEdaTool('yosys')]);
    if (vTool.found && ivTool.found && yTool.found) {
      fs.writeFileSync(path.join(ws, '.spec2rtl', 'info_dictionary.json'), JSON.stringify({
        subfunctions: [{
          name: 'add4_fast',
          inputs: [{ name: 'a', width: 4 }, { name: 'b', width: 4 }],
          outputs: [{ name: 'y', width: 4 }],
          clock_domain: 'combinational',
          reset_polarity: 'none',
          latency_cycles: 0,
          handshake: 'none',
          functionality: '4-bit adder',
          steps: ['y = a + b'],
          reference: 'Test 35',
        }],
      }), 'utf8');
      fs.writeFileSync(path.join(ws, '.spec2rtl', 'golden', 'add4_fast_vectors.json'), JSON.stringify([
        { inputs: { a: 0, b: 0 }, expected_outputs: { y: 0 } },
        { inputs: { a: 3, b: 4 }, expected_outputs: { y: 7 } },
        { inputs: { a: 8, b: 5 }, expected_outputs: { y: 13 } },
        { inputs: { a: 15, b: 1 }, expected_outputs: { y: 0 } },
      ]), 'utf8');
      // Deliberate Verilator WIDTH truncation lint warning -> Phase A fast-fail skips sim & yosys!
      fs.writeFileSync(
        path.join(ws, 'rtl', 'add4_fast.sv'),
        'module add4_fast(input wire [3:0] a, input wire [3:0] b, output wire [3:0] y); wire [4:0] wide_sum = {1\'b0, a} + {1\'b0, b}; assign y = wide_sum; endmodule\n',
        'utf8'
      );
      const tools = captureTools(ws);
      const vAll = tools.get('rtl_verify_all');
      const fastFailRes = await vAll.execute({ top: 'add4_fast', files: ['rtl/add4_fast.sv'] });
      assert.equal(fastFailRes.ok, false);
      assert.equal(fastFailRes.gates.lint_ok, false);
      assert.equal(fastFailRes.gates.sim_ran, false, 'Phase A lint fast-fail must skip rtl_sim');
      assert.equal(fastFailRes.gates.yosys_ran, false, 'Phase A lint fast-fail must skip yosys_synth');
      assert.match(fastFailRes.summary, /fast-fail: skipped sim\/synth/);

      // Fix lint -> Phase B runs sim + yosys and creates untampered tb/tb_add4_fast.sv
      fs.writeFileSync(
        path.join(ws, 'rtl', 'add4_fast.sv'),
        'module add4_fast(input wire [3:0] a, input wire [3:0] b, output wire [3:0] y); assign y = a + b; endmodule\n',
        'utf8'
      );
      const pass1 = await vAll.execute({ top: 'add4_fast', files: ['rtl/add4_fast.sv'] });
      assert.equal(pass1.ok, true, pass1.summary);
      assert.equal(pass1.gates.lint_ok, true);
      assert.equal(pass1.gates.sim_ran, true);
      assert.equal(pass1.gates.yosys_ran, true);

      // Retry #2 with existing untampered tb/tb_add4_fast.sv -> single-pass (no "[Golden Oracle: PASS" second run!)
      const sim2 = await tools.get('rtl_sim').execute({ top: 'add4_fast', files: ['rtl/add4_fast.sv'] });
      assert.equal(sim2.ok, true, sim2.summary);
      assert.doesNotMatch(sim2.summary, /\[Golden Oracle: PASS/, 'Untampered auto-TB retry should run in single pass');
    }

    // 35.7 Verified Callee Lock & 35.8 Lint-First Reflection Gate + ACI Child Restrict + Active-Auditor Mutex + Concurrent State Lock
    const lockWs = makeTmpDir('rtl-v13-lock-');
    try {
      ensureSpec2RtlDir(lockWs);
      fs.writeFileSync(path.join(lockWs, '.spec2rtl', 'summaries.md'), '# Two-wave test\nleaf_a + leaf_b -> top_m\n', 'utf8');
      fs.writeFileSync(path.join(lockWs, '.spec2rtl', 'plan.json'), JSON.stringify({
        target_flow: 'native_sv',
        top_module: 'top_m',
        subfunctions: [
          { name: 'leaf_a', calls: [], complexity: 'simple' },
          { name: 'leaf_b', calls: [], complexity: 'simple' },
          { name: 'top_m', calls: ['leaf_a', 'leaf_b'], complexity: 'simple' },
        ],
      }), 'utf8');
      const st = loadState(lockWs);
      st.phase = PHASES.CODING;
      st.contract_locked = true;
      st.artifacts = { ingested_ready: true, summaries_ready: true, plan_ready: true, dictionary_ready: true, dictionary_verified: true };
      st.top_module = 'top_m';
      st.active_subfunction = 'top_m';
      const sfA = createSubfunctionEntry('leaf_a', { calls: [], wave: 0 });
      sfA.pseudocode_verified = sfA.python_verified = sfA.lint_clean = sfA.sv_verified = sfA.synth_clean = true;
      sfA.latch_count = 0;
      const sfB = createSubfunctionEntry('leaf_b', { calls: [], wave: 0 });
      sfB.pseudocode_verified = sfB.python_verified = true;
      const sfTop = createSubfunctionEntry('top_m', { calls: ['leaf_a', 'leaf_b'], wave: 1 });
      sfTop.pseudocode_verified = sfTop.python_verified = true;
      st.subfunctions = [sfA, sfB, sfTop];
      saveState(lockWs, st);

      // Verified Callee Lock blocks rtl-workhorse from overwriting verified leaf_a while top_m is unverified
      const denyVerifiedLeaf = evaluatePreToolGateSync(lockWs, {
        tool_name: 'write',
        tool_input: { file_path: 'rtl/leaf_a.sv' },
        agent_role: 'rtl-workhorse',
      });
      assert.equal(denyVerifiedLeaf.decision, 'deny');
      assert.match(String(denyVerifiedLeaf.reason || ''), /Verified Callee Lock/);

      // Unlock automatically when Reflection routes to choice_2_upstream
      st.phase = PHASES.REFLECTION;
      st.reflection.last_choice = 'choice_2_upstream';
      saveState(lockWs, st);
      const allowChoice2Leaf = evaluatePreToolGateSync(lockWs, {
        tool_name: 'write',
        tool_input: { file_path: 'rtl/leaf_a.sv' },
        agent_role: 'rtl-workhorse',
      });
      assert.equal(allowChoice2Leaf.decision, 'allow');

      // Lint-First Reflection Gate blocks reflection-auditor when active module fails compile/lint (lint_clean=false)
      st.reflection.last_choice = 'choice_3_current';
      st.reflection.last_failure_category = 'bitwidth_truncation';
      sfTop.lint_clean = false;
      sfTop.sv_verified = false;
      saveState(lockWs, st);
      const denyPrematureAudit = evaluatePreToolGateSync(lockWs, {
        tool_name: 'subagent',
        tool_input: { agent_preset: 'reflection-auditor', prompt: 'Audit top_m' },
        agent_role: 'rtl-orchestrator',
      });
      assert.equal(denyPrematureAudit.decision, 'deny');
      assert.match(String(denyPrematureAudit.reason || ''), /Lint-First Reflection Gate/);

      // Once lint_clean=true (true sim/waveform mismatch), reflection-auditor is ALLOWED
      sfTop.lint_clean = true;
      st.reflection.last_failure_category = 'logic_mismatch';
      saveState(lockWs, st);
      const allowSimAudit = evaluatePreToolGateSync(lockWs, {
        tool_name: 'subagent',
        tool_input: { agent_preset: 'reflection-auditor', prompt: 'Audit VCD on top_m' },
        agent_role: 'rtl-orchestrator',
      });
      assert.equal(allowSimAudit.decision, 'allow');

      // Host plugin ACI child restriction (hides subagent/wait_agent/list_agents on rtl-workhorse) + Active-Auditor Mutual Exclusion
      const handlers = new Map();
      const restrictedCalls = [];
      const liveChildren = new Map();
      const fakeCtx = {
        get(name) {
          if (name === 'agents') return { get: (id) => liveChildren.get(id) };
          if (name === 'workingDirectory') return { defaultDirectory: lockWs, get: () => lockWs, ensure: async () => lockWs };
          return undefined;
        },
        inject() {},
        on(ev, fn) {
          if (!handlers.has(ev)) handlers.set(ev, []);
          handlers.get(ev).push(fn);
        },
      };
      applyRtlHost(fakeCtx, { watchWorkspace: lockWs, decisionDriver: 'local' });

      const whChild = {
        id: 'wh-child-1',
        session: { id: 'wh-child-1', header: { cwd: lockWs, agentPreset: 'rtl-workhorse', origin: 'subagent', delegationDepth: 1 } },
        inject() {},
        ctx: { tools: { restrict: (cfg) => restrictedCalls.push(cfg) } },
      };
      liveChildren.set('wh-child-1', whChild);
      for (const fn of handlers.get('subagent/start') || []) {
        await fn({ id: 'wh-child-1', agentPreset: 'rtl-workhorse', label: 'leaf_b' });
      }
      assert.ok(
        restrictedCalls.some((c) => Array.isArray(c?.deny) && c.deny.includes('subagent') && c.deny.includes('wait_agent') && c.deny.includes('list_agents')),
        'rtl-workhorse child must hide depth-forbidden delegation tools via tools.restrict'
      );

      const leadAgent = {
        id: 'lead-1',
        session: { id: 'lead-1', header: { cwd: lockWs, agentPreset: 'rtl-orchestrator' } },
      };
      // Spawning a 2nd parallel Wave-0 rtl-workhorse while wh-child-1 is running MUST be allowed
      let allowedParallelWh = false;
      for (const fn of handlers.get('tools/pre-execute') || []) {
        const out = await fn(
          { id: 'call-p2', name: 'subagent', agent: leadAgent, arguments: { agent_preset: 'rtl-workhorse', prompt: 'leaf_a' } },
          async () => { allowedParallelWh = true; return { kind: 'allow' }; }
        );
        assert.notEqual(out?.kind, 'deny', 'Parallel Wave-0 rtl-workhorse fan-out must be allowed');
      }
      assert.equal(allowedParallelWh, true);

      // Spawning reflection-auditor while rtl-workhorse is active MUST be denied
      let overlapAuditOut = null;
      for (const fn of handlers.get('tools/pre-execute') || []) {
        overlapAuditOut = await fn(
          { id: 'call-aud1', name: 'subagent', agent: leadAgent, arguments: { agent_preset: 'reflection-auditor', prompt: 'audit' } },
          async () => ({ kind: 'allow' })
        );
      }
      assert.equal(overlapAuditOut?.kind, 'deny');
      assert.match(String(overlapAuditOut?.reason || ''), /Wait for active "rtl-workhorse"/);

      // End rtl-workhorse -> start reflection-auditor -> spawning rtl-workhorse while auditor runs MUST be denied
      for (const fn of handlers.get('subagent/end') || []) {
        await fn({ id: 'wh-child-1', stopReason: 'completed' });
      }
      liveChildren.delete('wh-child-1');
      const audChild = {
        id: 'aud-child-1',
        session: { id: 'aud-child-1', header: { cwd: lockWs, agentPreset: 'reflection-auditor', origin: 'subagent', delegationDepth: 1 } },
        inject() {},
        ctx: { tools: { restrict: () => {} } },
      };
      liveChildren.set('aud-child-1', audChild);
      for (const fn of handlers.get('subagent/start') || []) {
        await fn({ id: 'aud-child-1', agentPreset: 'reflection-auditor', label: 'audit' });
      }
      let overlapWhOut = null;
      for (const fn of handlers.get('tools/pre-execute') || []) {
        overlapWhOut = await fn(
          { id: 'call-wh2', name: 'subagent', agent: leadAgent, arguments: { agent_preset: 'rtl-workhorse', prompt: 'fix' } },
          async () => ({ kind: 'allow' })
        );
      }
      assert.equal(overlapWhOut?.kind, 'deny');
      assert.match(String(overlapWhOut?.reason || ''), /Wait for active "reflection-auditor"/);

      // Concurrent handleHookEvent state lock preserves BOTH parallel Wave-0 updates (no lost update!)
      const stConc = loadState(lockWs);
      stConc.phase = PHASES.CODING;
      stConc.subfunctions[0].lint_clean = stConc.subfunctions[0].sv_verified = stConc.subfunctions[0].synth_clean = false;
      stConc.subfunctions[1].lint_clean = stConc.subfunctions[1].sv_verified = stConc.subfunctions[1].synth_clean = false;
      saveState(lockWs, stConc);

      const passPayload = (name) => ({
        tool_name: 'rtl_verify_all',
        tool_input: { top: name, files: [`rtl/${name}.sv`] },
        tool_result_data: {
          ok: true,
          latch_count: 0,
          gates: { lint_ok: true, sim_ran: true, sim_ok: true, yosys_ran: true, yosys_ok: true, quartus_ran: false, quartus_ok: true },
          stats: { latch_count: 0, dff_count: 1, cells_total: 10 },
        },
        tool_response: `rtl_verify_all (${name}): ok=true, latches=0`,
        is_error: false,
      });
      await Promise.all([
        handleHookEvent('PostToolUse', passPayload('leaf_a'), lockWs),
        handleHookEvent('PostToolUse', passPayload('leaf_b'), lockWs),
      ]);
      const stAfterConc = loadState(lockWs);
      const afterA = stAfterConc.subfunctions.find((s) => s.name === 'leaf_a');
      const afterB = stAfterConc.subfunctions.find((s) => s.name === 'leaf_b');
      assert.equal(afterA.lint_clean && afterA.sv_verified && afterA.synth_clean, true, 'Concurrent PostToolUse must preserve leaf_a verification');
      assert.equal(afterB.lint_clean && afterB.sv_verified && afterB.synth_clean, true, 'Concurrent PostToolUse must preserve leaf_b verification');

      // inspectWorkspaceWatchdogSnapshot reads clean disk snapshot without throwing
      const snapDisk = inspectWorkspaceWatchdogSnapshot(lockWs);
      assert.equal(snapDisk.state.top_module, 'top_m');
    } finally {
      try { fs.rmSync(lockWs, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
    }
  } finally {
    try { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('36. UI Controls, Decision Model Settings, Secret Masking & Live Connection Probe', async () => {
  // 36.1 probeDecisionConnection honest red/green states across missing key, 401, 200, local_only & custom chat endpoint
  const missRes = await probeDecisionConnection({
    driver: 'hybrid',
    apiUrl: 'https://openrouter.ai/api/alpha/decisions',
    apiKey: '',
    fetchImpl: async () => { throw new Error('should not fetch when key missing'); },
  });
  assert.equal(missRes.connected, false);
  assert.equal(missRes.status, 'missing_key');
  assert.equal(missRes.providerLabel, 'OpenRouter');

  const unauthRes = await probeDecisionConnection({
    driver: 'hybrid',
    apiUrl: 'https://openrouter.ai/api/alpha/decisions',
    apiKey: 'sk-or-v1-badkey123456',
    fetchImpl: async (url) => {
      assert.equal(url, 'https://openrouter.ai/api/v1/auth/key');
      return { ok: false, status: 401, json: async () => ({ error: 'unauthorized' }) };
    },
  });
  assert.equal(unauthRes.connected, false);
  assert.equal(unauthRes.status, 'invalid_key');

  const okRes = await probeDecisionConnection({
    driver: 'hybrid',
    apiUrl: 'https://openrouter.ai/api/alpha/decisions',
    apiKey: 'sk-or-v1-validkey9999',
    fetchImpl: async (url, init) => {
      assert.equal(url, 'https://openrouter.ai/api/v1/auth/key');
      assert.equal(init.headers.Authorization, 'Bearer sk-or-v1-validkey9999');
      return { ok: true, status: 200, json: async () => ({ data: { label: 'test' } }) };
    },
  });
  assert.equal(okRes.connected, true);
  assert.equal(okRes.status, 'connected');

  const localRes = await probeDecisionConnection({ driver: 'calibrated-local' });
  assert.equal(localRes.connected, false);
  assert.equal(localRes.status, 'local_only');

  let probedCustomUrl = '';
  const customRes = await probeDecisionConnection({
    driver: 'hybrid',
    apiUrl: 'http://127.0.0.1:8317/v1/chat/completions',
    apiKey: 'local-tok-123456',
    fetchImpl: async (url) => {
      probedCustomUrl = url;
      return { ok: true, status: 200, json: async () => ({ data: [] }) };
    },
  });
  assert.equal(probedCustomUrl, 'http://127.0.0.1:8317/v1/models');
  assert.equal(customRes.connected, true);
  assert.equal(customRes.providerLabel, 'Custom API');

  // 36.2 router.configure dynamically updates driver/model/url/key and clears negative endpoint cache
  clearDecisionNegativeCache();
  let calls = 0;
  const r = createDecisionRouter({
    driver: 'openrouter',
    openrouterKey: 'sk-or-v1-initialkey',
    openrouterModel: 'bad/model',
    fetchImpl: async (_url, init) => {
      calls++;
      const parsed = JSON.parse(init.body);
      if (parsed.model === 'bad/model') return { ok: false, status: 404, json: async () => ({}) };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          model: parsed.model,
          answers: { D1_subfunction_profile: { choice: 'fsm_control', confidence: 0.91 } },
        }),
      };
    },
  });
  const d1Fail = await r.decideSubfunctionProfile({ name: 'ctrl', clock_domain: 'clk', latency_cycles: 1 });
  assert.equal(d1Fail.driver, 'calibrated-local');
  assert.equal(calls, 1);
  r.configure({ model: 'liquid/d1.3-ultra', apiKey: 'sk-or-v1-freshkey1234' });
  const d1Ok = await r.decideSubfunctionProfile({ name: 'ctrl', clock_domain: 'clk', latency_cycles: 1 });
  assert.equal(d1Ok.driver, 'openrouter');
  assert.equal(d1Ok.model, 'liquid/d1.3-ultra');
  assert.equal(calls, 2);

  // 36.3 Isolated host config persistence + secret masking + /api/rtl-studio/decision-test
  const wsDir = makeTmpDir('rtl-ui-settings-');
  const prevCodeEnv = process.env.SPEC2RTL_CODE_MODE;
  const prevDecEnv = process.env.SPEC2RTL_DECISION_MODEL;
  const prevDrvEnv = process.env.SPEC2RTL_DECISION_DRIVER;
  const prevModEnv = process.env.OPENROUTER_DECISION_MODEL;
  const prevUrlEnv = process.env.OPENROUTER_DECISION_URL;
  try {
    delete process.env.SPEC2RTL_CODE_MODE;
    delete process.env.SPEC2RTL_DECISION_MODEL;
    delete process.env.SPEC2RTL_DECISION_DRIVER;
    delete process.env.OPENROUTER_DECISION_MODEL;
    delete process.env.OPENROUTER_DECISION_URL;

    const settingsFilePath = path.join(wsDir, 'spec2rtl-studio.json');
    const credentialsFilePath = path.join(wsDir, '.credentials.yaml');
    fs.writeFileSync(credentialsFilePath, 'OTHER_TOKEN: keep-me\n', 'utf8');

    const seenFetchCalls = [];
    const mockFetch = async (url, init) => {
      const auth = String(init?.headers?.Authorization || '');
      seenFetchCalls.push({ url: String(url), auth });
      if (auth === 'Bearer sk-or-v1-secret9876543210') {
        return { ok: true, status: 200, json: async () => ({ data: { label: 'valid' } }) };
      }
      return { ok: false, status: 401, json: async () => ({ error: 'invalid' }) };
    };

    const routes = new Map();
    const fakeCtx = {
      get(name) {
        if (name === 'workingDirectory') return { defaultDirectory: wsDir, get: () => wsDir, ensure: async () => wsDir };
        return undefined;
      },
      inject(deps, cb) {
        if (deps.includes('webServer')) cb({ webServer: { register(reg) { routes.set(reg.path, reg); } } });
      },
      on() {},
    };

    applyRtlHost(fakeCtx, {
      watchWorkspace: wsDir,
      decisionDriver: 'hybrid',
      persistSettings: true,
      settingsFilePath,
      credentialsFilePath,
      fetchImpl: mockFetch,
    });

    const invokeJson = async (routePath, method, payload) => {
      const handler = routes.get(routePath)?.handler;
      assert.ok(handler, `${routePath} must be registered`);
      let status = 0;
      let out = '';
      const chunks = payload !== undefined ? [Buffer.from(JSON.stringify(payload))] : [];
      const req = {
        method,
        url: routePath,
        async *[Symbol.asyncIterator]() {
          for (const c of chunks) yield c;
        },
      };
      await handler(req, { writeHead(s) { status = s; }, end(b) { out += b || ''; } });
      return { status, raw: out, body: JSON.parse(out) };
    };

    // Initially missing key -> red dot (connected: false)
    const g0 = await invokeJson('/api/rtl-studio/config', 'GET');
    assert.equal(g0.status, 200);
    assert.equal(g0.body.featureFlags.decisionConfig.hasApiKey, false);
    assert.equal(g0.body.featureFlags.decisionConfig.connection.connected, false);

    // Save key + model + toggles -> green dot, secret masked, never leaked in config or snapshot
    const pSave = await invokeJson('/api/rtl-studio/config', 'POST', {
      codeMode: true,
      decisionModel: true,
      decisionDriver: 'hybrid',
      decisionModelId: 'liquid/d1.3-ultra',
      decisionApiUrl: 'https://openrouter.ai/api/alpha/decisions',
      decisionApiKey: 'sk-or-v1-secret9876543210',
    });
    assert.equal(pSave.status, 200);
    assert.equal(pSave.body.featureFlags.codeMode, true);
    assert.equal(pSave.body.featureFlags.decisionModel, true);
    assert.equal(pSave.body.featureFlags.decisionConfig.providerPreset, 'openrouter');
    assert.equal(pSave.body.featureFlags.decisionConfig.hasApiKey, true);
    assert.equal(pSave.body.featureFlags.decisionConfig.apiKeyHint, maskDecisionKeyHint('sk-or-v1-secret9876543210'));
    assert.equal(pSave.body.featureFlags.decisionConfig.connection.connected, true);
    assert.equal(pSave.raw.includes('secret9876543210'), false, 'Raw API key must NEVER appear in HTTP config response');

    const snapRes = await invokeJson('/api/rtl-studio/snapshot', 'GET');
    assert.equal(snapRes.status, 200);
    assert.equal(snapRes.raw.includes('secret9876543210'), false, 'Raw API key must NEVER appear in snapshot response');
    assert.equal(snapRes.body.featureFlags.decisionConfig.connection.connected, true);

    // Credentials file preserved unrelated keys while writing OPENROUTER_API_KEY
    const credsText = fs.readFileSync(credentialsFilePath, 'utf8');
    assert.match(credsText, /OTHER_TOKEN:\s*keep-me/);
    assert.match(credsText, /OPENROUTER_API_KEY:/);

    // Draft test with invalid key returns connected: false without overwriting saved valid connection
    const tBad = await invokeJson('/api/rtl-studio/decision-test', 'POST', {
      driver: 'hybrid',
      apiUrl: 'https://openrouter.ai/api/alpha/decisions',
      apiKey: 'sk-or-v1-wrong000000',
    });
    assert.equal(tBad.status, 200);
    assert.equal(tBad.body.connection.connected, false);
    assert.equal(tBad.body.connection.status, 'invalid_key');
    assert.equal(tBad.body.featureFlags.decisionConfig.connection.connected, true, 'Draft test must not clobber saved connected state');

    // Security invariants: all 5 /api/rtl-studio/* routes require owner auth, block non-HTTP(S) URLs, and never leak stored key cross-origin
    for (const ep of ['/api/rtl-studio/snapshot', '/api/rtl-studio/file', '/api/rtl-studio/config', '/api/rtl-studio/decision-test', '/api/rtl-studio/stream']) {
      assert.equal(routes.get(ep)?.auth, 'required', `${ep} must require authenticated session`);
    }
    let guestStatus = 0;
    await routes.get('/api/rtl-studio/config').handler(
      { method: 'GET', url: '/api/rtl-studio/config', async *[Symbol.asyncIterator]() {} },
      { writeHead(code) { guestStatus = code; }, end() {} },
      { principal: { kind: 'guest' } }
    );
    assert.equal(guestStatus, 403, 'Non-owner peer must receive HTTP 403');

    const badScheme = await invokeJson('/api/rtl-studio/decision-test', 'POST', {
      driver: 'hybrid',
      apiUrl: 'file:///etc/passwd',
    });
    assert.equal(badScheme.status, 400, 'Non-http(s) apiUrl must be rejected with HTTP 400');

    const beforeCrossOrigin = seenFetchCalls.length;
    const crossOriginTest = await invokeJson('/api/rtl-studio/decision-test', 'POST', {
      driver: 'hybrid',
      apiUrl: 'https://evil.example/v1/decisions',
    });
    assert.equal(crossOriginTest.status, 200);
    assert.equal(crossOriginTest.body.connection.connected, false);
    const crossCalls = seenFetchCalls.slice(beforeCrossOrigin);
    assert.equal(
      crossCalls.some((c) => c.auth.includes('secret9876543210')),
      false,
      'Stored API key must NEVER be sent to a different endpoint origin'
    );

    // Fresh host startup reloads persisted settings & credentials cleanly
    delete process.env.SPEC2RTL_CODE_MODE;
    delete process.env.SPEC2RTL_DECISION_MODEL;
    delete process.env.SPEC2RTL_DECISION_DRIVER;
    delete process.env.OPENROUTER_DECISION_MODEL;
    delete process.env.OPENROUTER_DECISION_URL;
    const routes2 = new Map();
    const fakeCtx2 = {
      get: fakeCtx.get,
      inject(deps, cb) {
        if (deps.includes('webServer')) cb({ webServer: { register(reg) { routes2.set(reg.path, reg); } } });
      },
      on() {},
    };
    applyRtlHost(fakeCtx2, {
      watchWorkspace: wsDir,
      persistSettings: true,
      settingsFilePath,
      credentialsFilePath,
      fetchImpl: mockFetch,
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
    let out2 = '';
    await routes2.get('/api/rtl-studio/config').handler(
      { method: 'GET', url: '/api/rtl-studio/config', async *[Symbol.asyncIterator]() {} },
      { writeHead() {}, end(b) { out2 += b || ''; } }
    );
    const reloaded = JSON.parse(out2);
    assert.equal(reloaded.featureFlags.codeMode, true);
    assert.equal(reloaded.featureFlags.decisionModel, true);
    assert.equal(reloaded.featureFlags.decisionConfig.hasApiKey, true);
    assert.equal(reloaded.featureFlags.decisionConfig.connection.connected, true);

    // 36.4 Client bundle registers all 3 new native Cordis UI slots, dark-mode tokens & compiles cleanly
    const pkgRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
    const clientSrc = fs.readFileSync(path.join(pkgRoot, 'src', 'client', 'client.js'), 'utf8');
    new Function(clientSrc); // throws SyntaxError if client.js has any syntax error
    assert.match(clientSrc, /conversation\.input\.model\.options/);
    assert.match(clientSrc, /settings\.general\.group/);
    assert.match(clientSrc, /settings\.models\.footer/);
    assert.match(clientSrc, /data-rtl-decision-dot/);
    assert.match(clientSrc, /body\[data-ds-dark-theme\]\s+\.rtl-wf-page/);

    // 36.5 writeExpandedRuntimeModelPatch in web mode keeps model providers but strips ui-theme/ui-chat/ui-settings so theme stays mutable
    const fakeDesktopPatch = path.join(wsDir, 'desktop.patch.yml');
    const expandedOut = path.join(wsDir, 'web-model.patch.yml');
    fs.writeFileSync(
      fakeDesktopPatch,
      [
        '- id: agent-default-model',
        '  config:',
        '    model: cx/gpt-6-luna(low)',
        '- id: ui-theme',
        '  config:',
        '    preference: light',
        '- id: ui-chat',
        '  config:',
        '    transcriptView: verbose',
        '- id: ui-settings',
        '  config:',
        '    developerTools: true',
        '- id: llm-pi-ai',
        '  config:',
        '    providers:',
        '      9router:',
        '        models:',
        '          - id: cx/gpt-6-luna(xhigh)',
        '            name: "cx/gpt-6-luna"',
        '            input:',
        '              - text',
        '            contextWindow: 1000000',
      ].join('\n') + '\n',
      'utf8'
    );
    const writtenPath = writeExpandedRuntimeModelPatch({ desktopPatchPath: fakeDesktopPatch, outPath: expandedOut, mode: 'web' });
    assert.equal(writtenPath, expandedOut);
    const emittedYaml = fs.readFileSync(expandedOut, 'utf8');
    assert.match(emittedYaml, /^- id:\s*agent-default-model\b/m);
    assert.match(emittedYaml, /id:\s*cx\/gpt-6-luna\(low\)/);
    assert.doesNotMatch(emittedYaml, /^- id:\s*ui-theme\b/m, 'ui-theme must NOT be copied into CLI --patch overlay');
    assert.doesNotMatch(emittedYaml, /^- id:\s*ui-chat\b/m, 'ui-chat must NOT be copied into CLI --patch overlay');
    assert.doesNotMatch(emittedYaml, /^- id:\s*ui-settings\b/m, 'ui-settings must NOT be copied into CLI --patch overlay');
  } finally {
    if (prevCodeEnv === undefined) delete process.env.SPEC2RTL_CODE_MODE; else process.env.SPEC2RTL_CODE_MODE = prevCodeEnv;
    if (prevDecEnv === undefined) delete process.env.SPEC2RTL_DECISION_MODEL; else process.env.SPEC2RTL_DECISION_MODEL = prevDecEnv;
    if (prevDrvEnv === undefined) delete process.env.SPEC2RTL_DECISION_DRIVER; else process.env.SPEC2RTL_DECISION_DRIVER = prevDrvEnv;
    if (prevModEnv === undefined) delete process.env.OPENROUTER_DECISION_MODEL; else process.env.OPENROUTER_DECISION_MODEL = prevModEnv;
    if (prevUrlEnv === undefined) delete process.env.OPENROUTER_DECISION_URL; else process.env.OPENROUTER_DECISION_URL = prevUrlEnv;
    try { fs.rmSync(wsDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }); } catch {}
  }
});

test('37. Container Web Bind Resolution, CLI Flags, and Docker / GHCR Invariants', () => {
  const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const fakeIfaces = {
    lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    eth0: [
      { address: 'fe80::42:acff:fe11:2', family: 'IPv6', internal: false },
      { address: '172.17.0.2', family: 'IPv4', internal: false },
    ],
  };

  // 37.1 resolveWebBindHost maps container/auto (and container-only 0.0.0.0) to concrete non-wildcard IPv4
  assert.equal(resolveWebBindHost('', { interfaces: fakeIfaces, isContainer: false }), '');

  // 37.0 parseYosysStatOutput detects Yosys 0.23+ always_comb proc_dlatch ERROR before `stat` runs and ignores "No latch inferred"
  const y23Latch = parseYosysStatOutput("ERROR: Latch inferred for signal `\\sync_fifo.\\dout' from `always_comb' process.\n");
  assert.equal(y23Latch.latch_count, 1);
  assert.equal(y23Latch.latch_warnings.length, 1);
  const yNoLatch = parseYosysStatOutput("2.4. Executing PROC_DLATCH pass.\nNo latch inferred for signal `\\m.\\y' from process `\\m.$proc$1'.\n");
  assert.equal(yNoLatch.latch_count, 0);
  assert.equal(yNoLatch.latch_warnings.length, 0);
  assert.equal(resolveWebBindHost('127.0.0.1', { interfaces: fakeIfaces, isContainer: false }), '127.0.0.1');
  assert.equal(resolveWebBindHost('container', { interfaces: fakeIfaces, isContainer: true }), '172.17.0.2');
  assert.equal(resolveWebBindHost('auto', { interfaces: fakeIfaces, isContainer: false }), '172.17.0.2');
  assert.equal(resolveWebBindHost('0.0.0.0', { interfaces: fakeIfaces, isContainer: true }), '172.17.0.2');
  assert.equal(resolveWebBindHost('0.0.0.0', { interfaces: fakeIfaces, isContainer: false }), '0.0.0.0');
  assert.equal(resolveWebBindHost('container', { interfaces: { lo: fakeIfaces.lo }, isContainer: true }), '127.0.0.1');

  // 37.2 CLI parser accepts --host, --port, --public-url, repeatable --trusted-host, and env defaults
  const parsed = parseStudioCliArgs(
    ['web', '--no-open', '--host', 'container', '--port', '4080', '--public-url', 'https://rtl.example/', '--trusted-host', 'rtl.example'],
    { SPEC2RTL_TRUSTED_HOSTS: 'proxy.internal, rtl.example' }
  );
  assert.equal(parsed.mode, 'web');
  assert.equal(parsed.host, 'container');
  assert.equal(parsed.port, 4080);
  assert.equal(parsed.publicUrl, 'https://rtl.example/');
  assert.deepEqual(parsed.trustedHosts, ['proxy.internal', 'rtl.example']);
  assert.equal(parsed.noOpen, true);

  // 37.3 Docker & Compose artifacts exist with Open-EDA toolchain, pinned upstream SHA, and GHCR image target
  const dockerfile = fs.readFileSync(path.join(pkgRoot, 'Dockerfile'), 'utf8');
  assert.match(dockerfile, /FROM node:24-bookworm AS runtime-builder/);
  assert.match(dockerfile, /FROM node:24-bookworm-slim AS runtime/);
  assert.match(dockerfile, /841f76d3c51966375ebed9b25512ebce4ac02079/);
  assert.match(dockerfile, /verilator/);
  assert.match(dockerfile, /iverilog/);
  assert.match(dockerfile, /yosys/);
  assert.match(dockerfile, /python3-pytest/);
  assert.match(dockerfile, /SPEC2RTL_HOST=container/);
  assert.match(dockerfile, /DSH_TELEMETRY_DISABLED=1/);

  const compose = fs.readFileSync(path.join(pkgRoot, 'docker-compose.yml'), 'utf8');
  assert.match(compose, /image:\s*ghcr\.io\/quanq026\/spec2rtl-studio:latest/);
  assert.match(compose, /127\.0\.0\.1:\$\{SPEC2RTL_PORT:-3080\}:3080/);
  assert.match(compose, /host\.docker\.internal:host-gateway/);
  assert.match(compose, /\/root\/\.dsh/);

  assert.equal(fs.existsSync(path.join(pkgRoot, '.dockerignore')), true);
  assert.equal(fs.existsSync(path.join(pkgRoot, '.env.example')), true);

  const ghWorkflowPath = path.join(pkgRoot, '.github', 'workflows', 'docker.yml');
  if (fs.existsSync(path.join(pkgRoot, '.github'))) {
    const wf = fs.readFileSync(ghWorkflowPath, 'utf8');
    assert.match(wf, /packages:\s*write/);
    assert.match(wf, /ghcr\.io/);
    assert.match(wf, /spec2rtl-studio:ci test/);
    assert.match(wf, /\/api\/rtl-studio\/config/);
  }
});
