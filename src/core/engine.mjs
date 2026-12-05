/**
 * Spec2RTL+ Core State Machine, DAG Validator, Hardware Contract Enforcer,
 * 3-Gate EDA Verification Tracker & Trajectory-Aware Reflection Engine.
 *
 * Pure workspace logic (zero imports from Cordis or DSH runtime packages).
 * Works identically across CLI headless, Cordis native plugin, Web UI SSE, and node:test.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDecisionRouter, DECISION_DRIVERS } from './decision-router.mjs';
import { normalizeClockDomain } from './quartus-project.mjs';
import { parseGoldenVectorBits, parseJsonPreservingLargeInts } from './vcd-and-cycles.mjs';

export const STATE_DIR = '.spec2rtl';
export const STATE_FILE = 'state.json';
export const TRACE_FILE = 'trace.jsonl';
export const DECISIONS_FILE = 'decisions.jsonl';
export const LESSONS_FILE = 'prompt_lessons.json';
export const PLAN_FILE = 'plan.json';
export const DICT_FILE = 'info_dictionary.json';
export const SUMMARIES_FILE = 'summaries.md';
export const INGEST_FILE = 'ingested_spec.json';
export const TASK_BRIEF_FILE = 'task_brief.md';
export const SPEC_EXTRACTED_FILE = 'spec_extracted.txt';
export const PPA_FILE = 'ppa_report.json';
export const QUARTUS_REPORT_FILE = 'quartus_report.json';

const NO_WORKSPACE_BANNER =
  '[RTL Studio — Not work in workspace]\n' +
  'No project workspace is attached (isolated scratchpad). Answer conceptual/Verilog/HLS/architecture questions or code snippet requests directly in chat without calling spec_ingest, spawning subagents, or writing files. Only write files or run EDA tools inside this scratchpad if the user explicitly asks to simulate or synthesize hardware.';

export function getEffectiveMaxAutoRetries(state) {
  const raw = Number(state?.reflection?.max_auto_retries || 4);
  if (raw !== 4) return raw;
  const subs = Array.isArray(state?.subfunctions) ? state.subfunctions : [];
  const isComplex = subs.length >= 2 || subs.some((s) => s?.arch_profile && s.arch_profile !== 'comb_logic');
  return isComplex ? 8 : 6;
}

export function isNoWorkspaceCwd(cwd) {
  return Boolean(cwd && /[\\/]\.dsh[\\/]no-workspace(?:[\\/]|$)/i.test(String(cwd)));
}

export function hasPipelineStarted(state) {
  return Boolean(
    state?.spec_path ||
      state?.artifacts?.ingested_ready ||
      state?.artifacts?.summaries_ready ||
      state?.artifacts?.plan_ready ||
      (Array.isArray(state?.subfunctions) && state.subfunctions.length > 0)
  );
}

export const PHASES = Object.freeze({
  STAGE0_INGEST: 'stage0_ingest',
  UNDERSTANDING: 'understanding',
  CODING: 'coding',
  REFLECTION: 'reflection',
  SYNTHESIS_SIGNOFF: 'synthesis_signoff',
  COMPLETED: 'completed',
});

export const TARGET_FLOWS = Object.freeze({
  NATIVE_SV: 'native_sv',
  HLS_CPP: 'hls_cpp',
  DUAL: 'dual',
  QUARTUS_CYCLONE2: 'quartus_cyclone2',
});

export const KNOWN_ROLES = Object.freeze([
  'rtl-orchestrator',
  'spec-architect',
  'spec-verifier',
  'pseudo-coder',
  'python-golden-coder',
  'rtl-workhorse',
  'reflection-auditor',
  // Backwards-compatible aliases
  'spec2rtl-orchestrator',
  'python-coder',
  'coder-workhorse',
  'cross-auditor',
]);

export const SHELL_TOOLS = new Set([
  'bash',
  'pwsh',
  'persistent_bash',
  'persistent_pwsh',
  'execute_command',
]);

export const EDA_TOOLS = new Set([
  'spec_ingest',
  'spec_verify',
  'python_golden_test',
  'cpp_diff_test',
  'rtl_lint',
  'rtl_sim',
  'yosys_synth',
  'quartus_compile',
  'rtl_verify_all',
  'yosys_equiv',
  'rtl_formal_check',
  'rtl_rank_candidates',
  'rtl_compare_cycles',
  'vcd_inspect',
]);

export const FILE_MUTATION_TOOLS = new Set([
  'write',
  'edit',
  'apply_patch',
  'str_replace_editor',
  'write_file',
  'edit_file',
]);

const PLACEHOLDER_RE = /\b(tbd|todo|fixme|placeholder|to be determined|fill later)\b|\.\.\./i;
const VALID_RESET_POLARITIES = new Set([
  'sync_active_low',
  'async_active_low',
  'sync_active_high',
  'async_active_high',
  'none',
]);
const VALID_HANDSHAKES = new Set(['none', 'valid_ready', 'req_ack', 'enable']);

export function resolveTargetFlow(explicitFlow) {
  const raw = String(explicitFlow || process.env.SPEC2RTL_TARGET_FLOW || TARGET_FLOWS.NATIVE_SV)
    .trim()
    .toLowerCase();
  if (raw === 'quartus' || raw === 'quartus2' || raw === 'quartus_ii' || raw === 'cyclone2' || raw === 'cyclone_ii' || raw === 'quartus_cyclone2') {
    return TARGET_FLOWS.QUARTUS_CYCLONE2;
  }
  if (raw === 'sv' || raw === 'verilog' || raw === 'systemverilog' || raw === 'native_sv') {
    return TARGET_FLOWS.NATIVE_SV;
  }
  if (raw === 'dual' || raw === 'both') return TARGET_FLOWS.DUAL;
  if (raw === 'hls' || raw === 'hls_cpp' || raw === 'cpp') return TARGET_FLOWS.HLS_CPP;
  return TARGET_FLOWS.NATIVE_SV;
}

export function ensureSpec2RtlDir(cwd) {
  const dir = path.join(cwd, STATE_DIR);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'pseudocode'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'golden'), { recursive: true });
  return dir;
}

/**
 * Atomic file write using temp file + rename to prevent torn JSON reads during SSE streaming or Wave runs.
 */
export function atomicWriteFileSync(targetPath, content) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  try {
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    // Fallback copy+unlink on transient Windows AV lock
    try {
      fs.writeFileSync(targetPath, content, 'utf8');
    } finally {
      fs.rmSync(tmpPath, { force: true });
    }
    if (err && !fs.existsSync(targetPath)) throw err;
  }
}

/**
 * Coarse advisory lock around `.spec2rtl/state.lock` for concurrent in-process / multi-worker updates.
 */
export function withStateLockSync(cwd, fn) {
  const dir = ensureSpec2RtlDir(cwd);
  const lockPath = path.join(dir, 'state.lock');
  const maxAttempts = 60;
  let acquired = false;

  for (let i = 0; i < maxAttempts; i++) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      acquired = true;
      break;
    } catch (err) {
      if (err?.code === 'EEXIST') {
        try {
          const stat = fs.statSync(lockPath);
          if (Date.now() - stat.mtimeMs > 5000) {
            fs.rmSync(lockPath, { force: true });
            continue;
          }
        } catch {
          // Released concurrently
        }
        const waitUntil = Date.now() + 5;
        while (Date.now() < waitUntil) {
          // short spin (<=5ms)
        }
        continue;
      }
      break;
    }
  }

  try {
    return fn();
  } finally {
    if (acquired) {
      fs.rmSync(lockPath, { force: true });
    }
  }
}

export function createInitialState(cwd, options = {}) {
  return {
    version: 2,
    workspace: cwd,
    target_flow: resolveTargetFlow(options.targetFlow),
    strict_multiagent: options.strictMultiagent ?? process.env.SPEC2RTL_ALLOW_SOLO !== '1',
    phase: PHASES.STAGE0_INGEST,
    spec_path: options.specPath || null,
    top_module: options.topModule || null,
    active_subfunction: null,
    contract_locked: false,
    co_gen_active: false,
    auto_rollback: options.autoRollback !== false,
    artifacts: {
      ingested_ready: false,
      summaries_ready: false,
      plan_ready: false,
      dictionary_ready: false,
      dictionary_verified: false,
    },
    subfunctions: [],
    reflection: {
      consecutive_failures: 0,
      max_auto_retries: Number(options.maxAutoRetries ?? 4),
      stop_block_count: 0,
      max_stop_blocks: Number(options.maxStopBlocks ?? 4),
      awaiting_human: false,
      last_error_summary: null,
      last_failure_category: null,
      last_choice: null,
      last_decision: null,
      cross_audit_recommended: false,
      escalation_count: 0,
    },
    hls: {
      rtl_output_dir: 'rtl_out',
      optimized_cpp_path: null,
      code_optimized: false,
      hls_verified: false,
      ppa_report_path: null,
    },
    latest_vcd: null,
    latest_cycle_diff: null,
    metrics: {
      total_coding_attempts: 0,
      human_interventions: 0,
      stage_transitions: 0,
      lint_runs: 0,
      sim_runs: 0,
      synth_runs: 0,
    },
    decision_driver: options.decisionDriver || DECISION_DRIVERS.LOCAL,
    updated_at: new Date().toISOString(),
  };
}

export function loadState(cwd) {
  const filePath = path.join(cwd, STATE_DIR, STATE_FILE);
  if (!fs.existsSync(filePath)) return createInitialState(cwd);
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const base = createInitialState(cwd);
    return {
      ...base,
      ...raw,
      artifacts: { ...base.artifacts, ...(raw.artifacts || {}) },
      reflection: { ...base.reflection, ...(raw.reflection || {}) },
      hls: { ...base.hls, ...(raw.hls || {}) },
      metrics: { ...base.metrics, ...(raw.metrics || {}) },
      subfunctions: Array.isArray(raw.subfunctions) ? raw.subfunctions : [],
    };
  } catch {
    return createInitialState(cwd);
  }
}

export function saveState(cwd, state) {
  ensureSpec2RtlDir(cwd);
  state.updated_at = new Date().toISOString();
  const target = path.join(cwd, STATE_DIR, STATE_FILE);
  withStateLockSync(cwd, () => {
    atomicWriteFileSync(target, JSON.stringify(state, null, 2) + '\n');
  });
  return target;
}

export function resolveGlobalLessonsPath() {
  return process.env.SPEC2RTL_GLOBAL_LESSONS_PATH || path.join(os.homedir(), '.dsh', 'rtl-studio', 'global_lessons.json');
}

export function loadGlobalLessons() {
  const data = readJsonSafe(resolveGlobalLessonsPath(), []);
  return Array.isArray(data) ? data : [];
}

export function loadLessons(cwd) {
  const data = readJsonSafe(path.join(cwd, STATE_DIR, LESSONS_FILE), []);
  return Array.isArray(data) ? data : [];
}

export function saveLessons(cwd, lessons) {
  ensureSpec2RtlDir(cwd);
  atomicWriteFileSync(path.join(cwd, STATE_DIR, LESSONS_FILE), JSON.stringify(lessons.slice(-40), null, 2) + '\n');
  try {
    // ChipArc Verifier-Gated Global Memory: never promote unverified failure guesses (`verified === false`).
    const promotable = (Array.isArray(lessons) ? lessons : []).filter(
      (l) => l && l.category && l.hint && Number(l.confidence ?? 0) >= 0.9 && l.verified !== false
    );
    if (promotable.length > 0) {
      const gp = resolveGlobalLessonsPath();
      const byCat = new Map();
      for (const prev of loadGlobalLessons()) {
        if (prev?.category && prev?.hint) byCat.set(prev.category, prev);
      }
      for (const l of promotable) {
        byCat.set(l.category, {
          category: l.category,
          hint: String(l.hint),
          confidence: Number(l.confidence),
          flow: l.flow || null,
          tags: Array.isArray(l.tags) ? l.tags.slice(0, 8) : [],
          verifier_gated: Boolean(l.verified === true),
          scope: 'global',
          updated_at: l.verified_at || l.ts || new Date().toISOString(),
        });
      }
      const merged = [...byCat.values()].slice(-16);
      atomicWriteFileSync(gp, JSON.stringify(merged, null, 2) + '\n');
    }
  } catch {
    // Non-fatal: global lesson persistence must never abort hook processing
  }
}

export function selectRelevantGlobalLessons(state, limit = 2) {
  const all = loadGlobalLessons();
  if (!Array.isArray(all) || all.length === 0) return [];
  const flow = resolveTargetFlow(state?.target_flow);
  const ctxTokens = new Set(
    [
      ...(state?.subfunctions || []).map((s) => s.name),
      state?.active_subfunction || '',
      state?.reflection?.last_failure_category || '',
    ]
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9_]+/)
      .filter((t) => t.length >= 2)
  );
  const scored = [];
  for (let i = 0; i < all.length; i++) {
    const l = all[i];
    if (!l?.category || !l?.hint) continue;
    // Filter out lessons explicitly scoped to a different target flow
    if (l.flow && flow !== TARGET_FLOWS.DUAL && l.flow !== flow) continue;
    let score = l.flow === flow ? 2 : 1;
    if (l.verifier_gated) score += 0.5;
    const lessonTokens = [l.category, ...(Array.isArray(l.tags) ? l.tags : [])]
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9_]+/)
      .filter((t) => t.length >= 2);
    for (const lt of lessonTokens) {
      if (ctxTokens.has(lt)) score += 1.5;
    }
    // Mild recency tie-breaker
    score += (i + 1) * 0.01;
    scored.push({ lesson: l, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((e) => e.lesson);
}

export function appendJsonl(cwd, fileName, entry) {
  ensureSpec2RtlDir(cwd);
  fs.appendFileSync(
    path.join(cwd, STATE_DIR, fileName),
    JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n',
    'utf8'
  );
}

export function appendTrace(cwd, event, details = {}) {
  appendJsonl(cwd, TRACE_FILE, { event, ...details });
}

export function normalizeRelPath(cwd, filePath) {
  if (!filePath) return '';
  const abs = path.isAbsolute(filePath) ? path.resolve(filePath) : path.resolve(cwd, filePath);
  const rel = path.relative(path.resolve(cwd), abs);
  return rel.replace(/\\/g, '/');
}

export function classifyFileRole(relPath) {
  const norm = String(relPath || '').replace(/\\/g, '/').replace(/^\.\//, '');
  const lower = norm.toLowerCase();

  if (lower.startsWith('.spec2rtl/')) {
    if (lower.endsWith('summaries.md')) return 'summaries';
    if (lower.endsWith('plan.json')) return 'plan';
    if (lower.endsWith('info_dictionary.json')) return 'info_dictionary';
    if (lower.endsWith('ingested_spec.json')) return 'ingested_spec';
    if (lower.endsWith('ppa_report.json') || lower.endsWith('quartus_report.json')) return 'ppa_report';
    if (lower.includes('/pseudocode/')) return 'pseudocode';
    if (lower.includes('/golden/') && lower.endsWith('_vectors.json')) return 'golden_vectors';
    if (lower.endsWith('state.json') || lower.endsWith('trace.jsonl') || lower.endsWith('prompt_lessons.json')) {
      return 'spec2rtl_meta';
    }
    return 'spec2rtl_artifact';
  }

  if (/\.(qpf|qsf)$/i.test(lower)) return 'quartus_project';
  if (/\.(bdf|bsf)$/i.test(lower)) return 'quartus_schematic';
  if (/\.(vwf|cvwf)$/i.test(lower)) return 'quartus_waveform';

  if (lower.endsWith('_vectors.json')) return 'golden_vectors';
  if (lower.includes('/pseudocode/') || lower.endsWith('.pseudo.md')) return 'pseudocode';

  if (lower.endsWith('.py')) {
    const base = path.posix.basename(lower);
    if (lower.includes('/tests/') || base.startsWith('test_') || base.endsWith('_test.py')) {
      return 'python_test';
    }
    return 'python_impl';
  }

  if (/\.(v|sv|vh|svh|vhd|vhdl)$/i.test(lower)) {
    const base = path.posix.basename(lower);
    if (lower.includes('/tb/') || base.startsWith('tb_') || base.endsWith('_tb.sv') || base.endsWith('_tb.v')) {
      return 'rtl_tb';
    }
    return 'rtl_code';
  }

  if (/\.(cpp|cc|cxx|hpp|hh|hxx|h)$/i.test(lower)) {
    const base = path.posix.basename(lower);
    if (lower.includes('/hls/') || base.includes('_hls')) return 'cpp_hls';
    if (lower.includes('/tests/') || base.startsWith('tb_') || base.startsWith('test_') || base.includes('_tb.')) {
      return 'cpp_test';
    }
    return 'cpp_impl';
  }

  if (/\.(md|txt|pdf|json|yaml|yml)$/i.test(lower)) return 'other';
  return 'other';
}

export function extractMutationTargets(toolName, toolInput = {}) {
  const targets = [];
  if (toolInput.file_path || toolInput.path) {
    targets.push({ op: 'write', path: String(toolInput.file_path || toolInput.path) });
    return targets;
  }
  const patchText = String(toolInput.patch || toolInput.input || '');
  if (toolName === 'apply_patch' && patchText) {
    for (const line of patchText.split(/\r?\n/)) {
      const m = line.match(/^\*\*\* (?:Add|Update|Delete) File:\s*(.+)$/);
      if (m) {
        const op = line.startsWith('*** Delete') ? 'delete' : 'write';
        targets.push({ op, path: m[1].trim() });
      }
    }
  }
  return targets;
}

export function createSubfunctionEntry(name, meta = {}) {
  const calls = Array.isArray(meta.calls)
    ? [...new Set(meta.calls.map((c) => String(c || '').trim()).filter(Boolean))]
    : [];
  const complexity = ['simple', 'complex', 'parameterized'].includes(meta.complexity)
    ? meta.complexity
    : 'simple';
  return {
    name,
    calls,
    complexity,
    wave: Number.isInteger(meta.wave) ? meta.wave : 0,
    pseudocode_path: null,
    pseudocode_drafted: false,
    pseudocode_verified: false,
    pseudocode_bypass: typeof meta.pseudocode_bypass === 'boolean' ? meta.pseudocode_bypass : null,
    pseudocode_bypassed: false,
    python_path: null,
    python_verified: false,
    vectors_path: null,
    vectors_count: 0,
    cpp_path: null,
    cpp_verified: false,
    sv_path: null,
    tb_path: null,
    lint_clean: false,
    sv_verified: false,
    synth_clean: false,
    quartus_verified: false,
    formal_verified: false,
    formal_depth: null,
    equiv_verified: false,
    cex_microtests_count: 0,
    best_checkpoint: null,
    rollback_count: 0,
    last_coi_slice: null,
    latch_count: null,
    dff_count: null,
    cells_total: null,
    logic_depth: null,
    coding_attempts: 0,
    local_retries: 0,
    failure_history: [],
  };
}

/**
 * Adaptive Pseudocode Fast-Path: pure 0-cycle combinational modules (or explicit `pseudocode_bypass: true`)
 * skip intermediate .md pseudocode and proceed directly to Python Golden + RTL.
 * Sequential modules (fsm_control, memory_fifo, pipeline_datapath) continue requiring verified pseudocode.
 */
export function shouldBypassPseudocode(sf, dictEntry = null) {
  if (!sf) return false;
  if (sf.pseudocode_bypass === true || dictEntry?.pseudocode_bypass === true) return true;
  if (sf.pseudocode_bypass === false || dictEntry?.pseudocode_bypass === false) return false;
  return sf.arch_profile === 'comb_logic';
}

function computeModuleCheckpointScore(sf) {
  if (!sf) return 0;
  const lintPts = sf.lint_clean ? 20 : 0;
  const synthPts = (sf.synth_clean || sf.quartus_verified) && Number(sf.latch_count ?? 0) === 0 ? 30 : 0;
  const simPts = sf.sv_verified || sf.quartus_verified ? 50 : 0;
  return lintPts + synthPts + simPts;
}

function snapshotBestCheckpointIfImproved(cwd, targetSf) {
  if (!cwd || !targetSf?.sv_path) return false;
  const absSv = path.resolve(cwd, targetSf.sv_path);
  if (!fs.existsSync(absSv)) return false;
  const score = computeModuleCheckpointScore(targetSf);
  const prevScore = Number(targetSf.best_checkpoint?.score ?? 0);
  if (score < 20 || score < prevScore) return false;
  const cpRel = `${STATE_DIR}/checkpoints/${targetSf.name}.best.sv`;
  const cpAbs = path.join(cwd, cpRel);
  try {
    atomicWriteFileSync(cpAbs, fs.readFileSync(absSv, 'utf8'));
    targetSf.best_checkpoint = {
      path: cpRel,
      sv_path: targetSf.sv_path,
      score,
      lint_clean: Boolean(targetSf.lint_clean),
      synth_clean: Boolean(targetSf.synth_clean),
      sv_verified: Boolean(targetSf.sv_verified),
      latch_count: targetSf.latch_count ?? 0,
      cells_total: targetSf.cells_total ?? null,
      ts: new Date().toISOString(),
    };
    return true;
  } catch {
    return false;
  }
}

/**
 * Strict hardware verification predicate.
 * - native_sv requires pseudocode_verified + python_verified + lint_clean + sv_verified + synth_clean + latch_count === 0
 * - hls_cpp requires pseudocode_verified + python_verified + cpp_verified
 * - dual requires BOTH hls_cpp AND native_sv closure (AND, not OR!)
 */
export function isSubfunctionVerified(sf, targetFlow = TARGET_FLOWS.NATIVE_SV) {
  if (!sf) return false;
  const svDone = Boolean(
    sf.pseudocode_verified &&
      sf.python_verified &&
      sf.lint_clean &&
      sf.sv_verified &&
      sf.synth_clean &&
      sf.latch_count === 0
  );
  const cppDone = Boolean(sf.pseudocode_verified && sf.python_verified && sf.cpp_verified);
  const q2Done = Boolean(
    sf.pseudocode_verified &&
      sf.python_verified &&
      (sf.sv_verified || sf.quartus_verified) &&
      (sf.synth_clean || sf.quartus_verified) &&
      sf.latch_count === 0
  );
  if (targetFlow === TARGET_FLOWS.QUARTUS_CYCLONE2) return q2Done;
  if (targetFlow === TARGET_FLOWS.NATIVE_SV) return svDone;
  if (targetFlow === TARGET_FLOWS.DUAL) return Boolean(svDone && cppDone);
  return cppDone;
}

/**
 * Compute topological execution waves (0, 1, 2...) over a validated acyclic plan DAG.
 */
export function computeExecutionWaves(subfunctions) {
  if (!Array.isArray(subfunctions) || subfunctions.length === 0) return [];
  const byName = new Map(subfunctions.map((s) => [s.name, s]));
  const waveMemo = new Map();
  const visiting = new Set();

  function calcWave(name) {
    if (waveMemo.has(name)) return waveMemo.get(name);
    if (visiting.has(name)) return 0;
    visiting.add(name);
    const sf = byName.get(name);
    let maxDep = -1;
    for (const dep of sf?.calls || []) {
      if (byName.has(dep) && dep !== name) {
        maxDep = Math.max(maxDep, calcWave(dep));
      }
    }
    visiting.delete(name);
    const w = maxDep + 1;
    waveMemo.set(name, w);
    return w;
  }

  for (const sf of subfunctions) {
    sf.wave = calcWave(sf.name);
  }
  return subfunctions;
}

export function getReadySubfunctions(state) {
  const flow = resolveTargetFlow(state?.target_flow);
  const byName = new Map((state?.subfunctions || []).map((s) => [s.name, s]));
  return (state?.subfunctions || []).filter((sf) => {
    if (isSubfunctionVerified(sf, flow)) return false;
    return (sf.calls || []).every((dep) => {
      const target = byName.get(dep);
      return target && isSubfunctionVerified(target, flow);
    });
  });
}

export function getActiveSubfunction(state) {
  if (!state.subfunctions.length) return null;
  const flow = resolveTargetFlow(state?.target_flow);
  if (state.active_subfunction) {
    const found = state.subfunctions.find((s) => s.name === state.active_subfunction);
    if (found && !isSubfunctionVerified(found, flow)) return found;
  }
  const ready = getReadySubfunctions(state);
  if (ready.length > 0) return ready[0];
  const nextPending = state.subfunctions.find((s) => !isSubfunctionVerified(s, flow));
  return nextPending || state.subfunctions[state.subfunctions.length - 1];
}

function normalizeSlug(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function stripTestAffixes(stem) {
  return stem
    .replace(/^test_/, '')
    .replace(/^tb_/, '')
    .replace(/_vectors$/, '')
    .replace(/_test$/, '')
    .replace(/_tb$/, '')
    .replace(/\.pseudo$/, '');
}

export function matchSubfunctionForPath(state, relPath, options = {}) {
  if (!state.subfunctions.length) return null;
  const base = path.posix.basename(String(relPath || '').toLowerCase());
  const stemRaw = base.replace(/\.[^.]+$/, '');
  const stemClean = stripTestAffixes(stemRaw);
  const stemSlug = normalizeSlug(stemClean);

  for (const sf of state.subfunctions) {
    const sfLower = sf.name.toLowerCase();
    const sfSlug = normalizeSlug(sf.name);
    if (stemClean === sfLower || (sfSlug && stemSlug === sfSlug)) return sf;
  }

  const ordered = [...state.subfunctions].sort((a, b) => b.name.length - a.name.length);
  for (const sf of ordered) {
    const sfLower = sf.name.toLowerCase();
    const sfSlug = normalizeSlug(sf.name);
    if (stemRaw.includes(sfLower) || (sfSlug.length >= 2 && stemSlug.includes(sfSlug))) return sf;
  }
  return options?.fallback === false ? null : getActiveSubfunction(state);
}

export function matchSubfunctionForCommand(state, commandOrTarget) {
  if (!state.subfunctions.length) return null;
  const cmd = String(commandOrTarget || '');
  const tokens = cmd.match(/[A-Za-z0-9_./\\-]+/g) || [];
  const matches = [];
  const tbMatches = [];
  const ordered = [...state.subfunctions].sort((a, b) => b.name.length - a.name.length);
  for (const tok of tokens) {
    const base = path.basename(tok).toLowerCase();
    const stemRaw = base.replace(/\.[^.]+$/, '');
    const isTbToken = /^(?:tb_|test_)/.test(stemRaw) || /(?:_tb|_test)$/.test(stemRaw);
    const stem = stripTestAffixes(stemRaw);
    const stemSlug = normalizeSlug(stem);
    if (!stemSlug) continue;
    for (const sf of ordered) {
      const sfLower = sf.name.toLowerCase();
      const sfSlug = normalizeSlug(sf.name);
      if (stem === sfLower || (sfSlug && stemSlug === sfSlug) || base.includes(sfLower) || (sfSlug.length >= 3 && stemSlug.includes(sfSlug))) {
        matches.push(sf);
        if (isTbToken) tbMatches.push(sf);
        break;
      }
    }
  }
  const uniqueTb = [...new Set(tbMatches)];
  if (uniqueTb.length === 1) return uniqueTb[0];

  const unique = [...new Set(matches)];
  if (unique.length === 1) return unique[0];
  if (unique.length > 1) {
    const flow = resolveTargetFlow(state?.target_flow);
    const unverified = unique.filter((s) => !isSubfunctionVerified(s, flow));
    const pool = unverified.length > 0 ? unverified : unique;
    pool.sort((a, b) => (b.wave ?? 0) - (a.wave ?? 0));
    return pool[0];
  }
  return getActiveSubfunction(state);
}

/**
 * Invalidate all transitive callers when an upstream subfunction is modified (Adaptive Reflection Choice 2).
 */
export function invalidateDownstreamDependents(state, modifiedName) {
  const byName = new Map(state.subfunctions.map((s) => [s.name, s]));
  const reverseAdj = new Map();
  for (const sf of state.subfunctions) {
    for (const dep of sf.calls || []) {
      if (!reverseAdj.has(dep)) reverseAdj.set(dep, new Set());
      reverseAdj.get(dep).add(sf.name);
    }
  }

  const invalidated = [];
  const visited = new Set([modifiedName]);
  const queue = [...(reverseAdj.get(modifiedName) || [])];

  while (queue.length > 0) {
    const currName = queue.shift();
    if (visited.has(currName)) continue;
    visited.add(currName);
    const curr = byName.get(currName);
    if (curr) {
      curr.sv_verified = false;
      curr.cpp_verified = false;
      curr.lint_clean = false;
      curr.synth_clean = false;
      curr.quartus_verified = false;
      curr.formal_verified = false;
      curr.formal_depth = null;
      curr.latch_count = null;
      curr.logic_depth = null;
      invalidated.push(currName);
      for (const nextCaller of reverseAdj.get(currName) || []) {
        if (!visited.has(nextCaller)) queue.push(nextCaller);
      }
    }
  }

  if (invalidated.length > 0) {
    state.hls.hls_verified = false;
    state.hls.code_optimized = false;
    if (state.phase === PHASES.COMPLETED || state.phase === PHASES.SYNTHESIS_SIGNOFF) {
      state.phase = PHASES.CODING;
    }
  }
  return invalidated;
}

function extractLayoutTables(lines) {
  const tables = [];
  let run = [];
  const flushRun = () => {
    if (run.length >= 3) {
      const counts = run.map((r) => r.length);
      const colCount = counts[0];
      if (colCount >= 2 && colCount <= 16 && counts.every((c) => Math.abs(c - colCount) <= 1)) {
        const mdRows = [];
        for (let i = 0; i < Math.min(run.length, 24); i++) {
          const cells = Array.from({ length: colCount }, (_, ci) => String(run[i][ci] ?? '').replace(/\|/g, '/'));
          mdRows.push(`| ${cells.join(' | ')} |`);
          if (i === 0) {
            mdRows.push(`| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`);
          }
        }
        tables.push(mdRows);
      }
    }
    run = [];
  };

  for (const rawLine of lines) {
    const trimmed = String(rawLine || '').trim();
    if (!trimmed || trimmed.startsWith('|') || /^#{1,4}\s+/.test(trimmed) || /^---\s*\[PAGE\s+\d+\]\s*---$/i.test(trimmed)) {
      flushRun();
      continue;
    }
    if (/\S\s{3,}\S/.test(trimmed)) {
      const cols = trimmed.split(/\s{3,}/).map((c) => c.trim()).filter(Boolean);
      if (cols.length >= 2) {
        run.push(cols);
        continue;
      }
    }
    flushRun();
  }
  flushRun();
  return tables.slice(0, 8);
}

/**
 * Stage 0: Deterministic pre-ingestion of Markdown/text hardware specs into `.spec2rtl/ingested_spec.json`.
 */
export function ingestSpecText(cwd, specPath, rawText, options = {}) {
  ensureSpec2RtlDir(cwd);
  const text = String(rawText || '');
  const lines = text.split(/\r?\n/);

  const headings = [];
  const sections = [];
  const tables = [];
  let inTable = [];
  let curSec = null;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const lineNo = idx + 1;
    const trimmed = line.trim();
    const isTocLeaderLine = /\.{3,}\s*\d+\s*$/.test(trimmed) || /\s(?:\.\s){3,}\d+\s*$/.test(trimmed);
    const hm = line.match(/^(#{1,4})\s+(.+)$/)
      || (!trimmed.startsWith('|') && !isTocLeaderLine && trimmed.match(/^(\d+(?:\.\d+)*)\.?\s+([A-ZÀ-Ỹ][A-Za-zÀ-ỹ0-9_(),/: -]{2,76})$/));
    if (hm) {
      const level = line.startsWith('#') ? hm[1].length : Math.min(4, hm[1].split('.').length);
      const title = line.startsWith('#') ? hm[2].trim() : `${hm[1]} ${hm[2].trim()}`;
      headings.push({ level, title });
      if (curSec) {
        curSec.end_line = lineNo - 1;
        curSec.excerpt = curSec.buf.join('\n').trim().slice(0, 1400);
        delete curSec.buf;
        sections.push(curSec);
      }
      curSec = { title, level, start_line: lineNo, end_line: lineNo, buf: [] };
    } else if (curSec && !/^---\s*\[PAGE\s+\d+\]\s*---$/i.test(trimmed)) {
      curSec.buf.push(line);
    }

    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      inTable.push(trimmed);
    } else if (inTable.length > 0) {
      if (inTable.length >= 2) tables.push(inTable);
      inTable = [];
    }
  }
  if (inTable.length >= 2) tables.push(inTable);
  if (curSec) {
    curSec.end_line = lines.length;
    curSec.excerpt = curSec.buf.join('\n').trim().slice(0, 1400);
    delete curSec.buf;
    sections.push(curSec);
  }
  if (tables.length < 8) {
    for (const lt of extractLayoutTables(lines)) {
      if (tables.length >= 8) break;
      tables.push(lt);
    }
  }

  const boundedSections = sections.slice(0, 96).map((sec) =>
    sections.length > 32 && sec.excerpt && sec.excerpt.length > 900
      ? { ...sec, excerpt: sec.excerpt.slice(0, 900) }
      : sec
  );

  const widthSignals = [];
  const seenSig = new Set();
  for (const m of text.matchAll(/\b(?:input|output|inout|logic|reg|wire)?\s*\[(\d+):(\d+)\]\s*([A-Za-z_]\w*)/g)) {
    const hi = Number(m[1]);
    const lo = Number(m[2]);
    const name = m[3];
    if (!seenSig.has(name)) {
      seenSig.add(name);
      widthSignals.push({ name, width: Math.abs(hi - lo) + 1 });
    }
  }

  const clockSignals = [...new Set([...text.matchAll(/\b(clk|clock|i_clk|clk_sys|aclk|pclk)\b/gi)].map((m) => m[1]))];
  const resetHints = [];
  if (/active[-_\s]?low|rst_n|reset_n/i.test(text)) resetHints.push('active_low');
  if (/active[-_\s]?high/i.test(text)) resetHints.push('active_high');
  if (/synchronous reset/i.test(text)) resetHints.push('synchronous');
  if (/asynchronous reset/i.test(text)) resetHints.push('asynchronous');
  const explicitlyNoQuartus = /\bnative_sv\b|\b(?:do\s+not|don't|never|without|skip)\s+(?:invoke|use|run|call)\s+quartus\b/i.test(text);
  const isQuartusTarget = !explicitlyNoQuartus && (/\b(?:quartus(?:\s+ii)?|cyclone\s*ii|ep2c\w*)\b|\.(?:vwf|bdf|qpf|qsf)\b/i.test(text));
  const gateLevelRequested = /(?:gate\s*(?:cơ\s*bản|co\s*ban)|(?:cổng|cong)\s*(?:logic\s*)?(?:cơ\s*bản|co\s*ban)|basic\s*(?:logic\s*)?gates?|\bnand\s*\/\s*nor\b|\bnor\s*\/\s*nand\b|from\s+(?:nand|nor)\s+gates)/i.test(text);
  const exhaustiveInputsRequested = /(?:(?:tất\s*cả|tat\s*ca)\s*(?:(?:các|cac)\s*)?(?:giá\s*trị|gia\s*tri|trường\s*hợp|truong\s*hop|tổ\s*hợp|to\s*hop)[^\n.;]{0,45}input|(?:mọi|moi)\s*(?:giá\s*trị|gia\s*tri|tổ\s*hợp|to\s*hop)[^\n.;]{0,45}input|all\s+possible\s+inputs?|exhaustive\s+inputs?)/i.test(text);
  const recommendedFlow = isQuartusTarget ? TARGET_FLOWS.QUARTUS_CYCLONE2 : TARGET_FLOWS.NATIVE_SV;

  const summary = {
    spec_path: specPath,
    extracted_text_path: options?.extractedTextPath || null,
    char_count: text.length,
    line_count: lines.length,
    headings,
    sections: boundedSections,
    table_count: tables.length,
    tables: tables.slice(0, 8),
    width_signals: widthSignals.slice(0, 64),
    clock_signals: clockSignals,
    reset_hints: [...new Set(resetHints)],
    gate_level_requested: gateLevelRequested,
    exhaustive_inputs_requested: exhaustiveInputsRequested,
    recommended_flow: recommendedFlow,
    ingested_at: new Date().toISOString(),
  };

  atomicWriteFileSync(path.join(cwd, STATE_DIR, INGEST_FILE), JSON.stringify(summary, null, 2) + '\n');
  if (recommendedFlow === TARGET_FLOWS.QUARTUS_CYCLONE2) {
    const state = loadState(cwd);
    if (state.phase === PHASES.STAGE0_INGEST && state.target_flow === TARGET_FLOWS.NATIVE_SV) {
      state.target_flow = TARGET_FLOWS.QUARTUS_CYCLONE2;
      saveState(cwd, state);
    }
  }
  return summary;
}

/**
 * Validate `.spec2rtl/plan.json` strictly: rejects duplicates, unknown dependencies, AND directed cycles!
 */
export function validatePlanFile(absPath) {
  if (!fs.existsSync(absPath)) return { ok: false, error: 'plan.json does not exist.' };
  try {
    const parsed = JSON.parse(fs.readFileSync(absPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'plan.json must contain a non-empty array or object with "subfunctions".' };
    }
    const list = Array.isArray(parsed) ? parsed : parsed.subfunctions;
    if (!Array.isArray(list) || list.length === 0) {
      return { ok: false, error: 'plan.json must contain a non-empty "subfunctions" array.' };
    }

    const entries = [];
    const names = [];
    const seen = new Set();

    for (const item of list) {
      const rawName = typeof item === 'string' ? item : item && typeof item === 'object' ? item.name : null;
      if (typeof rawName !== 'string' || !rawName.trim()) {
        return { ok: false, error: 'Every plan entry must have a non-empty string "name".' };
      }
      const trimmed = rawName.trim();
      if (seen.has(trimmed)) {
        return { ok: false, error: `Duplicate sub-function "${trimmed}" in plan.json.` };
      }
      seen.add(trimmed);
      names.push(trimmed);
      const callsRaw = item && typeof item === 'object' ? (item.calls ?? item.dependencies) : undefined;
      const calls = Array.isArray(callsRaw) ? [...new Set(callsRaw.map((c) => String(c || '').trim()).filter(Boolean))] : [];
      const complexity = item && typeof item === 'object' && typeof item.complexity === 'string'
        ? item.complexity.trim().toLowerCase()
        : 'simple';
      const pseudocodeBypass = item && typeof item === 'object' && typeof item.pseudocode_bypass === 'boolean'
        ? item.pseudocode_bypass
        : null;
      entries.push({
        name: trimmed,
        calls,
        complexity,
        ...(pseudocodeBypass !== null ? { pseudocode_bypass: pseudocodeBypass } : {}),
      });
    }

    // 1. Validate every dependency exists in the plan (blocks typos like `MissingMod`)
    for (const entry of entries) {
      for (const dep of entry.calls) {
        if (dep === entry.name) {
          return { ok: false, error: `Self-dependency detected on "${entry.name}".` };
        }
        if (!seen.has(dep)) {
          return { ok: false, error: `Sub-function "${entry.name}" references unknown dependency "${dep}" not declared in plan.json.` };
        }
      }
    }

    // 2. Reject any directed cycle via 3-color DFS
    const byName = new Map(entries.map((e) => [e.name, e]));
    const color = new Map(); // 0=unvisited, 1=visiting, 2=done
    const stack = [];

    function dfs(u) {
      color.set(u, 1);
      stack.push(u);
      for (const v of byName.get(u)?.calls || []) {
        const c = color.get(v) || 0;
        if (c === 1) {
          const cycleStart = stack.indexOf(v);
          const cyclePath = [...stack.slice(cycleStart), v].join(' -> ');
          return `Cycle detected in plan.json DAG: ${cyclePath}`;
        }
        if (c === 0) {
          const err = dfs(v);
          if (err) return err;
        }
      }
      stack.pop();
      color.set(u, 2);
      return null;
    }

    for (const entry of entries) {
      if ((color.get(entry.name) || 0) === 0) {
        const err = dfs(entry.name);
        if (err) return { ok: false, error: err };
      }
    }

    const targetFlow = !Array.isArray(parsed) && typeof parsed.target_flow === 'string'
      ? resolveTargetFlow(parsed.target_flow)
      : undefined;
    const explicitTop = !Array.isArray(parsed) && typeof parsed.top_module === 'string'
      ? parsed.top_module.trim()
      : '';
    if (explicitTop && !seen.has(explicitTop)) {
      return { ok: false, error: `top_module "${explicitTop}" is not listed in "subfunctions".` };
    }
    const topModule = explicitTop || names[names.length - 1];
    const standaloneList = !Array.isArray(parsed) && Array.isArray(parsed.standalone_designs)
      ? parsed.standalone_designs.map((s) => String(s || '').trim()).filter(Boolean)
      : [];

    // 3. Enforce connected hierarchy & coarse decomposition cap when not declaring standalone deliverables
    if (standaloneList.length === 0) {
      if (entries.length > 6) {
        return {
          ok: false,
          error: `Over-fragmented plan.json (${entries.length} subfunctions without standalone_designs; max 6): keep hierarchical RTL decompositions coarse (1-4 synthesizable modules) by folding small combinational helpers/MUXes/arithmetic steps into their parent datapath or controller.`,
        };
      }
      const requireConnected =
        (targetFlow !== TARGET_FLOWS.QUARTUS_CYCLONE2 && entries.length >= 2) ||
        entries.length >= 3;
      if (requireConnected && byName.has(topModule)) {
        const reachable = new Set([topModule]);
        const bfs = [topModule];
        while (bfs.length > 0) {
          const cur = bfs.shift();
          for (const dep of byName.get(cur)?.calls || []) {
            if (!reachable.has(dep)) {
              reachable.add(dep);
              bfs.push(dep);
            }
          }
        }
        const orphans = entries.map((e) => e.name).filter((n) => !reachable.has(n));
        if (orphans.length > 0) {
          return {
            ok: false,
            error: `Disconnected DAG in plan.json: sub-function(s) [${orphans.join(', ')}] are not reachable from top_module "${topModule}" via "calls" (and "standalone_designs" is not set). Either wire submodules into "${topModule}.calls", fold internal helpers into "${topModule}", or list independent deliverables in "standalone_designs".`,
          };
        }
      }
    }

    return { ok: true, names, entries, targetFlow, topModule };
  } catch (err) {
    return { ok: false, error: `Invalid JSON in plan.json: ${err.message}` };
  }
}

function validatePortList(ports, modName, kind) {
  if (!Array.isArray(ports) || ports.length === 0) {
    return `Sub-function "${modName}" must declare a non-empty "${kind}" port list.`;
  }
  for (const p of ports) {
    if (typeof p === 'string') {
      if (!p.trim() || PLACEHOLDER_RE.test(p)) {
        return `Sub-function "${modName}" has invalid/placeholder "${kind}" entry "${p}".`;
      }
      continue;
    }
    if (!p || typeof p !== 'object' || typeof p.name !== 'string' || !p.name.trim()) {
      return `Sub-function "${modName}" has a "${kind}" port missing string "name".`;
    }
    if (PLACEHOLDER_RE.test(p.name) || PLACEHOLDER_RE.test(String(p.desc || ''))) {
      return `Sub-function "${modName}" port "${p.name}" contains placeholder text (TBD/TODO/...).`;
    }
    const w = p.width;
    const validWidth = (typeof w === 'number' && Number.isInteger(w) && w >= 1) || (typeof w === 'string' && w.trim().length > 0 && !PLACEHOLDER_RE.test(w));
    if (!validWidth) {
      return `Sub-function "${modName}" port "${p.name}" must specify valid positive bit width ("width").`;
    }
  }
  return null;
}

/**
 * Validate `.spec2rtl/info_dictionary.json` with strict Hardware Interface Contract schema.
 */
export function validateHardwareDictionaryFile(absPath, expectedSubfunctions = []) {
  if (!fs.existsSync(absPath)) return { ok: false, error: 'info_dictionary.json does not exist.' };
  try {
    const parsed = JSON.parse(fs.readFileSync(absPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'info_dictionary.json must be a JSON array or object defining sub-functions.' };
    }
    const entries = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.subfunctions)
        ? parsed.subfunctions
        : Object.entries(parsed).map(([name, v]) => ({ name, ...(v && typeof v === 'object' ? v : {}) }));

    if (entries.length === 0) {
      return { ok: false, error: 'info_dictionary.json must define at least one sub-function.' };
    }

    const issues = [];
    const names = [];
    const seen = new Set();

    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || typeof entry.name !== 'string' || !entry.name.trim()) {
        issues.push('An entry is missing string field "name".');
        continue;
      }
      const name = entry.name.trim();
      if (seen.has(name)) {
        issues.push(`Duplicate Information Dictionary entry "${name}".`);
        continue;
      }
      seen.add(name);
      names.push(name);

      const inErr = validatePortList(entry.inputs, name, 'inputs');
      if (inErr) issues.push(inErr);
      const outErr = validatePortList(entry.outputs, name, 'outputs');
      if (outErr) issues.push(outErr);

      // Duplicate port names inside the same module
      if (Array.isArray(entry.inputs) && Array.isArray(entry.outputs)) {
        const portNames = new Set();
        for (const p of [...entry.inputs, ...entry.outputs]) {
          const pn = typeof p === 'string' ? p.split(/[:\s]/)[0].trim() : String(p?.name || '').trim();
          if (pn) {
            if (portNames.has(pn)) {
              issues.push(`Sub-function "${name}" declares duplicate port name "${pn}".`);
            }
            portNames.add(pn);
          }
        }
      }

      const inputPortNames = (Array.isArray(entry.inputs) ? entry.inputs : [])
        .map((p) => (typeof p === 'string' ? p.split(/[:\s]/)[0].trim() : String(p?.name || '').trim()))
        .filter(Boolean);
      if (typeof entry.clock_domain !== 'string' || !entry.clock_domain.trim() || PLACEHOLDER_RE.test(entry.clock_domain)) {
        issues.push(`Sub-function "${name}" must set "clock_domain" (e.g. "clk" or "combinational").`);
      } else {
        const rawClk = entry.clock_domain.trim();
        if (rawClk !== 'combinational' && rawClk !== 'none') {
          if (!/^[A-Za-z_]\w*$/.test(rawClk) || (inputPortNames.length > 0 && !inputPortNames.includes(rawClk))) {
            const suggested = normalizeClockDomain(rawClk, entry.inputs);
            issues.push(
              `Sub-function "${name}" "clock_domain" must be an exact input port identifier (e.g. "${suggested && suggested !== 'combinational' && suggested !== 'none' ? suggested : (inputPortNames[0] || 'clk')}") or "combinational"/"none", got "${entry.clock_domain}".`
            );
          }
        }
      }
      if (!VALID_RESET_POLARITIES.has(String(entry.reset_polarity || ''))) {
        issues.push(`Sub-function "${name}" "reset_polarity" must be one of: ${[...VALID_RESET_POLARITIES].join(', ')}.`);
      }
      if (!Number.isInteger(entry.latency_cycles) || entry.latency_cycles < 0) {
        issues.push(`Sub-function "${name}" must specify non-negative integer "latency_cycles".`);
      }
      if (entry.clock_domain === 'combinational' && entry.latency_cycles !== 0) {
        issues.push(`Sub-function "${name}" is combinational so "latency_cycles" must be 0.`);
      }
      if (entry.latency_cycles > 0 && entry.clock_domain === 'combinational') {
        issues.push(`Sub-function "${name}" has latency_cycles=${entry.latency_cycles} > 0 and cannot declare clock_domain="combinational".`);
      }
      if (!VALID_HANDSHAKES.has(String(entry.handshake || ''))) {
        issues.push(`Sub-function "${name}" "handshake" must be one of: ${[...VALID_HANDSHAKES].join(', ')}.`);
      }

      for (const field of ['functionality', 'steps', 'reference']) {
        const val = entry[field];
        const empty = val === undefined || val === null || (typeof val === 'string' && !val.trim()) || (Array.isArray(val) && val.length === 0);
        if (empty) {
          issues.push(`Sub-function "${name}" is missing required field "${field}".`);
        } else if (PLACEHOLDER_RE.test(Array.isArray(val) ? val.join(' ') : String(val))) {
          issues.push(`Sub-function "${name}" field "${field}" contains unresolved placeholder text (TBD/TODO/...).`);
        }
      }
    }

    if (Array.isArray(expectedSubfunctions) && expectedSubfunctions.length > 0) {
      const missing = expectedSubfunctions.filter((n) => !seen.has(n));
      if (missing.length > 0) {
        issues.push(`Missing Information Dictionary entries for planned sub-function(s): ${missing.join(', ')}.`);
      }
    }

    if (issues.length > 0) return { ok: false, error: issues.join(' ') };
    return { ok: true, names, entries };
  } catch (err) {
    return { ok: false, error: `Invalid JSON in info_dictionary.json: ${err.message}` };
  }
}

function verifySinglePseudocode(dir, dictRes, subfunctionName) {
  const pseudoPath = path.join(dir, 'pseudocode', `${subfunctionName}.md`);
  if (!fs.existsSync(pseudoPath)) {
    return { ok: false, error: `Pseudocode file ".spec2rtl/pseudocode/${subfunctionName}.md" does not exist.` };
  }
  const text = fs.readFileSync(pseudoPath, 'utf8');
  if (text.trim().length < 60) {
    return { ok: false, error: `Pseudocode for "${subfunctionName}" is too brief (< 60 chars). Detail cycle behavior & bit widths.` };
  }
  if (PLACEHOLDER_RE.test(text)) {
    return { ok: false, error: `Pseudocode for "${subfunctionName}" still contains TBD/TODO placeholders.` };
  }
  if (dictRes?.ok) {
    const entry = dictRes.entries.find((e) => e.name === subfunctionName);
    if (entry) {
      const lowerText = text.toLowerCase();
      const missingPorts = [...(entry.inputs || []), ...(entry.outputs || [])]
        .map((p) => (typeof p === 'string' ? p.split(/[:\s]/)[0].trim() : p.name))
        .filter((pn) => pn && !new RegExp(`\\b${pn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lowerText));
      if (missingPorts.length > 0) {
        return {
          ok: false,
          error: `Pseudocode for "${subfunctionName}" omits contract port(s): ${missingPorts.join(', ')}.`,
        };
      }
    }
  }
  return { ok: true, path: `.spec2rtl/pseudocode/${subfunctionName}.md` };
}

/**
 * Extract explicit ANSI Verilog/SystemVerilog `module <Name> (...)` port signatures from prose/markdown text.
 * Purely syntactic & domain-agnostic: ignores non-ANSI headers without input/output directions.
 */
export function extractVerilogModuleSignatures(text) {
  const cleaned = String(text || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\r\n]*/g, ' ');
  const signatures = [];
  const modRe = /\bmodule\s+([A-Za-z_]\w*)\s*(?:#\s*\([\s\S]*?\)\s*)?\(([\s\S]*?)\)\s*;/g;
  let m;
  while ((m = modRe.exec(cleaned)) !== null) {
    const modName = m[1];
    const body = m[2];
    if (!/\b(?:input|output|inout)\b/.test(body)) continue;
    const ports = [];
    const seenPort = new Set();
    const parts = body.split(',');
    let curDir = null;
    let curWidth = 1;
    for (const rawPart of parts) {
      let part = rawPart.trim();
      if (!part) continue;
      // Strip optional default value assignment (e.g. `= 0`)
      part = part.replace(/\s*=\s*[\s\S]*$/, '').trim();
      const dirMatch = part.match(/^\b(input|output|inout)\b(.*)$/s);
      if (dirMatch) {
        curDir = dirMatch[1];
        part = dirMatch[2].trim();
        // Strip optional net/variable/signed keywords
        part = part.replace(/^(?:(?:wire|reg|logic|var|signed|unsigned|bit|tri)\b\s*)+/, '').trim();
        const dimMatch = part.match(/^\[\s*([^\]:]+?)\s*:\s*([^\]]+?)\s*\]\s*(.*)$/s);
        if (dimMatch) {
          const hiStr = dimMatch[1].trim();
          const loStr = dimMatch[2].trim();
          curWidth = /^\d+$/.test(hiStr) && /^\d+$/.test(loStr)
            ? Math.abs(Number(hiStr) - Number(loStr)) + 1
            : null;
          part = dimMatch[3].trim();
        } else {
          curWidth = 1;
        }
      }
      if (!curDir) continue;
      // Strip any trailing unpacked dimensions if present, grab the port identifier
      const idMatch = part.match(/^([A-Za-z_]\w*)$/);
      if (idMatch && !seenPort.has(idMatch[1])) {
        seenPort.add(idMatch[1]);
        ports.push({ name: idMatch[1], dir: curDir, width: curWidth });
      }
    }
    if (ports.length > 0) {
      signatures.push({ name: modName, ports });
    }
  }
  return signatures;
}

/**
 * Stage 1 Propose-and-Verify Checker (`spec_verify`): verifies Stage 1 contract OR Stage 2.1 pseudocode (single or batch).
 */
export function verifySpecContractOrPseudocode(cwd, mode = 'contract', subfunctionName = null) {
  const dir = ensureSpec2RtlDir(cwd);
  if (mode === 'pseudocode') {
    if (!subfunctionName) return { ok: false, error: 'subfunction_name is required when target="pseudocode".' };
    const dictRes = validateHardwareDictionaryFile(path.join(dir, DICT_FILE));
    const isBatch = Array.isArray(subfunctionName) || subfunctionName === 'all' || subfunctionName === '*';
    if (isBatch) {
      let targetNames = [];
      if (Array.isArray(subfunctionName)) {
        targetNames = [...new Set(subfunctionName.map((n) => String(n || '').trim()).filter(Boolean))];
      } else {
        const planCheck = validatePlanFile(path.join(dir, PLAN_FILE));
        if (planCheck.ok && planCheck.names.length > 0) {
          targetNames = planCheck.names;
        } else {
          targetNames = loadState(cwd).subfunctions.map((s) => s.name).filter(Boolean);
        }
      }
      if (targetNames.length === 0) {
        return { ok: false, error: 'No planned subfunctions found to verify pseudocode.' };
      }
      const errors = [];
      const paths = [];
      const curState = loadState(cwd);
      for (const name of targetNames) {
        const mdAbs = path.join(dir, 'pseudocode', `${name}.md`);
        const sfEntry = (curState.subfunctions || []).find((s) => s.name === name);
        if (!fs.existsSync(mdAbs) && sfEntry?.pseudocode_bypassed === true) {
          paths.push('(bypassed)');
          continue;
        }
        const r = verifySinglePseudocode(dir, dictRes, name);
        if (!r.ok) errors.push(r.error);
        else paths.push(r.path);
      }
      if (errors.length > 0) {
        return { ok: false, error: errors.join(' | ') };
      }
      return {
        ok: true,
        mode: 'pseudocode',
        subfunction: targetNames[0],
        subfunctions: targetNames,
        path: paths[0],
        paths,
      };
    }
    const single = verifySinglePseudocode(dir, dictRes, subfunctionName);
    if (!single.ok) return single;
    return {
      ok: true,
      mode: 'pseudocode',
      subfunction: subfunctionName,
      subfunctions: [subfunctionName],
      path: single.path,
    };
  }

  // Default: verify Stage 1 (`summaries.md` + `plan.json` + `info_dictionary.json`)
  const summariesPath = path.join(dir, SUMMARIES_FILE);
  if (!fs.existsSync(summariesPath) || fs.readFileSync(summariesPath, 'utf8').trim().length < 40) {
    return { ok: false, error: '.spec2rtl/summaries.md is missing or too short.' };
  }
  const planRes = validatePlanFile(path.join(dir, PLAN_FILE));
  if (!planRes.ok) return { ok: false, error: `plan.json failed: ${planRes.error}` };

  const dictRes = validateHardwareDictionaryFile(path.join(dir, DICT_FILE), planRes.names);
  if (!dictRes.ok) return { ok: false, error: `info_dictionary.json failed: ${dictRes.error}` };

  // Degenerate Submodule Interface Guard: called submodules must expose >= 1 non-clock/non-reset input port
  const calledSubmodules = new Set(planRes.entries.flatMap((e) => e.calls || []));
  for (const entry of dictRes.entries) {
    if (!calledSubmodules.has(entry.name)) continue;
    const clkName = String(entry.clock_domain || '').trim();
    const inNames = (Array.isArray(entry.inputs) ? entry.inputs : [])
      .map((p) => (typeof p === 'string' ? p.split(/[:\s]/)[0].trim() : String(p?.name || '').trim()))
      .filter(Boolean);
    const dataOrCtrlInputs = inNames.filter(
      (nm) =>
        nm !== clkName &&
        !/^(?:clk|clock|i_clk|clk_i|clk_sys|aclk|pclk|rst|rst_n|reset|reset_n|aresetn|s_rst|s_rst_n)$/i.test(nm)
    );
    if (dataOrCtrlInputs.length === 0) {
      return {
        ok: false,
        error: `Degenerate Submodule Interface on "${entry.name}": called submodule declares only clock/reset inputs ([${inNames.join(', ')}]) with zero data or control input ports, so its parent cannot pass operands or commands. Declare complete operand/handshake ports on "${entry.name}" or merge it into "${planRes.topModule}".`,
      };
    }
  }

  // Deterministic Contract Pinout Conservation Guard against verbatim user task brief
  const briefPath = path.join(dir, TASK_BRIEF_FILE);
  if (fs.existsSync(briefPath)) {
    try {
      const briefText = fs.readFileSync(briefPath, 'utf8');
      const sigs = extractVerilogModuleSignatures(briefText);
      if (sigs.length === 1) {
        const expected = sigs[0];
        if (planRes.topModule !== expected.name || !planRes.names.includes(expected.name)) {
          return {
            ok: false,
            error: `Contract Drift Guard: User task brief explicitly specifies module "${expected.name}", but plan.json declared top_module="${planRes.topModule}" (subfunctions: [${planRes.names.join(', ')}]). Preserve exact top_module name "${expected.name}".`,
          };
        }
      }
      for (const sig of sigs) {
        const dictEntry = dictRes.entries.find((e) => e.name === sig.name);
        if (!dictEntry) {
          if (sigs.length === 1) {
            return {
              ok: false,
              error: `Contract Drift Guard: info_dictionary.json is missing required top module "${sig.name}" from user task brief.`,
            };
          }
          continue;
        }
        const parseEntryPorts = (list, dir) => {
          const map = new Map();
          for (const p of Array.isArray(list) ? list : []) {
            if (typeof p === 'string') {
              const nm = p.split(/[:\s]/)[0].trim();
              if (nm) map.set(nm, { dir, width: 1 });
            } else if (p && typeof p === 'object' && p.name) {
              map.set(String(p.name).trim(), { dir, width: Number(p.width) || 1 });
            }
          }
          return map;
        };
        const inMap = parseEntryPorts(dictEntry.inputs, 'input');
        const outMap = parseEntryPorts(dictEntry.outputs, 'output');
        const allDeclared = new Map([...inMap, ...outMap]);
        const expectedNames = new Set(sig.ports.map((p) => p.name));
        const mismatches = [];

        for (const ep of sig.ports) {
          const actual = allDeclared.get(ep.name);
          if (!actual) {
            mismatches.push(`missing ${ep.dir} "${ep.name}"${ep.width ? `[${ep.width}b]` : ''}`);
          } else {
            if (ep.dir !== 'inout' && actual.dir !== ep.dir) {
              mismatches.push(`port "${ep.name}" direction mismatch (expected ${ep.dir}, got ${actual.dir})`);
            }
            if (ep.width !== null && actual.width !== ep.width) {
              mismatches.push(`port "${ep.name}" width mismatch (expected ${ep.width}b, got ${actual.width}b)`);
            }
          }
        }
        for (const actualName of allDeclared.keys()) {
          if (!expectedNames.has(actualName)) {
            mismatches.push(`unexpected extra port "${actualName}" not in explicit module signature`);
          }
        }
        if (mismatches.length > 0) {
          return {
            ok: false,
            error: `Contract Pinout Guard on "${sig.name}": info_dictionary.json ports do not match explicit Verilog module signature in user task brief (${mismatches.join('; ')}). Preserve exact port names, directions, and bit widths.`,
          };
        }
      }
    } catch {
      // Non-fatal if task brief cannot be read
    }
  }

  return {
    ok: true,
    mode: 'contract',
    subfunctions: planRes.names,
    top_module: planRes.topModule,
    target_flow: planRes.targetFlow,
  };
}

export function readJsonSafe(absPath, fallback = null) {
  if (!absPath || !fs.existsSync(absPath)) return fallback;
  try {
    return parseJsonPreservingLargeInts(fs.readFileSync(absPath, 'utf8'));
  } catch {
    return fallback;
  }
}

export function isModuleGateLevelOnly(entry = null, sf = null, ingestedSpec = null) {
  if (entry?.gate_level_only === true) return true;
  if (entry?.gate_level_only === false) return false;
  if (!ingestedSpec?.gate_level_requested) return false;
  const desc = `${entry?.name || sf?.name || ''} ${entry?.functionality || ''} ${entry?.reference || ''}`;
  const isGatePrimModule = /\b(?:latch|dff|flip[-_\s]?flop|nand|nor|inv_gate|not_gate)\b/i.test(desc);
  const isCompositeBlock = /\b(?:register[_\s]?file|regfile|shift[_\s]?register|counter|fifo|uart|alu|ram|rom)\b/i.test(entry?.name || sf?.name || '');
  return isGatePrimModule && !isCompositeBlock;
}

export function auditGateLevelVerilog(sourceText, modName = 'module') {
  const cleaned = String(sourceText || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\r\n]*/g, ' ')
    .replace(/"(?:\\.|[^"\\])*"/g, '""');

  const violations = [];
  if (/\balways(?:_ff|_comb|_latch)?\b/.test(cleaned)) violations.push('behavioral always block');
  if (/\binitial\b/.test(cleaned)) violations.push('procedural initial block');
  if (/\breg\b/.test(cleaned)) violations.push('procedural reg declaration (use wire + structural gates)');
  if (/\?/.test(cleaned)) violations.push('ternary ?: operator (use gate primitives/instances)');

  if (violations.length > 0) {
    return {
      ok: false,
      violations,
      error: `Module "${modName}" requires structural gate-level implementation (basic NAND/NOR/NOT gates ONLY), found ${violations.join(', ')}. Replace behavioral always/reg/?: with 6-NAND SN7474 / 8-NAND master-slave structural gates annotated with \`/* synthesis keep */\` and \`/* verilator lint_off UNOPTFLAT */\`.`,
    };
  }
  return { ok: true, violations: [] };
}

function extractBigIntLiteralsFromText(text) {
  const cleaned = String(text || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\r\n]*/g, ' ');
  const vals = new Set();
  const addHex = (s) => {
    const clean = String(s || '').replace(/_/g, '');
    if (clean && /^[0-9a-fA-F]+$/.test(clean) && clean.length <= 256) {
      try { vals.add(BigInt(`0x${clean}`)); } catch {}
    }
  };
  const addDec = (s) => {
    const clean = String(s || '').replace(/_/g, '');
    if (clean && /^\d+$/.test(clean) && clean.length <= 320) {
      try { vals.add(BigInt(clean)); } catch {}
    }
  };
  for (const m of cleaned.matchAll(/\b\d+\s*'\s*s?[hH]\s*([0-9a-fA-F_]+)\b/g)) addHex(m[1]);
  for (const m of cleaned.matchAll(/\b\d+\s*'\s*s?[dD]\s*([0-9_]+)\b/g)) addDec(m[1]);
  for (const m of cleaned.matchAll(/\b0[xX]([0-9a-fA-F_]+)\b/g)) addHex(m[1]);
  for (const m of cleaned.matchAll(/(?<![\w':])([1-9][0-9]{2,})(?![\w'])/g)) addDec(m[1]);
  return vals;
}

function isTrivialHardwareLiteral(v) {
  if (v <= 255n) return true;
  if ((v & (v - 1n)) === 0n) return true; // power of 2 (e.g. 256, 512, 65536)
  if ((v & (v + 1n)) === 0n) return true; // all-ones bitmask (e.g. 0xFFFF, 0xFFFFFFFF)
  return false;
}

function parseVectorPortBigInt(raw, width) {
  const bits = parseGoldenVectorBits(raw, width, { allowUnknown: false });
  if (!bits) return null;
  try {
    return BigInt(`0b${bits}`);
  } catch {
    return null;
  }
}

/**
 * Deterministic Anti-Memorization Static Guard: detects reward-hacking RTL that hardcodes
 * non-spec test-vector input/output literals from `.spec2rtl/golden/<mod>_vectors.json`.
 */
export function auditAntiVectorMemorization(cwd, modName, rtlSourceText) {
  if (!cwd || !modName || !rtlSourceText) return { ok: true };
  const specDir = path.join(cwd, STATE_DIR);
  const vecPath = path.join(specDir, 'golden', `${modName}_vectors.json`);
  const dictPath = path.join(specDir, DICT_FILE);
  if (!fs.existsSync(vecPath) || !fs.existsSync(dictPath)) return { ok: true };

  const rawVec = readJsonSafe(vecPath, null);
  const vectors = Array.isArray(rawVec) ? rawVec : Array.isArray(rawVec?.vectors) ? rawVec.vectors : [];
  if (vectors.length === 0) return { ok: true };

  const dictEntries = normalizeDictionaryEntries(readJsonSafe(dictPath, null));
  const entry = dictEntries.find((e) => e.name === modName);
  if (!entry) return { ok: true };

  const toPortList = (arr) =>
    (Array.isArray(arr) ? arr : [])
      .map((p) => (typeof p === 'string' ? { name: p.split(/[:\s]/)[0].trim(), width: 1 } : { name: String(p?.name || '').trim(), width: Math.max(1, Number(p?.width || 1)) }))
      .filter((p) => p.name && p.width >= 12);
  const wideIns = toPortList(entry.inputs);
  const wideOuts = toPortList(entry.outputs);
  if (wideOuts.length === 0) return { ok: true };

  // Whitelist legitimate domain/algorithm constants appearing in task brief, summaries, pseudocode, or extracted spec
  const specConstants = new Set();
  for (const relDoc of [TASK_BRIEF_FILE, SUMMARIES_FILE, path.join('pseudocode', `${modName}.md`), SPEC_EXTRACTED_FILE]) {
    const absDoc = path.join(specDir, relDoc);
    if (!fs.existsSync(absDoc)) continue;
    try {
      const txt = fs.readFileSync(absDoc, 'utf8').slice(0, 80000);
      for (const v of extractBigIntLiteralsFromText(txt)) specConstants.add(v);
    } catch {
      // Ignore unreadable doc
    }
  }

  const vecInputSet = new Set();
  const vecOutputSet = new Set();
  for (const v of vectors) {
    if (!v || typeof v !== 'object') continue;
    const ins = v.inputs || v.in || v;
    const outs = v.expected_outputs || v.outputs || v.expected || v.out || null;
    for (const p of wideIns) {
      const val = parseVectorPortBigInt(ins?.[p.name], p.width);
      if (val !== null && !isTrivialHardwareLiteral(val) && !specConstants.has(val)) {
        vecInputSet.add(val);
      }
    }
    if (outs && typeof outs === 'object') {
      for (const p of wideOuts) {
        const val = parseVectorPortBigInt(outs?.[p.name], p.width);
        if (val !== null && !isTrivialHardwareLiteral(val) && !specConstants.has(val)) {
          vecOutputSet.add(val);
        }
      }
    }
  }
  if (vecOutputSet.size === 0) return { ok: true };

  const rtlLiterals = extractBigIntLiteralsFromText(rtlSourceText);
  const hitInputs = [...vecInputSet].filter((v) => rtlLiterals.has(v));
  const hitOutputs = [...vecOutputSet].filter((v) => rtlLiterals.has(v));

  if ((hitInputs.length >= 1 && hitOutputs.length >= 1) || hitOutputs.length >= 2) {
    const fmt = (v) => (v > 0xffffn ? `0x${v.toString(16)}` : v.toString(10));
    const details = [
      hitInputs.length > 0 ? `inputs=[${hitInputs.slice(0, 3).map(fmt).join(', ')}]` : '',
      `outputs=[${hitOutputs.slice(0, 3).map(fmt).join(', ')}]`,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      ok: false,
      hitInputs: hitInputs.map((v) => v.toString(10)),
      hitOutputs: hitOutputs.map((v) => v.toString(10)),
      error: `[Anti-Memorization Guard] RTL module "${modName}" hardcodes golden test-vector literals (${details}) as a lookup shortcut instead of implementing the general hardware algorithm! Remove all hardcoded test-vector comparisons/outputs and implement the true synthesizable sequential/combinational datapath for arbitrary inputs.`,
    };
  }
  return { ok: true };
}

/**
 * Validate Python Golden Vectors file `.spec2rtl/golden/<fn>_vectors.json`.
 * Enforces >= 4 vectors, AND when spec demands exhaustive input coverage checks all 2^B combinations (for B <= 11).
 */
export function validateGoldenVectorsFile(cwd, subfunctionName) {
  const rel = `${STATE_DIR}/golden/${subfunctionName}_vectors.json`;
  const abs = path.join(cwd, rel);
  if (!fs.existsSync(abs)) {
    return { ok: false, path: rel, count: 0, error: `Missing Golden Vector file "${rel}". Export >= 4 test vectors from Python golden tests.` };
  }
  try {
    const parsed = parseJsonPreservingLargeInts(fs.readFileSync(abs, 'utf8'));
    const vectors = Array.isArray(parsed) ? parsed : parsed?.vectors;
    if (!Array.isArray(vectors) || vectors.length < 4) {
      return { ok: false, path: rel, count: Array.isArray(vectors) ? vectors.length : 0, error: `"${rel}" must contain >= 4 cycle/stimulus vectors.` };
    }

    const specDir = path.join(cwd, STATE_DIR);
    const dictRaw = readJsonSafe(path.join(specDir, DICT_FILE));
    const ingested = readJsonSafe(path.join(specDir, INGEST_FILE));
    const plan = readJsonSafe(path.join(specDir, PLAN_FILE));
    const dictEntries = normalizeDictionaryEntries(dictRaw);
    const entry = dictEntries.find((e) => e.name === subfunctionName);
    const standaloneList = Array.isArray(plan?.standalone_designs) ? plan.standalone_designs : [];
    const topMod = plan?.top_module || '';
    const isCalledChild = Array.isArray(plan?.subfunctions) && plan.subfunctions.some((ps) => Array.isArray(ps?.calls) && ps.calls.includes(subfunctionName));
    const exhaustiveApplies = Boolean(
      entry &&
        (entry.exhaustive_inputs === true ||
          (entry.exhaustive_inputs !== false &&
            Boolean(ingested?.exhaustive_inputs_requested) &&
            (dictEntries.length <= 1 || subfunctionName === topMod || standaloneList.includes(subfunctionName) || !isCalledChild)))
    );

    if (exhaustiveApplies) {
      const normClk = normalizeClockDomain(entry.clock_domain, entry.inputs);
      const nonClkInputs = (entry.inputs || [])
        .map((p) => (typeof p === 'string' ? { name: p.split(/[:\s]/)[0].trim(), width: 1 } : { name: String(p?.name || '').trim(), width: Math.max(1, Number(p?.width || 1)) }))
        .filter((p) => p.name && p.name !== normClk && !/^(?:clk|clock|i_clk|clk_sys|aclk|pclk)$/i.test(p.name));
      const totalBits = nonClkInputs.reduce((sum, p) => sum + p.width, 0);

      if (nonClkInputs.length > 0 && totalBits >= 1 && totalBits <= 11) {
        const seen = new Set();
        for (const v of vectors) {
          const src = v && typeof v === 'object' ? (v.inputs || v.in || v) : {};
          let validRow = true;
          const parts = [];
          for (const port of nonClkInputs) {
            const bits = parseGoldenVectorBits(src?.[port.name], port.width, { allowUnknown: false });
            if (!bits) {
              validRow = false;
              break;
            }
            parts.push(bits);
          }
          if (validRow) seen.add(parts.join(''));
        }
        const need = 1 << totalBits;
        if (seen.size < need) {
          const missingSamples = [];
          for (let code = 0; code < need && missingSamples.length < 4; code++) {
            const bin = code.toString(2).padStart(totalBits, '0');
            if (!seen.has(bin)) {
              let off = 0;
              const desc = nonClkInputs.map((port) => {
                const slice = bin.slice(off, off + port.width);
                off += port.width;
                return `${port.name}=${parseInt(slice, 2)}`;
              }).join(',');
              missingSamples.push(desc);
            }
          }
          return {
            ok: false,
            path: rel,
            count: vectors.length,
            unique_inputs: seen.size,
            required_inputs: need,
            error: `Exhaustive Input Gate: Spec requires simulating all possible input values, so "${subfunctionName}" (${totalBits} non-clock input bits -> ${need} combinations) must cover all ${need} binary input tuples in "${rel}" (found ${seen.size}/${need}; missing e.g. ${missingSamples.join(' | ')}). Export all ${need} combinations from your Python golden script.`,
          };
        }
      }
    }

    // Multi-Transaction Coverage Gate for wide start/busy/done sequential FSMs (>= 4 completed transactions)
    if (entry) {
      const normClk = normalizeClockDomain(entry.clock_domain, entry.inputs);
      const isClocked = Boolean(normClk && !/^(?:combinational|comb|none|async)$/i.test(normClk));
      const inList = (entry.inputs || []).map((p) =>
        typeof p === 'string' ? { name: p.split(/[:\s]/)[0].trim(), width: 1 } : { name: String(p?.name || '').trim(), width: Math.max(1, Number(p?.width || 1)) }
      );
      const outList = (entry.outputs || []).map((p) =>
        typeof p === 'string' ? { name: p.split(/[:\s]/)[0].trim(), width: 1 } : { name: String(p?.name || '').trim(), width: Math.max(1, Number(p?.width || 1)) }
      );
      const hasStartBusyDone =
        isClocked &&
        inList.some((p) => p.name === 'start' && p.width === 1) &&
        outList.some((p) => p.name === 'busy' && p.width === 1) &&
        outList.some((p) => p.name === 'done' && p.width === 1);
      const maxDataWidth = inList.reduce((mx, p) => Math.max(mx, p.width), 0);
      if (hasStartBusyDone && maxDataWidth >= 16) {
        let donePulses = 0;
        for (const v of vectors) {
          const expObj = v?.expected_outputs || v?.outputs || v?.expected || v?.out || null;
          if (!expObj || typeof expObj !== 'object') continue;
          const b = parseGoldenVectorBits(expObj.done, 1, { allowUnknown: false });
          if (b === '1') donePulses += 1;
        }
        if (donePulses < 4) {
          return {
            ok: false,
            path: rel,
            count: vectors.length,
            error: `Multi-Transaction Coverage Gate: start/busy/done module "${subfunctionName}" must verify >= 4 completed transactions (done=1 pulses across diverse/randomized inputs, found ${donePulses}) in "${rel}".`,
          };
        }
      }
    }

    return { ok: true, path: rel, count: vectors.length };
  } catch (err) {
    return { ok: false, path: rel, count: 0, error: `Invalid JSON in "${rel}": ${err.message}` };
  }
}

/**
 * Classify shell/EDA commands strictly.
 * Key fix: `iverilog` compile-only -> `rtl_compile` (never `rtl_sim`), `yosys` -> `rtl_synth`.
 */
export function classifyCommandKinds(command) {
  if (!command || typeof command !== 'string') return [];
  const cmd = command.trim();
  if (!cmd) return [];

  if (/^(which|command\s+-v|where\.exe|where|get-command)\b/i.test(cmd)) return [];
  if (/^(?:(?:python3?|py)(?:\.exe)?\s+(?:-m\s+)?)?pip(?:3)?\b/i.test(cmd) && !/(?:&&|;)\s*(?:pytest|python)/i.test(cmd)) return [];
  if (/^[\w+.-]+\s+(?:--version|-V|--help|-h)\s*$/i.test(cmd)) return [];

  const kinds = [];
  if (/\b(stratus_hls|vitis_hls|catapult|bambu|hls_run)\b/i.test(cmd)) kinds.push('hls_tool');
  if (/\byosys\b/i.test(cmd)) kinds.push('rtl_synth');
  if (/\bquartus_(?:map|fit|sta)\b/i.test(cmd)) kinds.push('quartus_compile');
  if (/\bquartus_sim\b/i.test(cmd)) kinds.push('rtl_sim');
  if (/\bverilator\b/i.test(cmd) && /--lint-only/i.test(cmd)) {
    kinds.push('rtl_lint');
  } else if (/\bverilator\b/i.test(cmd)) {
    kinds.push('rtl_lint');
  }
  if (/\bvvp\b/i.test(cmd) && /(?:^|[;&|\s])vvp(?:\.exe)?(?=\s|$)/i.test(cmd)) {
    kinds.push('rtl_sim');
  } else if (/(?:^|[;&|\s])iverilog(?:\.exe)?(?=\s|$)/i.test(cmd)) {
    kinds.push('rtl_compile');
  }

  // Only count Python runs that actually run pytest, unittest, or a test script (ignore `-c` snippets)
  if (!/\bpython3?(?:\.exe)?\s+-c\b/i.test(cmd)) {
    if (/\b(pytest|unittest)\b/i.test(cmd) || /\bpython3?(?:\.exe)?\s+[^\s;|&]*(?:test_[\w.-]*\.py|[\w.-]*_test\.py)\b/i.test(cmd)) {
      kinds.push('python_test');
    }
  }

  const hasCompiler = /(?:^|[\s;&|/\\])(?:g\+\+|clang\+\+|gcc|clang|cmake|make)(?:\.exe)?(?=\s|$)/i.test(cmd);
  const runsExecutable =
    /(?:^|[;&|]\s*)(?:\.[\\/]|&?\s*\.?[\\/]?)(?:build[\\/])?[\w.-]*(?:test|tb|sim|a\.out|check)[\w.-]*(?:\.exe)?\b/i.test(cmd) ||
    /\b(?:ctest|make\s+(?:test|check))\b/i.test(cmd) ||
    /(?:&&|;)\s*(?:\.[\\/]|&\s*["']?\.[\\/]?)\S+/i.test(cmd);

  if (runsExecutable) kinds.push('cpp_build_test');
  else if (hasCompiler && !/\bclean\b/i.test(cmd)) kinds.push('cpp_compile');

  return [...new Set(kinds)];
}

export function classifyToolOrShellKinds(toolName, toolInput = {}) {
  if (toolName === 'python_golden_test') return ['python_test'];
  if (toolName === 'cpp_diff_test') return ['cpp_build_test'];
  if (toolName === 'rtl_lint') return ['rtl_lint'];
  if (toolName === 'rtl_sim') return ['rtl_sim'];
  if (toolName === 'yosys_synth') return ['rtl_synth'];
  if (toolName === 'quartus_compile') return ['rtl_synth', 'quartus_compile'];
  if (toolName === 'rtl_verify_all') return ['rtl_lint', 'rtl_sim', 'rtl_synth', ...(toolInput?.run_quartus ? ['quartus_compile'] : [])];
  if (toolName === 'yosys_equiv') return ['rtl_equiv'];
  if (toolName === 'rtl_formal_check') return ['rtl_formal'];
  if (toolName === 'rtl_rank_candidates') return ['rtl_rank'];
  return classifyCommandKinds(String(toolInput?.command || ''));
}

export function detectCommandFailure(toolResponseText, isError = false) {
  if (isError === true) return true;
  const text = String(toolResponseText || '');
  if (!text.trim()) return false;
  if (/\[(exit\s*code:\s*[1-9]\d*|killed\s+by\s+signal:|timed\s+out\s+after|sandbox:.*denied)/i.test(text)) {
    return true;
  }
  if (/(^|\n)\s*(Traceback|AssertionError\b|SyntaxError\b|NameError\b|TypeError\b|ValueError\b|IndexError\b|RuntimeError\b|Error:|%Error|error:|fatal error:|FAILED\b|\*\*\*Failed|Segmentation fault)/i.test(text)) {
    return true;
  }
  return /(exit\s*code[:\s]+[1-9]\d*|\b[1-9]\d*\s+failed\b|\bcommand failed\b|\bassertion\b.*\bfailed\b)/i.test(text);
}

function buildErrorExcerpt(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return '';
  const idx = lines.findIndex((l) => /(traceback|assertionerror|%error|error:|fatal error:|latch|failed)/i.test(l));
  if (idx >= 0) return lines.slice(idx, idx + 4).join(' ').slice(0, 260);
  return lines.slice(-3).join(' ').slice(0, 260);
}

const LESSON_HINTS = {
  inferred_latch: 'Eliminate all inferred latches: assign default values at the top of always_comb and ensure every if/case has else/default.',
  bitwidth_truncation: 'Align bit widths explicitly against .spec2rtl/info_dictionary.json; slice or zero-extend operands without implicit truncation.',
  reset_polarity: 'Check reset polarity & sync/async sensitivity in .spec2rtl/info_dictionary.json (sync vs async active-low/high) and re-check cycle 0-2 state.',
  latency_off_by_one: 'Align RTL pipeline output timing with declared `latency_cycles` in info_dictionary.json and Python golden cycle index.',
  x_propagation: 'Initialize every register on reset and avoid uninitialized X-state reads in cycle 0.',
  handshake_bug: 'Verify valid/ready or req/ack backpressure does not drop/duplicate beats during stall transitions.',
  syntax_unsynthesizable:
    'Fix compile/lint syntax or hierarchy errors: pass ONLY rtl/*.v|*.sv (never tb/*.sv) to rtl_lint, use non-blocking <= in always @(posedge) and blocking = in always @(*), avoid #delay in RTL, use structural gates when gate-level is required, and pass all submodule files to yosys_synth/quartus_compile.',
  logic_mismatch: 'Inspect the failing cycle window with vcd_inspect / rtl_compare_cycles and compare intermediate state against Python golden outputs.',
};

/**
 * Role guard across all 7 specialized RTL presets.
 * Blocks `rtl-orchestrator` from editing implementation files directly when `strict_multiagent` is true.
 */
export function checkRoleAccess(agentRole, fileRole, state = {}) {
  if (!agentRole) return null;
  const r = String(agentRole).toLowerCase();
  if (r === 'rtl-orchestrator' || r === 'spec2rtl-orchestrator') {
    const strict = state?.strict_multiagent !== false && process.env.SPEC2RTL_ALLOW_SOLO !== '1';
    if (strict && ['python_impl', 'python_test', 'cpp_impl', 'cpp_hls', 'rtl_code', 'rtl_tb', 'cpp_test', 'quartus_project', 'quartus_schematic', 'quartus_waveform'].includes(fileRole)) {
      return `Strict Multi-Agent Guard: Orchestrator "${r}" cannot directly edit "${fileRole}". Delegate to specialized preset ("python-golden-coder" or "rtl-workhorse").`;
    }
    return null;
  }
  if (r === 'spec-architect') {
    if (!['spec2rtl_meta', 'ingested_spec', 'summaries', 'plan', 'info_dictionary', 'spec2rtl_artifact', 'other'].includes(fileRole)) {
      return `Role "spec-architect" may only edit Stage 1 artifacts, not "${fileRole}".`;
    }
  } else if (r === 'spec-verifier' || r === 'reflection-auditor' || r === 'cross-auditor') {
    if (!['spec2rtl_meta', 'spec2rtl_artifact', 'other'].includes(fileRole)) {
      return `Auditor/Verifier role "${r}" is read-only on code artifacts ("${fileRole}").`;
    }
  } else if (r === 'pseudo-coder') {
    if (!['spec2rtl_meta', 'pseudocode', 'spec2rtl_artifact', 'other'].includes(fileRole)) {
      return `Role "pseudo-coder" may only author pseudocode, not "${fileRole}".`;
    }
  } else if (r === 'python-golden-coder' || r === 'python-coder') {
    if (!['spec2rtl_meta', 'pseudocode', 'python_impl', 'python_test', 'golden_vectors', 'quartus_waveform', 'spec2rtl_artifact', 'other'].includes(fileRole)) {
      return `Role "${r}" may only edit Python golden models, tests, and vector files, not "${fileRole}".`;
    }
  } else if (r === 'rtl-workhorse' || r === 'coder-workhorse') {
    if (!['spec2rtl_meta', 'cpp_impl', 'cpp_hls', 'rtl_code', 'rtl_tb', 'cpp_test', 'ppa_report', 'quartus_project', 'quartus_schematic', 'quartus_waveform', 'other'].includes(fileRole)) {
      return `Role "${r}" may only edit RTL/HLS/Quartus implementations and testbenches, not "${fileRole}".`;
    }
  }
  return null;
}

function hasQuartusBinaryOnHost() {
  if (process.platform !== 'win32') return false;
  const dirs = [
    process.env.SPEC2RTL_QUARTUS_BIN,
    process.env.QUARTUS_ROOTDIR ? path.join(process.env.QUARTUS_ROOTDIR, 'bin64') : null,
    process.env.QUARTUS_ROOTDIR ? path.join(process.env.QUARTUS_ROOTDIR, 'bin') : null,
    'C:\\altera\\13.0sp1\\quartus\\bin64',
    'C:\\altera\\13.0sp1\\quartus\\bin',
    'C:\\altera\\13.0\\quartus\\bin64',
    'D:\\altera\\13.0sp1\\quartus\\bin64',
  ].filter(Boolean);
  return dirs.some((dir) => fs.existsSync(path.join(dir, 'quartus_map.exe')));
}

function getMissingQuartusDeliverables(cwd, state, completedThisCallName = null) {
  const flow = resolveTargetFlow(state?.target_flow);
  if (flow !== TARGET_FLOWS.QUARTUS_CYCLONE2 || !hasQuartusBinaryOnHost() || !cwd) return [];
  const planObj = readJsonSafe(path.join(cwd, STATE_DIR, PLAN_FILE));
  const standaloneNames = Array.isArray(planObj?.standalone_designs) ? planObj.standalone_designs : [];
  const subNames = new Set((state?.subfunctions || []).map((s) => s.name));
  const required = [...new Set([...standaloneNames, state?.top_module].filter(Boolean))].filter((n) => subNames.has(n));
  if (required.length === 0 && state?.subfunctions?.length > 0) {
    const fallbackTop = state.subfunctions[state.subfunctions.length - 1]?.name;
    if (fallbackTop) required.push(fallbackTop);
  }
  return required.filter((name) => {
    const sfItem = state.subfunctions.find((s) => s.name === name);
    if (!sfItem) return false;
    if (sfItem.quartus_verified) return false;
    if (completedThisCallName && sfItem.name === completedThisCallName) return false;
    return true;
  });
}

export function formatWorkflowBanner(state, lessons = []) {
  const flow = resolveTargetFlow(state?.target_flow);
  const active = getActiveSubfunction(state);
  const doneCount = state.subfunctions.filter((s) => isSubfunctionVerified(s, flow)).length;
  const totalCount = state.subfunctions.length;
  const readyNames = getReadySubfunctions(state).map((s) => `${s.name}(W${s.wave ?? 0})`);
  const showLocalLessons = state.phase === PHASES.REFLECTION || Number(state.reflection?.consecutive_failures || 0) >= 2;
  const recentHints = showLocalLessons && lessons.length > 0
    ? lessons.slice(-3).map((l) => `- [${l.subfunction}/${l.category}] ${l.hint}`).join('\n')
    : (state.phase === PHASES.CODING || state.phase === PHASES.REFLECTION)
      ? selectRelevantGlobalLessons(state, 2).map((l) => `- [global/${l.category}] ${l.hint}`).join('\n')
      : '';

  const lines = [
    `[Spec2RTL Studio | Phase: ${state.phase.toUpperCase()} | Flow: ${flow}]`,
    `Progress: ${doneCount}/${totalCount} sub-functions signed off | Contract Locked: ${Boolean(state.contract_locked)} | Attempts: ${state.metrics.total_coding_attempts}`,
  ];

  if (state.phase === PHASES.STAGE0_INGEST || state.phase === PHASES.UNDERSTANDING) {
    lines.push(
      `Stage 0-1 (Understanding & Propose-and-Verify Contract):`,
      `  0. Pre-ingest spec -> spec_ingest (.spec2rtl/ingested_spec.json: ${state.artifacts.ingested_ready})`,
      `  1. Summaries -> .spec2rtl/summaries.md (${state.artifacts.summaries_ready})`,
      `  2. Acyclic Wave DAG -> .spec2rtl/plan.json (${state.artifacts.plan_ready})`,
      `  3. Hardware Dictionary (ports/width/clk/rst/latency/handshake) -> .spec2rtl/info_dictionary.json (${state.artifacts.dictionary_ready})`,
      `  4. Cross-Verify & Lock -> spec_verify(target="contract") (${state.artifacts.dictionary_verified})`
    );
  } else if ((state.phase === PHASES.CODING || state.phase === PHASES.REFLECTION) && active) {
    lines.push(
      `Stage 2 (Wave-Parallel Progressive Coding) - Active: "${active.name}" (Wave ${active.wave ?? 0})`,
      readyNames.length > 1 ? `  Parallel-Ready Wave Targets: ${readyNames.join(', ')}` : '',
      `  1. Pseudocode + spec_verify: ${active.pseudocode_bypassed && active.pseudocode_verified ? 'BYPASSED (comb_logic fast-path)' : active.pseudocode_verified ? 'VERIFIED' : active.pseudocode_drafted ? 'DRAFTED (needs spec_verify)' : 'PENDING'}`,
      `  2. Python Golden + Vectors (${active.vectors_count || 0}): ${active.python_verified ? 'VERIFIED' : 'PENDING'}`,
      `  3. SV 3-Gate [Lint=${active.lint_clean ? 'OK' : '-'} | Sim=${active.sv_verified ? 'OK' : '-'} | Synth(0-Latch)=${active.synth_clean ? 'OK' : '-'}]`
    );
  } else if (state.phase === PHASES.SYNTHESIS_SIGNOFF) {
    const topName = state.top_module || active?.name || 'top';
    const missingQ2 = state.workspace ? getMissingQuartusDeliverables(state.workspace, state) : [];
    const targetDesc = missingQ2.length > 0 ? missingQ2.join(', ') : topName;
    lines.push(
      `Stage 4 (Top-Level Synthesis & PPA Signoff):`,
      flow === TARGET_FLOWS.QUARTUS_CYCLONE2 && hasQuartusBinaryOnHost()
        ? `  Run quartus_compile(..., regenerate_vwf=true) for remaining Cyclone II deliverable(s) [${targetDesc}] to verify 0 latches + post-synthesis VWF/VCD & emit .spec2rtl/ppa_report.json.`
        : `  Run yosys_synth on top module "${topName}" to prove latch_count === 0 & emit .spec2rtl/ppa_report.json.`
    );
  } else if (state.phase === PHASES.COMPLETED) {
    const modSummary = state.subfunctions
      .map((s) => `${s.name}(W${s.wave ?? 0}: cells/LE=${s.cells_total ?? 0}, dff=${s.dff_count ?? 0}, latch=${s.latch_count ?? 0}, vec=${s.vectors_count ?? 0}, q2=${Boolean(s.quartus_verified)})`)
      .join(', ');
    lines.push(
      `Pipeline COMPLETED: All ${totalCount} module(s) verified with 0 latches [${modSummary}]. FAST-EXIT RULE: If reporting completion of this run, answer the user IMMEDIATELY using these verified stats — do NOT call read, glob, rtl_status, or todo_write (only call tools if the user just requested a new design change).`
    );
  }

  if (recentHints) lines.push(`Prompt Optimizer Lessons:\n${recentHints}`);
  return lines.filter(Boolean).join('\n');
}

export function formatWakeupBanner(state) {
  const flow = resolveTargetFlow(state?.target_flow);
  const doneCount = (state.subfunctions || []).filter((s) => isSubfunctionVerified(s, flow)).length;
  const totalCount = (state.subfunctions || []).length;
  if (state.phase === PHASES.COMPLETED) {
    const modSummary = (state.subfunctions || [])
      .map((s) => `${s.name}(W${s.wave ?? 0}: cells/LE=${s.cells_total ?? 0}, dff=${s.dff_count ?? 0}, latch=${s.latch_count ?? 0}, vec=${s.vectors_count ?? 0})`)
      .join(', ');
    return `[Spec2RTL Studio | Wakeup | COMPLETED | Flow: ${flow}] All ${totalCount} module(s) verified with 0 latches [${modSummary}]. Reply immediately to the user (do NOT run read/glob/rtl_status).`;
  }
  const readyNames = getReadySubfunctions(state).map((s) => `${s.name}(W${s.wave ?? 0})`);
  const pyPending = (state.subfunctions || []).filter((s) => !s.python_verified).map((s) => s.name);
  const parts = [
    `[Spec2RTL Studio | Wakeup | Phase: ${String(state.phase || PHASES.STAGE0_INGEST).toUpperCase()} | Flow: ${flow}]`,
    `Verified: ${doneCount}/${totalCount} | Locked: ${Boolean(state.contract_locked)}`,
  ];
  if (pyPending.length > 0 && state.contract_locked) parts.push(`Python Pending: [${pyPending.join(', ')}]`);
  if (readyNames.length > 0) parts.push(`Ready Wave: [${readyNames.join(', ')}]`);
  if (state.phase === PHASES.REFLECTION) {
    const active = getActiveSubfunction(state);
    if (active && !active.lint_clean) {
      parts.push(`Reflection: compile/lint error on "${active.name}" (dispatch rtl-workhorse directly; skip reflection-auditor until lint_clean=true)`);
    } else {
      parts.push(`Reflection: waveform/sim mismatch on "${active?.name || 'module'}" (use reflection-auditor -> rtl-workhorse)`);
    }
  }
  if (state.phase === PHASES.SYNTHESIS_SIGNOFF) {
    parts.push(`Next: Stage 4 Signoff on "${state.top_module || 'top'}"`);
  }
  return parts.join(' | ');
}

export function normalizeDictionaryEntries(raw) {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.subfunctions)) return raw.subfunctions;
  if (raw && typeof raw === 'object') {
    return Object.entries(raw)
      .filter(([, v]) => v && typeof v === 'object' && (Array.isArray(v.inputs) || Array.isArray(v.outputs)))
      .map(([k, v]) => ({ name: v.name || k, ...v }));
  }
  return [];
}

export function formatPinnedContractBlock(cwd, state) {
  if (!state.contract_locked) return '';
  const dictPath = path.join(cwd, STATE_DIR, DICT_FILE);
  if (!fs.existsSync(dictPath)) return '';
  try {
    const raw = JSON.parse(fs.readFileSync(dictPath, 'utf8'));
    const entries = normalizeDictionaryEntries(raw);
    const lines = entries.map((e) => {
      const ins = (e.inputs || []).map((p) => (typeof p === 'string' ? p : `${p.name}[${p.width}b]`)).join(', ');
      const outs = (e.outputs || []).map((p) => (typeof p === 'string' ? p : `${p.name}[${p.width}b]`)).join(', ');
      return `- ${e.name}: clk=${e.clock_domain}, rst=${e.reset_polarity}, lat=${e.latency_cycles}, hs=${e.handshake} | IN(${ins}) -> OUT(${outs})`;
    });
    return `<spec2rtl_pinned_contract locked="true" flow="${state.target_flow}">\n${lines.join('\n')}\n</spec2rtl_pinned_contract>`;
  } catch {
    return '';
  }
}

/**
 * Synchronous monotonic PreToolUse gate evaluator (usable directly by `ctx.tools.guard`).
 * Returns `{ decision: 'allow' }` or `{ decision: 'deny', reason }`.
 */
export function evaluatePreToolGateSync(cwd, payload = {}) {
  const state = loadState(cwd);
  const flow = resolveTargetFlow(state.target_flow);
  const agentRole = payload?.agent_role ? String(payload.agent_role) : null;
  const toolName = String(payload?.tool_name || '');
  const toolInput = payload?.tool_input || {};

  if (toolName === 'run_code') {
    // Nested `tools.<name>(...)` calls inside `run_code` run through ctx.tools.guard individually.
    return { decision: 'allow' };
  }

  if (isNoWorkspaceCwd(cwd) && !hasPipelineStarted(state) && toolName !== 'spec_ingest') {
    return { decision: 'allow' };
  }

  // Layer 1: Golden Oracle Air-Gap — block rtl-workhorse from reading golden vector files or Python oracle scripts
  if (agentRole === 'rtl-workhorse' || agentRole === 'coder-workhorse') {
    const isReadOrSearchTool =
      ['read', 'read_file', 'grep', 'search', 'glob', 'find_by_name'].includes(toolName) ||
      SHELL_TOOLS.has(toolName);
    if (isReadOrSearchTool) {
      const inspectedTargets = [
        toolInput.path,
        toolInput.file_path,
        toolInput.filePath,
        toolInput.target,
        toolInput.pattern,
        toolInput.command,
      ]
        .filter((x) => typeof x === 'string' && x.trim())
        .map((x) => x.replace(/\\/g, '/'));
      const hitsAirGappedOracle = inspectedTargets.some((t) =>
        /(?:^|[\s"'/])\.spec2rtl\/golden(?:\/|$)|_vectors\.json\b|(?:^|[\s"'/])(?:golden|tests)\/[^\s"']*\.py\b/i.test(t)
      );
      if (hitsAirGappedOracle) {
        const reason =
          'Blocked by Golden Oracle Air-Gap: "rtl-workhorse" may not inspect golden test vectors or Python oracle scripts. Implement the general hardware algorithm from <spec2rtl_pinned_contract>, <spec2rtl_user_task_brief>, and .spec2rtl/pseudocode/*.md.';
        appendTrace(cwd, 'PreToolUse_Deny', { toolName, agentRole, reason });
        return { decision: 'deny', reason };
      }
    }
  }

  if (toolName === 'workflow') {
    if (!state.artifacts.plan_ready || !state.artifacts.dictionary_verified) {
      const reason = 'Blocked by Stage 1 Contract Gate: Complete .spec2rtl/plan.json, .spec2rtl/info_dictionary.json, and pass spec_verify(target="contract") before launching a DSH workflow run.';
      appendTrace(cwd, 'PreToolUse_Deny', { toolName, reason });
      return { decision: 'deny', reason };
    }
    return { decision: 'allow' };
  }

  if (toolName === 'subagent') {
    const preset = String(toolInput.agent_preset || toolInput.agentPreset || '').trim();
    const isCoGen = Boolean(toolInput.co_gen);
    if (isCoGen && (preset === 'rtl-workhorse' || preset === 'coder-workhorse' || preset === 'python-golden-coder')) {
      if (!state.co_gen_active) {
        state.co_gen_active = true;
        saveState(cwd, state);
      }
    }
    if ((preset === 'rtl-workhorse' || preset === 'coder-workhorse') && !isCoGen && !state.co_gen_active && state.subfunctions.length > 0 && !state.subfunctions.some((s) => s.python_verified)) {
      const reason = 'Blocked by Stage 2 Order Gate: Wait for "python-golden-coder" to verify golden vectors (python_verified=true) BEFORE spawning "rtl-workhorse" (or opt in to parallel Co-Gen with co_gen=true). End your turn now so DSH wakes you on completion.';
      appendTrace(cwd, 'PreToolUse_Deny', { toolName, preset, reason });
      return { decision: 'deny', reason };
    }
    if (preset === 'reflection-auditor') {
      const active = getActiveSubfunction(state);
      const lastCat = String(state.reflection?.last_failure_category || '');
      const isCompileLintCategory = ['syntax_unsynthesizable', 'bitwidth_truncation', 'inferred_latch'].includes(lastCat);
      if (active && !active.lint_clean && !active.sv_verified && (state.subfunctions.length <= 1 || isCompileLintCategory)) {
        const reason = `Blocked by Lint-First Reflection Gate: "${active.name}" is failing compile/lint (${lastCat || 'lint_clean=false'}), so no valid simulation waveform exists yet. Dispatch "rtl-workhorse" directly to fix Verilator/Yosys errors first; use "reflection-auditor" only for simulation/waveform mismatches after lint_clean=true.`;
        appendTrace(cwd, 'PreToolUse_Deny', { toolName, preset, reason });
        return { decision: 'deny', reason };
      }
    }
  }

  if (SHELL_TOOLS.has(toolName) || EDA_TOOLS.has(toolName)) {
    const kinds = classifyToolOrShellKinds(toolName, toolInput);
    if (kinds.includes('hls_tool')) {
      const allDone = state.subfunctions.length > 0 && state.subfunctions.every((s) => isSubfunctionVerified(s, flow));
      if (!allDone) {
        const reason = 'Blocked by Spec2RTL+ HLS Gate: All Wave sub-functions must pass verification before HLS synthesis.';
        appendTrace(cwd, 'PreToolUse_Deny', { toolName, reason });
        return { decision: 'deny', reason };
      }
    }
    return { decision: 'allow' };
  }

  if (FILE_MUTATION_TOOLS.has(toolName)) {
    const targets = extractMutationTargets(toolName, toolInput);
    for (const target of targets) {
      if (target.op === 'delete') continue;
      const relPath = normalizeRelPath(cwd, target.path);
      const role = classifyFileRole(relPath);

      const roleErr = checkRoleAccess(agentRole, role, state);
      if (roleErr) {
        appendTrace(cwd, 'PreToolUse_Deny', { toolName, relPath, agentRole, reason: roleErr });
        return { decision: 'deny', reason: roleErr };
      }

      if (role === 'info_dictionary' && state.contract_locked && state.phase !== PHASES.UNDERSTANDING && state.phase !== PHASES.REFLECTION) {
        const reason = 'Blocked by Contract Lock: ".spec2rtl/info_dictionary.json" is frozen. Enter Adaptive Reflection Choice 1 to amend it.';
        appendTrace(cwd, 'PreToolUse_Deny', { toolName, relPath, reason });
        return { decision: 'deny', reason };
      }

      if (['spec2rtl_meta', 'ingested_spec', 'summaries', 'plan', 'info_dictionary', 'ppa_report', 'spec2rtl_artifact', 'other'].includes(role)) {
        continue;
      }

      if (!state.artifacts.plan_ready || !state.artifacts.dictionary_ready || !state.artifacts.dictionary_verified) {
        const reason = `Blocked by Stage 1 Contract Gate: Complete .spec2rtl/plan.json, .spec2rtl/info_dictionary.json, and pass spec_verify(target="contract") before writing "${relPath}".`;
        appendTrace(cwd, 'PreToolUse_Deny', { toolName, relPath, reason });
        return { decision: 'deny', reason };
      }

      const explicitSf = matchSubfunctionForPath(state, relPath, { fallback: false });
      const lowestUnverifiedPythonSf =
        role === 'python_impl' || role === 'python_test'
          ? state.subfunctions
              .filter((s) => !s.python_verified)
              .sort((a, b) => Number(a.wave ?? 0) - Number(b.wave ?? 0))[0] || null
          : null;
      const sf =
        explicitSf ||
        (role === 'python_impl' || role === 'python_test'
          ? lowestUnverifiedPythonSf || getActiveSubfunction(state)
          : getActiveSubfunction(state));

      if (sf && sf.calls.length > 0 && ['python_impl', 'cpp_impl', 'rtl_code', 'rtl_tb'].includes(role)) {
        const byName = new Map(state.subfunctions.map((s) => [s.name, s]));
        // Allow batching Python golden generation across Waves once callees pass python_verified;
        // C++/SV/TB writes continue requiring full callee verification closure.
        const pendingDeps = sf.calls.filter((dep) => {
          const t = byName.get(dep);
          if (!t) return true;
          return role === 'python_impl' ? !t.python_verified : !isSubfunctionVerified(t, flow);
        });
        if (pendingDeps.length > 0) {
          const reason = `Blocked by Wave DAG Gate: "${sf.name}" depends on unverified callee(s): ${pendingDeps.join(', ')}.`;
          appendTrace(cwd, 'PreToolUse_Deny', { toolName, relPath, pendingDeps, reason });
          return { decision: 'deny', reason };
        }
      }

      if ((role === 'python_impl' || role === 'python_test') && sf && !sf.pseudocode_verified) {
        const reason = `Blocked by Progressive Coding Gate (2.1 -> 2.2): Draft .spec2rtl/pseudocode/${sf.name}.md and verify via spec_verify(target="pseudocode", subfunction_name="${sf.name}") before writing "${relPath}".`;
        appendTrace(cwd, 'PreToolUse_Deny', { toolName, relPath, reason });
        return { decision: 'deny', reason };
      }

      if ((role === 'rtl_code' || role === 'rtl_tb' || role === 'cpp_impl' || role === 'cpp_hls') && sf) {
        if (!sf.python_verified && !state.co_gen_active) {
          const reason = `Blocked by Progressive Coding Gate (2.2 -> 2.3): Pass Python golden tests AND generate .spec2rtl/golden/${sf.name}_vectors.json before writing "${relPath}".`;
          appendTrace(cwd, 'PreToolUse_Deny', { toolName, relPath, reason });
          return { decision: 'deny', reason };
        }
      }

      if (
        role === 'rtl_code' &&
        (agentRole === 'rtl-workhorse' || agentRole === 'coder-workhorse') &&
        explicitSf &&
        isSubfunctionVerified(explicitSf, flow) &&
        state.phase !== PHASES.COMPLETED &&
        explicitSf.name !== state.top_module &&
        state.reflection?.last_choice !== 'choice_2_upstream' &&
        state.reflection?.last_decision?.choice !== 'choice_2_upstream'
      ) {
        const unverifiedCaller = state.subfunctions.find(
          (caller) =>
            caller.name !== explicitSf.name &&
            Array.isArray(caller.calls) &&
            caller.calls.includes(explicitSf.name) &&
            !isSubfunctionVerified(caller, flow)
        );
        if (unverifiedCaller) {
          const reason = `Blocked by Verified Callee Lock: Submodule "${explicitSf.name}" ALREADY passed all 3 EDA gates (0 latches). Keep "${explicitSf.name}" intact and fix caller "${unverifiedCaller.name}" instead (unless Reflection explicitly routes to Choice 2 upstream repair).`;
          appendTrace(cwd, 'PreToolUse_Deny', { toolName, relPath, reason });
          return { decision: 'deny', reason };
        }
      }
    }
  }

  return { decision: 'allow' };
}

const stateLocksByCwd = new Map();

async function withWorkspaceStateLock(cwd, fn) {
  const key = process.platform === 'win32' ? path.resolve(cwd || process.cwd()).toLowerCase() : path.resolve(cwd || process.cwd());
  const prev = stateLocksByCwd.get(key) || Promise.resolve();
  let release = () => {};
  const next = new Promise((res) => { release = res; });
  const tail = prev.catch(() => {}).then(() => next);
  stateLocksByCwd.set(key, tail);
  await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    if (stateLocksByCwd.get(key) === tail) stateLocksByCwd.delete(key);
  }
}

/**
 * Main async hook & tool dispatcher for DSH RTL Studio (serialized per workspace to prevent state.json lost updates under parallel Wave subagents).
 */
export async function handleHookEvent(eventName, payload, cwdOverride, deps = {}) {
  const cwd = cwdOverride || payload?.cwd || process.cwd();
  return withWorkspaceStateLock(cwd, () => handleHookEventUnlocked(eventName, payload, cwd, deps));
}

async function handleHookEventUnlocked(eventName, payload, cwdOverride, deps = {}) {
  const cwd = cwdOverride || payload?.cwd || process.cwd();
  const router = deps.decisionRouter || createDecisionRouter();
  const state = loadState(cwd);
  const activeRouterDriver = router?.driverInfo?.()?.activeDriver;
  if (activeRouterDriver) state.decision_driver = activeRouterDriver;
  if (payload?.target_flow && [PHASES.STAGE0_INGEST, PHASES.UNDERSTANDING].includes(state.phase) && !state.artifacts.plan_ready) {
    state.target_flow = resolveTargetFlow(payload.target_flow);
  }
  const lessons = loadLessons(cwd);
  const flow = resolveTargetFlow(state.target_flow);
  const agentRole = payload?.agent_role ? String(payload.agent_role) : null;

  switch (eventName) {
    case 'SessionStart': {
      // Only return banner context cleanly; avoid creating `.spec2rtl/` in idle workspaces before a prompt or tool runs.
      if (isNoWorkspaceCwd(cwd) && !hasPipelineStarted(state)) {
        return { exitCode: 0, additionalContext: NO_WORKSPACE_BANNER };
      }
      return { exitCode: 0, additionalContext: formatWorkflowBanner(state, lessons) };
    }

    case 'UserPromptSubmit': {
      const prompt = String(payload?.prompt || '');
      const specMatch = prompt.match(/"([^"\r\n]+\.(?:pdf|md|txt))"|'([^'\r\n]+\.(?:pdf|md|txt))'|([^\s"']+\.(?:pdf|md|txt))/i);
      const matched = specMatch ? (specMatch[1] || specMatch[2] || specMatch[3]) : '';
      if (matched && !state.spec_path && !isNoWorkspaceCwd(cwd) && fs.existsSync(path.resolve(cwd, matched))) {
        state.spec_path = matched;
      }
      const isSystemWakeup =
        Boolean(payload?.is_internal_wakeup) ||
        /^(?:Agent\s+\S+\s+sent a message:|Background subagent\b[\s\S]*?\bfinished)|<subagent[\s_-]|\[RTL Studio Child Subagent/i.test(prompt);
      let clearedAwaitingHuman = false;
      if (!payload?.is_subagent && !isSystemWakeup && (!agentRole || agentRole === 'rtl-orchestrator') && state.reflection.awaiting_human && prompt.trim().length > 0) {
        state.reflection.awaiting_human = false;
        state.reflection.consecutive_failures = 0;
        state.reflection.stop_block_count = 0;
        state.metrics.human_interventions += 1;
        clearedAwaitingHuman = true;
      }
      if (isNoWorkspaceCwd(cwd) && !hasPipelineStarted(state) && !clearedAwaitingHuman) {
        return { exitCode: 0, additionalContext: NO_WORKSPACE_BANNER };
      }
      if (!payload?.is_subagent && !isSystemWakeup && (!agentRole || agentRole === 'rtl-orchestrator') && prompt.trim().length > 0 && !isNoWorkspaceCwd(cwd)) {
        try {
          ensureSpec2RtlDir(cwd);
          const briefPath = path.join(cwd, STATE_DIR, TASK_BRIEF_FILE);
          const trimmedPrompt = prompt.trim();
          if (hasPipelineStarted(state) && fs.existsSync(briefPath)) {
            const prev = fs.readFileSync(briefPath, 'utf8').trim();
            if (!prev.includes(trimmedPrompt)) {
              const combined = `${prev}\n\n--- [User Follow-up] ---\n${trimmedPrompt}`;
              atomicWriteFileSync(briefPath, `${combined.slice(0, 12000)}\n`);
            }
          } else {
            atomicWriteFileSync(briefPath, `${trimmedPrompt.slice(0, 12000)}\n`);
          }
        } catch {
          // Non-fatal if brief persistence fails
        }
      }
      saveState(cwd, state);
      appendTrace(cwd, 'UserPromptSubmit', { phase: state.phase, active: state.active_subfunction });
      if (isSystemWakeup && !payload?.is_subagent) {
        return { exitCode: 0, additionalContext: formatWakeupBanner(state) };
      }
      return { exitCode: 0, additionalContext: formatWorkflowBanner(state, lessons) };
    }

    case 'PreToolUse': {
      const gate = evaluatePreToolGateSync(cwd, payload);
      return gate.decision === 'deny'
        ? { exitCode: 0, decision: 'deny', reason: gate.reason }
        : { exitCode: 0, decision: 'allow' };
    }

    case 'PostToolUse': {
      const toolName = String(payload?.tool_name || '');
      const toolInput = payload?.tool_input || {};
      const toolResponse = String(payload?.tool_response || '');
      const structured = payload?.tool_result_data || null;
      const isError = payload?.is_error === true;
      const contexts = [];

      if (toolName === 'subagent' && !isError && Boolean(toolInput?.co_gen)) {
        state.co_gen_active = true;
      }

      if (toolName === 'yosys_equiv' && structured) {
        const eqTop = String(toolInput.gate_top || toolInput.gold_top || '').trim();
        const eqSf = eqTop
          ? state.subfunctions.find((s) => s.name === eqTop || s.name.toLowerCase() === eqTop.toLowerCase())
          : getActiveSubfunction(state);
        if (!isError && structured.ok) {
          if (eqSf) eqSf.equiv_verified = true;
          contexts.push(`Formal Equivalence PASS (Yosys equiv_induct) for "${eqSf?.name || eqTop || 'module'}".`);
        }
      }

      // Explicit EDA verify / ingest tool handling
      if (toolName === 'spec_ingest' && !isError && structured?.ok) {
        state.artifacts.ingested_ready = true;
        if (structured.spec_path) state.spec_path = structured.spec_path;
        if (state.phase === PHASES.STAGE0_INGEST) state.phase = PHASES.UNDERSTANDING;
        contexts.push('Stage 0 Spec Ingestion complete. Proceed to Stage 1: summaries.md -> plan.json -> info_dictionary.json.');
      }

      if (toolName === 'spec_verify' && !isError && structured?.ok) {
        if (structured.mode === 'pseudocode') {
          const names = Array.isArray(structured.subfunctions) && structured.subfunctions.length > 0
            ? structured.subfunctions
            : structured.subfunction
              ? [structured.subfunction]
              : [];
          const verified = [];
          for (const name of names) {
            const sf = state.subfunctions.find((s) => s.name === name);
            if (sf) {
              const mdExists = fs.existsSync(path.join(cwd, STATE_DIR, 'pseudocode', `${sf.name}.md`));
              if (mdExists) sf.pseudocode_bypassed = false;
              sf.pseudocode_verified = true;
              verified.push(sf.name);
            }
          }
          if (verified.length > 0) {
            const firstUnverifiedPy = state.subfunctions
              .filter((s) => !s.python_verified)
              .sort((a, b) => Number(a.wave ?? 0) - Number(b.wave ?? 0))[0];
            if (firstUnverifiedPy) {
              state.active_subfunction = firstUnverifiedPy.name;
            }
            contexts.push(`Pseudocode VERIFIED for ${verified.length === 1 ? `"${verified[0]}"` : `[${verified.join(', ')}]`}. Proceed to Stage 2.2: Python golden model + vectors.`);
          }
        } else if (structured.mode === 'contract') {
          state.artifacts.summaries_ready = true;
          state.artifacts.plan_ready = true;
          state.artifacts.dictionary_ready = true;
          state.artifacts.dictionary_verified = true;
          state.contract_locked = true;
          if (state.phase === PHASES.STAGE0_INGEST || state.phase === PHASES.UNDERSTANDING) {
            state.phase = PHASES.CODING;
            state.metrics.stage_transitions += 1;
          }
          const dictCheck = validateHardwareDictionaryFile(path.join(cwd, STATE_DIR, DICT_FILE));
          const bypassedMods = [];
          const dictEntryByName = new Map();
          if (dictCheck.ok && dictCheck.entries.length > 0) {
            const d1Results =
              typeof router.decideSubfunctionProfilesBatch === 'function'
                ? await router.decideSubfunctionProfilesBatch(dictCheck.entries)
                : await Promise.all(dictCheck.entries.map((entry) => router.decideSubfunctionProfile(entry)));
            for (let i = 0; i < dictCheck.entries.length; i++) {
              const entry = dictCheck.entries[i];
              dictEntryByName.set(entry.name, entry);
              const d1 = d1Results[i];
              if (!d1) continue;
              appendJsonl(cwd, DECISIONS_FILE, d1);
              const sf = state.subfunctions.find((s) => s.name === entry.name);
              if (sf && d1.choice) {
                sf.arch_profile = d1.choice;
                sf.arch_confidence = Number(d1.confidence ?? 1);
                sf.recommended_tier = d1.recommendedTier;
              }
            }
          }
          for (const sf of state.subfunctions) {
            const dEntry = dictEntryByName.get(sf.name) || null;
            if (!sf.pseudocode_drafted && shouldBypassPseudocode(sf, dEntry)) {
              sf.pseudocode_bypassed = true;
              sf.pseudocode_verified = true;
              bypassedMods.push(sf.name);
            }
          }
          contexts.push('Stage 1 Hardware Contract VERIFIED & LOCKED. Transitioned to Stage 2 (Progressive Coding).');
          if (bypassedMods.length > 0) {
            contexts.push(`[Adaptive Fast-Path: bypassed .md pseudocode for 0-cycle combinational module(s): ${bypassedMods.join(', ')}. Proceed directly to Python Golden + RTL.]`);
          }
          if (agentRole === 'spec-architect') {
            contexts.push('Stage 1 Contract LOCKED! Role "spec-architect" is DONE — return your concise summary to the orchestrator immediately (do NOT write pseudocode, Python, or RTL).');
          }
        }
      }

      if (toolName === 'vcd_inspect' && structured?.ok) {
        state.latest_vcd = {
          vcd_path: toolInput.vcd_path || null,
          failureDetected: Boolean(structured.failureDetected),
          failCycle: structured.failCycle ?? null,
          reason: structured.reason || null,
          markdown: structured.markdown || '',
          ts: new Date().toISOString(),
        };
      }

      if (toolName === 'rtl_compare_cycles' && structured) {
        state.latest_cycle_diff = {
          ok: Boolean(structured.ok),
          cycles: structured.cycles,
          width: structured.width,
          firstMismatch: structured.firstMismatch ?? null,
          markdown: structured.markdown || '',
          ts: new Date().toISOString(),
        };
      }

      if (toolName === 'rtl_formal_check' && structured) {
        const formalTop = String(toolInput.top || structured.top || '').trim();
        const formalSf = formalTop
          ? state.subfunctions.find((s) => s.name === formalTop || s.name.toLowerCase() === formalTop.toLowerCase())
          : getActiveSubfunction(state);
        const depth = Number(structured.depth ?? toolInput.depth ?? 10);
        if (!isError && structured.ok) {
          if (formalSf) {
            formalSf.formal_verified = true;
            formalSf.formal_depth = depth;
          }
          contexts.push(`Formal BMC PASS (Yosys EzSAT, depth=${depth}) for "${formalSf?.name || formalTop || 'module'}".`);
        } else {
          if (formalSf) {
            formalSf.formal_verified = false;
            formalSf.formal_depth = depth;
            if (Number(structured.cex_vectors_count || 0) > 0) {
              formalSf.cex_microtests_count = Number(structured.cex_vectors_count);
            }
          }
          state.reflection.last_error_summary = buildErrorExcerpt(toolResponse);
          if (structured.cex_vcd) {
            state.latest_vcd = {
              vcd_path: structured.cex_vcd,
              failureDetected: true,
              failCycle: structured.cex_fail_cycle ?? null,
              reason: 'Formal BMC counterexample',
              markdown: structured.cex_markdown || '',
              ts: new Date().toISOString(),
            };
          }
          contexts.push(
            `Formal BMC ${structured.timed_out ? 'TIMEOUT' : 'COUNTEREXAMPLE'} on "${formalSf?.name || formalTop || 'module'}" (depth=${depth}). ${
              structured.cex_vectors_path
                ? `Exported ${structured.cex_vectors_count || 0} concrete CEX stimulus vector(s) to ${structured.cex_vectors_path}. `
                : ''
            }${
              structured.cex_vcd ? `Inspect counterexample ${structured.cex_vcd} and repair the failing RTL invariant.` : 'Refine assertions/assumptions or repair RTL.'
            }`
          );
        }
      }

      if (toolName === 'rtl_rank_candidates' && structured) {
        const rankTop = String(toolInput.top || structured.top || '').trim();
        const rankSf = rankTop
          ? state.subfunctions.find((s) => s.name === rankTop || s.name.toLowerCase() === rankTop.toLowerCase())
          : getActiveSubfunction(state);
        const winner = structured.winner || null;
        if (!isError && structured.ok && winner) {
          if (rankSf && structured.promoted) {
            rankSf.sv_path = normalizeRelPath(cwd, structured.promoted);
            rankSf.lint_clean = Boolean(winner.lint_ok);
            if (winner.sim_ran) rankSf.sv_verified = Boolean(winner.sim_ok);
            if (winner.yosys_ok && Number(winner.latch_count ?? 0) === 0 && Number(winner.comb_loops ?? 0) === 0) {
              rankSf.synth_clean = true;
              rankSf.latch_count = 0;
              if (winner.cells_total != null) rankSf.cells_total = Number(winner.cells_total);
              if (winner.dff_count != null) rankSf.dff_count = Number(winner.dff_count);
              if (winner.logic_depth != null) rankSf.logic_depth = Number(winner.logic_depth);
            }
            if (winner.formal_ran) rankSf.formal_verified = Boolean(winner.formal_ok);
          }
          contexts.push(
            `Best-of-k Tournament WINNER for "${rankTop || rankSf?.name || 'module'}": ${winner.file} ` +
            `(depth=${winner.logic_depth ?? 'n/a'}, cells=${winner.cells_total ?? 'n/a'})${structured.promoted ? ` -> promoted to ${structured.promoted}` : ''}.`
          );
        } else {
          state.reflection.last_error_summary = buildErrorExcerpt(toolResponse);
          contexts.push(`Best-of-k Tournament for "${rankTop || 'module'}": no candidate passed all gates. Inspect leaderboard diagnostics.`);
        }
      }

      // Track file mutations
      if (FILE_MUTATION_TOOLS.has(toolName) && !isError && !/^Error:/i.test(toolResponse.trim())) {
        const targets = extractMutationTargets(toolName, toolInput);
        for (const target of targets) {
          if (target.op === 'delete') continue;
          const relPath = normalizeRelPath(cwd, target.path);
          const absPath = path.isAbsolute(target.path) ? target.path : path.resolve(cwd, target.path);
          const role = classifyFileRole(relPath);

          if (role === 'summaries') {
            state.artifacts.summaries_ready = fs.existsSync(absPath) && fs.readFileSync(absPath, 'utf8').trim().length > 20;
            if (state.artifacts.summaries_ready && state.phase === PHASES.STAGE0_INGEST) {
              state.phase = PHASES.UNDERSTANDING;
            }
          } else if (role === 'plan') {
            const v = validatePlanFile(absPath);
            if (!v.ok) {
              saveState(cwd, state);
              return { exitCode: 0, decision: 'block', reason: `Spec2RTL+ DAG Validation Failed: ${v.error}` };
            }
            state.artifacts.plan_ready = true;
            if (v.targetFlow) state.target_flow = v.targetFlow;
            if (v.topModule) state.top_module = v.topModule;
            const prevMap = new Map(state.subfunctions.map((s) => [s.name, s]));
            state.subfunctions = v.entries.map((e) => {
              const prev = prevMap.get(e.name);
              return prev
                ? {
                    ...prev,
                    calls: e.calls,
                    complexity: e.complexity,
                    ...(typeof e.pseudocode_bypass === 'boolean' ? { pseudocode_bypass: e.pseudocode_bypass } : {}),
                  }
                : createSubfunctionEntry(e.name, e);
            });
            computeExecutionWaves(state.subfunctions);
            if (!state.active_subfunction || !prevMap.has(state.active_subfunction)) {
              state.active_subfunction = state.subfunctions[0]?.name || null;
            }
            contexts.push(`DAG Plan validated (${v.names.length} modules). Now create .spec2rtl/info_dictionary.json.`);
          } else if (role === 'info_dictionary') {
            const expectedNames = state.artifacts.plan_ready ? state.subfunctions.map((s) => s.name) : [];
            const v = validateHardwareDictionaryFile(absPath, expectedNames);
            if (!v.ok) {
              saveState(cwd, state);
              return { exitCode: 0, decision: 'block', reason: `Spec2RTL+ Hardware Dictionary Validation Failed: ${v.error}` };
            }
            state.artifacts.dictionary_ready = true;
            state.artifacts.dictionary_verified = false; // Must pass spec_verify(target="contract")!
            if (state.subfunctions.length === 0) {
              state.subfunctions = v.names.map((name) => createSubfunctionEntry(name));
              computeExecutionWaves(state.subfunctions);
              state.active_subfunction = state.subfunctions[0]?.name || null;
            }
            contexts.push(`Hardware Dictionary schema valid. Call spec_verify(target="contract") to lock contract & enter Stage 2.`);
          } else if (role === 'pseudocode') {
            const sf = matchSubfunctionForPath(state, relPath);
            if (sf) {
              sf.pseudocode_path = relPath;
              sf.pseudocode_drafted = true;
              sf.pseudocode_verified = false;
              sf.coding_attempts += 1;
              state.metrics.total_coding_attempts += 1;
              state.active_subfunction = sf.name;
              contexts.push(`Pseudocode drafted for "${sf.name}". Call spec_verify(target="pseudocode", subfunction_name="${sf.name}") before Python.`);
            }
          } else if (role === 'python_impl' || role === 'python_test') {
            const explicitSf = matchSubfunctionForPath(state, relPath, { fallback: false });
            const sf =
              explicitSf ||
              state.subfunctions
                .filter((s) => !s.python_verified)
                .sort((a, b) => Number(a.wave ?? 0) - Number(b.wave ?? 0))[0] ||
              getActiveSubfunction(state);
            if (sf) {
              if (role === 'python_impl' && (explicitSf || !sf.python_verified)) {
                sf.python_path = relPath;
                sf.python_verified = false;
                sf.cpp_verified = false;
                sf.sv_verified = false;
                sf.lint_clean = false;
                sf.synth_clean = false;
                sf.latch_count = null;
                invalidateDownstreamDependents(state, sf.name);
              }
              sf.coding_attempts += 1;
              state.metrics.total_coding_attempts += 1;
              state.active_subfunction = sf.name;
            }
          } else if (role === 'rtl_code' || role === 'rtl_tb') {
            const sf = matchSubfunctionForPath(state, relPath);
            if (sf) {
              if (role === 'rtl_code') {
                const invalidated = invalidateDownstreamDependents(state, sf.name);
                if (state.phase === PHASES.REFLECTION && state.active_subfunction && sf.name !== state.active_subfunction) {
                  state.reflection.last_choice = 'choice_2_upstream';
                } else if (state.phase === PHASES.REFLECTION) {
                  state.reflection.last_choice = 'choice_3_current';
                }
                sf.sv_path = relPath;
                sf.sv_verified = false;
                sf.lint_clean = false;
                sf.synth_clean = false;
                sf.quartus_verified = false;
                sf.formal_verified = false;
                sf.formal_depth = null;
                sf.latch_count = null;
                sf.logic_depth = null;
                state.hls.hls_verified = false;
                if (state.phase === PHASES.COMPLETED || state.phase === PHASES.SYNTHESIS_SIGNOFF) {
                  state.phase = PHASES.CODING;
                }
                if (invalidated.length > 0) {
                  contexts.push(`Transitive Invalidation (Choice 2): upstream edit on "${sf.name}" cleared verification on: ${invalidated.join(', ')}.`);
                }
                const dictEntriesNow = normalizeDictionaryEntries(readJsonSafe(path.join(cwd, STATE_DIR, DICT_FILE)));
                const dictEntryNow = dictEntriesNow.find((e) => e.name === sf.name) || null;
                const ingestedNow = readJsonSafe(path.join(cwd, STATE_DIR, INGEST_FILE));
                if (isModuleGateLevelOnly(dictEntryNow, sf, ingestedNow) && fs.existsSync(absPath)) {
                  const gateAudit = auditGateLevelVerilog(fs.readFileSync(absPath, 'utf8'), sf.name);
                  if (!gateAudit.ok) {
                    sf.coding_attempts += 1;
                    state.metrics.total_coding_attempts += 1;
                    state.active_subfunction = sf.name;
                    saveState(cwd, state);
                    return {
                      exitCode: 0,
                      decision: 'block',
                      reason: `Blocked by Gate-Level Structural Guard on "${sf.name}": ${gateAudit.error}`,
                    };
                  }
                }
                if (fs.existsSync(absPath)) {
                  const memAudit = auditAntiVectorMemorization(cwd, sf.name, fs.readFileSync(absPath, 'utf8'));
                  if (!memAudit.ok) {
                    sf.coding_attempts += 1;
                    state.metrics.total_coding_attempts += 1;
                    state.active_subfunction = sf.name;
                    saveState(cwd, state);
                    return {
                      exitCode: 0,
                      decision: 'block',
                      reason: memAudit.error,
                    };
                  }
                }
              } else {
                sf.tb_path = relPath;
                sf.sv_verified = false;
              }
              sf.coding_attempts += 1;
              state.metrics.total_coding_attempts += 1;
              state.active_subfunction = sf.name;
            }
          } else if (role === 'cpp_impl' || role === 'cpp_hls') {
            const sf = matchSubfunctionForPath(state, relPath);
            if (sf) {
              sf.cpp_path = relPath;
              sf.cpp_verified = false;
              invalidateDownstreamDependents(state, sf.name);
              sf.coding_attempts += 1;
              state.metrics.total_coding_attempts += 1;
              state.active_subfunction = sf.name;
            }
          }
        }
      }

      // Track EDA / shell verification outcomes
      if (
        (SHELL_TOOLS.has(toolName) || EDA_TOOLS.has(toolName)) &&
        toolName !== 'spec_ingest' &&
        toolName !== 'spec_verify' &&
        toolName !== 'rtl_formal_check' &&
        toolName !== 'rtl_rank_candidates' &&
        toolName !== 'yosys_equiv'
      ) {
        const cmd = String(
          toolInput.command ||
            toolInput.test_path ||
            toolInput.top ||
            (Array.isArray(toolInput.files) ? toolInput.files.join(' ') : '') ||
            (Array.isArray(toolInput.sources) ? toolInput.sources.join(' ') : '') ||
            ''
        );
        let kinds = classifyToolOrShellKinds(toolName, toolInput);
        if (structured?.gates && typeof structured.gates === 'object') {
          const g = structured.gates;
          kinds = [
            'rtl_lint',
            ...(g.sim_ran ? ['rtl_sim'] : []),
            ...(g.yosys_ran || g.quartus_ran ? ['rtl_synth'] : []),
            ...(g.quartus_ran ? ['quartus_compile'] : []),
          ];
        }
        if (kinds.length > 0) {
          const explicitName = toolInput.subfunction_name || toolInput.top;
          const explicitSf = explicitName
            ? state.subfunctions.find((s) => s.name === explicitName || s.name.toLowerCase() === String(explicitName).toLowerCase())
            : null;
          const targetSf = explicitSf || matchSubfunctionForCommand(state, cmd) || matchSubfunctionForPath(state, cmd);
          const latchCount = structured?.stats?.latch_count ?? structured?.latch_count ?? 0;
          const failed =
            detectCommandFailure(toolResponse, isError) ||
            (structured && structured.ok === false) ||
            (kinds.includes('rtl_synth') && Number(latchCount) > 0);

          if (kinds.includes('rtl_lint')) state.metrics.lint_runs += 1;
          if (kinds.includes('rtl_sim')) state.metrics.sim_runs += 1;
          if (kinds.includes('rtl_synth')) state.metrics.synth_runs += 1;

          if (failed) {
            const isPythonOnlyFail = kinds.length > 0 && kinds.every((k) => k === 'python_test');
            if (isPythonOnlyFail) {
              // Stage 2.2 Python golden/pytest failures stay local: never pollute RTL D2/D3, local_retries, or Hard Abstention.
              if (targetSf) {
                targetSf.python_verified = false;
                targetSf.python_retries = (targetSf.python_retries || 0) + 1;
              }
              state.reflection.last_error_summary = buildErrorExcerpt(toolResponse);
              contexts.push(
                '[Python Golden Test Failed] Inspect pytest traceback directly; fix the Python golden model or test assertion and re-run python_golden_test.'
              );
            } else {
            state.reflection.consecutive_failures += 1;
            if (targetSf) {
              if (structured?.gates && typeof structured.gates === 'object') {
                const g = structured.gates;
                targetSf.lint_clean = Boolean(g.lint_ok);
                if (g.sim_ran) targetSf.sv_verified = Boolean(g.sim_ok);
                if (g.yosys_ran) {
                  targetSf.synth_clean = Boolean(g.yosys_ok) && Number(latchCount) === 0;
                  targetSf.latch_count = Number(latchCount);
                }
                if (g.quartus_ran) {
                  targetSf.quartus_verified = Boolean(g.quartus_ok);
                  if (g.quartus_ok) targetSf.sv_verified = true;
                  else state.hls.hls_verified = false;
                }
                if (g.formal_ran) {
                  targetSf.formal_verified = Boolean(g.formal_ok);
                }
              } else {
                if (kinds.includes('quartus_compile') || toolName === 'quartus_compile') {
                  targetSf.quartus_verified = false;
                  state.hls.hls_verified = false;
                }
                if (kinds.includes('rtl_lint')) targetSf.lint_clean = false;
                if (kinds.includes('rtl_sim')) targetSf.sv_verified = false;
                if (kinds.includes('rtl_synth') && !kinds.includes('quartus_compile') && toolName !== 'quartus_compile') {
                  targetSf.synth_clean = false;
                  state.hls.hls_verified = false;
                }
              }
              const coiText = structured?.coi?.summary || structured?.coi_slice || '';
              if (coiText) {
                targetSf.last_coi_slice = String(coiText).slice(0, 800);
                contexts.push(
                  '[COI Localized Repair] Apply surgical edit_file patches restricted to the Cone-of-Influence signals above; avoid rewriting unrelated verified logic.'
                );
              }
              const failScore = computeModuleCheckpointScore(targetSf);
              if (failScore >= 20 && failScore >= Number(targetSf.best_checkpoint?.score ?? 0)) {
                snapshotBestCheckpointIfImproved(cwd, targetSf);
              } else if (
                state.auto_rollback !== false &&
                targetSf.sv_path &&
                Number(targetSf.best_checkpoint?.score ?? 0) >= 20 &&
                Number(targetSf.rollback_count || 0) < 3
              ) {
                const bestAbs = path.join(cwd, targetSf.best_checkpoint.path);
                const absSvNow = path.resolve(cwd, targetSf.sv_path);
                const regressedSeverely =
                  failScore < targetSf.best_checkpoint.score &&
                  (!targetSf.lint_clean || Number(latchCount) > 0 || failScore + 20 <= targetSf.best_checkpoint.score);
                if (regressedSeverely && fs.existsSync(bestAbs) && fs.existsSync(absSvNow)) {
                  try {
                    const rejectedRel = `${STATE_DIR}/checkpoints/${targetSf.name}.rejected.sv`;
                    atomicWriteFileSync(path.join(cwd, rejectedRel), fs.readFileSync(absSvNow, 'utf8'));
                    atomicWriteFileSync(absSvNow, fs.readFileSync(bestAbs, 'utf8'));
                    targetSf.rollback_count = Number(targetSf.rollback_count || 0) + 1;
                    targetSf.lint_clean = Boolean(targetSf.best_checkpoint.lint_clean);
                    targetSf.synth_clean = Boolean(targetSf.best_checkpoint.synth_clean);
                    targetSf.latch_count = targetSf.best_checkpoint.latch_count ?? 0;
                    contexts.push(
                      `[Best-Checkpoint Auto-Rollback #${targetSf.rollback_count}] Regression detected (score ${targetSf.best_checkpoint.score} -> ${failScore}; latches=${latchCount}). Broken patch saved to ${rejectedRel} and last clean checkpoint restored to ${targetSf.sv_path}. Apply a minimal edit_file fix instead of rewriting the module.`
                    );
                  } catch {
                    // Non-fatal if checkpoint rollback fails
                  }
                }
              }
              if (state.phase === PHASES.COMPLETED) {
                state.phase = PHASES.CODING;
              }
            }
            const clippedLog = String(toolResponse || '').slice(0, 2500);
            const contractSnippet = formatPinnedContractBlock(cwd, state);
            const hasUpstream = Array.isArray(targetSf?.calls) && targetSf.calls.length > 0;
            let activeRtlExcerpt = null;
            if (targetSf?.sv_path) {
              try {
                const absSv = path.resolve(cwd, targetSf.sv_path);
                if (fs.existsSync(absSv)) {
                  activeRtlExcerpt = fs.readFileSync(absSv, 'utf8').slice(0, 2000);
                }
              } catch {
                // Ignore unreadable active RTL excerpt
              }
            }
            let d2;
            let d3 = null;

            if ((state.reflection.consecutive_failures >= 2 || hasUpstream) && typeof router.decideDiagnosticBundle === 'function') {
              const bundle = await router.decideDiagnosticBundle({
                stage: kinds.join(','),
                logText: clippedLog,
                vcdInfo: state.latest_vcd,
                latchCount,
                subfn: targetSf,
                state,
                auditNotes: clippedLog,
                contractSummary: contractSnippet,
                activeRtlExcerpt,
              });
              d2 = bundle.d2;
              d3 = bundle.d3;
            } else {
              d2 = await router.decideFailureCategory(
                {
                  stage: kinds.join(','),
                  logText: clippedLog,
                  vcdInfo: state.latest_vcd,
                  latchCount,
                },
                { preferLocal: true }
              );
            }

            state.reflection.last_error_summary = buildErrorExcerpt(toolResponse);
            appendJsonl(cwd, DECISIONS_FILE, d2);

            if (d2.driver === 'none' || !d2.choice) {
              state.reflection.last_failure_category = null;
              if (targetSf) {
                targetSf.local_retries = (targetSf.local_retries || 0) + 1;
              }
              contexts.push('[EDA Gate Failed] Tool command failed. Inspect tool output directly and repair.');
              if (d3) {
                state.reflection.last_decision = d3;
                appendJsonl(cwd, DECISIONS_FILE, d3);
              }
            } else {
              state.reflection.last_failure_category = d2.choice;

              if (targetSf) {
                targetSf.local_retries = (targetSf.local_retries || 0) + 1;
                targetSf.failure_history = [...(targetSf.failure_history || []).slice(-4), d2.choice];
              }

              const emitD3 = state.reflection.consecutive_failures >= 2 || (hasUpstream && d3?.choice === 'choice_2_upstream');
              if (state.reflection.consecutive_failures >= 2) {
                state.phase = PHASES.REFLECTION;
                state.reflection.cross_audit_recommended = true;
              }
              // Silent Control Plane on 1st localized failure: host escalates compute tier without bloating prompt with generic prose.
              // Only record lessons and inject surgical routing when stuck (>=2 failures) or cross-boundary D3 fires.
              if (emitD3) {
                const lesson = {
                  category: d2.choice,
                  confidence: d2.confidence,
                  driver: d2.driver,
                  subfunction: targetSf?.name || 'global',
                  flow,
                  tags: [d2.choice, targetSf?.name || '', ...(Array.isArray(d2.cooccurringFlags) ? d2.cooccurringFlags : [])].filter(Boolean),
                  verified: false,
                  hint: LESSON_HINTS[d2.choice] || LESSON_HINTS.logic_mismatch,
                  excerpt: state.reflection.last_error_summary,
                  ts: new Date().toISOString(),
                };
                const prevLesson = lessons[lessons.length - 1];
                if (!prevLesson || prevLesson.excerpt !== lesson.excerpt || prevLesson.subfunction !== lesson.subfunction) {
                  lessons.push(lesson);
                  saveLessons(cwd, lessons);
                }
                if (!d3) {
                  d3 = await router.decideReflectionRoute({
                    subfn: targetSf,
                    state,
                    auditNotes: clippedLog,
                    failureCategory: d2.choice,
                    contractSummary: contractSnippet,
                    activeRtlExcerpt,
                  });
                }
                state.reflection.last_decision = d3;
                appendJsonl(cwd, DECISIONS_FILE, d3);
                const isPythonOnlyFail = kinds.length > 0 && kinds.every((k) => k === 'python_test');
                const isCompileOrLintOnly =
                  ['syntax_unsynthesizable', 'bitwidth_truncation', 'inferred_latch'].includes(d2.choice) &&
                  !kinds.includes('rtl_sim');
                const maxAuto = getEffectiveMaxAutoRetries(state);
                const hasGenuineImpossibility = /\b(contradict\w*|impossib\w*|mutually\s+exclusive)\b/i.test(clippedLog);
                const shouldHardEscalateHuman =
                  !isPythonOnlyFail &&
                  !isCompileOrLintOnly &&
                  (state.reflection.consecutive_failures >= maxAuto ||
                    (d3.rawTopChoice === 'choice_4_human' && hasGenuineImpossibility && state.reflection.consecutive_failures >= 4));
                const fallbackLocalRoute =
                  d3.rawTopChoice && d3.rawTopChoice !== 'choice_4_human' ? d3.rawTopChoice : 'choice_3_current';
                const effectiveRoute =
                  (d3.abstained || d3.choice === 'choice_4_human') && !shouldHardEscalateHuman
                    ? fallbackLocalRoute
                    : d3.choice;

                if ((d3.abstained || d3.choice === 'choice_4_human') && shouldHardEscalateHuman) {
                  state.reflection.awaiting_human = true;
                  state.reflection.last_choice = 'choice_4_human';
                  contexts.push(
                    `[Adaptive Reflection Abstention -> Choice 4 Human Escalation (conf=${d3.confidence} < ${d3.abstentionThreshold})] ` +
                    `Present structured Observation, Attempts, and Design Question to the engineer.`
                  );
                } else if (effectiveRoute === 'choice_2_upstream') {
                  state.reflection.last_choice = 'choice_2_upstream';
                  contexts.push(
                    `[Adaptive Reflection Router -> choice_2_upstream (conf=${d3.confidence}, driver=${d3.driver})] ` +
                    `Inspect upstream callees [${(targetSf?.calls || []).join(', ')}] and waveform delta with "reflection-auditor" before editing current module.`
                  );
                } else if (effectiveRoute === 'choice_1_spec') {
                  state.reflection.last_choice = 'choice_1_spec';
                  contexts.push(
                    `[Adaptive Reflection Router -> choice_1_spec (conf=${d3.confidence}, driver=${d3.driver})] ` +
                    `Audit SPEC / info_dictionary contract alignment for "${targetSf?.name || 'current module'}" before retrying.`
                  );
                } else {
                  state.reflection.last_choice = effectiveRoute || 'choice_3_current';
                  const flagsSuffix =
                    Array.isArray(d2.cooccurringFlags) && d2.cooccurringFlags.length > 1
                      ? ` flags=[${d2.cooccurringFlags.join('+')}]`
                      : '';
                  contexts.push(
                    `[Adaptive Reflection -> ${d2.choice}${flagsSuffix} | ${effectiveRoute}] ${lesson.hint}`
                  );
                }
              }
            }
            }
          } else {
            // Tool / gate passed!
            const isRawShellEdaBypass =
              SHELL_TOOLS.has(toolName) &&
              kinds.some((k) => ['rtl_lint', 'rtl_sim', 'rtl_synth', 'quartus_compile', 'python_test'].includes(k));
            if (isRawShellEdaBypass) {
              if (kinds.includes('cpp_build_test') && targetSf) {
                targetSf.cpp_verified = true;
                contexts.push(`C++ diff test PASSED for "${targetSf.name}".`);
              }
              contexts.push(
                '[Shell Gate Guard] Raw shell commands cannot sign off Spec2RTL+ verification gates. Call deterministic native tools (rtl_verify_all, rtl_lint, rtl_sim, yosys_synth, quartus_compile, or python_golden_test) so Golden Oracle and 0-latch synthesis stats are verified.'
              );
            } else {
            const isPythonOnlyPass = kinds.length > 0 && kinds.every((k) => k === 'python_test');
            if (!isPythonOnlyPass) {
              state.reflection.consecutive_failures = 0;
              state.reflection.stop_block_count = 0;
              state.reflection.cross_audit_recommended = false;
              if (state.phase === PHASES.REFLECTION) state.phase = PHASES.CODING;
            }

            if (kinds.includes('python_test')) {
              const requestedNames = Array.isArray(toolInput.subfunction_names) && toolInput.subfunction_names.length > 0
                ? toolInput.subfunction_names.map((n) => String(n).trim()).filter(Boolean)
                : (toolInput.subfunction_name === 'all' || toolInput.subfunction_name === '*')
                  ? state.subfunctions.map((s) => s.name)
                  : (Array.isArray(structured?.verified_subfunctions) && structured.verified_subfunctions.length > 0 && !targetSf)
                    ? structured.verified_subfunctions
                    : null;

              if (requestedNames && requestedNames.length > 0) {
                const byName = new Map(state.subfunctions.map((s) => [s.name, s]));
                const targets = requestedNames
                  .map((n) => byName.get(n))
                  .filter(Boolean)
                  .sort((a, b) => Number(a.wave ?? 0) - Number(b.wave ?? 0));
                const okNames = [];
                const missingErrs = [];
                for (const sf of targets) {
                  const vecCheck = validateGoldenVectorsFile(cwd, sf.name);
                  if (!vecCheck.ok) {
                    missingErrs.push(`${sf.name}: ${vecCheck.error}`);
                  } else {
                    sf.python_verified = true;
                    sf.python_retries = 0;
                    sf.vectors_path = vecCheck.path;
                    sf.vectors_count = vecCheck.count;
                    okNames.push(`${sf.name}(${vecCheck.count}v)`);
                  }
                }
                if (okNames.length > 0) {
                  contexts.push(`Python Golden Oracle + vectors VERIFIED in batch for: ${okNames.join(', ')}.`);
                }
                if (missingErrs.length > 0) {
                  contexts.push(`Golden Vector Gate held for: ${missingErrs.join(' | ')}`);
                }
              } else if (targetSf) {
                const vecCheck = validateGoldenVectorsFile(cwd, targetSf.name);
                if (!vecCheck.ok) {
                  contexts.push(`Python test ran for "${targetSf.name}", EXCEPT Golden Vector Gate held: ${vecCheck.error}`);
                } else {
                  targetSf.python_verified = true;
                  targetSf.python_retries = 0;
                  targetSf.vectors_path = vecCheck.path;
                  targetSf.vectors_count = vecCheck.count;
                  contexts.push(`Python Golden Oracle + ${vecCheck.count} vectors VERIFIED for "${targetSf.name}".`);
                }
              }
            }

            if (kinds.includes('rtl_lint') && targetSf) {
              targetSf.lint_clean = true;
              contexts.push(`Gate 1 PASS (Verilator Lint clean) for "${targetSf.name}".`);
            }

            if (kinds.includes('rtl_sim') && targetSf) {
              targetSf.sv_verified = true;
              if (structured?.generated_tb && !targetSf.tb_path) {
                targetSf.tb_path = structured.generated_tb;
              }
              contexts.push(`Gate 2 PASS (Icarus iverilog+vvp Simulation + VCD) for "${targetSf.name}".`);
            }

            if (kinds.includes('rtl_synth')) {
              const stats = structured?.stats || {};
              const latches = Number(stats.latch_count ?? 0);
              const isQuartus = kinds.includes('quartus_compile') || toolName === 'quartus_compile';
              if (targetSf) {
                targetSf.latch_count = latches;
                targetSf.dff_count = Number(stats.dff_count ?? stats.total_registers ?? 0);
                targetSf.cells_total = Number(stats.cells_total ?? stats.total_logic_elements ?? 0);
                const parsedDepth = stats.logic_depth ?? structured?.logic_depth ?? null;
                if (parsedDepth !== null && parsedDepth !== undefined && Number.isFinite(Number(parsedDepth))) {
                  targetSf.logic_depth = Number(parsedDepth);
                }
                targetSf.synth_clean = latches === 0;
                if (isQuartus) {
                  targetSf.quartus_verified = latches === 0 && (structured?.sim_ok !== false);
                  if (structured?.sim_ok) targetSf.sv_verified = true;
                }
                if (structured?.gates?.formal_ran) {
                  targetSf.formal_verified = Boolean(structured.gates.formal_ok);
                }
                contexts.push(
                  isQuartus
                    ? `Quartus II 13.0sp1 (Cyclone II) PASS for "${targetSf.name}": ${stats.total_logic_elements ?? 0} LE, ${stats.total_registers ?? 0} Reg, ${latches} latch.`
                    : `Gate 3 PASS (Yosys Synthesis 0-latch, cells=${targetSf.cells_total}, dff=${targetSf.dff_count}${targetSf.logic_depth != null ? `, depth=${targetSf.logic_depth}` : ''}) for "${targetSf.name}".`
                );
              }

              // Check Stage 4 Top-Level & Standalone Deliverables PPA Signoff completion
              const allModulesReady = state.subfunctions.length > 0 && state.subfunctions.every((s) => isSubfunctionVerified(s, flow));
              const isTopSignoff = !state.top_module || String(toolInput.top || '') === state.top_module || targetSf?.name === state.top_module;
              const requiresQuartusTopSignoff = flow === TARGET_FLOWS.QUARTUS_CYCLONE2 && hasQuartusBinaryOnHost();
              const q2CompletedNow = isQuartus && structured?.sim_ok !== false && latches === 0 ? targetSf?.name : null;
              const missingQ2Names = requiresQuartusTopSignoff ? getMissingQuartusDeliverables(cwd, state, q2CompletedNow) : [];
              const topSf = state.top_module ? state.subfunctions.find((s) => s.name === state.top_module) : targetSf;
              const topReadyForPpa = !requiresQuartusTopSignoff || isTopSignoff || Boolean(topSf?.quartus_verified);
              if (allModulesReady && topReadyForPpa && latches === 0 && missingQ2Names.length === 0) {
                const topStatsForPpa = isTopSignoff
                  ? stats
                  : {
                      total_logic_elements: topSf?.cells_total ?? 0,
                      total_registers: topSf?.dff_count ?? 0,
                      latch_count: topSf?.latch_count ?? 0,
                    };
                const ppa = {
                  top_module: state.top_module || toolInput.top || targetSf?.name,
                  target_flow: flow,
                  backend: structured?.backend || (isQuartus ? 'quartus_13sp1' : 'yosys'),
                  ...(isQuartus ? { family: structured?.family || 'Cyclone II', device: structured?.device || 'EP2C35F672C6' } : {}),
                  subfunctions: state.subfunctions.map((s) => ({
                    name: s.name,
                    wave: s.wave,
                    cells_total: s.cells_total,
                    dff_count: s.dff_count,
                    latch_count: s.latch_count,
                    logic_depth: s.logic_depth ?? null,
                    lint_clean: s.lint_clean,
                    sv_verified: s.sv_verified,
                    synth_clean: s.synth_clean,
                    formal_verified: Boolean(s.formal_verified),
                    quartus_verified: Boolean(s.quartus_verified),
                  })),
                  top_stats: topStatsForPpa,
                  signed_off_at: new Date().toISOString(),
                };
                atomicWriteFileSync(path.join(cwd, STATE_DIR, PPA_FILE), JSON.stringify(ppa, null, 2) + '\n');
                state.hls.ppa_report_path = `${STATE_DIR}/${PPA_FILE}`;
                state.hls.hls_verified = true;
                state.phase = PHASES.COMPLETED;
                contexts.push(`Stage 4 Top Synthesis Signoff PASSED (0 latches)! PPA Report saved to .spec2rtl/ppa_report.json.`);
              } else if (allModulesReady && latches === 0 && requiresQuartusTopSignoff && missingQ2Names.length > 0) {
                state.phase = PHASES.SYNTHESIS_SIGNOFF;
                contexts.push(
                  `3-Gate clean! Now run quartus_compile(..., regenerate_vwf=true) for remaining Cyclone II deliverable(s): [${missingQ2Names.join(', ')}].`
                );
              }
            }

            if (targetSf && (kinds.includes('rtl_lint') || kinds.includes('rtl_sim') || kinds.includes('rtl_synth'))) {
              snapshotBestCheckpointIfImproved(cwd, targetSf);
            }

            if (kinds.includes('cpp_build_test') && targetSf) {
              targetSf.cpp_verified = true;
              contexts.push(`C++ diff test PASSED for "${targetSf.name}".`);
            } else if (kinds.includes('rtl_compile')) {
              contexts.push('iverilog compile succeeded. Now execute simulation via rtl_sim or vvp to verify outputs & generate VCD.');
            }

            // Verifier-Gated Memory Promotion (ChipArc): promote staged repair lessons ONLY after deterministic EDA closure passes
            if (targetSf && isSubfunctionVerified(targetSf, flow)) {
              const pendingForMod = lessons.filter((l) => l && l.subfunction === targetSf.name && l.verified === false);
              if (pendingForMod.length > 0) {
                const verifiedAt = new Date().toISOString();
                for (const l of pendingForMod) {
                  l.verified = true;
                  l.verified_at = verifiedAt;
                }
                saveLessons(cwd, lessons);
              }
            }

            // Advance active subfunction & phase cleanly
            if (state.phase !== PHASES.COMPLETED) {
              const ready = getReadySubfunctions(state);
              if (ready.length > 0) {
                state.active_subfunction = ready[0].name;
              } else if (state.subfunctions.length > 0 && state.subfunctions.every((s) => isSubfunctionVerified(s, flow))) {
                const alreadySignoffPrompted = state.phase === PHASES.SYNTHESIS_SIGNOFF && contexts.some((c) => c.includes('quartus_compile'));
                state.phase = PHASES.SYNTHESIS_SIGNOFF;
                if (!alreadySignoffPrompted) {
                  const missingQ2 = getMissingQuartusDeliverables(cwd, state);
                  const topName = state.top_module || state.subfunctions[state.subfunctions.length - 1]?.name;
                  if (flow === TARGET_FLOWS.QUARTUS_CYCLONE2 && hasQuartusBinaryOnHost()) {
                    const targetList = missingQ2.length > 0 ? missingQ2.join(', ') : topName;
                    contexts.push(`All ${state.subfunctions.length} sub-functions passed 3-Gate Verification! Run quartus_compile(..., regenerate_vwf=true) for remaining Cyclone II deliverable(s): [${targetList}].`);
                  } else {
                    contexts.push(`All ${state.subfunctions.length} sub-functions passed 3-Gate Verification! Run yosys_synth on top module "${topName}" for Stage 4 Signoff.`);
                  }
                }
              }
            }
            }
          }
        }
      }

      saveState(cwd, state);
      appendTrace(cwd, 'PostToolUse', { toolName, phase: state.phase, active: state.active_subfunction });
      return contexts.length > 0 ? { exitCode: 0, additionalContext: contexts.join('\n') } : { exitCode: 0 };
    }

    case 'Stop': {
      if (state.phase === PHASES.COMPLETED || state.reflection.awaiting_human) {
        appendTrace(cwd, 'Stop_Allow', { reason: state.phase === PHASES.COMPLETED ? 'completed' : 'awaiting_human' });
        return { exitCode: 0, decision: 'allow' };
      }

      if (!hasPipelineStarted(state)) return { exitCode: 0, decision: 'allow' };

      const effectiveMaxAuto = getEffectiveMaxAutoRetries(state);
      const effectiveMaxStopBlocks = Math.max(
        Number(state.reflection.max_stop_blocks || 4),
        (state.subfunctions || []).length >= 2 ? 6 : 4
      );
      if (state.reflection.consecutive_failures >= effectiveMaxAuto ||
          state.reflection.stop_block_count >= effectiveMaxStopBlocks) {
        state.reflection.awaiting_human = true;
        state.reflection.last_choice = 'choice_4_human';
        state.reflection.escalation_count += 1;
        state.reflection.stop_block_count = 0;
        saveState(cwd, state);
        appendTrace(cwd, 'Stop_Escalate_Human', { escalation_count: state.reflection.escalation_count });
        return { exitCode: 0, decision: 'allow' };
      }

      let steerReason = null;
      if (!state.artifacts.dictionary_verified) {
        steerReason = 'RTL Studio Stop Guard: Complete Stage 1 (.spec2rtl/summaries.md, plan.json, info_dictionary.json) and pass spec_verify(target="contract") before stopping.';
      } else {
        const pending = state.subfunctions.find((s) => !isSubfunctionVerified(s, flow));
        if (pending) {
          steerReason = `RTL Studio Stop Guard: "${pending.name}" is incomplete [pseudo=${pending.pseudocode_verified}, py=${pending.python_verified}, lint=${pending.lint_clean}, sim=${pending.sv_verified}, synth0Latch=${pending.synth_clean}]. Continue verification.`;
        } else if (!state.hls.hls_verified) {
          const topName = state.top_module || 'top';
          const missingQ2 = getMissingQuartusDeliverables(cwd, state);
          const stage4Tool = flow === TARGET_FLOWS.QUARTUS_CYCLONE2 && hasQuartusBinaryOnHost()
            ? `quartus_compile(..., regenerate_vwf=true) on [${missingQ2.length > 0 ? missingQ2.join(', ') : topName}]`
            : `yosys_synth on top module "${topName}"`;
          steerReason = `RTL Studio Stop Guard: Run Stage 4 ${stage4Tool} signoff to emit .spec2rtl/ppa_report.json.`;
        }
      }

      if (steerReason) {
        state.reflection.stop_block_count += 1;
        saveState(cwd, state);
        appendTrace(cwd, 'Stop_Block', { stop_block_count: state.reflection.stop_block_count, steerReason });
        return { exitCode: 0, decision: 'block', reason: steerReason };
      }
      return { exitCode: 0, decision: 'allow' };
    }

    default:
      return { exitCode: 0 };
  }
}
