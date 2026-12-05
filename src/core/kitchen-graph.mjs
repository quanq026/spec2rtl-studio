/**
 * Fixed 5-Zone, 20-Block Spec2RTL+ Architecture Blueprint & Parcel Flow Builder (`spec2rtl-studio`).
 *
 * Mirrors Spec2RTL-Agent (Figure 3, arXiv:2506.13905) upgraded for DSH (`Spec2RTL+`):
 *   - Zone 1  (`zone_understand`): Spec Ingest -> Understand & DAG (D1) -> Info Dictionary <-> spec_verify -> Contract Lock (systemPrompt.section)
 *   - Zone 2A (`zone_wave`):       DAG Wave Scheduler (W0 parallel -> W1..N, Auto-RAG) + Monotonic Freeze Guard (ctx.tools.guard)
 *   - Zone 2B (`zone_coding`):     Pseudocode -> Python Golden -> SystemVerilog + 3-Gate EDA (post-execute) -> Prompt Optimizer -> Turn-Stop Guard (turn-stopping)
 *   - Zone 3  (`zone_reflection`): VCD & D2 Root-Cause -> D3 Hybrid Router -> 4 Choice Branches (C1 Spec, C2 Wave, C3 Local Patch, C4 Human) with real feedback loops
 *   - Zone 4  (`zone_signoff`):    Top Hierarchy Synth & PPA -> RTL Signoff (concludeTurn)
 *
 * 100% invariant geometry across ALL workspaces (1424 x 548 bounds); circuit submodules travel as
 * inspectable `moduleItems` parcels across the fixed blueprint.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  STATE_DIR,
  PHASES,
  loadState,
  loadLessons,
  classifyFileRole,
  resolveTargetFlow,
  hasPipelineStarted,
  readJsonSafe,
  normalizeDictionaryEntries as normalizeDictEntries,
} from './engine.mjs';

export const NODE_W = 176;
export const NODE_H = 74;
export const CHOICE_H = 56;
export const PORT_OFFSET_Y = 37;

const FIXED_BOUNDS = { width: 1424, height: 548 };

const FIXED_ZONES = [
  {
    id: 'zone_understand',
    code: '1',
    title: 'SPEC & CONTRACT',
    layerTag: 'pinned prompt',
    tone: 'understand',
    x: 16,
    y: 16,
    width: 222,
    height: 466,
  },
  {
    id: 'zone_wave',
    code: '2A',
    title: 'WAVE DAG & FREEZE GUARD',
    layerTag: 'ctx.tools.guard() + Auto-RAG',
    tone: 'wave',
    x: 286,
    y: 16,
    width: 644,
    height: 132,
  },
  {
    id: 'zone_coding',
    code: '2B',
    title: 'PROGRESSIVE CODING & 3-GATE',
    layerTag: 'pre-step · post-execute · turn-stopping',
    tone: 'coding',
    x: 286,
    y: 184,
    width: 644,
    height: 298,
  },
  {
    id: 'zone_signoff',
    code: '4',
    title: 'TOP SYNTH & SIGNOFF',
    layerTag: 'concludeTurn() + Yosys PPA',
    tone: 'signoff',
    x: 980,
    y: 16,
    width: 428,
    height: 132,
  },
  {
    id: 'zone_reflection',
    code: '3',
    title: 'REFLECTION & 4 CHOICES',
    layerTag: 'System 1: D2 · D3 · D4',
    tone: 'reflection',
    x: 980,
    y: 184,
    width: 428,
    height: 298,
  },
];

const FIXED_COORDS = {
  // Zone 1 (column x=39)
  block_ingest: { x: 39, y: 58, w: NODE_W, h: NODE_H },
  block_decompose: { x: 39, y: 168, w: NODE_W, h: NODE_H },
  block_dict: { x: 39, y: 278, w: NODE_W, h: NODE_H },
  block_contract_lock: { x: 39, y: 388, w: NODE_W, h: NODE_H },

  // Zone 2A (row y=56)
  block_wave_sched: { x: 356, y: 56, w: NODE_W, h: NODE_H },
  block_freeze_guard: { x: 656, y: 56, w: NODE_W, h: NODE_H },

  // Zone 2B Row 1 (y=226) & Row 2 Coder Design Loop (y=352)
  block_pseudo: { x: 298, y: 226, w: NODE_W, h: NODE_H },
  block_python: { x: 520, y: 226, w: NODE_W, h: NODE_H },
  block_rtl_coder: { x: 742, y: 226, w: NODE_W, h: NODE_H },
  block_eda_gates: { x: 742, y: 352, w: NODE_W, h: NODE_H },
  block_prompt_opt: { x: 520, y: 352, w: NODE_W, h: NODE_H },
  block_turn_guard: { x: 298, y: 352, w: NODE_W, h: NODE_H },

  // Zone 4 (row y=56)
  block_top_synth: { x: 996, y: 56, w: NODE_W, h: NODE_H },
  block_signoff: { x: 1216, y: 56, w: NODE_W, h: NODE_H },

  // Zone 3 Row 1 (y=226) & 2x2 Choice Branches (y=332, y=404)
  block_vcd_d2: { x: 996, y: 226, w: NODE_W, h: NODE_H },
  block_d3_router: { x: 1216, y: 226, w: NODE_W, h: NODE_H },
  block_choice_1: { x: 996, y: 332, w: NODE_W, h: CHOICE_H },
  block_choice_2: { x: 1216, y: 332, w: NODE_W, h: CHOICE_H },
  block_choice_3: { x: 996, y: 404, w: NODE_W, h: CHOICE_H },
  block_choice_4: { x: 1216, y: 404, w: NODE_W, h: CHOICE_H },
};

export const ROLE_LABELS_VI = {
  'rtl-orchestrator': 'Orchestrator',
  'spec2rtl-orchestrator': 'Orchestrator',
  'spec-architect': 'Spec & DAG Architect',
  'spec-verifier': 'Contract & Spec Verifier',
  'pseudo-coder': 'Pseudocode Designer',
  'python-golden-coder': 'Python Golden & Vectors',
  'rtl-workhorse': 'RTL & EDA Engineer',
  'reflection-auditor': 'Waveform & Root-Cause Auditor',
  'subagent-worker': 'Subagent Worker',
};

export const TOOL_LABELS_VI = {
  spec_ingest: 'Spec Ingest',
  spec_verify: 'Contract Verify',
  rtl_status: 'Pipeline Status',
  rtl_rag_query: 'RAG Pattern Lookup',
  python_golden_test: 'Python Golden Test',
  rtl_lint: 'Verilator Lint',
  rtl_sim: 'Icarus Sim & VCD',
  rtl_compare_cycles: '4-State Cycle Compare',
  vcd_inspect: 'VCD Waveform Inspect',
  yosys_synth: 'Yosys Synth (0-Latch)',
  quartus_compile: 'Quartus II (Cyclone II)',
  rtl_verify_all: '3-Gate Verify (+ Quartus)',
  yosys_equiv: 'Yosys Equivalence Check',
  rtl_formal_check: 'Formal SAT (BMC)',
  rtl_rank_candidates: 'Best-of-k RTL Rank',
  rtl_rag_query: 'RAG / Global Docs',
  cpp_diff_test: 'C++ HLS Diff Test',
  write: 'Write File',
  write_file: 'Write File',
  create_file: 'Create File',
  edit: 'Edit File',
  edit_file: 'Edit File',
  apply_patch: 'Apply Patch',
  read: 'Read File',
  read_file: 'Read File',
  glob: 'Glob Files',
  grep: 'Search Code',
  bash: 'Shell Command',
  subagent: 'Spawn Subagent',
  workflow: 'DSH Workflow PTC',
  run_code: 'Code Mode (run_code)',
};

const ARCH_PROFILE_VI = {
  comb_logic: 'Combinational (0-cycle)',
  pipeline_datapath: 'Pipelined Datapath',
  fsm_control: 'FSM Control',
  memory_fifo: 'Memory / FIFO',
};

const DECISION_LABELS_VI = {
  CP_compute_allocation: 'Compute Allocation (CP)',
  CP_abstention_gate: 'Human Gate (Abstention)',
  D1_subfunction_profile: 'Arch Profile (D1)',
  D2_failure_category: 'VCD Failure Class (D2)',
  D3_reflection_route: 'Reflection Route (D3)',
  D4_next_preset: 'Agent Preset Route (D4)',
};

const ACTOR_LABELS_VI = {
  run_code: 'Code Mode',
  subagent: 'Subagent',
  spec_ingest: 'Spec Ingest',
  spec_verify: 'Contract Verify',
  python_golden_test: 'Python Golden',
  rtl_lint: 'Verilator Lint',
  rtl_sim: 'Icarus Sim',
  yosys_synth: 'Yosys Synth',
  rtl_verify_all: '3-Gate Verify',
  quartus_compile: 'Quartus II',
  vcd_inspect: 'VCD Inspect',
  rtl_compare_cycles: 'Cycle Compare',
  rtl_formal_check: 'Formal SAT',
  rtl_rank_candidates: 'Best-of-k',
  rtl_rag_query: 'RAG Docs',
  rtl_status: 'RTL Status',
  write: 'Write File',
  write_file: 'Write File',
  create_file: 'Create File',
  edit: 'Edit File',
  edit_file: 'Edit File',
  apply_patch: 'Patch',
  read: 'Read File',
  read_file: 'Read File',
  glob: 'Glob',
  grep: 'Grep',
  bash: 'Shell',
  workflow: 'DSH Workflow',
  CP: 'Compute Policy',
  D1: 'D1 Router',
  D2: 'D2 Audit',
  D3: 'D3 Router',
  D4: 'D4 Router',
};

const STAGE_GROUP_META = {
  stage1: { id: 'stage1', order: 1, title: 'Stage 1 · Spec Ingest & Contract Lock' },
  stage2: { id: 'stage2', order: 2, title: 'Stage 2 · Golden Python & RTL Coding' },
  stage3: { id: 'stage3', order: 3, title: 'Stage 3 · Reflection & Debug' },
  stage4: { id: 'stage4', order: 4, title: 'Stage 4 · Top Synth & Signoff' },
};

/**
 * Canonical verdict evaluator shared across Workflow canvas, Chat header pill,
 * Session Selector, Left Sidebar HoverCard, and `/api/rtl-studio/verdicts`.
 */
export function computeWorkflowVerdict(state = {}, opts = {}) {
  const {
    hasActiveAgent = false,
    isNoWorkspace = false,
    quartusReport = null,
    ppaReport = null,
  } = opts;
  const subs = Array.isArray(state?.subfunctions) ? state.subfunctions : [];
  const totalModules = subs.length;
  const flow = resolveTargetFlow(state?.target_flow);
  const isModDone = (sf) => {
    if (!sf) return false;
    return Boolean(
      ((sf.lint_clean && sf.sv_verified && sf.synth_clean) || sf.quartus_verified) &&
      Number(sf.latch_count ?? 0) === 0
    );
  };
  const doneModules = subs.filter(isModDone).length;
  const pipelineStarted = Boolean(hasPipelineStarted(state) || quartusReport?.ok || ppaReport?.top_stats);
  const consecFailures = Number(state?.reflection?.consecutive_failures || 0);
  const hasLatchErr = subs.some((s) => Number(s?.latch_count ?? 0) > 0);
  const awaitingHuman = Boolean(state?.reflection?.awaiting_human);
  const lastErr = String(state?.reflection?.last_error_summary || '').trim();
  const hasFailedAttempt = subs.some(
    (s) =>
      !isModDone(s) &&
      (Number(s?.local_retries || 0) > 0 || (Boolean(s?.sv_path) && (!s.lint_clean || !s.sv_verified || !s.synth_clean)))
  );
  const topModule = state?.top_module || null;
  const phase = state?.phase || PHASES.STAGE0_INGEST;

  const isPass = Boolean(
    phase === PHASES.COMPLETED &&
      ((totalModules > 0 && doneModules === totalModules && !hasLatchErr) ||
        (totalModules === 0 && Boolean(quartusReport?.ok || state?.hls?.hls_verified || ppaReport?.top_stats)))
  );

  if (isPass) {
    return {
      verdict: 'pass',
      dotState: 'done',
      shortBadge: totalModules > 0 ? `PASS · ${doneModules}/${totalModules}` : 'PASS',
      labelVi: totalModules > 0 ? `PASS · ${doneModules}/${totalModules} modules (0-Latch)` : 'PASS · Signoff complete',
      reason: '',
      doneModules,
      totalModules,
      topModule,
      phase,
      pipelineStarted: true,
    };
  }

  if (hasActiveAgent) {
    return {
      verdict: 'running',
      dotState: 'ongoing',
      shortBadge: totalModules > 0 ? `RUNNING · ${doneModules}/${totalModules}` : 'RUNNING',
      labelVi: totalModules > 0 ? `Running RTL pipeline (${doneModules}/${totalModules} modules)` : 'Running spec ingest & planning',
      reason: state?.active_subfunction ? `Active module: ${state.active_subfunction}` : '',
      doneModules,
      totalModules,
      topModule,
      phase,
      pipelineStarted: true,
    };
  }

  if (!pipelineStarted) {
    return {
      verdict: 'idle',
      dotState: 'idle',
      shortBadge: isNoWorkspace ? 'Chat only' : 'No RTL',
      labelVi: isNoWorkspace ? 'Chat only · No RTL run' : 'No RTL run yet',
      reason: '',
      doneModules,
      totalModules,
      topModule,
      phase,
      pipelineStarted: false,
    };
  }

  const isFail = Boolean(
    consecFailures > 0 ||
      hasLatchErr ||
      awaitingHuman ||
      Boolean(lastErr) ||
      phase === PHASES.REFLECTION ||
      hasFailedAttempt ||
      (quartusReport && quartusReport.ok === false)
  );

  if (isFail) {
    const cleanReason = clipShort(
      lastErr ||
        (hasLatchErr
          ? 'Inferred latch detected (latch_count > 0).'
          : consecFailures > 0
            ? `Stopped after ${consecFailures} consecutive verification failures.`
            : 'RTL module did not pass all 3 gates (Lint / Sim / Synth).'),
      180
    );
    return {
      verdict: 'fail',
      dotState: 'error',
      shortBadge: totalModules > 0 ? `FAIL · ${doneModules}/${totalModules}` : 'FAIL',
      labelVi: awaitingHuman
        ? `NEEDS REVIEW · ${doneModules}/${totalModules} modules`
        : totalModules > 0
          ? `FAIL · ${doneModules}/${totalModules} modules passed`
          : 'FAIL · Spec / Contract stage',
      reason: cleanReason,
      doneModules,
      totalModules,
      topModule,
      phase,
      pipelineStarted: true,
    };
  }

  return {
    verdict: 'incomplete',
    dotState: 'warning',
    shortBadge: totalModules > 0 ? `STOPPED · ${doneModules}/${totalModules}` : 'STOPPED',
    labelVi: totalModules > 0
      ? `Stopped mid-run (${doneModules}/${totalModules} modules done)`
      : 'Stopped at Spec / Contract stage',
    reason: 'No active agent running. Open Chat to resume the pipeline.',
    doneModules,
    totalModules,
    topModule,
    phase,
    pipelineStarted: true,
  };
}

function stripWorkspacePrefix(str, cwd = '') {
  let out = String(str || '').replace(/\\/g, '/');
  if (cwd) {
    const normCwd = String(cwd).replace(/\\/g, '/').replace(/\/+$/, '');
    if (normCwd) {
      const lowerOut = out.toLowerCase();
      const lowerCwd = `${normCwd.toLowerCase()}/`;
      let idx = lowerOut.indexOf(lowerCwd);
      while (idx >= 0) {
        out = out.slice(0, idx) + out.slice(idx + lowerCwd.length);
        idx = out.toLowerCase().indexOf(lowerCwd);
      }
    }
  }
  // Fallback strip for long Windows/Unix absolute workspace paths ending in known RTL folders
  out = out.replace(/(?:[A-Za-z]:)?\/[^\s"',}\]]*?\/((?:\.spec2rtl|rtl|tb|sim|quartus|src)\/[^\s"',}\]]+)/g, '$1');
  return out;
}

const FILE_EXT_SOURCE =
  'pdf|docx?|xlsx?|pptx?|csv|md|txt|rtf|odt|html?|xml|json|ya?ml|toml|ini|cfg|svh?|vh?|vhd|vhdl|py|js|mjs|cjs|tsx?|c|cc|cpp|h|hpp|sh|ps1|bat|vcd|vwf|qpf|qsf|bsf|sdc|tcl|log';
const KNOWN_FILE_EXT_RE = new RegExp(`\\.(?:${FILE_EXT_SOURCE})$`, 'i');
const ANY_FILE_EXT_RE = /\.[A-Za-z][A-Za-z0-9]{0,9}$/;
const INLINE_FILE_PATH_RE = new RegExp(
  `(?:[A-Za-z]:[\\\\/][^\\s"'\`<>|*?,;)}\\]\\[]+|(?:\\/|\\.\\.?\\/|\\.spec2rtl\\/|rtl\\/|tb\\/|sim\\/|quartus\\/|docs?\\/|src\\/)[A-Za-z0-9_./\\\\-]+|[A-Za-z0-9_.-]+)\\.(?:${FILE_EXT_SOURCE})(?=$|[\\s"'\`<>|,;)\\]}:])`,
  'gi'
);

function basenameOfPath(filePath = '') {
  const cleaned = String(filePath || '').trim().replace(/[\\/]+$/, '');
  if (!cleaned) return '';
  const parts = cleaned.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || '';
}

function resolveExactFilePath(rawCandidate = '', cwd = '') {
  let cleaned = String(rawCandidate || '')
    .trim()
    .replace(/^['"`(\[{<]+|['"`)\]},;>]+$/g, '')
    .replace(/\\\\/g, '\\')
    .replace(/\\\//g, '/')
    .trim();
  if (!cleaned || /^https?:\/\//i.test(cleaned) || cleaned.length > 420) return '';
  const isWinAbs = /^[A-Za-z]:[\\/]/.test(cleaned) || /^\\\\[^\\]/.test(cleaned);
  const isPosixAbs = cleaned.startsWith('/') && !isWinAbs;
  if (isWinAbs) {
    return path.win32.normalize(cleaned);
  }
  if (isPosixAbs) {
    return path.posix.normalize(cleaned);
  }
  if (cwd) {
    const normCwd = String(cwd).trim();
    if (/^[A-Za-z]:[\\/]/.test(normCwd)) {
      return path.win32.resolve(normCwd, cleaned);
    }
    if (normCwd.startsWith('/')) {
      return path.posix.resolve(normCwd, cleaned);
    }
    return path.resolve(normCwd, cleaned);
  }
  return cleaned;
}

/**
 * Classify a tool call into a CRUD file operation: 'read' | 'create' | 'update' | 'delete' | ''.
 */
export function classifyCrudOp(toolName = '', toolInput = {}, text = '') {
  const name = String(toolName || '').trim().toLowerCase();
  if (/^(?:delete|remove|rm|unlink|del)(?:_file|_files|_path)?$/.test(name)) return 'delete';
  if (/^(?:write|write_file|create|create_file|write_to_file|save_file|new_file)$/.test(name)) return 'create';
  if (/^(?:edit|edit_file|multi_edit|patch|apply_patch|replace_file_content|multi_replace_file_content|modify_file|update_file|append_file)$/.test(name)) {
    return 'update';
  }
  if (
    /^(?:read|read_file|view_file|view_file_outline|view_code_item|cat|head|tail|spec_ingest|vcd_inspect|rag_lookup|rtl_rag_query|glob|grep|search|find_by_name|grep_search|rtl_lint|rtl_sim|yosys_synth|rtl_verify_all|python_golden_test|quartus_compile|rtl_formal_check|yosys_equiv|cpp_diff_test|spec_verify)$/.test(
      name
    )
  ) {
    return 'read';
  }
  const inspectText = [
    typeof toolInput?.command === 'string' ? toolInput.command : '',
    typeof toolInput?.code === 'string' ? toolInput.code : '',
    typeof toolInput?.script === 'string' ? toolInput.script : '',
    typeof toolInput?.patch === 'string' ? toolInput.patch : '',
    String(text || ''),
  ]
    .filter(Boolean)
    .join('\n');
  if (!inspectText) return '';
  if (/^(?:bash|shell|run_command|exec|terminal|powershell|cmd|run_code)$/.test(name) || !name) {
    if (/(?:\b(?:rm|del|erase|unlink|Remove-Item)\b|fs\.(?:unlink|rm)(?:Sync)?\s*\()/i.test(inspectText)) return 'delete';
    if (/(?:\b(?:Set-Content|Out-File|tee)\b|fs\.writeFile(?:Sync)?\s*\(|(?:^|[^->])>\s*[^\s>&]|\bwrite(?:_file)?\s*\()/i.test(inspectText)) {
      return 'create';
    }
    if (/(?:\b(?:sed\s+-i|perl\s+-pi|Add-Content|patch)\b|\b(?:edit|edit_file|apply_patch)\s*\(|>>\s*[^\s>&])/i.test(inspectText)) {
      return 'update';
    }
    if (/(?:\b(?:cat|head|tail|less|more|Get-Content|type|pdftotext|markitdown|grep|rg|Select-String)\b|fs\.readFile(?:Sync)?\s*\(|\b(?:read|read_file|spec_ingest|vcd_inspect)\s*\()/i.test(inspectText)) {
      return 'read';
    }
  }
  return '';
}

/**
 * Extract exact file targets touched by a CRUD tool call.
 * Returns `Array<{ name, fullPath, ext, crudOp }>` where `name` is ONLY `filename.ext`.
 */
export function extractToolFilePaths(toolName = '', toolInput = {}, cwd = '') {
  const input = toolInput && typeof toolInput === 'object' ? toolInput : {};
  const rawCandidates = [];
  const pushIfString = (v, opOverride = '') => {
    if (typeof v === 'string' && v.trim()) rawCandidates.push({ raw: v.trim(), op: opOverride });
  };
  const directKeys = [
    'path', 'file_path', 'target_file', 'file', 'filename', 'spec_path', 'vcd_path',
    'test_path', 'sv_path', 'tb_path', 'vectors_path', 'old_path', 'new_path',
    'source', 'destination', 'AbsolutePath', 'TargetFile', 'filePath',
  ];
  for (const k of directKeys) pushIfString(input[k]);
  for (const ak of ['files', 'paths', 'sources', 'targets', 'file_paths']) {
    if (Array.isArray(input[ak])) {
      for (const item of input[ak]) pushIfString(item);
    }
  }

  const patchBlob = [input.patch, input.diff, input.input].filter((v) => typeof v === 'string' && v.trim()).join('\n');
  if (patchBlob) {
    for (const m of patchBlob.matchAll(/^\*{3}\s+(Add|Update|Delete)\s+File:\s*(.+)$/gm)) {
      const verb = m[1].toLowerCase();
      pushIfString(m[2], verb === 'add' ? 'create' : verb === 'delete' ? 'delete' : 'update');
    }
    for (const m of patchBlob.matchAll(/^(?:\+\+\+|---)\s+[ab]\/([^\r\n]+)$/gm)) {
      pushIfString(m[1], 'update');
    }
  }

  const textBlob = [input.command, input.code, input.script, input.text]
    .filter((v) => typeof v === 'string' && v.trim())
    .join('\n');
  if (textBlob) {
    INLINE_FILE_PATH_RE.lastIndex = 0;
    let m;
    while ((m = INLINE_FILE_PATH_RE.exec(textBlob)) !== null) {
      pushIfString(m[0]);
      if (rawCandidates.length >= 24) break;
    }
  }

  const defaultOp = classifyCrudOp(toolName, input, textBlob);
  const seen = new Set();
  const out = [];
  for (const item of rawCandidates) {
    const fullPath = resolveExactFilePath(item.raw, cwd);
    if (!fullPath) continue;
    const name = basenameOfPath(fullPath);
    if (!name || !ANY_FILE_EXT_RE.test(name)) continue;
    if (/^\d+\.\d+$/.test(name)) continue;
    const key = fullPath.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const dotIdx = name.lastIndexOf('.');
    const ext = dotIdx > 0 ? name.slice(dotIdx).toLowerCase() : '';
    out.push({
      name,
      fullPath,
      ext,
      crudOp: item.op || defaultOp || '',
    });
    if (out.length >= 6) break;
  }
  return out;
}

/**
 * Strip raw JSON wrappers (`{"path":"C:\\..."}`) and absolute workspace prefixes
 * from timeline subtitles and extract an optional clean `filename.ext` chip + exact `fileFullPath`.
 */
export function cleanTimelineText(raw, cwd = '') {
  let text = String(raw || '').trim();
  if (!text) return { text: '', fileChip: '', fileFullPath: '' };

  let rawFilePath = '';
  const recordRawPath = (candidate) => {
    if (rawFilePath) return;
    const cleaned = String(candidate || '').trim().replace(/^['"]|['"]$/g, '');
    if (!cleaned || cleaned.length > 420) return;
    const base = basenameOfPath(cleaned);
    if (!base || !ANY_FILE_EXT_RE.test(base)) return;
    if (KNOWN_FILE_EXT_RE.test(base) || /(?:^|[\\/])(?:\.spec2rtl|rtl|tb|sim|quartus|docs?|src)[\\/]/i.test(cleaned)) {
      rawFilePath = cleaned;
    }
  };

  // Replace embedded JSON object blobs like `{"path":"C:\\...\\plan.json"}`
  text = text.replace(/\{[^{}]{2,600}\}/g, (blob) => {
    try {
      const parsed = JSON.parse(blob);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const pathVal = parsed.path || parsed.file_path || parsed.target_file || parsed.vcd_path || parsed.test_path;
        const parts = [];
        if (pathVal) {
          recordRawPath(pathVal);
          const rel = stripWorkspacePrefix(pathVal, cwd);
          parts.push(rel);
        }
        if (parsed.top) parts.push(`top=${parsed.top}`);
        if (parsed.target) parts.push(`target=${parsed.target}`);
        if (parsed.subfunction_name) parts.push(parsed.subfunction_name);
        if (parsed.description) parts.push(String(parsed.description));
        if (Array.isArray(parsed.files) && parsed.files.length > 0) {
          recordRawPath(parsed.files[0]);
          const relFiles = parsed.files.map((f) => stripWorkspacePrefix(f, cwd));
          parts.push(relFiles.join(', '));
        }
        if (parts.length > 0) return parts.join(' · ');
      }
    } catch {
      // Fallback regex extraction when JSON was truncated by clipText
      const mPath = blob.match(/"(?:path|file_path|target_file|vcd_path|test_path)"\s*:\s*"([^"]+)"/);
      if (mPath && mPath[1]) {
        const unescaped = mPath[1].replace(/\\\\/g, '\\').replace(/\\\//g, '/');
        recordRawPath(unescaped);
        return stripWorkspacePrefix(unescaped, cwd);
      }
    }
    return stripWorkspacePrefix(blob, cwd);
  });

  // Also clean truncated JSON tails like `{"path":"C:\\QuanNewData\\...` (missing closing brace)
  text = text.replace(/\{\s*"(?:path|file_path|target_file|vcd_path|test_path)"\s*:\s*"([^"]+?)(?:"|$).*/g, (_, p) => {
    const unescaped = p.replace(/\\\\/g, '\\').replace(/\\\//g, '/');
    recordRawPath(unescaped);
    return stripWorkspacePrefix(unescaped, cwd);
  });

  // Strip XML <path>...</path> (including truncated unclosed tails like `</p...`) and inline XML tags
  text = text.replace(/<path>\s*([^<]+?)(?:<\/path>|<\/p[^>\s]*|$)/gi, (_, p) => {
    const unescaped = p.replace(/\\\\/g, '\\').trim();
    recordRawPath(unescaped);
    return stripWorkspacePrefix(unescaped, cwd).trim();
  });
  text = text.replace(/<\/?[A-Za-z][A-Za-z0-9_-]*(?:\s+[^>]*)?>/g, ' ').replace(/<\/?[A-Za-z][A-Za-z0-9_-]*\.\.\.$/g, '');

  // Capture raw file path BEFORE stripping workspace prefix so fullPath remains exact
  if (!rawFilePath) {
    INLINE_FILE_PATH_RE.lastIndex = 0;
    const mRaw = INLINE_FILE_PATH_RE.exec(text);
    if (mRaw && mRaw[0]) recordRawPath(mRaw[0]);
  }

  text = stripWorkspacePrefix(text, cwd);

  if (!rawFilePath) {
    INLINE_FILE_PATH_RE.lastIndex = 0;
    const mFile = INLINE_FILE_PATH_RE.exec(text);
    if (mFile && mFile[0]) recordRawPath(mFile[0]);
  }

  // Deduplicate identical left → right segments (e.g. `.spec2rtl/plan.json → .spec2rtl/plan.json`)
  // and drop bare truncated JSON opener tokens like `[` or `{`
  const arrowParts = text
    .split(/\s*→\s*/)
    .map((s) => s.trim())
    .filter((s) => s && !/^[\[\{]+$/.test(s));
  const deduped = [];
  for (const part of arrowParts) {
    if (deduped.length === 0 || deduped[deduped.length - 1] !== part) {
      deduped.push(part);
    }
  }
  text = deduped.join(' — ').replace(/\s+[—-]\s*[\[\{]\s*$/, '').replace(/\s+/g, ' ').trim();

  const fileFullPath = rawFilePath ? resolveExactFilePath(rawFilePath, cwd) : '';
  const fileChip = fileFullPath ? basenameOfPath(fileFullPath) : '';
  return { text, fileChip, fileFullPath };
}

function readTextExcerpt(filePath, maxChars = 480) {
  if (!filePath || !fs.existsSync(filePath)) return '';
  try {
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    if (!raw) return '';
    return raw.length > maxChars ? `${raw.slice(0, maxChars)}\n...` : raw;
  } catch {
    return '';
  }
}

function formatPortList(ports = []) {
  return (ports || [])
    .map((p) => (typeof p === 'string' ? p : `${p.name}[${p.width}b]`))
    .join(', ');
}

/**
 * Resolve which fixed blueprint block owns an agent role, tool execution, or prompt.
 * Always returns one of the 20 fixed block IDs.
 */
export function resolveKitchenStationId({ role = '', toolName = '', toolInput = {}, promptText = '', state = {} } = {}) {
  const subs = state?.subfunctions || [];

  if (toolName === 'spec_ingest') return 'block_ingest';
  if (toolName === 'spec_verify') {
    if (toolInput?.target === 'pseudocode') return 'block_pseudo';
    return 'block_dict';
  }
  if (toolName === 'python_golden_test') return 'block_python';
  if (toolName === 'rtl_rag_query' || toolName === 'workflow') return 'block_wave_sched';
  if (toolName === 'rtl_lint' || toolName === 'rtl_sim' || toolName === 'rtl_rank_candidates') return 'block_eda_gates';
  if (toolName === 'cpp_diff_test') return 'block_rtl_coder';

  if (toolName === 'yosys_synth') {
    const allVerified =
      subs.length > 0 &&
      subs.every((s) => Boolean(s.pseudocode_verified && s.python_verified && s.lint_clean && s.sv_verified && s.synth_clean && s.latch_count === 0));
    if (state?.phase === PHASES.SYNTHESIS_SIGNOFF || state?.phase === PHASES.COMPLETED || (allVerified && (!state?.top_module || toolInput?.top === state.top_module))) {
      return 'block_top_synth';
    }
    return 'block_eda_gates';
  }
  if (toolName === 'quartus_compile') return 'block_top_synth';
  if (toolName === 'rtl_verify_all') {
    return toolInput?.run_quartus === true || resolveTargetFlow(state?.target_flow) === 'quartus_cyclone2'
      ? 'block_top_synth'
      : 'block_eda_gates';
  }

  if (toolName === 'vcd_inspect' || toolName === 'rtl_compare_cycles') {
    if (state?.phase === PHASES.REFLECTION || role === 'reflection-auditor') return 'block_vcd_d2';
    return 'block_eda_gates';
  }
  if (toolName === 'yosys_equiv' || toolName === 'rtl_formal_check') {
    return role === 'reflection-auditor' ? 'block_vcd_d2' : 'block_eda_gates';
  }

  if (toolInput && typeof toolInput === 'object') {
    const explicitPath = toolInput.path || toolInput.file_path || toolInput.target_file || toolInput.test_path;
    if (explicitPath) {
      const fRole = classifyFileRole(String(explicitPath).replace(/\\/g, '/'));
      if (fRole === 'ingested_spec') return 'block_ingest';
      if (fRole === 'summaries' || fRole === 'plan') return 'block_decompose';
      if (fRole === 'info_dictionary') return 'block_dict';
      if (fRole === 'pseudocode') return 'block_pseudo';
      if (fRole === 'python_impl' || fRole === 'python_test') return 'block_python';
      if (['rtl_code', 'rtl_tb', 'cpp_impl', 'cpp_hls', 'quartus_schematic'].includes(fRole)) return 'block_rtl_coder';
      if (['ppa_report', 'quartus_project'].includes(fRole)) return 'block_signoff';
      if (fRole === 'quartus_waveform') return 'block_top_synth';
    }
  }

  if (role === 'spec-architect') {
    if (state?.phase === PHASES.STAGE0_INGEST && !state?.artifacts?.ingested_ready) return 'block_ingest';
    return state?.artifacts?.plan_ready ? 'block_dict' : 'block_decompose';
  }
  if (role === 'spec-verifier') {
    if (state?.phase === PHASES.CODING || /pseudocode/i.test(String(promptText))) return 'block_pseudo';
    return 'block_dict';
  }
  if (role === 'pseudo-coder') return 'block_pseudo';
  if (role === 'python-golden-coder') return 'block_python';
  if (role === 'reflection-auditor') return 'block_vcd_d2';
  if (role === 'rtl-workhorse') {
    if (state?.phase === PHASES.COMPLETED) return 'block_signoff';
    if (state?.phase === PHASES.SYNTHESIS_SIGNOFF) return 'block_top_synth';
    return 'block_rtl_coder';
  }

  if (state?.phase === PHASES.STAGE0_INGEST) return 'block_ingest';
  if (state?.phase === PHASES.UNDERSTANDING) return state?.artifacts?.plan_ready ? 'block_dict' : 'block_decompose';
  if (state?.phase === PHASES.REFLECTION) return 'block_d3_router';
  if (state?.phase === PHASES.SYNTHESIS_SIGNOFF) return 'block_top_synth';
  if (state?.phase === PHASES.COMPLETED) return 'block_signoff';

  const activeSf = subs.find((s) => s.name === state?.active_subfunction) || subs.find((s) => !(s.synth_clean && s.latch_count === 0 && s.sv_verified)) || subs[0];
  if (activeSf) {
    if (!activeSf.pseudocode_verified) return 'block_pseudo';
    if (!activeSf.python_verified) return 'block_python';
    return 'block_rtl_coder';
  }
  return 'block_rtl_coder';
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function filterCallsForModule(calls = [], modName = '') {
  if (!modName || !Array.isArray(calls) || calls.length === 0) return [];
  const escaped = escapeRegExp(modName);
  const re = new RegExp(`(?:^|[\\s/\\\\.:,"'()\\[\\]{}=_-]*?(?:^|[\\s/\\\\.:,"'()\\[\\]{}=]))(?:tb_)?${escaped}(?:_vectors)?(?=$|[\\s/\\\\.:,"')\\]{}=])`, 'i');
  const tokenRe = new RegExp(`(?:^|[^A-Za-z0-9_])(?:tb_)?${escaped}(?:_vectors)?(?=$|[^A-Za-z0-9_])`, 'i');
  return calls.filter((c) => {
    const hay = `${c?.label || ''} ${c?.argsSummary || ''} ${c?.resultSummary || ''}`;
    return tokenRe.test(hay) || re.test(hay);
  });
}

function normalizeFileTargets(targets, fallbackChip = '', fallbackFullPath = '', fallbackOp = '', cwd = '') {
  const seen = new Set();
  const out = [];
  const pushTarget = (rawName, rawFullPath, op) => {
    const fullPath = resolveExactFilePath(rawFullPath || rawName, cwd) || String(rawFullPath || rawName || '').trim();
    const name = basenameOfPath(fullPath) || basenameOfPath(rawName) || '';
    if (!name || !ANY_FILE_EXT_RE.test(name)) return;
    const key = (fullPath || name).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const dotIdx = name.lastIndexOf('.');
    out.push({
      name,
      fullPath: fullPath || name,
      ext: dotIdx > 0 ? name.slice(dotIdx).toLowerCase() : '',
      crudOp: op || fallbackOp || '',
    });
  };
  if (Array.isArray(targets)) {
    for (const t of targets) {
      if (!t) continue;
      if (typeof t === 'string') pushTarget(t, t, fallbackOp);
      else pushTarget(t.name, t.fullPath || t.path || t.name, t.crudOp || fallbackOp);
      if (out.length >= 6) break;
    }
  }
  if (out.length === 0 && fallbackChip) {
    pushTarget(fallbackChip, fallbackFullPath || fallbackChip, fallbackOp);
  }
  return out;
}

function mergeStationTelemetry(baseNode, liveStation = null, options = {}) {
  if (!liveStation) return baseNode;
  const { isCompleted = false, hasActiveAgent = false, cwd = '' } = options;
  const isFreshRunning = Boolean(!isCompleted && hasActiveAgent && liveStation.status === 'running');
  const rawCalls = Array.isArray(liveStation.toolCalls) && liveStation.toolCalls.length > 0
    ? liveStation.toolCalls
    : baseNode.toolCalls;
  const toolCalls = Array.isArray(rawCalls)
    ? rawCalls.map((c) => {
        if (!c) return c;
        const toolKey = String(c.tool || '').trim();
        const label = TOOL_LABELS_VI[toolKey] || ACTOR_LABELS_VI[toolKey] || c.label || toolKey;
        const rawSummary = c.resultSummary === 'Hoàn tất' ? 'Done' : c.resultSummary;
        const combinedText = [c.argsSummary, rawSummary].filter(Boolean).join(' → ');
        const crudOp = c.crudOp || classifyCrudOp(toolKey, {}, combinedText);
        const cleaned = cleanTimelineText(combinedText, cwd);
        const fileTargets = normalizeFileTargets(c.fileTargets, cleaned.fileChip, cleaned.fileFullPath, crudOp, cwd);
        const nextStatus = !isFreshRunning && c.status === 'running' ? 'done' : c.status;
        const nextSummary = !isFreshRunning && c.status === 'running' ? (rawSummary || 'Done') : rawSummary;
        return {
          ...c,
          label,
          status: nextStatus,
          resultSummary: nextSummary,
          ...(crudOp ? { crudOp } : {}),
          ...(fileTargets.length > 0 ? { fileTargets } : {}),
        };
      })
    : rawCalls;
  const ingredients = [...baseNode.ingredients];
  if (liveStation.inputBrief && !ingredients.some((x) => x.includes(liveStation.inputBrief.slice(0, 40)))) {
    ingredients.unshift(`Input brief: ${liveStation.inputBrief}`);
  }
  const moduleItems = Array.isArray(baseNode.moduleItems) && baseNode.moduleItems.length > 0 && Array.isArray(toolCalls) && toolCalls.length > 0
    ? baseNode.moduleItems.map((m) => {
        const matched = filterCallsForModule(toolCalls, m.name);
        return matched.length > 0
          ? { ...m, toolCalls: matched }
          : m;
      })
    : baseNode.moduleItems;
  return {
    ...baseNode,
    status: isFreshRunning ? 'running' : baseNode.status,
    executorKind: baseNode.executorKind || 'subagent',
    executorBadge: baseNode.executorBadge || liveStation.chefPreset || baseNode.chefPreset,
    chefPreset: liveStation.chefPreset || baseNode.chefPreset,
    chefLabel: ROLE_LABELS_VI[liveStation.chefPreset] || baseNode.chefLabel || liveStation.chefLabel,
    liveThinking: liveStation.liveThinking || baseNode.liveThinking,
    thinkingNote: liveStation.liveThinking ? liveStation.liveThinking : baseNode.thinkingNote,
    toolCalls,
    moduleItems,
    ingredients,
    handoffNote: liveStation.handoffNote || baseNode.handoffNote,
    updatedAt: liveStation.updatedAt || baseNode.updatedAt,
  };
}

function deriveBlockToolCalls(blockId, subs, state, ppaReport, quartusReport = null, opts = {}) {
  const { hasActiveAgent = false, stoppedStatus = 'warning' } = opts;
  const pendingStatus = hasActiveAgent ? 'running' : stoppedStatus;
  const calls = [];
  if (blockId === 'block_ingest' && state?.artifacts?.ingested_ready) {
    calls.push({
      tool: 'spec_ingest',
      label: TOOL_LABELS_VI.spec_ingest,
      argsSummary: state.spec_path || 'SPEC.md',
      status: 'done',
      resultSummary: 'Parsed spec sections, tables & bit-width signals',
    });
  } else if (blockId === 'block_decompose' && (state?.artifacts?.summaries_ready || state?.artifacts?.plan_ready)) {
    if (subs.length === 1) {
      const sf = subs[0];
      calls.push({
        tool: 'plan_dag',
        label: `DAG Node · ${sf.name}`,
        argsSummary: `Wave ${sf.wave ?? 0} · calls=[${(sf.calls || []).join(', ') || 'leaf'}]`,
        status: state?.artifacts?.plan_ready ? 'done' : pendingStatus,
        resultSummary: `Arch profile: ${ARCH_PROFILE_VI[sf.arch_profile] || sf.arch_profile || 'module'}`,
      });
    } else if (state?.artifacts?.summaries_ready || subs.length > 0) {
      calls.push({
        tool: 'write_file',
        label: 'Summarize & Decompose DAG',
        argsSummary: '.spec2rtl/summaries.md, .spec2rtl/plan.json',
        status: state?.artifacts?.plan_ready ? 'done' : pendingStatus,
        resultSummary: `Decomposed ${subs.length} modules into Wave DAG`,
      });
    }
  } else if (blockId === 'block_dict' && (state?.artifacts?.dictionary_ready || state?.artifacts?.dictionary_verified)) {
    if (subs.length === 1) {
      const sf = subs[0];
      calls.push({
        tool: 'spec_verify',
        label: `Pinout Contract · ${sf.name}`,
        argsSummary: '.spec2rtl/info_dictionary.json',
        status: state?.artifacts?.dictionary_verified ? 'done' : pendingStatus,
        resultSummary: state?.artifacts?.dictionary_verified ? 'Locked I/O ports & clock/reset domain' : hasActiveAgent ? 'Verifying pinout' : 'Pinout verification incomplete',
      });
    } else {
      calls.push({
        tool: 'spec_verify',
        label: TOOL_LABELS_VI.spec_verify,
        argsSummary: 'target="contract"',
        status: state?.artifacts?.dictionary_verified ? 'done' : pendingStatus,
        resultSummary: state?.artifacts?.dictionary_verified ? 'Locked I/O ports & cycle constraints' : hasActiveAgent ? 'Verifying pinout' : 'Pinout contract unlocked',
      });
    }
  } else if (blockId === 'block_wave_sched') {
    for (const sf of subs) {
      const sfDone = Boolean((sf.synth_clean && sf.sv_verified) || sf.quartus_verified);
      calls.push({
        tool: 'wave_slot',
        label: `Wave ${sf.wave ?? 0} · ${sf.name}`,
        argsSummary: (sf.calls || []).length ? `waits on: ${sf.calls.join(', ')}` : 'Wave 0 parallel leaf',
        status: sfDone ? 'done' : state?.contract_locked ? pendingStatus : 'idle',
        resultSummary: sfDone ? 'Done in Wave DAG' : state?.contract_locked ? (hasActiveAgent ? 'Scheduled' : 'Verification incomplete') : 'Awaiting contract lock',
      });
    }
  } else if (blockId === 'block_pseudo') {
    for (const sf of subs) {
      if (sf.pseudocode_bypassed && !sf.pseudocode_drafted) {
        calls.push({
          tool: 'spec_verify',
          label: `Fast-Path Bypass · ${sf.name}`,
          argsSummary: `${sf.arch_profile || 'comb_logic'} (0-cycle)`,
          status: 'done',
          resultSummary: 'Bypassed .md pseudocode (combinational fast-path)',
        });
      } else if (sf.pseudocode_drafted || sf.pseudocode_verified) {
        calls.push({
          tool: 'spec_verify',
          label: `Verify Pseudocode · ${sf.name}`,
          argsSummary: sf.pseudocode_path || `.spec2rtl/pseudocode/${sf.name}.md`,
          status: sf.pseudocode_verified ? 'done' : pendingStatus,
          resultSummary: sf.pseudocode_verified ? 'Algorithm matches spec' : hasActiveAgent ? 'Verifying' : 'Pseudocode unverified',
        });
      }
    }
  } else if (blockId === 'block_python') {
    for (const sf of subs) {
      if (sf.python_verified || sf.vectors_path) {
        calls.push({
          tool: 'python_golden_test',
          label: `Python Model · ${sf.name}`,
          argsSummary: sf.vectors_path || `.spec2rtl/golden/${sf.name}_vectors.json`,
          status: sf.python_verified ? 'done' : pendingStatus,
          resultSummary: `Generated ${sf.vectors_count || 0} golden vectors`,
        });
      }
    }
  } else if (blockId === 'block_rtl_coder') {
    for (const sf of subs) {
      if (sf.sv_path) {
        const svPass = Boolean((sf.sv_verified && sf.lint_clean && sf.synth_clean && Number(sf.latch_count ?? 0) === 0) || sf.quartus_verified);
        calls.push({
          tool: 'write_file',
          label: `Write RTL & TB · ${sf.name}`,
          argsSummary: `${sf.sv_path}, ${sf.tb_path || `tb/tb_${sf.name}.sv`}`,
          status: svPass ? 'done' : pendingStatus,
          resultSummary: `${sf.coding_attempts || 1} tries · ${sf.cells_total ?? 0} cells`,
        });
      }
    }
  } else if (blockId === 'block_eda_gates') {
    for (const sf of subs) {
      if (sf.lint_clean) calls.push({ tool: 'rtl_lint', label: `Verilator · ${sf.name}`, argsSummary: sf.sv_path || `rtl/${sf.name}.sv`, status: 'done', resultSummary: '0 warnings' });
      if (sf.sv_verified) calls.push({ tool: 'rtl_sim', label: `Icarus Sim · ${sf.name}`, argsSummary: sf.tb_path || `tb/tb_${sf.name}.sv`, status: 'done', resultSummary: `PASS ${sf.vectors_count || 0} vec` });
      if (sf.synth_clean) calls.push({ tool: 'yosys_synth', label: `Yosys 0-Latch · ${sf.name}`, argsSummary: `top="${sf.name}"`, status: sf.latch_count === 0 ? 'done' : 'error', resultSummary: `${sf.cells_total ?? 0} cells${sf.logic_depth != null ? `, depth=${sf.logic_depth}` : ''}, ${sf.latch_count ?? 0} latch` });
      if (sf.formal_verified) calls.push({ tool: 'rtl_formal_check', label: `Formal BMC · ${sf.name}`, argsSummary: `top="${sf.name}" depth=${sf.formal_depth ?? 10}`, status: 'done', resultSummary: 'Q.E.D. (Yosys EzSAT)' });
    }
  } else if (blockId === 'block_top_synth' && (ppaReport || quartusReport || state?.hls?.hls_verified)) {
    if (ppaReport || state?.hls?.hls_verified) {
      calls.push({
        tool: 'yosys_synth',
        label: TOOL_LABELS_VI.yosys_synth,
        argsSummary: `top="${state?.top_module || 'top'}"`,
        status: 'done',
        resultSummary: ppaReport
          ? `${ppaReport.top_stats?.cells_total ?? 0} cells, ${ppaReport.top_stats?.dff_count ?? 0} DFF, 0 latch`
          : 'Full-hierarchy 0-latch synthesis',
      });
    }
    if (quartusReport?.stats) {
      calls.push({
        tool: 'quartus_compile',
        label: TOOL_LABELS_VI.quartus_compile,
        argsSummary: `${quartusReport.family || 'Cyclone II'} ${quartusReport.device || 'EP2C35F672C6'} (${quartusReport.artifacts?.qpf || `${quartusReport.top_module}.qpf`})`,
        status: quartusReport.ok ? 'done' : 'error',
        resultSummary: `${quartusReport.stats.total_logic_elements ?? 0} LE, ${quartusReport.stats.total_registers ?? 0} Reg, ${quartusReport.stats.latch_count ?? 0} latch${quartusReport.artifacts?.vwf ? ` · VWF Sim ${quartusReport.sim_ok ? 'PASS' : 'FAIL'}` : ''}`,
      });
    }
  }
  return calls;
}

function calcModuleProgress(sf) {
  if (!sf) return 0;
  let score = 0;
  score += sf.pseudocode_verified ? 25 : sf.pseudocode_drafted ? 12 : 0;
  score += sf.python_verified ? 25 : 0;
  score += (sf.lint_clean && sf.sv_verified) || sf.quartus_verified ? 25 : (sf.lint_clean || sf.sv_verified ? 12 : 0);
  score += (sf.synth_clean || sf.quartus_verified) && sf.latch_count === 0 ? 25 : 0;
  return score;
}

function makeNode(id, base) {
  const c = FIXED_COORDS[id];
  return {
    id,
    x: c.x,
    y: c.y,
    width: c.w,
    height: c.h,
    portOffsetY: Math.round(c.h / 2),
    executorKind: 'subagent',
    checkpoints: [],
    ingredients: [],
    toolCalls: [],
    handoff: [],
    handoffNote: '',
    moduleItems: [],
    ...base,
  };
}

/**
 * Build the 100% invariant 5-Zone, 20-Block Spec2RTL+ Blueprint Graph.
 */
export function buildKitchenWorkflow(cwd, inputs = {}) {
  const resolvedCwd = cwd || process.cwd();
  const state = inputs.state || loadState(resolvedCwd);
  const lessons = Array.isArray(inputs.lessons) ? inputs.lessons : loadLessons(resolvedCwd);
  const specDir = path.join(resolvedCwd, STATE_DIR);
  const dictionary = inputs.dictionary !== undefined ? inputs.dictionary : readJsonSafe(path.join(specDir, 'info_dictionary.json'), null);
  const ppaReport = inputs.ppaReport !== undefined ? inputs.ppaReport : readJsonSafe(path.join(specDir, 'ppa_report.json'), null);
  const quartusReport = inputs.quartusReport !== undefined ? inputs.quartusReport : readJsonSafe(path.join(specDir, 'quartus_report.json'), null);
  const ingestedSpec = readJsonSafe(path.join(specDir, 'ingested_spec.json'), null);
  const activity = inputs.activity || readJsonSafe(path.join(specDir, 'kitchen_activity.json'), null);
  const decisionsTail = Array.isArray(inputs.decisionsTail) ? inputs.decisionsTail : [];
  const traceTail = Array.isArray(inputs.traceTail) ? inputs.traceTail : [];

  const subs = state?.subfunctions || [];
  const dictEntries = normalizeDictEntries(dictionary);
  const dictByName = new Map(dictEntries.map((d) => [d.name, d]));
  const maxWave = subs.reduce((m, s) => Math.max(m, Number(s.wave ?? 0)), 0);
  const waveCols = subs.length > 0 ? maxWave + 1 : 0;
  const w0Count = subs.filter((s) => Number(s.wave ?? 0) === 0).length;
  const w1PlusCount = subs.length - w0Count;
  const liveStations = activity?.stations || {};
  const hasActiveAgent = Boolean(activity?.hasActiveAgent);
  const verdictObj = computeWorkflowVerdict(state, {
    hasActiveAgent,
    isNoWorkspace: Boolean(inputs.isNoWorkspace),
    quartusReport,
    ppaReport,
  });
  const isCompleted = verdictObj.verdict === 'pass' || (state?.phase === PHASES.COMPLETED && !hasActiveAgent);
  const stoppedStatus = verdictObj.verdict === 'fail' ? 'error' : 'warning';
  const callOpts = { hasActiveAgent, stoppedStatus };
  const mergeOpts = { isCompleted, hasActiveAgent, nowMs: Date.now(), cwd: resolvedCwd };
  const mergeLive = (baseNode, liveStation = null) => mergeStationTelemetry(baseNode, liveStation, mergeOpts);

  // Decision telemetry
  const d1Decisions = decisionsTail.filter((d) => d.kind === 'D1_subfunction_profile');
  const d2Decisions = decisionsTail.filter((d) => d.kind === 'D2_failure_category');
  const d3Decisions = decisionsTail.filter((d) => d.kind === 'D3_reflection_route');
  const d4Decisions = decisionsTail.filter((d) => d.kind === 'D4_next_preset');
  const lastD2 = d2Decisions[d2Decisions.length - 1] || null;
  const lastD3 = d3Decisions[d3Decisions.length - 1] || null;

  // ── ZONE 1: SPEC UNDERSTANDING & CONTRACT LOCK ────────────────────────────────
  const ingestDone = Boolean(state?.artifacts?.ingested_ready || state?.artifacts?.summaries_ready);
  const ingestRunning = Boolean(hasActiveAgent && !ingestDone && (liveStations.block_ingest?.status === 'running' || (state?.phase === PHASES.STAGE0_INGEST && state?.spec_path)));
  const ingestStopped = Boolean(!hasActiveAgent && !ingestDone && verdictObj.pipelineStarted && state?.phase === PHASES.STAGE0_INGEST);
  const nIngest = mergeLive(makeNode('block_ingest', {
    zoneId: 'zone_understand',
    stepLabel: 'Zone 1 · Stage 0',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: 'rtl-orchestrator',
    title: 'Spec Ingest',
    subtitle: 'rtl-orchestrator · spec_ingest',
    status: ingestDone ? 'done' : ingestRunning ? 'running' : ingestStopped ? stoppedStatus : 'idle',
    progressPct: ingestDone ? 100 : ingestRunning || ingestStopped ? 45 : 0,
    chefPreset: 'rtl-orchestrator',
    chefLabel: ROLE_LABELS_VI['rtl-orchestrator'],
    checkpoints: [
      { label: 'Load SPEC', ok: Boolean(state?.spec_path), state: state?.spec_path ? 'done' : 'idle' },
      { label: 'spec_ingest', ok: Boolean(state?.artifacts?.ingested_ready), state: state?.artifacts?.ingested_ready ? 'done' : ingestStopped ? stoppedStatus : 'idle' },
    ],
    metricText: ingestedSpec?.line_count ? `${ingestedSpec.line_count} lines · ${ingestedSpec.table_count || 0} tbl` : state?.spec_path || 'Awaiting SPEC',
    ingredients: [
      state?.spec_path ? `Spec file: ${state.spec_path}` : 'No SPEC file selected',
      `Workspace: ${path.basename(resolvedCwd)}`,
    ],
    thinkingNote: ingestedSpec
      ? `Extracted ${ingestedSpec.headings?.length ?? 0} sections, ${ingestedSpec.table_count ?? 0} tables, ${ingestedSpec.width_signals?.length ?? 0} bit-width signals.`
      : 'Reads PDF/Markdown spec, extracts register tables, bit-widths, and clock/reset hints into .spec2rtl/ingested_spec.json.',
    toolCalls: deriveBlockToolCalls('block_ingest', subs, state, ppaReport, null, callOpts),
    handoff: [state?.artifacts?.ingested_ready ? '.spec2rtl/ingested_spec.json' : 'No ingested spec yet'],
    handoffNote: state?.artifacts?.ingested_ready ? 'Passed structured spec to Understand & DAG.' : '',
  }), liveStations.block_ingest || liveStations.station_ingest);

  const planDone = Boolean(state?.artifacts?.plan_ready && subs.length > 0);
  const decomposeStopped = Boolean(!hasActiveAgent && ingestDone && !planDone && verdictObj.pipelineStarted);
  const summariesExcerpt = readTextExcerpt(path.join(specDir, 'summaries.md'), 600);
  const nDecompose = mergeLive(makeNode('block_decompose', {
    zoneId: 'zone_understand',
    stepLabel: 'Zone 1 · Stage 1',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: 'spec-architect',
    title: 'Understand & DAG',
    subtitle: 'spec-architect · D1 Profile',
    status: planDone ? 'done' : hasActiveAgent && state?.phase === PHASES.UNDERSTANDING ? 'running' : decomposeStopped ? stoppedStatus : 'idle',
    progressPct: planDone ? 100 : state?.artifacts?.summaries_ready ? 55 : 0,
    chefPreset: 'spec-architect',
    chefLabel: ROLE_LABELS_VI['spec-architect'],
    checkpoints: [
      { label: 'summaries.md', ok: Boolean(state?.artifacts?.summaries_ready), state: state?.artifacts?.summaries_ready ? 'done' : 'idle' },
      { label: 'plan.json DAG', ok: planDone, state: planDone ? 'done' : decomposeStopped ? stoppedStatus : 'idle' },
    ],
    metricText: subs.length > 0 ? `${subs.length} mod · ${waveCols} Wave` : 'Decompose DAG',
    ingredients: ['.spec2rtl/ingested_spec.json', `D1 Router (${d1Decisions.length} decisions)`],
    thinkingNote: summariesExcerpt || (d1Decisions.length > 0
      ? `D1 classification: ${d1Decisions.map((d) => `${d.choice} (${d.driver})`).join(', ')}`
      : 'Summarizes spec chapters and decomposes subfunctions with `calls` dependencies for Wave scheduling.'),
    toolCalls: deriveBlockToolCalls('block_decompose', subs, state, ppaReport, null, callOpts),
    handoff: planDone ? [`.spec2rtl/plan.json (${subs.length} mod, ${waveCols} Wave)`, '.spec2rtl/summaries.md'] : ['Awaiting plan.json'],
    moduleItems: subs.map((sf) => ({
      name: sf.name,
      wave: sf.wave ?? 0,
      status: planDone ? 'done' : 'idle',
      summary: `Wave ${sf.wave ?? 0} · ${ARCH_PROFILE_VI[sf.arch_profile] || sf.arch_profile || 'module'}`,
      thinkingNote: `calls=[${(sf.calls || []).join(', ') || 'none'}] · profile=${sf.arch_profile || '-'}`,
      toolCalls: deriveBlockToolCalls('block_decompose', [sf], state, ppaReport, null, callOpts),
    })),
  }), liveStations.block_decompose);

  const dictDone = Boolean(state?.artifacts?.dictionary_verified);
  const dictStopped = Boolean(!hasActiveAgent && planDone && !dictDone && verdictObj.pipelineStarted);
  const nDict = mergeLive(makeNode('block_dict', {
    zoneId: 'zone_understand',
    stepLabel: 'Zone 1 · Propose-Verify',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: 'spec-verifier',
    title: 'Info Dictionary',
    subtitle: 'spec-architect ↔ spec_verify',
    status: dictDone ? 'done' : hasActiveAgent && state?.artifacts?.dictionary_ready ? 'running' : dictStopped ? stoppedStatus : 'idle',
    progressPct: dictDone ? 100 : state?.artifacts?.dictionary_ready ? 60 : 0,
    chefPreset: 'spec-verifier',
    chefLabel: ROLE_LABELS_VI['spec-verifier'],
    checkpoints: [
      { label: 'Pinout JSON', ok: Boolean(state?.artifacts?.dictionary_ready), state: state?.artifacts?.dictionary_ready ? 'done' : 'idle' },
      { label: 'spec_verify', ok: dictDone, state: dictDone ? 'done' : dictStopped ? stoppedStatus : 'idle' },
    ],
    metricText: dictEntries.length > 0 ? `${dictEntries.length} pinouts` : 'Verify I/O',
    ingredients: ['.spec2rtl/plan.json', '.spec2rtl/summaries.md'],
    thinkingNote: 'Independently verifies port names, bit-widths, clock_domain, reset_polarity, and latency_cycles; rejects TBD/TODO placeholders.',
    toolCalls: deriveBlockToolCalls('block_dict', subs, state, ppaReport, null, callOpts),
    handoff: dictDone ? [`.spec2rtl/info_dictionary.json (${dictEntries.length} entries)`] : ['Awaiting spec_verify PASS'],
    moduleItems: subs.map((sf) => {
      const de = dictByName.get(sf.name);
      return {
        name: sf.name,
        wave: sf.wave ?? 0,
        status: dictDone ? 'done' : 'idle',
        summary: de ? `${de.inputs?.length || 0} in / ${de.outputs?.length || 0} out` : 'Awaiting pinout',
        thinkingNote: de ? `IN(${formatPortList(de.inputs)}) -> OUT(${formatPortList(de.outputs)})\nclk=${de.clock_domain || 'none'} · rst=${de.reset_polarity || 'none'} · lat=${de.latency_cycles ?? 0}` : 'No pinout yet.',
        toolCalls: deriveBlockToolCalls('block_dict', [sf], state, ppaReport, null, callOpts),
      };
    }),
  }), liveStations.block_dict || liveStations.station_contract);

  const contractDone = Boolean(state?.contract_locked);
  const nContractLock = mergeLive(makeNode('block_contract_lock', {
    zoneId: 'zone_understand',
    stepLabel: 'DSH Layer 1 · Pinned',
    kind: 'guard',
    executorKind: 'guard',
    executorBadge: 'systemPrompt.context',
    title: 'Contract Lock',
    subtitle: 'systemPrompt.section · pinned',
    status: contractDone ? 'done' : 'idle',
    progressPct: contractDone ? 100 : 0,
    chefPreset: 'spec-architect',
    chefLabel: 'Pinned Hardware Contract',
    checkpoints: [
      { label: 'Compaction-Safe', ok: contractDone, state: contractDone ? 'done' : 'idle' },
      { label: 'Prefix Cache', ok: contractDone, state: contractDone ? 'done' : 'idle' },
    ],
    metricText: contractDone ? `${dictEntries.length} pinned` : 'Awaiting lock',
    ingredients: ['.spec2rtl/info_dictionary.json'],
    thinkingNote: 'Pins all verified module signatures into `ctx.systemPrompt.context({ name: "spec2rtl:contract", interpolate: false })` so they survive compaction and prevent Top-Level port drift.',
    toolCalls: contractDone
      ? [{
          tool: 'systemPrompt.context',
          label: 'Pin Module Signatures',
          argsSummary: 'spec2rtl:contract (interpolate: false)',
          status: 'done',
          resultSummary: `Pinned ${dictEntries.length} module contracts (compaction-safe)`,
        }]
      : [],
    handoff: contractDone ? ['Pinned contract injected to all subagents'] : ['Contract not published yet'],
  }), liveStations.block_contract_lock);

  // ── ZONE 2A: WAVE SCHEDULER & FREEZE GUARD ────────────────────────────────────
  const waveReady = contractDone && subs.length > 0;
  const nWaveSched = mergeLive(makeNode('block_wave_sched', {
    zoneId: 'zone_wave',
    stepLabel: 'Zone 2A · DAG Scheduler',
    kind: 'stage',
    executorKind: 'scheduler',
    executorBadge: 'wave-dag + auto-rag',
    title: 'Wave Scheduler',
    subtitle: 'W0 parallel → W1..N · Auto-RAG',
    status: waveReady ? 'done' : hasActiveAgent && contractDone ? 'running' : 'idle',
    progressPct: waveReady ? 100 : contractDone ? 50 : 0,
    chefPreset: 'rtl-orchestrator',
    chefLabel: 'DAG & Auto-RAG Scheduler',
    checkpoints: [
      { label: 'Wave 0 Parallel', ok: w0Count > 0 && waveReady, state: waveReady ? 'done' : 'idle' },
      { label: 'Auto-RAG <=1.2s', ok: waveReady, state: waveReady ? 'done' : 'idle' },
    ],
    metricText: subs.length > 0 ? `W0:${w0Count} · W1+:${w1PlusCount}` : 'No waves yet',
    ingredients: ['Pinned Contract', '.spec2rtl/plan.json (DAG)', `D4 Preset Router (${d4Decisions.length})`],
    thinkingNote: `Wave 0 (${w0Count} leaf) runs in parallel with fresh subagent context; Wave 1+ (${w1PlusCount} caller) unlocks after all callees PASS.`,
    toolCalls: [
      ...(waveReady ? deriveBlockToolCalls('block_wave_sched', subs, state, ppaReport, null, callOpts) : []),
      ...d4Decisions.slice(-4).map((d) => ({
        tool: 'D4_next_preset',
        label: 'Route Sub-Agent Preset',
        argsSummary: d.driver,
        status: d.abstained ? 'warning' : 'done',
        resultSummary: `${d.choice} (${Math.round((d.confidence || 0) * 100)}%)`,
      })),
    ],
    handoff: subs.map((s) => `W${s.wave ?? 0}: ${s.name}`),
    moduleItems: subs.map((sf) => ({
      name: sf.name,
      wave: sf.wave ?? 0,
      status: (sf.synth_clean && sf.sv_verified) || sf.quartus_verified ? 'done' : contractDone ? 'partial' : 'idle',
      summary: `Wave ${sf.wave ?? 0} · calls=${(sf.calls || []).length}`,
      thinkingNote: `Dependencies: ${(sf.calls || []).join(', ') || 'Leaf (Wave 0)'}`,
      toolCalls: deriveBlockToolCalls('block_wave_sched', [sf], state, ppaReport, null, callOpts),
    })),
  }), liveStations.block_wave_sched);
  if (waveReady && !hasActiveAgent) nWaveSched.status = 'done';

  const frozenCount = subs.filter((s) => s.python_verified).length + subs.filter((s) => (s.synth_clean || s.quartus_verified) && s.latch_count === 0 && (s.sv_verified || s.quartus_verified)).length;
  const freezeTraceEvents = traceTail
    .filter((tr) => tr?.event === 'PreToolUse' || tr?.event === 'PreToolUse_Deny' || tr?.decision === 'deny')
    .slice(-4)
    .map((tr) => ({
      tool: tr.toolName || 'ctx.tools.guard',
      label: tr.decision === 'deny' ? 'Blocked Mutation' : 'Guard Check PASS',
      argsSummary: tr.active || tr.phase || 'monotonic-lock',
      status: tr.decision === 'deny' ? 'warning' : 'done',
      resultSummary: tr.reason || 'Role & freeze boundary verified',
    }));
  const nFreezeGuard = mergeLive(makeNode('block_freeze_guard', {
    zoneId: 'zone_wave',
    stepLabel: 'DSH Layer 2 · Monotonic',
    kind: 'guard',
    executorKind: 'guard',
    executorBadge: 'ctx.tools.guard',
    title: 'Freeze Guard',
    subtitle: 'ctx.tools.guard() · pass lock',
    status: frozenCount > 0 ? 'done' : contractDone ? 'partial' : 'idle',
    progressPct: subs.length > 0 ? Math.min(100, Math.round((frozenCount / (subs.length * 2)) * 100)) : 0,
    chefPreset: 'rtl-orchestrator',
    chefLabel: 'Monotonic Artifact Guard',
    checkpoints: [
      { label: 'Lock golden/', ok: subs.some((s) => s.python_verified), state: subs.some((s) => s.python_verified) ? 'done' : 'idle' },
      { label: 'Lock PASS RTL', ok: subs.some((s) => s.synth_clean || s.quartus_verified), state: subs.some((s) => s.synth_clean || s.quartus_verified) ? 'done' : 'idle' },
    ],
    metricText: `${frozenCount} locked`,
    ingredients: ['evaluatePreToolGateSync()', 'child.ctx.tools.restrict()'],
    thinkingNote: 'Blocks overwrites on .spec2rtl/golden/* and verified RTL modules while enforcing role write boundaries (only rtl-workhorse may write rtl/*.sv).',
    toolCalls: [
      ...freezeTraceEvents,
      ...(contractDone || frozenCount > 0
        ? [{
            tool: 'ctx.tools.guard',
            label: 'Monotonic Write Lock',
            argsSummary: 'golden/* · verified rtl/*',
            status: frozenCount > 0 ? 'done' : hasActiveAgent ? 'running' : 'standby',
            resultSummary: `Protecting ${frozenCount} verified artifacts`,
          }]
        : []),
    ],
    handoff: ['Monotonic role & freeze protection active'],
  }), liveStations.block_freeze_guard);

  // ── ZONE 2B: PROGRESSIVE CODING & 3-GATE VERIFICATION ─────────────────────────
  const pseudoDone = subs.filter((s) => s.pseudocode_verified).length;
  const pseudoDraft = subs.filter((s) => s.pseudocode_drafted).length;
  const pseudoBypassed = subs.filter((s) => Boolean(s.pseudocode_bypassed)).length;
  const allPseudoBypassed = subs.length > 0 && pseudoBypassed === subs.length && pseudoDraft === 0;
  const pseudoRunning = hasActiveAgent && subs.length > 0 && state?.phase === PHASES.CODING && subs.some((s) => s.name === state?.active_subfunction && !s.pseudocode_verified);
  const pseudoStopped = Boolean(!hasActiveAgent && contractDone && subs.length > 0 && pseudoDone < subs.length);
  const nPseudo = mergeLive(makeNode('block_pseudo', {
    zoneId: 'zone_coding',
    stepLabel: 'Zone 2B · Stage 2.1',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: allPseudoBypassed ? 'fast-path' : 'pseudo-coder',
    title: 'Pseudocode',
    subtitle: allPseudoBypassed ? 'fast-path · bypassed (comb)' : 'pseudo-coder · spec_verify',
    status: subs.length === 0 ? 'idle' : allPseudoBypassed ? 'standby' : pseudoDone === subs.length ? 'done' : pseudoRunning ? 'running' : pseudoStopped ? stoppedStatus : pseudoDraft > 0 ? 'partial' : 'idle',
    progressPct: subs.length === 0 ? 0 : allPseudoBypassed ? 100 : Math.round(((pseudoDone + (pseudoDraft - pseudoDone) * 0.5) / subs.length) * 100),
    chefPreset: 'pseudo-coder',
    chefLabel: ROLE_LABELS_VI['pseudo-coder'],
    checkpoints: allPseudoBypassed
      ? [{ label: 'Fast-Path Bypass', ok: true, state: 'standby' }]
      : [
          { label: '.md drafted', ok: subs.length > 0 && (pseudoDraft + pseudoBypassed) >= subs.length, state: pseudoDraft > 0 ? 'done' : pseudoBypassed > 0 ? 'standby' : 'idle' },
          { label: 'spec_verify', ok: subs.length > 0 && pseudoDone === subs.length, state: pseudoDone === subs.length && subs.length > 0 ? 'done' : pseudoRunning ? 'running' : pseudoStopped ? stoppedStatus : 'idle' },
        ],
    metricText: allPseudoBypassed
      ? 'Bypassed (fast-path)'
      : subs.length > 0
        ? (pseudoBypassed > 0 ? `${pseudoDone}/${subs.length} (${pseudoBypassed} bypass)` : `${pseudoDone}/${subs.length} md`)
        : '0 modules',
    ingredients: ['Pinned Contract', 'Wave DAG order'],
    thinkingNote: allPseudoBypassed
      ? 'Adaptive Fast-Path: pure 0-cycle combinational module(s) bypassed .md pseudocode and moved directly to Python Golden + RTL.'
      : 'Specifies registers, cycle latency, and FSM transitions explicitly in `.spec2rtl/pseudocode/<mod>.md` (0-cycle comb_logic modules bypass automatically).',
    toolCalls: deriveBlockToolCalls('block_pseudo', subs, state, ppaReport, null, callOpts),
    handoff: subs.map((s) => (s.pseudocode_bypassed && !s.pseudocode_drafted ? `${s.name}: bypassed (comb_logic)` : (s.pseudocode_path || `.spec2rtl/pseudocode/${s.name}.md`))),
    moduleItems: subs.map((sf) => ({
      name: sf.name,
      wave: sf.wave ?? 0,
      status: sf.pseudocode_bypassed && !sf.pseudocode_drafted ? 'standby' : sf.pseudocode_verified ? 'done' : sf.pseudocode_drafted ? (hasActiveAgent ? 'running' : stoppedStatus) : 'idle',
      summary: sf.pseudocode_bypassed && !sf.pseudocode_drafted ? 'Bypassed (comb)' : sf.pseudocode_verified ? 'Verified' : 'Pending',
      thinkingNote: sf.pseudocode_bypassed && !sf.pseudocode_drafted
        ? '0-cycle combinational logic: adaptive fast-path bypassed .md pseudocode.'
        : readTextExcerpt(path.join(resolvedCwd, sf.pseudocode_path || `${STATE_DIR}/pseudocode/${sf.name}.md`), 720) || 'No content yet.',
      toolCalls: deriveBlockToolCalls('block_pseudo', [sf], state, ppaReport, null, callOpts),
    })),
  }), liveStations.block_pseudo || liveStations.station_pseudo);

  const pyDone = subs.filter((s) => s.python_verified).length;
  const totalVec = subs.reduce((acc, s) => acc + Number(s.vectors_count || 0), 0);
  const pyRunning = hasActiveAgent && subs.length > 0 && state?.phase === PHASES.CODING && subs.some((s) => s.name === state?.active_subfunction && s.pseudocode_verified && !s.python_verified);
  const pyStopped = Boolean(!hasActiveAgent && contractDone && subs.length > 0 && pseudoDone === subs.length && pyDone < subs.length);
  const nPython = mergeLive(makeNode('block_python', {
    zoneId: 'zone_coding',
    stepLabel: 'Zone 2B · Stage 2.2',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: 'python-golden-coder',
    title: 'Python Golden',
    subtitle: 'python-golden-coder · pytest',
    status: subs.length === 0 ? 'idle' : pyDone === subs.length ? 'done' : pyRunning ? 'running' : pyStopped ? stoppedStatus : pyDone > 0 ? 'partial' : 'idle',
    progressPct: subs.length === 0 ? 0 : Math.round((pyDone / subs.length) * 100),
    chefPreset: 'python-golden-coder',
    chefLabel: ROLE_LABELS_VI['python-golden-coder'],
    checkpoints: [
      { label: 'Golden PY', ok: subs.length > 0 && pyDone === subs.length, state: pyDone === subs.length && subs.length > 0 ? 'done' : pyRunning ? 'running' : pyStopped ? stoppedStatus : 'idle' },
      { label: 'Vectors JSON', ok: totalVec > 0 && pyDone === subs.length, state: pyDone > 0 ? 'done' : 'idle' },
    ],
    metricText: totalVec > 0 ? `${totalVec} vec · ${pyDone}/${subs.length}` : '0 vectors',
    ingredients: subs.length > 0 && subs.length <= 6
      ? subs.map((s) => s.pseudocode_path || `.spec2rtl/pseudocode/${s.name}.md`)
      : ['.spec2rtl/pseudocode/*.md'],
    thinkingNote: `Generates bit-accurate reference models and exports ${totalVec} golden vectors as ground truth.`,
    toolCalls: deriveBlockToolCalls('block_python', subs, state, ppaReport, null, callOpts),
    handoff: subs
      .filter((s) => s.python_verified)
      .map((s) => `${s.vectors_path || `.spec2rtl/golden/${s.name}_vectors.json`} (${s.vectors_count || 0} vec)`),
    moduleItems: subs.map((sf) => ({
      name: sf.name,
      wave: sf.wave ?? 0,
      status: sf.python_verified ? 'done' : pyStopped && sf.pseudocode_verified ? stoppedStatus : 'idle',
      summary: sf.python_verified ? `${sf.vectors_count || 0} vectors` : 'Awaiting Python',
      thinkingNote: sf.vectors_path || `.spec2rtl/golden/${sf.name}_vectors.json`,
      toolCalls: deriveBlockToolCalls('block_python', [sf], state, ppaReport, null, callOpts),
    })),
  }), liveStations.block_python || liveStations.station_python);

  const svDone = subs.filter((s) => Boolean(s.sv_path)).length;
  const rtlDone = subs.filter((s) => (s.lint_clean && s.sv_verified && s.synth_clean && s.latch_count === 0) || (s.quartus_verified && s.latch_count === 0)).length;
  const hasLatchErr = subs.some((s) => Number(s.latch_count ?? 0) > 0);
  const rtlRunning = hasActiveAgent && subs.length > 0 && state?.phase === PHASES.CODING && contractDone && rtlDone < subs.length && !pyRunning && !pseudoRunning;
  const rtlStopped = Boolean(!hasActiveAgent && contractDone && subs.length > 0 && pyDone === subs.length && rtlDone < subs.length);
  const nRtlCoder = mergeLive(makeNode('block_rtl_coder', {
    zoneId: 'zone_coding',
    stepLabel: 'Zone 2B · Stage 2.3',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: 'rtl-workhorse',
    title: 'SystemVerilog',
    subtitle: 'rtl-workhorse · rtl/*.sv',
    status: hasLatchErr ? 'error' : subs.length === 0 ? 'idle' : rtlDone === subs.length ? 'done' : rtlRunning ? 'running' : rtlStopped ? stoppedStatus : svDone > 0 ? 'partial' : 'idle',
    progressPct: subs.length === 0 ? 0 : Math.round((svDone / subs.length) * 100),
    chefPreset: 'rtl-workhorse',
    chefLabel: ROLE_LABELS_VI['rtl-workhorse'],
    checkpoints: [
      { label: 'rtl/*.sv', ok: subs.length > 0 && svDone === subs.length, state: svDone === subs.length && subs.length > 0 ? 'done' : rtlRunning ? 'running' : rtlStopped ? stoppedStatus : 'idle' },
      { label: 'tb/tb_*.sv', ok: subs.length > 0 && subs.every((s) => s.sv_verified || s.quartus_verified), state: rtlDone === subs.length && subs.length > 0 ? 'done' : rtlRunning ? 'running' : rtlStopped ? stoppedStatus : 'idle' },
    ],
    metricText: subs.length > 0 ? `${svDone}/${subs.length} .sv` : '0 .sv files',
    ingredients: subs.length > 0 && subs.length <= 4
      ? [...subs.map((s) => s.vectors_path || `.spec2rtl/golden/${s.name}_vectors.json`), 'Pinned Contract']
      : [`${totalVec} golden vectors`, 'Pinned Contract'],
    thinkingNote: 'Generates synthesizable SystemVerilog (IEEE 1800-2017) and cycle-accurate testbenches.',
    toolCalls: deriveBlockToolCalls('block_rtl_coder', subs, state, ppaReport, null, callOpts),
    handoff: subs.filter((s) => s.sv_path).map((s) => s.sv_path),
    moduleItems: subs.map((sf) => ({
      name: sf.name,
      wave: sf.wave ?? 0,
      status: Number(sf.latch_count ?? 0) > 0 ? 'error' : (sf.sv_verified || sf.quartus_verified) ? 'done' : rtlStopped ? stoppedStatus : 'idle',
      summary: `${sf.sv_path || `rtl/${sf.name}.sv`}`,
      thinkingNote: `Attempts: ${sf.coding_attempts || 0} · Retries: ${sf.local_retries || 0}`,
      toolCalls: deriveBlockToolCalls('block_rtl_coder', [sf], state, ppaReport, null, callOpts),
    })),
  }), liveStations.block_rtl_coder || liveStations.station_rtl);

  const rtlPct = subs.length === 0
    ? 0
    : Math.round(subs.reduce((acc, s) => acc + (s.lint_clean ? 33 : 0) + (s.sv_verified ? 33 : 0) + ((s.synth_clean || s.quartus_verified) && s.latch_count === 0 ? 34 : 0), 0) / subs.length);
  const totalRollbacks = subs.reduce((acc, s) => acc + Number(s.rollback_count || 0), 0);
  const anyFormal = subs.some((s) => Boolean(s.formal_verified));
  const anyCheckpoints = subs.some((s) => Boolean(s.best_checkpoint));
  const nEdaGates = mergeLive(makeNode('block_eda_gates', {
    zoneId: 'zone_coding',
    stepLabel: 'DSH Layer 3 · post-execute',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: anyFormal ? 'rtl-workhorse · 4-gate' : 'rtl-workhorse · 3-gate',
    title: '3-Gate EDA',
    subtitle: 'lint · sim · synth · checkpoint',
    status: hasLatchErr ? 'error' : subs.length === 0 ? 'idle' : rtlDone === subs.length ? 'done' : rtlRunning ? 'running' : rtlStopped ? stoppedStatus : 'idle',
    progressPct: rtlPct,
    chefPreset: 'rtl-workhorse',
    chefLabel: '3-Gate EDA Verifier',
    checkpoints: [
      { label: 'Verilator Lint', ok: subs.length > 0 && subs.every((s) => s.lint_clean), state: subs.length > 0 && subs.every((s) => s.lint_clean) ? 'done' : rtlRunning ? 'running' : rtlStopped ? stoppedStatus : 'idle' },
      { label: 'Icarus Sim', ok: subs.length > 0 && subs.every((s) => s.sv_verified), state: subs.length > 0 && subs.every((s) => s.sv_verified) ? 'done' : rtlRunning ? 'running' : rtlStopped ? stoppedStatus : 'idle' },
      { label: 'Yosys 0-Latch', ok: subs.length > 0 && subs.every((s) => (s.synth_clean || s.quartus_verified) && s.latch_count === 0), state: hasLatchErr ? 'error' : subs.length > 0 && subs.every((s) => (s.synth_clean || s.quartus_verified) && s.latch_count === 0) ? 'done' : rtlStopped ? stoppedStatus : 'idle' },
      { label: anyFormal ? 'Formal BMC' : 'Best-CP Guard', ok: anyFormal || anyCheckpoints, state: anyFormal || anyCheckpoints ? 'done' : 'standby' },
    ],
    metricText: subs.length > 0
      ? `${rtlDone}/${subs.length} 0-Latch${totalRollbacks > 0 ? ` · ${totalRollbacks} rb` : ''}`
      : 'Verilator+Icarus+Yosys',
    ingredients: subs.length > 0 && subs.length <= 4
      ? [...subs.map((s) => s.sv_path || `rtl/${s.name}.sv`), ...subs.slice(0, 2).map((s) => s.tb_path || `tb/tb_${s.name}.sv`), 'post-execute auto-trigger']
      : ['rtl/*.sv', 'tb/tb_*.sv', 'post-execute auto-trigger'],
    thinkingNote: 'Auto-triggered via `tools/post-execute` on `.sv` save: Verilator Lint -> Icarus Sim -> Yosys 0-Latch.',
    toolCalls: deriveBlockToolCalls('block_eda_gates', subs, state, ppaReport, null, callOpts),
    handoff: subs.map((s) => `${s.name}: ${s.cells_total ?? 0}c / ${s.latch_count ?? 0}L`),
    moduleItems: subs.map((sf) => ({
      name: sf.name,
      wave: sf.wave ?? 0,
      status: Number(sf.latch_count ?? 0) > 0 ? 'error' : ((sf.synth_clean || sf.quartus_verified) && sf.latch_count === 0 && (sf.sv_verified || sf.quartus_verified)) ? 'done' : rtlStopped ? stoppedStatus : 'idle',
      summary: `${sf.cells_total ?? 0} cells · ${sf.dff_count ?? 0} DFF · ${sf.latch_count ?? 0} latch`,
      thinkingNote: `Lint=${sf.lint_clean} · Sim=${sf.sv_verified} · Yosys=${sf.synth_clean}`,
      toolCalls: deriveBlockToolCalls('block_eda_gates', [sf], state, ppaReport, null, callOpts),
    })),
  }), liveStations.block_eda_gates);

  const totalRetries = subs.reduce((acc, s) => acc + Number(s.local_retries || 0), 0);
  const hadHistoricalReflection = totalRetries > 0 || lessons.length > 0 || d2Decisions.length > 0 || d3Decisions.length > 0;
  const activeReflectionError = !isCompleted && (state?.phase === PHASES.REFLECTION || Boolean(state?.reflection?.awaiting_human) || verdictObj.verdict === 'fail');
  const hasReflectionErrors = activeReflectionError || hadHistoricalReflection;
  const nPromptOpt = mergeLive(makeNode('block_prompt_opt', {
    zoneId: 'zone_coding',
    stepLabel: 'Zone 2B · Optimizer',
    kind: hasReflectionErrors ? 'stage' : 'reflection',
    executorKind: 'scheduler',
    executorBadge: 'lesson-injector',
    title: 'Prompt Optimizer',
    subtitle: 'prompt_lessons.json · AST patch',
    status: lessons.length > 0 ? 'done' : 'standby',
    progressPct: lessons.length > 0 ? 100 : null,
    chefPreset: 'rtl-orchestrator',
    chefLabel: 'Failure Lesson Injector',
    checkpoints: [
      { label: 'Record Lessons', ok: lessons.length > 0, state: lessons.length > 0 ? 'done' : 'standby' },
    ],
    metricText: lessons.length > 0 ? `${lessons.length} lessons` : 'Standby',
    ingredients: ['EDA Failure Logs', '.spec2rtl/prompt_lessons.json'],
    thinkingNote: lessons.length > 0
      ? lessons.slice(-3).map((l) => `[${l.subfunction}] ${l.category}: ${l.hint}`).join('\n')
      : 'Distills 3-Gate failure diagnostics and injects `additionalContext` for targeted local patching.',
    toolCalls: lessons.slice(-6).map((l) => ({
      tool: 'lesson_inject',
      label: `Hint · ${l.subfunction || 'module'}`,
      argsSummary: l.category || 'eda_fix',
      status: 'done',
      resultSummary: l.hint,
    })),
    handoff: lessons.slice(-3).map((l) => l.hint),
  }), liveStations.block_prompt_opt);

  const stopBlocks = Number(state?.reflection?.stop_block_count || 0);
  const stopTraceEvents = traceTail
    .filter((tr) => tr?.event === 'Stop' || tr?.event === 'Stop_Block')
    .slice(-3)
    .map((tr) => ({
      tool: 'agent/turn-stopping',
      label: tr.decision === 'block' ? 'Blocked Early Stop' : 'Stop Allowed',
      argsSummary: tr.phase || 'coding',
      status: tr.decision === 'block' ? 'warning' : 'done',
      resultSummary: tr.reason || '3-Gate completion check evaluated',
    }));
  const nTurnGuard = mergeLive(makeNode('block_turn_guard', {
    zoneId: 'zone_coding',
    stepLabel: 'DSH Layer 4 · turn-stopping',
    kind: 'guard',
    executorKind: 'guard',
    executorBadge: 'agent/turn-stopping',
    title: 'Turn-Stop Guard',
    subtitle: 'agent.steer() · anti-early-stop',
    status: rtlDone === subs.length && subs.length > 0 ? 'done' : stopBlocks > 0 ? 'warning' : 'standby',
    progressPct: rtlDone === subs.length && subs.length > 0 ? 100 : null,
    chefPreset: 'rtl-orchestrator',
    chefLabel: '3-Gate Completion Guard',
    checkpoints: [
      { label: '3-Gate Done', ok: subs.length > 0 && rtlDone === subs.length, state: subs.length > 0 && rtlDone === subs.length ? 'done' : stopBlocks > 0 ? 'warning' : 'idle' },
    ],
    metricText: `${stopBlocks} blocks`,
    ingredients: ['agent/turn-stopping listener', `max_stop_blocks=${state?.reflection?.max_stop_blocks ?? 4}`],
    thinkingNote: 'Calls `agent.steer()` to keep fixing if the agent tries to stop before all modules pass Verilator, Icarus Sim, and Yosys 0-Latch.',
    toolCalls: [
      ...stopTraceEvents,
      ...(subs.length > 0 || stopBlocks > 0
        ? [{
            tool: 'agent/turn-stopping',
            label: '3-Gate Exit Check',
            argsSummary: `stop_blocks=${stopBlocks}/${state?.reflection?.max_stop_blocks ?? 4}`,
            status: rtlDone === subs.length && subs.length > 0 ? 'done' : stopBlocks > 0 ? 'warning' : 'standby',
            resultSummary: rtlDone === subs.length && subs.length > 0
              ? '100% modules 0-Latch PASS -> concludeTurn() unlocked'
              : `Blocked early stop ${stopBlocks}x`,
          }]
        : []),
    ],
    handoff: ['Unlocks concludeTurn() only when 100% modules PASS'],
  }), liveStations.block_turn_guard);

  // ── ZONE 4: TOP SYNTHESIS & SIGNOFF ──────────────────────────────────────────
  const signoffDone = Boolean((state?.phase === PHASES.COMPLETED && (state?.hls?.hls_verified || (subs.length > 0 && rtlDone === subs.length))) || (subs.length === 0 && quartusReport?.ok));
  const allSubsSynth = subs.length > 0 && subs.every((s) => (s.synth_clean || s.quartus_verified) && s.latch_count === 0);
  const q2VerifiedCount = subs.filter((s) => Boolean(s.quartus_verified)).length;
  const q2Stats = quartusReport?.stats || null;
  const flow = resolveTargetFlow(state?.target_flow);
  const topSynthStatus = signoffDone
    ? 'done'
    : hasActiveAgent && state?.phase === PHASES.SYNTHESIS_SIGNOFF
      ? 'running'
      : !hasActiveAgent && state?.phase === PHASES.SYNTHESIS_SIGNOFF
        ? stoppedStatus
        : q2VerifiedCount > 0 || Boolean(ppaReport) || Boolean(quartusReport?.ok)
          ? 'partial'
          : 'idle';
  const topSynthProgress = signoffDone
    ? 100
    : state?.phase === PHASES.SYNTHESIS_SIGNOFF
      ? (subs.length > 0 ? Math.max(55, Math.round((q2VerifiedCount / subs.length) * 100)) : 55)
      : topSynthStatus === 'partial'
        ? (subs.length > 0 ? Math.min(95, Math.max(15, Math.round((q2VerifiedCount / subs.length) * 100))) : 50)
        : 0;
  const anyEquiv = subs.some((s) => Boolean(s.equiv_verified));
  const nTopSynth = mergeLive(makeNode('block_top_synth', {
    zoneId: 'zone_signoff',
    stepLabel: 'Zone 4 · Stage 4',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: quartusReport ? 'quartus-cyclone2' : 'rtl-workhorse',
    title: 'Top Synth & PPA',
    subtitle: quartusReport ? 'Cyclone II · quartus_map + sim' : 'rtl-workhorse · hierarchy -check',
    status: topSynthStatus,
    progressPct: topSynthProgress,
    chefPreset: 'rtl-workhorse',
    chefLabel: ROLE_LABELS_VI['rtl-workhorse'],
    checkpoints: [
      { label: 'hierarchy -check', ok: Boolean(ppaReport || quartusReport?.ok || signoffDone), state: (ppaReport || quartusReport?.ok || signoffDone) ? 'done' : hasActiveAgent && state?.phase === PHASES.SYNTHESIS_SIGNOFF ? 'running' : 'idle' },
      { label: '0-Latch Top', ok: Boolean((ppaReport && ppaReport.top_stats?.latch_count === 0) || (q2Stats && q2Stats.latch_count === 0)), state: Boolean((ppaReport && ppaReport.top_stats?.latch_count === 0) || (q2Stats && q2Stats.latch_count === 0)) ? 'done' : 'idle' },
      { label: 'Equiv / PPA Rank', ok: anyEquiv, state: anyEquiv ? 'done' : 'standby' },
      ...(quartusReport ? [{ label: 'Cyclone II VWF', ok: Boolean(quartusReport.ok && quartusReport.sim_ok), state: quartusReport.ok ? 'done' : 'error' }] : []),
    ],
    metricText: q2Stats
      ? `C2 · ${q2Stats.total_logic_elements ?? 0} LE · ${q2Stats.total_registers ?? 0} Reg${q2Stats.fmax_mhz ? ` · ${Math.round(q2Stats.fmax_mhz)}MHz` : q2Stats.max_prop_delay_ns ? ` · ${q2Stats.max_prop_delay_ns}ns` : ''}`
      : ppaReport?.top_stats
        ? `${ppaReport.top_stats.cells_total ?? 0}c · ${ppaReport.top_stats.dff_count ?? 0} DFF`
        : 'Awaiting Top Synth',
    ingredients: subs.map((s) => s.sv_path || `rtl/${s.name}.sv`),
    thinkingNote: q2Stats
      ? `Quartus II 13.0sp1 (${quartusReport.family} ${quartusReport.device}): ${q2Stats.total_logic_elements ?? 0} LE, ${q2Stats.total_registers ?? 0} Reg, ${q2Stats.total_pins ?? 0} Pins, ${q2Stats.latch_count ?? 0} latch${q2Stats.fmax_mhz ? `, Fmax=${q2Stats.fmax_mhz}MHz` : q2Stats.max_prop_delay_ns ? `, Delay=${q2Stats.max_prop_delay_ns}ns` : ''} · VWF Sim=${quartusReport.sim_ok ? 'PASS' : 'FAIL'}.`
      : ppaReport?.top_stats
        ? `Top ${ppaReport.top_module}: ${ppaReport.top_stats.wires ?? 0} wires, ${ppaReport.top_stats.cells_total ?? 0} cells, ${ppaReport.top_stats.dff_count ?? 0} DFF, 0 latch.`
        : 'Synthesizes full top-level hierarchy with Yosys / Quartus II 13.0sp1 to confirm 0-latch integration.',
    toolCalls: deriveBlockToolCalls('block_top_synth', subs, state, ppaReport, quartusReport, callOpts),
    handoff: [
      ...(ppaReport ? ['.spec2rtl/ppa_report.json'] : []),
      ...(quartusReport?.artifacts
        ? [quartusReport.artifacts.qpf, quartusReport.artifacts.qsf, quartusReport.artifacts.bsf, quartusReport.artifacts.vwf].filter(Boolean)
        : !ppaReport ? ['No PPA report yet'] : []),
    ],
    moduleItems: subs.map((sf) => {
      const modQ2 = quartusReport?.modules?.[sf.name] || (quartusReport?.top_module === sf.name ? quartusReport : null);
      const mStats = modQ2?.stats || null;
      const doneMod = Boolean(sf.quartus_verified || (flow !== 'quartus_cyclone2' && sf.synth_clean && sf.latch_count === 0));
      return {
        name: sf.name,
        wave: sf.wave ?? 0,
        status: modQ2?.ok === false || Number(sf.latch_count ?? 0) > 0 ? 'error' : doneMod ? 'done' : 'idle',
        summary: mStats
          ? `${mStats.total_logic_elements ?? 0} LE · ${mStats.total_registers ?? 0} Reg · VCD=${modQ2?.sim_ok ? 'PASS' : 'FAIL'}`
          : `${sf.cells_total ?? 0} cells · ${sf.latch_count ?? 0} latch`,
        thinkingNote: mStats
          ? `Quartus II (${quartusReport?.family || 'Cyclone II'}): LE=${mStats.total_logic_elements ?? 0}, Comb=${mStats.combinational_functions ?? 0}, Reg=${mStats.total_registers ?? 0}, Coverage=${mStats.sim_coverage || '-'}`
          : `Synth=${Boolean(sf.synth_clean)} · Q2=${Boolean(sf.quartus_verified)}`,
        toolCalls: deriveBlockToolCalls('block_top_synth', [sf], state, ppaReport, modQ2, callOpts),
      };
    }),
  }), liveStations.block_top_synth);

  const nSignoff = mergeLive(makeNode('block_signoff', {
    zoneId: 'zone_signoff',
    stepLabel: 'Zone 4 · Signoff',
    kind: 'signoff',
    executorKind: 'subagent',
    executorBadge: 'concludeTurn',
    title: 'RTL Signoff',
    subtitle: 'ppa_report.json · concludeTurn',
    status: signoffDone ? 'done' : allSubsSynth ? 'partial' : 'idle',
    progressPct: signoffDone ? 100 : 0,
    chefPreset: 'rtl-workhorse',
    chefLabel: ROLE_LABELS_VI['rtl-workhorse'],
    checkpoints: [
      { label: '3-Gate All', ok: allSubsSynth, state: allSubsSynth ? 'done' : 'idle' },
      { label: 'concludeTurn', ok: signoffDone, state: signoffDone ? 'done' : 'idle' },
    ],
    metricText: signoffDone ? (quartusReport ? 'Cyclone II PASS' : '0-Latch PASS') : 'Awaiting Signoff',
    ingredients: [
      '.spec2rtl/ppa_report.json',
      ...(quartusReport ? ['.spec2rtl/quartus_report.json', quartusReport.artifacts?.vwf].filter(Boolean) : ['sim.vcd']),
    ],
    thinkingNote: signoffDone
      ? `Completed 5-layer signoff for ${state?.top_module || 'RTL'}: ${quartusReport ? `Quartus II (${quartusReport.family} ${quartusReport.device})` : 'Verilator + Icarus + Yosys'} 0-Latch PASS.`
      : 'Finalizes verified design and calls `concludeTurn()` to complete the pipeline.',
    toolCalls: signoffDone
      ? [{
          tool: 'concludeTurn',
          label: 'Hardware Signoff Complete',
          argsSummary: state?.top_module || 'top',
          status: 'done',
          resultSummary: quartusReport?.ok
            ? `Cyclone II ${quartusReport.stats?.total_logic_elements ?? 0} LE · 0 latch · VWF PASS`
            : 'Verilator + Icarus + Yosys 0-Latch PASS',
        }]
      : [],
    handoff: signoffDone ? [`${state?.top_module || 'top'}: PASS 100%`] : ['Awaiting final signoff'],
  }), liveStations.block_signoff || liveStations.station_signoff);

  // ── ZONE 3: REFLECTION & 4-CHOICE ROUTER ─────────────────────────────────────
  const totalCexVec = subs.reduce((acc, s) => acc + Number(s.cex_microtests_count || 0), 0);
  const anyCoi = subs.some((s) => Boolean(s.last_coi_slice));
  const nVcdD2 = mergeLive(makeNode('block_vcd_d2', {
    zoneId: 'zone_reflection',
    stepLabel: 'Zone 3 · VCD + D2',
    kind: 'reflection',
    executorKind: 'subagent',
    executorBadge: 'reflection-auditor',
    title: 'VCD & D2 Audit',
    subtitle: 'reflection-auditor · COI + CEX',
    status: hasActiveAgent && state?.phase === PHASES.REFLECTION
      ? 'running'
      : activeReflectionError && !isCompleted
        ? 'error'
        : hadHistoricalReflection
          ? 'done'
          : 'standby',
    progressPct: hasReflectionErrors ? 100 : null,
    chefPreset: 'reflection-auditor',
    chefLabel: ROLE_LABELS_VI['reflection-auditor'],
    checkpoints: [
      { label: 'vcd_inspect', ok: Boolean(state?.latest_vcd), state: state?.latest_vcd ? 'done' : activeReflectionError ? 'error' : 'standby' },
      { label: 'D2 (8 classes)', ok: Boolean(lastD2 || state?.reflection?.last_failure_category), state: (lastD2 || state?.reflection?.last_failure_category) ? 'done' : activeReflectionError ? 'error' : 'standby' },
      { label: totalCexVec > 0 ? `CEX (${totalCexVec}v)` : 'COI + CEX', ok: totalCexVec > 0 || anyCoi, state: (totalCexVec > 0 || anyCoi) ? 'done' : 'standby' },
    ],
    metricText: lastD2?.choice || state?.reflection?.last_failure_category || (isCompleted ? '0 errors (Standby)' : 'Standby'),
    ingredients: [
      state?.reflection?.last_error_summary || 'No EDA failures recorded',
      state?.latest_vcd ? `${state.latest_vcd.vcd_path || 'sim.vcd'} (failCycle=${state.latest_vcd.failCycle ?? 'none'})` : 'VCD window K-5..K+2',
    ],
    thinkingNote: state?.latest_vcd?.markdown || 'Slices VCD waveforms around the first failing cycle and classifies hardware root cause via D2 (8 failure classes).',
    toolCalls: d2Decisions.slice(-4).map((d) => ({
      tool: 'D2_failure_category',
      label: 'D2 Failure Classification',
      argsSummary: d.driver,
      status: d.abstained ? 'warning' : 'done',
      resultSummary: `${d.choice} (${Math.round((d.confidence || 0) * 100)}%)`,
    })),
    handoff: [lastD2 ? `D2: ${lastD2.choice}` : 'Forward failure vector to D3'],
  }), liveStations.block_vcd_d2 || liveStations.station_reflection);

  const nD3Router = mergeLive(makeNode('block_d3_router', {
    zoneId: 'zone_reflection',
    stepLabel: 'System 1 · D3 Router',
    kind: 'reflection',
    executorKind: 'router',
    executorBadge: 'hybrid · D3',
    title: 'D3 Hybrid Router',
    subtitle: 'hybrid · abstain < 0.60',
    status: hasActiveAgent && state?.phase === PHASES.REFLECTION
      ? 'running'
      : activeReflectionError && !isCompleted
        ? 'error'
        : d3Decisions.length > 0 || hadHistoricalReflection
          ? 'done'
          : 'standby',
    progressPct: d3Decisions.length > 0 ? 100 : null,
    chefPreset: 'reflection-auditor',
    chefLabel: 'DecisionRouter (System 1)',
    checkpoints: [
      { label: 'Fast-path 0ms', ok: d3Decisions.some((d) => d.fastPath), state: d3Decisions.some((d) => d.fastPath) ? 'done' : 'standby' },
      { label: 'OpenRouter HTTP', ok: d3Decisions.some((d) => d.driver === 'openrouter'), state: d3Decisions.some((d) => d.driver === 'openrouter') ? 'done' : 'standby' },
    ],
    metricText: lastD3?.choice || state?.reflection?.last_choice || (isCompleted ? 'Standby (0 errors)' : 'Standby'),
    ingredients: ['D2 failure category', 'DAG calls[]', 'consec_failures'],
    thinkingNote: 'Routes failures to one of Choice 1..4 recovery strategies; automatically abstains to human review when confidence < 0.60.',
    toolCalls: d3Decisions.slice(-4).map((d) => ({
      tool: 'D3_reflection_route',
      label: 'D3 Route Decision',
      argsSummary: d.driver,
      status: d.abstained ? 'warning' : 'done',
      resultSummary: `${d.choice} (${Math.round((d.confidence || 0) * 100)}%)`,
    })),
    handoff: [lastD3 ? `Selected ${lastD3.choice}` : '4 Choice branches (C1..C4)'],
  }), liveStations.block_d3_router);

  const lastChoice = lastD3?.choice || state?.reflection?.last_choice || '';
  const choiceHit = (c) => lastChoice === c || d3Decisions.some((d) => d.choice === c);
  const makeChoiceNode = (id, choiceKey, title, subtitle, targetDesc) =>
    makeNode(id, {
      zoneId: 'zone_reflection',
      stepLabel: 'D3 Route',
      kind: 'choice',
      executorKind: 'choice',
      executorBadge: choiceKey,
      title,
      subtitle,
      status: id === 'block_choice_4' && !isCompleted && state?.reflection?.awaiting_human
        ? 'warning'
        : choiceHit(choiceKey)
          ? 'done'
          : 'standby',
      progressPct: choiceHit(choiceKey) ? 100 : null,
      chefPreset: 'reflection-auditor',
      chefLabel: `Route · ${title}`,
      checkpoints: [
        { label: choiceHit(choiceKey) ? 'Triggered' : 'Standby', ok: choiceHit(choiceKey), state: choiceHit(choiceKey) ? 'done' : 'standby' },
      ],
      metricText: choiceHit(choiceKey) ? 'Triggered' : 'Standby branch',
      ingredients: ['Routing output from D3 Hybrid Router'],
      thinkingNote: targetDesc,
      toolCalls: d3Decisions
        .filter((d) => d.choice === choiceKey)
        .slice(-4)
        .map((d) => ({
          tool: 'D3_route',
          label: `Routed → ${title}`,
          argsSummary: d.driver,
          status: d.abstained ? 'warning' : 'done',
          resultSummary: `confidence ${Math.round((d.confidence || 0) * 100)}%`,
        })),
      handoff: [subtitle],
    });

  const nC1 = makeChoiceNode('block_choice_1', 'choice_1_spec', 'C1 · Fix Spec', 'Back to Zone 1 · dictionary', 'Spec/pinout conflict -> return to Info Dictionary (Zone 1), update ports, and re-lock contract.');
  const nC2 = makeChoiceNode('block_choice_2', 'choice_2_upstream', 'C2 · Rollback Wave', 'Unlock guard() · Zone 2A', 'Upstream callee defect -> unlock Freeze Guard and roll back to the upstream Wave.');
  const nC3 = makeChoiceNode('block_choice_3', 'choice_3_current', 'C3 · Local Patch', 'Back to Zone 2B · AST patch', 'Local defect in current module -> inject prompt_lessons.json and patch locally in Zone 2B.');
  const nC4 = makeChoiceNode('block_choice_4', 'choice_4_human', 'C4 · Human Gate', 'awaiting_human · D3 < 0.60', 'Confidence < 0.60 or retry limit reached -> escalate to human engineer.');

  const nodes = [
    nIngest, nDecompose, nDict, nContractLock,
    nWaveSched, nFreezeGuard,
    nPseudo, nPython, nRtlCoder, nEdaGates, nPromptOpt, nTurnGuard,
    nTopSynth, nSignoff,
    nVcdD2, nD3Router, nC1, nC2, nC3, nC4,
  ].map((node) => ({
    ...node,
    xrayLines: buildBlueprintXrayLines(node),
  }));
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  // ── ORTHOGONAL EDGES & FEEDBACK LOOPS ─────────────────────────────────────────
  const edges = [];
  const resolveEdgeStatus = (a, b) => {
    const aReady = a?.status === 'done' || (a?.id === 'block_pseudo' && allPseudoBypassed);
    if ((aReady || a?.status === 'running') && b?.status === 'running') return 'in_transit';
    if (aReady) return 'delivered';
    return 'standby';
  };
  const addEdge = ({ id, from, to, kind = 'flow', axis = 'x', hopOrder, pts, pillX, pillY, badge, shortBadge, items = [], activeOverride = null, statusOverride = null }) => {
    const a = nodeById.get(from);
    const b = nodeById.get(to);
    const pktStatus = statusOverride || resolveEdgeStatus(a, b);
    const fromPt = pts ? pts[0] : [a.x + a.width, a.y + a.portOffsetY];
    const toPt = pts ? pts[pts.length - 1] : [b.x, b.y + b.portOffsetY];
    edges.push({
      id,
      from,
      to,
      kind,
      axis,
      hopOrder,
      label: badge,
      active: activeOverride != null ? activeOverride : pktStatus !== 'standby',
      fromX: fromPt[0],
      fromY: fromPt[1],
      toX: toPt[0],
      toY: toPt[1],
      pts: pts || null,
      pillX: pillX ?? Math.round((fromPt[0] + toPt[0]) / 2),
      pillY: pillY ?? Math.round((fromPt[1] + toPt[1]) / 2),
      packet: {
        badge,
        shortBadge,
        countLabel: `${items.length} items`,
        status: pktStatus,
        items,
      },
    });
  };

  // Zone 1 vertical spine (x=127)
  addEdge({ id: 'ingest->decompose', from: 'block_ingest', to: 'block_decompose', axis: 'y', hopOrder: 0, pts: [[127, 132], [127, 168]], pillX: 127, pillY: 150, badge: ingestedSpec?.line_count ? `${ingestedSpec.line_count} lines` : 'SPEC', shortBadge: ingestedSpec?.line_count ? `${ingestedSpec.line_count}L` : 'SPEC', items: nIngest.handoff });
  addEdge({ id: 'decompose->dict', from: 'block_decompose', to: 'block_dict', axis: 'y', hopOrder: 1, pts: [[127, 242], [127, 278]], pillX: 127, pillY: 260, badge: subs.length ? `${subs.length} mod` : 'DAG', shortBadge: subs.length ? `${subs.length}m` : 'DAG', items: nDecompose.handoff });
  addEdge({ id: 'dict->lock', from: 'block_dict', to: 'block_contract_lock', axis: 'y', hopOrder: 2, pts: [[127, 352], [127, 388]], pillX: 127, pillY: 370, badge: 'pinout', shortBadge: 'pin', items: nDict.handoff });

  // Zone 1 (Contract Lock) -> Zone 2A (Wave Scheduler) through Corridor 1 (x=260)
  addEdge({ id: 'lock->wave', from: 'block_contract_lock', to: 'block_wave_sched', axis: 'x', hopOrder: 3, pts: [[215, 425], [260, 425], [260, 93], [356, 93]], pillX: 260, pillY: 258, badge: subs.length ? `${subs.length} contracts` : 'Contract', shortBadge: subs.length ? `${subs.length} pin` : 'Lock', items: nContractLock.handoff });

  // Zone 2A internal: Wave Scheduler -> Freeze Guard
  addEdge({ id: 'wave->guard', from: 'block_wave_sched', to: 'block_freeze_guard', axis: 'x', hopOrder: 4, pts: [[532, 93], [656, 93]], pillX: 594, pillY: 93, badge: waveCols ? `${waveCols} Wave` : 'Wave', shortBadge: waveCols ? `${waveCols}W` : 'W0+', items: nWaveSched.handoff });

  // Zone 2A -> Zone 2B (into Pseudocode)
  addEdge({ id: 'wave->pseudo', from: 'block_wave_sched', to: 'block_pseudo', axis: 'y', hopOrder: 5, pts: [[386, 130], [386, 226]], pillX: 386, pillY: 166, badge: 'fresh ctx', shortBadge: 'W0→1', items: ['Fresh context per Sub-Func'] });

  // Zone 2B Progressive Coding Row 1
  addEdge({ id: 'pseudo->python', from: 'block_pseudo', to: 'block_python', axis: 'x', hopOrder: 6, pts: [[474, 263], [520, 263]], pillX: 497, pillY: 263, badge: allPseudoBypassed ? 'Fast-Path' : `${pseudoDone}/${subs.length} md`, shortBadge: allPseudoBypassed ? 'skip' : `${pseudoDone}/${subs.length}`, items: nPseudo.handoff });
  addEdge({ id: 'python->rtl', from: 'block_python', to: 'block_rtl_coder', axis: 'x', hopOrder: 7, pts: [[696, 263], [742, 263]], pillX: 719, pillY: 263, badge: state?.co_gen_active ? (totalVec > 0 ? `Co-Gen · ${totalVec}v` : 'Co-Gen ∥') : `${totalVec} vec`, shortBadge: state?.co_gen_active ? 'Co-Gen' : `${totalVec}v`, items: nPython.handoff });

  // Zone 2B Internal Coder Design Loop (Row 1 <-> Row 2)
  addEdge({ id: 'rtl->gates', from: 'block_rtl_coder', to: 'block_eda_gates', axis: 'y', hopOrder: 8, pts: [[830, 300], [830, 352]], pillX: 830, pillY: 326, badge: 'post-exec', shortBadge: '3-Gate', items: nRtlCoder.handoff });
  addEdge({ id: 'gates->opt', from: 'block_eda_gates', to: 'block_prompt_opt', axis: 'x', hopOrder: 8, kind: hasReflectionErrors ? 'feedback' : 'flow', pts: [[742, 389], [696, 389]], pillX: 719, pillY: 389, badge: lessons.length ? `${lessons.length} hints` : 'lessons', shortBadge: lessons.length ? `${lessons.length}L` : 'opt', items: nPromptOpt.ingredients, activeOverride: hasReflectionErrors, statusOverride: hasReflectionErrors ? 'delivered' : 'standby' });
  addEdge({ id: 'opt->turnguard', from: 'block_prompt_opt', to: 'block_turn_guard', axis: 'x', hopOrder: 8, kind: hasReflectionErrors ? 'feedback' : 'flow', pts: [[520, 389], [474, 389]], pillX: 497, pillY: 389, badge: 'steer', shortBadge: 'fix', items: nTurnGuard.ingredients, activeOverride: hasReflectionErrors, statusOverride: hasReflectionErrors ? 'delivered' : 'standby' });
  addEdge({ id: 'turnguard->rtl', from: 'block_turn_guard', to: 'block_rtl_coder', axis: 'y', hopOrder: 8, kind: 'feedback_return', pts: [[386, 352], [386, 326], [780, 326], [780, 300]], pillX: 608, pillY: 326, badge: 'steer retry', shortBadge: 'retry', items: ['agent.steer()'], activeOverride: stopBlocks > 0 || hasReflectionErrors, statusOverride: stopBlocks > 0 || hasReflectionErrors ? 'delivered' : 'standby' });

  // Zone 2B (3-Gate PASS) -> Zone 4 (Top Synth -> RTL Signoff) through Corridor 2 (x=952)
  addEdge({ id: 'gates->topsynth', from: 'block_eda_gates', to: 'block_top_synth', axis: 'x', hopOrder: 9, pts: [[918, 389], [952, 389], [952, 93], [996, 93]], pillX: 952, pillY: 166, badge: `${rtlDone}/${subs.length} PASS`, shortBadge: `${rtlDone}/${subs.length}ok`, items: nEdaGates.handoff });
  addEdge({ id: 'topsynth->signoff', from: 'block_top_synth', to: 'block_signoff', axis: 'x', hopOrder: 10, pts: [[1172, 93], [1216, 93]], pillX: 1194, pillY: 93, badge: 'PPA', shortBadge: 'PPA', items: nTopSynth.handoff });

  // Zone 2B (3-Gate FAIL) -> Zone 3 (VCD & D2 -> D3 Router -> 4 Choices)
  addEdge({ id: 'gates->vcdd2', from: 'block_eda_gates', to: 'block_vcd_d2', axis: 'x', hopOrder: 9, kind: 'feedback', pts: [[918, 405], [964, 405], [964, 263], [996, 263]], pillX: 964, pillY: 334, badge: 'Fail Log+VCD', shortBadge: hasReflectionErrors ? `${totalRetries}x` : 'Fail', items: nVcdD2.ingredients, activeOverride: activeReflectionError || hadHistoricalReflection, statusOverride: hasActiveAgent && state?.phase === PHASES.REFLECTION ? 'in_transit' : (activeReflectionError || hadHistoricalReflection) ? 'delivered' : 'standby' });
  addEdge({ id: 'vcdd2->d3', from: 'block_vcd_d2', to: 'block_d3_router', axis: 'x', hopOrder: 9, kind: 'feedback', pts: [[1172, 263], [1216, 263]], pillX: 1194, pillY: 263, badge: 'D2→D3', shortBadge: 'D3', items: nVcdD2.handoff, activeOverride: activeReflectionError || hadHistoricalReflection, statusOverride: (activeReflectionError || hadHistoricalReflection) ? 'delivered' : 'standby' });
  addEdge({ id: 'd3->c1', from: 'block_d3_router', to: 'block_choice_1', axis: 'y', hopOrder: 10, kind: 'feedback', pts: [[1268, 300], [1268, 315], [1084, 315], [1084, 332]], pillX: 1152, pillY: 315, badge: 'C1', shortBadge: 'C1', activeOverride: choiceHit('choice_1_spec'), statusOverride: choiceHit('choice_1_spec') ? 'delivered' : 'standby' });
  addEdge({ id: 'd3->c2', from: 'block_d3_router', to: 'block_choice_2', axis: 'y', hopOrder: 10, kind: 'feedback', pts: [[1304, 300], [1304, 332]], pillX: 1304, pillY: 316, badge: 'C2', shortBadge: 'C2', activeOverride: choiceHit('choice_2_upstream'), statusOverride: choiceHit('choice_2_upstream') ? 'delivered' : 'standby' });
  addEdge({ id: 'd3->c3', from: 'block_d3_router', to: 'block_choice_3', axis: 'y', hopOrder: 10, kind: 'feedback', pts: [[1240, 300], [1240, 315], [1194, 315], [1194, 422], [1172, 422]], pillX: 1194, pillY: 374, badge: 'C3', shortBadge: 'C3', activeOverride: choiceHit('choice_3_current'), statusOverride: choiceHit('choice_3_current') ? 'delivered' : 'standby' });
  addEdge({ id: 'd3->c4', from: 'block_d3_router', to: 'block_choice_4', axis: 'y', hopOrder: 10, kind: 'feedback', pts: [[1356, 300], [1356, 315], [1398, 315], [1398, 432], [1392, 432]], pillX: 1356, pillY: 315, badge: 'C4', shortBadge: 'C4', activeOverride: choiceHit('choice_4_human') || (!isCompleted && Boolean(state?.reflection?.awaiting_human)), statusOverride: (choiceHit('choice_4_human') || (!isCompleted && state?.reflection?.awaiting_human)) ? 'delivered' : 'standby' });

  // Choice 1..3 Feedback Return Loops along bottom corridor (y=502, y=522)
  addEdge({ id: 'c1->dict', from: 'block_choice_1', to: 'block_dict', axis: 'y', hopOrder: 11, kind: 'feedback_return', pts: [[1030, 388], [1030, 502], [248, 502], [248, 315], [215, 315]], pillX: 608, pillY: 502, badge: 'C1: Fix Dictionary (Zone 1)', shortBadge: 'C1→Z1', activeOverride: choiceHit('choice_1_spec'), statusOverride: choiceHit('choice_1_spec') ? 'delivered' : 'standby' });
  addEdge({ id: 'c2->wave', from: 'block_choice_2', to: 'block_wave_sched', axis: 'y', hopOrder: 11, kind: 'feedback_return', pts: [[1304, 388], [1304, 522], [270, 522], [270, 112], [356, 112]], pillX: 720, pillY: 522, badge: 'C2: Rollback Wave (Zone 2A)', shortBadge: 'C2→2A', activeOverride: choiceHit('choice_2_upstream'), statusOverride: choiceHit('choice_2_upstream') ? 'delivered' : 'standby' });
  addEdge({ id: 'c3->rtl', from: 'block_choice_3', to: 'block_rtl_coder', axis: 'x', hopOrder: 11, kind: 'feedback_return', pts: [[996, 432], [940, 432], [940, 263], [918, 263]], pillX: 940, pillY: 432, badge: 'C3: Local Patch (Zone 2B)', shortBadge: 'C3→2B', activeOverride: activeReflectionError || choiceHit('choice_3_current'), statusOverride: (activeReflectionError || choiceHit('choice_3_current')) ? 'delivered' : 'standby' });

  const avgModPct = subs.length > 0 ? subs.reduce((acc, s) => acc + calcModuleProgress(s), 0) / subs.length : 0;
  const doneModules = verdictObj.doneModules;
  const overallPercent = verdictObj.verdict === 'pass'
    ? 100
    : Math.round(nIngest.progressPct * 0.1 + nDict.progressPct * 0.15 + avgModPct * 0.6 + nSignoff.progressPct * 0.15);

  const runningNode = hasActiveAgent ? (nodes.find((n) => n.status === 'running') || null) : null;
  const activeAction = runningNode
    ? `Running: ${runningNode.chefLabel} (${runningNode.title})`
    : verdictObj.verdict === 'pass'
      ? quartusReport?.stats
        ? `PASS · ${doneModules}/${subs.length} modules · Cyclone II ${quartusReport.stats.total_logic_elements ?? 0} LE · 0 latch`
        : `PASS · ${doneModules}/${subs.length} modules · ${ppaReport?.top_stats?.cells_total ?? 0} cells · 0 latch`
      : verdictObj.verdict === 'fail'
        ? `FAIL · ${doneModules}/${subs.length} modules — ${verdictObj.reason}`
        : verdictObj.verdict === 'incomplete'
          ? `Stopped (${doneModules}/${subs.length} modules done)`
          : 'No RTL run yet';

  const moduleDag = buildModuleWaveGraph({
    cwd: resolvedCwd,
    state,
    dictByName,
    ppaReport,
    quartusReport,
    activity,
    blueprintNodes: nodes,
    hasActiveAgent,
    verdict: verdictObj,
  });
  const timeline = buildExecutionTimeline({
    cwd: resolvedCwd,
    state,
    activity,
    decisionsTail,
    traceTail,
    blueprintNodes: nodes,
    hasActiveAgent,
  });
  const formalVerifiedCount = subs.filter((s) => Boolean(s.formal_verified)).length;
  const topSf = subs.find((s) => s.name === state?.top_module) || subs[subs.length - 1] || null;
  const maxLogicDepth = subs.reduce((mx, s) => {
    const d = s?.logic_depth;
    return d != null && Number.isFinite(Number(d)) ? Math.max(mx, Number(d)) : mx;
  }, -1);
  const summaryLogicDepth = topSf?.logic_depth != null
    ? Number(topSf.logic_depth)
    : ppaReport?.top_stats?.logic_depth != null
      ? Number(ppaReport.top_stats.logic_depth)
      : maxLogicDepth >= 0
        ? maxLogicDepth
        : null;

  const stage1Status = contractDone
    ? 'done'
    : !hasActiveAgent && verdictObj.pipelineStarted
      ? stoppedStatus
      : (nIngest.status === 'running' || nDecompose.status === 'running' || nDict.status === 'running')
        ? 'running'
        : nIngest.status;
  const stage2bStatus = hasLatchErr
    ? 'error'
    : subs.length === 0
      ? 'idle'
      : rtlDone === subs.length
        ? 'done'
        : contractDone
          ? (hasActiveAgent ? 'running' : stoppedStatus)
          : 'idle';
  const stage3Label = verdictObj.verdict === 'pass' && nD3Router.status === 'standby'
    ? '3. Reflection (Standby · 0 errors)'
    : '3. Reflection (C1..C4)';

  return {
    workspace: resolvedCwd,
    phase: state?.phase || PHASES.STAGE0_INGEST,
    topModule: state?.top_module || null,
    verdict: verdictObj,
    activeStationId: resolveKitchenStationId({ state }),
    lastPacketEvent: activity?.lastPacketEvent || null,
    summary: {
      totalModules: subs.length,
      doneModules,
      waveCount: waveCols,
      totalRetries,
      cellsTotal: ppaReport?.top_stats?.cells_total ?? null,
      dffCount: ppaReport?.top_stats?.dff_count ?? null,
      logicDepth: summaryLogicDepth,
      formalVerifiedCount,
    },
    pipeline: {
      percent: overallPercent,
      activeAction,
      stages: [
        { id: 'ingest', label: '1. Understand & Contract', status: stage1Status, percent: nContractLock.progressPct, targetNodeId: 'block_dict' },
        { id: 'wave', label: '2A. Wave & Guard', status: waveReady ? 'done' : nWaveSched.status, percent: nWaveSched.progressPct, targetNodeId: 'block_wave_sched' },
        { id: 'coding', label: '2B. Progressive + 3-Gate', status: stage2bStatus, percent: Math.round(avgModPct), targetNodeId: 'block_eda_gates' },
        { id: 'reflection', label: stage3Label, status: nD3Router.status, percent: nD3Router.progressPct, targetNodeId: 'block_d3_router' },
        { id: 'signoff', label: '4. Synth & Signoff', status: nSignoff.status, percent: nSignoff.progressPct, targetNodeId: 'block_signoff' },
      ],
    },
    bounds: { ...FIXED_BOUNDS },
    zones: FIXED_ZONES,
    nodes,
    edges,
    moduleDag,
    timeline,
  };
}

function clipShort(str, maxLen = 46) {
  const s = String(str || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function buildBlueprintXrayLines(node) {
  const lines = [];
  const calls = Array.isArray(node?.toolCalls) ? node.toolCalls : [];
  const lastCall = calls[calls.length - 1];
  if (lastCall) {
    const dur = lastCall.durationMs ? ` · ${lastCall.durationMs}ms` : '';
    lines.push(clipShort(`${lastCall.tool || lastCall.label}${dur} (${lastCall.status || 'done'})`, 42));
  } else if (node?.executorBadge) {
    lines.push(clipShort(`${node.executorKind || 'node'}: ${node.executorBadge}`, 42));
  }
  if (Array.isArray(node?.handoff) && node.handoff[0]) {
    lines.push(clipShort(node.handoff[0], 42));
  } else if (node?.metricText) {
    lines.push(clipShort(node.metricText, 42));
  }
  return lines.slice(0, 2);
}

/**
 * Build Dynamic Hardware Module Wave DAG (`Wave 0 · Leaf` -> `Wave 1..N · Composite` -> `Target Signoff`).
 */
export function buildModuleWaveGraph({
  cwd = '',
  state = {},
  dictByName = new Map(),
  ppaReport = null,
  quartusReport = null,
  activity = null,
  blueprintNodes = [],
  hasActiveAgent = Boolean(activity?.hasActiveAgent),
  verdict = null,
} = {}) {
  const subs = Array.isArray(state?.subfunctions) ? state.subfunctions : [];
  if (subs.length === 0) {
    return {
      available: false,
      bounds: { width: 920, height: 320 },
      zones: [],
      nodes: [],
      edges: [],
    };
  }

  const verdictObj = verdict || computeWorkflowVerdict(state, { hasActiveAgent, quartusReport, ppaReport });
  const anySvStarted = subs.some((s) => Boolean(s?.sv_path));
  const flow = resolveTargetFlow(state?.target_flow);
  const allStationCalls = Object.values(activity?.stations || {})
    .flatMap((st) => (Array.isArray(st?.toolCalls) ? st.toolCalls : []));
  const fallbackBlueprintCalls = (Array.isArray(blueprintNodes) ? blueprintNodes : [])
    .flatMap((n) => (Array.isArray(n?.toolCalls) ? n.toolCalls : []));

  const waveBuckets = new Map();
  for (const sf of subs) {
    const w = Number(sf?.wave ?? 0);
    if (!waveBuckets.has(w)) waveBuckets.set(w, []);
    waveBuckets.get(w).push(sf);
  }
  const waveNumbers = [...waveBuckets.keys()].sort((a, b) => a - b);
  const maxRows = Math.max(1, ...waveNumbers.map((w) => waveBuckets.get(w).length));

  const MOD_W = 228;
  const MOD_H = 112;
  const COL_W = 264;
  const COL_GAP = 56;
  const TOP_PAD = 46;
  const ROW_GAP = 22;
  const START_X = 20;
  const START_Y = 16;
  const ZONE_H = Math.max(256, TOP_PAD + maxRows * MOD_H + Math.max(0, maxRows - 1) * ROW_GAP + 18);

  const zones = [];
  const nodes = [];
  const nodeByModName = new Map();
  const calledSet = new Set(subs.flatMap((s) => (Array.isArray(s.calls) ? s.calls : [])));

  waveNumbers.forEach((w, colIdx) => {
    const bucket = waveBuckets.get(w);
    const zx = START_X + colIdx * (COL_W + COL_GAP);
    zones.push({
      id: `mod_zone_w${w}`,
      code: `W${w}`,
      title: w === 0 ? 'LEAF MODULES' : `COMPOSITE WAVE ${w}`,
      layerTag: w === 0 ? `${bucket.length} parallel leaf` : `${bucket.length} caller`,
      tone: w === 0 ? 'wave' : 'coding',
      x: zx,
      y: START_Y,
      width: COL_W,
      height: ZONE_H,
    });

    const totalBucketH = bucket.length * MOD_H + Math.max(0, bucket.length - 1) * ROW_GAP;
    const availH = ZONE_H - TOP_PAD - 14;
    const offsetY = Math.max(0, Math.round((availH - totalBucketH) / 2));

    bucket.forEach((sf, rowIdx) => {
      const de = dictByName.get(sf.name) || null;
      const nx = zx + Math.round((COL_W - MOD_W) / 2);
      const ny = START_Y + TOP_PAD + offsetY + rowIdx * (MOD_H + ROW_GAP);
      const isTop = Boolean(state?.top_module && sf.name === state.top_module);
      const gatePseudo = Boolean(sf.pseudocode_verified);
      const gateGold = Boolean(sf.python_verified);
      const gate3 = Boolean(
        (sf.lint_clean && sf.sv_verified && sf.synth_clean && sf.latch_count === 0) ||
        (sf.quartus_verified && sf.latch_count === 0)
      );
      const gateFormal = Boolean(sf.formal_verified);
      const hasErr = Boolean(
        !gate3 && (
          (sf.latch_count != null && Number(sf.latch_count) > 0) ||
          (state?.phase === PHASES.REFLECTION && state?.active_subfunction === sf.name) ||
          (!hasActiveAgent && verdictObj.verdict === 'fail' && (
            sf.name === state?.active_subfunction ||
            Boolean(sf.sv_path) ||
            Number(sf.local_retries || 0) > 0 ||
            (!anySvStarted && Number(sf.wave ?? 0) === 0)
          ))
        )
      );
      const isRunning = Boolean(
        hasActiveAgent &&
        !gate3 &&
        state?.phase !== PHASES.COMPLETED &&
        state?.active_subfunction === sf.name &&
        (sf.pseudocode_drafted || sf.coding_attempts > 0 || gatePseudo || gateGold)
      );
      const status = hasErr ? 'error' : gate3 && gatePseudo && gateGold ? 'done' : isRunning ? 'running' : (gatePseudo || gateGold || sf.coding_attempts > 0) ? 'warning' : 'standby';
      const pct = calcModuleProgress(sf);

      const inPorts = formatPortList(de?.inputs || []);
      const outPorts = formatPortList(de?.outputs || []);
      const portLine = inPorts || outPorts ? clipShort(`IN:${inPorts || '-'} -> OUT:${outPorts || '-'}`, 44) : '';
      const cellsText = sf.cells_total != null ? `${sf.cells_total}c` : '-';
      const dffText = sf.dff_count != null ? `${sf.dff_count}ff` : '';
      const depthText = sf.logic_depth != null ? `LTP:${sf.logic_depth}` : '';
      const latchText = sf.latch_count === 0 ? '0L' : sf.latch_count > 0 ? `${sf.latch_count}L!` : 'pend';
      const retryText = Number(sf.local_retries || 0) > 0 ? `${sf.local_retries}r` : '';
      const metricParts = [cellsText, depthText, latchText, retryText].filter(Boolean);

      const liveModCalls = filterCallsForModule(allStationCalls, sf.name);
      const fallbackModCalls = filterCallsForModule(fallbackBlueprintCalls, sf.name);
      const modCalls = liveModCalls.length > 0 ? liveModCalls : fallbackModCalls;

      const xrayLines = [];
      if (portLine) xrayLines.push(portLine);
      const ppaLine = [
        sf.cells_total != null ? `cells=${sf.cells_total}` : null,
        dffText || null,
        sf.logic_depth != null ? `depth=${sf.logic_depth}` : null,
        sf.vectors_count ? `${sf.vectors_count}v` : null,
        gateFormal ? `SAT:d${sf.formal_depth ?? 10}` : null,
      ].filter(Boolean).join(' · ');
      if (ppaLine) xrayLines.push(clipShort(ppaLine, 44));
      if (xrayLines.length < 2 && modCalls.length > 0) {
        const lc = modCalls[modCalls.length - 1];
        xrayLines.push(clipShort(`${lc.tool || lc.label}: ${lc.resultSummary || lc.status}`, 44));
      }

      const handoff = [
        sf.pseudocode_path || `.spec2rtl/pseudocode/${sf.name}.md`,
        sf.vectors_path || (sf.python_verified ? `.spec2rtl/golden/${sf.name}_vectors.json` : null),
        sf.sv_path || (sf.lint_clean || sf.sv_verified ? `rtl/${sf.name}.sv` : null),
        sf.tb_path || null,
      ].filter(Boolean);

      const modNode = {
        id: `mod_${sf.name}`,
        zoneId: `mod_zone_w${w}`,
        x: nx,
        y: ny,
        width: MOD_W,
        height: MOD_H,
        portOffsetY: Math.round(MOD_H / 2),
        stepLabel: `Wave ${w}${isTop ? ' · Top Module' : ' · Submodule'}`,
        kind: 'module',
        moduleName: sf.name,
        wave: w,
        isTop,
        calls: Array.isArray(sf.calls) ? sf.calls : [],
        executorKind: 'subagent',
        executorBadge: gate3 ? 'rtl-workhorse' : gateGold ? 'rtl-workhorse' : gatePseudo ? 'python-golden-coder' : 'pseudo-coder',
        title: sf.name,
        subtitle: clipShort(`${isTop ? 'TOP · ' : ''}${de?.clock_domain || 'comb'} · ${ARCH_PROFILE_VI[sf.arch_profile] || sf.complexity || 'RTL'}`, 34),
        status,
        progressPct: pct,
        chefPreset: gateGold ? 'rtl-workhorse' : 'python-golden-coder',
        chefLabel: `Module · ${sf.name}`,
        gates: {
          pseudo: gatePseudo,
          golden: gateGold,
          threeGate: gate3,
          formal: gateFormal,
        },
        localRetries: Number(sf.local_retries || 0),
        logicDepth: sf.logic_depth ?? null,
        formalVerified: gateFormal,
        cellsTotal: sf.cells_total ?? null,
        dffCount: sf.dff_count ?? null,
        latchCount: sf.latch_count ?? null,
        checkpoints: [
          { label: 'Pseudo', ok: gatePseudo, state: gatePseudo ? 'done' : hasActiveAgent && sf.pseudocode_drafted ? 'running' : hasErr ? 'error' : 'idle' },
          { label: 'Golden', ok: gateGold, state: gateGold ? 'done' : hasActiveAgent && gatePseudo ? 'running' : hasErr && gatePseudo ? 'error' : 'idle' },
          { label: '3-Gate', ok: gate3, state: hasErr ? 'error' : gate3 ? 'done' : hasActiveAgent && gateGold ? 'running' : 'idle' },
          { label: 'Formal', ok: gateFormal, state: gateFormal ? 'done' : 'standby' },
        ],
        metricText: metricParts.join(' · ') || 'Awaiting compile',
        xrayLines: xrayLines.slice(0, 2),
        ingredients: [
          de?.inputs?.length ? `Inputs: ${inPorts}` : 'Inputs: from info_dictionary.json',
          de?.outputs?.length ? `Outputs: ${outPorts}` : 'Outputs: from info_dictionary.json',
          sf.calls?.length ? `Calls: ${sf.calls.join(', ')}` : 'Leaf module (no callees)',
        ],
        thinkingNote: de?.functionality
          ? `${de.functionality}${de.reset_polarity ? `\nReset: ${de.reset_polarity} · Latency: ${de.latency_cycles ?? 0} cycles` : ''}`
          : `Module ${sf.name} (Wave ${w}) · ${sf.coding_attempts || 0} compile attempts.`,
        toolCalls: modCalls,
        handoff,
        handoffNote: gate3
          ? `PASS 3-Gate (${sf.cells_total ?? 0} cells, ${sf.dff_count ?? 0} DFF, depth=${sf.logic_depth ?? 'n/a'}, 0 latch)${gateFormal ? ` · Formal Q.E.D. (d=${sf.formal_depth ?? 10})` : ''}.`
          : '',
        moduleItems: [],
      };
      nodes.push(modNode);
      nodeByModName.set(sf.name, modNode);
    });
  });

  // Final Signoff Target Column
  const signoffZoneX = START_X + waveNumbers.length * (COL_W + COL_GAP);
  const SIGNOFF_ZONE_W = 248;
  const SIGNOFF_NODE_W = 212;
  const SIGNOFF_NODE_H = 104;
  zones.push({
    id: 'mod_zone_signoff',
    code: 'OK',
    title: 'TARGET SIGNOFF',
    layerTag: flow === 'quartus_cyclone2' ? 'Cyclone II' : 'Yosys PPA',
    tone: 'signoff',
    x: signoffZoneX,
    y: START_Y,
    width: SIGNOFF_ZONE_W,
    height: ZONE_H,
  });

  const signoffDone = state?.phase === PHASES.COMPLETED || Boolean(state?.hls?.hls_verified && ppaReport);
  const signoffX = signoffZoneX + Math.round((SIGNOFF_ZONE_W - SIGNOFF_NODE_W) / 2);
  const signoffY = START_Y + TOP_PAD + Math.max(0, Math.round((ZONE_H - TOP_PAD - 14 - SIGNOFF_NODE_H) / 2));
  const qStats = quartusReport?.stats || null;
  const pStats = ppaReport?.top_stats || null;
  const signoffMetric = qStats
    ? `${qStats.total_logic_elements ?? 0} LE · ${qStats.total_registers ?? 0} Reg · ${qStats.latch_count ?? 0}L`
    : pStats
      ? `${pStats.cells_total ?? 0} cells · ${pStats.dff_count ?? 0} DFF · 0L`
      : signoffDone
        ? '0 Latch PASS'
        : 'Awaiting Top Signoff';
  const bpSignoff = (Array.isArray(blueprintNodes) ? blueprintNodes : []).find((n) => n.id === 'block_signoff');
  const signoffNode = {
    id: 'mod_signoff',
    zoneId: 'mod_zone_signoff',
    x: signoffX,
    y: signoffY,
    width: SIGNOFF_NODE_W,
    height: SIGNOFF_NODE_H,
    portOffsetY: Math.round(SIGNOFF_NODE_H / 2),
    stepLabel: 'Stage 4 · Signoff',
    kind: 'signoff',
    executorKind: 'subagent',
    executorBadge: flow === 'quartus_cyclone2' ? 'quartus_compile' : 'yosys_synth',
    title: flow === 'quartus_cyclone2' ? 'Cyclone II Signoff' : 'RTL PPA Signoff',
    subtitle: state?.top_module ? `Top: ${state.top_module}` : 'Top Hierarchy Signoff',
    status: signoffDone ? 'done' : hasActiveAgent && state?.phase === PHASES.SYNTHESIS_SIGNOFF ? 'running' : !hasActiveAgent && state?.phase === PHASES.SYNTHESIS_SIGNOFF ? (verdictObj.verdict === 'fail' ? 'error' : 'warning') : 'standby',
    progressPct: signoffDone ? 100 : state?.phase === PHASES.SYNTHESIS_SIGNOFF ? 60 : 0,
    chefPreset: 'rtl-workhorse',
    chefLabel: 'Stage 4 · Top Signoff',
    checkpoints: [
      { label: '0-Latch', ok: signoffDone, state: signoffDone ? 'done' : 'idle' },
      { label: 'PPA', ok: Boolean(ppaReport), state: ppaReport ? 'done' : 'idle' },
      ...(flow === 'quartus_cyclone2' ? [{ label: 'Q2', ok: Boolean(quartusReport?.ok), state: quartusReport?.ok ? 'done' : 'idle' }] : []),
    ],
    metricText: signoffMetric,
    xrayLines: [
      clipShort(signoffMetric, 42),
      clipShort(ppaReport ? '.spec2rtl/ppa_report.json' : 'Awaiting Stage 4 PPA', 42),
    ],
    ingredients: bpSignoff?.ingredients || [`Top module: ${state?.top_module || '-'}`],
    thinkingNote: bpSignoff?.thinkingNote || 'Confirms full-hierarchy 0-latch synthesis and emits .spec2rtl/ppa_report.json.',
    toolCalls: bpSignoff?.toolCalls || [],
    handoff: [
      ppaReport ? '.spec2rtl/ppa_report.json' : null,
      quartusReport ? '.spec2rtl/quartus_report.json' : null,
    ].filter(Boolean),
    handoffNote: signoffDone ? `Signoff complete (${signoffMetric}).` : '',
    moduleItems: [],
  };
  nodes.push(signoffNode);

  // Dependency Edges between Modules + into Target Signoff
  const edges = [];
  let skipCorridorCount = 0;
  for (const sf of subs) {
    const toNode = nodeByModName.get(sf.name);
    if (!toNode) continue;
    for (const dep of sf.calls || []) {
      const fromNode = nodeByModName.get(dep);
      if (!fromNode) continue;
      const pktStatus =
        fromNode.status === 'done' && toNode.status === 'running'
          ? 'in_transit'
          : fromNode.status === 'done'
            ? 'delivered'
            : 'standby';
      const fromX = fromNode.x + fromNode.width;
      const fromY = fromNode.y + fromNode.portOffsetY;
      const toX = toNode.x;
      const toY = toNode.y + toNode.portOffsetY;
      const midX = Math.round((fromX + toX) / 2);
      const waveSpan = Math.abs((toNode.wave ?? 0) - (fromNode.wave ?? 0));
      let pts = null;
      let pillX = midX;
      let pillY = Math.round((fromY + toY) / 2);
      if (waveSpan >= 2) {
        const railY = START_Y + ZONE_H + 14 + skipCorridorCount * 18;
        skipCorridorCount += 1;
        pts = [
          [fromX, fromY],
          [fromX + 16, fromY],
          [fromX + 16, railY],
          [toX - 16, railY],
          [toX - 16, toY],
          [toX, toY],
        ];
        pillX = midX;
        pillY = railY;
      }
      edges.push({
        id: `mod_${dep}->mod_${sf.name}`,
        from: fromNode.id,
        to: toNode.id,
        kind: 'flow',
        axis: 'x',
        hopOrder: fromNode.wave,
        label: `${dep} → ${sf.name}`,
        active: pktStatus !== 'standby',
        fromX,
        fromY,
        toX,
        toY,
        pts,
        busX: midX,
        pillX,
        pillY,
        packet: {
          badge: `${dep} → ${sf.name}`,
          shortBadge: 'inst',
          countLabel: 'callee',
          status: pktStatus,
          items: [`${sf.name} instantiates ${dep}`],
        },
      });
    }
  }

  // Connect terminal modules (top_module or modules not called by any other module) to Signoff
  const terminalSubs = subs.filter((s) => s.name === state?.top_module || !calledSet.has(s.name));
  const maxW = waveNumbers[waveNumbers.length - 1] ?? 0;
  for (const sf of terminalSubs) {
    const fromNode = nodeByModName.get(sf.name);
    if (!fromNode) continue;
    const pktStatus =
      fromNode.status === 'done' && signoffNode.status === 'running'
        ? 'in_transit'
        : fromNode.status === 'done'
          ? 'delivered'
          : 'standby';
    const fromX = fromNode.x + fromNode.width;
    const fromY = fromNode.y + fromNode.portOffsetY;
    const toX = signoffNode.x;
    const toY = signoffNode.y + signoffNode.portOffsetY;
    const midX = Math.round((fromX + toX) / 2);
    edges.push({
      id: `mod_${sf.name}->mod_signoff`,
      from: fromNode.id,
      to: signoffNode.id,
      kind: 'flow',
      axis: 'x',
      hopOrder: maxW + 1,
      label: `${sf.name} → Signoff`,
      active: pktStatus !== 'standby',
      fromX,
      fromY,
      toX,
      toY,
      busX: midX,
      pillX: midX,
      pillY: Math.round((fromY + toY) / 2),
      packet: {
        badge: `${sf.name} → Signoff`,
        shortBadge: flow === 'quartus_cyclone2' ? 'Q2' : 'PPA',
        countLabel: 'signoff',
        status: pktStatus,
        items: [signoffMetric],
      },
    });
  }

  return {
    available: true,
    bounds: {
      width: Math.max(820, signoffZoneX + SIGNOFF_ZONE_W + 20),
      height: Math.max(300, START_Y + ZONE_H + 22 + skipCorridorCount * 18),
    },
    zones,
    nodes,
    edges,
  };
}

/**
 * Build Chronological Execution Waterfall (`Timeline`) combining DSH workflow/* runs, tool calls, System-1 decisions, and trace milestones.
 */
export function buildExecutionTimeline({
  cwd = '',
  state = {},
  activity = null,
  decisionsTail = [],
  traceTail = [],
  blueprintNodes = [],
  hasActiveAgent = Boolean(activity?.hasActiveAgent),
} = {}) {
  const entries = [];
  const parseTsMs = (ts, fallback = 0) => {
    if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
    const ms = ts ? Date.parse(ts) : NaN;
    return Number.isFinite(ms) ? ms : fallback;
  };
  const stageGroupForNode = (nodeId = '', kind = '', badge = '') => {
    const id = String(nodeId || '');
    const b = String(badge || '');
    if (['block_ingest', 'block_decompose', 'block_dict', 'block_contract_lock'].includes(id) || /^(?:spec_ingest|spec_verify|D1)$/i.test(b)) {
      return 'stage1';
    }
    if (['block_vcd_d2', 'block_d3_router', 'block_choice_1', 'block_choice_2', 'block_choice_3', 'block_choice_4', 'block_prompt_opt'].includes(id) || /^(?:D2|D3|vcd_inspect|rtl_compare_cycles|CP_abstention_gate)$/i.test(b)) {
      return 'stage3';
    }
    if (['block_top_synth', 'block_signoff', 'mod_signoff'].includes(id) || /^(?:quartus_compile|concludeTurn)$/i.test(b)) {
      return 'stage4';
    }
    if (kind === 'decision' && /^D1/.test(b)) return 'stage1';
    return 'stage2';
  };
  const actorLabelFor = (badge, kind) => {
    const raw = String(badge || '').trim();
    if (ACTOR_LABELS_VI[raw]) return ACTOR_LABELS_VI[raw];
    const prefix = raw.split('_')[0];
    if (ACTOR_LABELS_VI[prefix]) return ACTOR_LABELS_VI[prefix];
    if (kind === 'decision') return 'AI Router';
    if (kind === 'workflow') return 'DSH Workflow';
    if (kind === 'guard') return 'Guard';
    return raw || 'Tool';
  };
  const outcomeBadgeFor = (status) => {
    if (status === 'error') return 'FAIL';
    if (status === 'warning') return 'WARN';
    if (status === 'running') return 'RUN';
    if (status === 'done') return 'PASS';
    return 'OK';
  };

  // 1. DSH workflow/* runs & phases
  const wfRuns = Array.isArray(activity?.workflowRuns) ? activity.workflowRuns : [];
  for (const run of wfRuns) {
    entries.push({
      id: `wf-run-${run.runId}`,
      kind: 'workflow',
      badge: 'workflow',
      title: `Workflow Run: ${run.name || 'DSH Workflow'}`,
      detail: `${run.phases?.length || 0} phases · ${run.agents?.length || 0} agents`,
      status: run.status || 'done',
      ts: run.ts || null,
      tsMs: parseTsMs(run.startedAt || run.ts),
      durationMs: Number(run.durationMs || 0) || null,
      targetNodeId: 'block_wave_sched',
    });
    for (let i = 0; i < (run.phases || []).length; i++) {
      const ph = run.phases[i];
      entries.push({
        id: `wf-phase-${run.runId}-${i}`,
        kind: 'workflow',
        badge: 'workflow',
        title: `Phase · ${ph.name}`,
        detail: `Workflow ${run.name || run.runId}`,
        status: ph.status || 'done',
        ts: ph.ts || run.ts || null,
        tsMs: parseTsMs(ph.startedAt || ph.ts, parseTsMs(run.ts)),
        durationMs: Number(ph.durationMs || 0) || null,
        targetNodeId: 'block_wave_sched',
      });
    }
    for (let i = 0; i < (run.agents || []).length; i++) {
      const ag = run.agents[i];
      entries.push({
        id: `wf-ag-${run.runId}-${i}`,
        kind: 'workflow',
        badge: ag.preset || 'subagent',
        title: `Subagent · ${ROLE_LABELS_VI[ag.preset] || ag.label || ag.preset || 'worker'}`,
        detail: `Workflow ${run.name || run.runId}`,
        status: ag.status || 'done',
        ts: ag.ts || run.ts || null,
        tsMs: parseTsMs(ag.startedAt || ag.ts, parseTsMs(run.ts)),
        durationMs: Number(ag.durationMs || 0) || null,
        targetNodeId: resolveKitchenStationId({ role: ag.preset, state }),
      });
    }
  }

  // 2. Live station tool calls from kitchen_activity.json
  let liveToolCount = 0;
  for (const [stationId, st] of Object.entries(activity?.stations || {})) {
    const calls = Array.isArray(st?.toolCalls) ? st.toolCalls : [];
    for (let i = 0; i < calls.length; i++) {
      const tc = calls[i];
      if (!tc) continue;
      liveToolCount += 1;
      const toolKey = tc.tool || 'tool';
      const humanTitle =
        TOOL_LABELS_VI[toolKey] ||
        ACTOR_LABELS_VI[toolKey] ||
        (tc.label && tc.label !== toolKey ? tc.label : null) ||
        toolKey;
      const rawResult = tc.resultSummary === 'Hoàn tất' ? 'Done' : tc.resultSummary;
      entries.push({
        id: `tc-${stationId}-${tc.callId || i}`,
        kind: 'tool',
        badge: toolKey,
        title: humanTitle,
        detail: [tc.argsSummary, rawResult].filter(Boolean).join(' → '),
        status: tc.status || 'done',
        ts: tc.ts || st.updatedAt || null,
        tsMs: parseTsMs(tc.startedAt || tc.ts || st.updatedAt),
        durationMs: Number(tc.durationMs || 0) || null,
        targetNodeId: stationId,
        crudOp: tc.crudOp || '',
        fileTargets: Array.isArray(tc.fileTargets) ? tc.fileTargets : null,
      });
    }
  }

  // 3. System-1 Decisions (`decisions.jsonl`)
  for (let i = 0; i < (Array.isArray(decisionsTail) ? decisionsTail.length : 0); i++) {
    const d = decisionsTail[i];
    if (!d) continue;
    const targetNodeId =
      d.kind === 'D1_subfunction_profile'
        ? 'block_decompose'
        : d.kind === 'D2_failure_category'
          ? 'block_vcd_d2'
          : d.kind === 'D3_reflection_route'
            ? 'block_d3_router'
            : (d.kind === 'CP_compute_allocation' && (d.trigger === 'created' || /orchestrator_dispatch|spec-architect|stage0|understand/i.test(`${d.reason || ''} ${d.role || ''}`)))
              ? 'block_ingest'
              : 'block_wave_sched';
    const rawKind = String(d.kind || 'D1');
    const kindLabel = DECISION_LABELS_VI[rawKind] || rawKind;
    const choiceText = ARCH_PROFILE_VI[d.choice] || d.choice || d.tier || 'auto';
    const driverLabel = d.driver === 'openrouter' ? 'OpenRouter AI' : d.driver === 'control-plane' ? 'Control Plane' : 'Local heuristic';
    entries.push({
      id: `dec-${i}-${d.decisionId || d.kind || 'd'}`,
      kind: 'decision',
      badge: rawKind.split('_')[0],
      title: `${kindLabel}: ${choiceText}`,
      detail: [
        driverLabel,
        d.confidence != null ? `conf ${Math.round(Number(d.confidence) * 100)}%` : '',
        d.subfunction ? `module ${d.subfunction}` : '',
        d.model ? `model ${d.model}` : '',
        d.reason ? clipShort(d.reason, 72) : '',
      ].filter(Boolean).join(' · '),
      status: d.abstained ? 'warning' : 'done',
      ts: d.ts || null,
      tsMs: parseTsMs(d.ts),
      durationMs: Number(d.latencyMs || 0) || null,
      targetNodeId,
    });
  }

  // 4. Deterministic fallback for historical workspaces when live activity is absent
  if (liveToolCount === 0) {
    if (Array.isArray(traceTail) && traceTail.length > 0) {
      const recentTrace = traceTail.slice(-28);
      recentTrace.forEach((tr, idx) => {
        if (!tr || !tr.event) return;
        const isDeny = /Deny|Block/i.test(tr.event);
        entries.push({
          id: `tr-${idx}-${tr.event}`,
          kind: isDeny ? 'guard' : 'tool',
          badge: tr.toolName || tr.event,
          title: TOOL_LABELS_VI[tr.toolName] || ACTOR_LABELS_VI[tr.toolName] || tr.event,
          detail: [tr.active || tr.relPath || tr.phase || '', tr.reason || ''].filter(Boolean).join(' · '),
          status: isDeny ? 'warning' : 'done',
          ts: tr.ts || null,
          tsMs: parseTsMs(tr.ts),
          durationMs: null,
          targetNodeId: resolveKitchenStationId({ toolName: tr.toolName || '', state }),
        });
      });
    } else {
      let synthSeq = 0;
      for (const n of Array.isArray(blueprintNodes) ? blueprintNodes : []) {
        for (const tc of Array.isArray(n?.toolCalls) ? n.toolCalls : []) {
          synthSeq += 1;
          entries.push({
            id: `bp-${n.id}-${synthSeq}`,
            kind: 'tool',
            badge: tc.tool || n.stepLabel || 'step',
            title: tc.label || n.title,
            detail: [tc.argsSummary, tc.resultSummary].filter(Boolean).join(' → '),
            status: tc.status || n.status || 'done',
            ts: n.updatedAt || state?.updated_at || null,
            tsMs: synthSeq * 1000,
            durationMs: Number(tc.durationMs || 0) || null,
            targetNodeId: n.id,
          });
        }
      }
    }
  }

  // Sort chronologically (preserve insertion order when timestamps are missing)
  entries.forEach((e, idx) => { e._seq = idx; });
  entries.sort((a, b) => {
    if (a.tsMs && b.tsMs && a.tsMs !== b.tsMs) return a.tsMs - b.tsMs;
    return a._seq - b._seq;
  });

  const capped = entries.slice(-200);
  const validTimes = capped.map((e) => e.tsMs).filter((t) => t > 0);
  const minTs = validTimes.length > 0 ? Math.min(...validTimes) : 0;
  const maxEnd = validTimes.length > 0
    ? Math.max(...capped.map((e) => (e.tsMs > 0 ? e.tsMs + (e.durationMs || 0) : 0)))
    : 0;
  const spanMs = Math.max(1, maxEnd - minTs);
  const stepDurations = capped.map((e) => Number(e.durationMs || 0)).filter((d) => d > 0);
  const maxStepDurationMs = stepDurations.length > 0 ? Math.max(...stepDurations) : 0;

  let lastOffsetMs = 0;
  const normalized = capped.map((e, idx) => {
    const rawStatus = !hasActiveAgent && e.status === 'running' ? 'done' : (e.status || 'done');
    const rawOffsetMs = e.tsMs > 0 && minTs > 0 ? Math.max(0, e.tsMs - minTs) : lastOffsetMs;
    const offsetMs = Math.max(lastOffsetMs, rawOffsetMs);
    lastOffsetMs = offsetMs;
    const barLeftPct = validTimes.length > 1
      ? Math.min(92, Math.round((offsetMs / spanMs) * 100))
      : Math.min(86, Math.round((idx / Math.max(1, capped.length)) * 86));
    const barWidthPct = e.durationMs && validTimes.length > 1
      ? Math.max(6, Math.min(100 - barLeftPct, Math.round((e.durationMs / spanMs) * 100)))
      : Math.max(8, Math.min(22, Math.round(100 / Math.max(4, capped.length))));
    const dur = Number(e.durationMs || 0);
    const relDurationPct = dur > 0 && maxStepDurationMs > 0
      ? Math.min(100, Math.max(8, Math.round(Math.sqrt(dur / maxStepDurationMs) * 100)))
      : 0;
    const cleaned = cleanTimelineText(e.detail, cwd);
    const crudOp = e.crudOp || classifyCrudOp(e.badge, {}, e.detail);
    const fileTargets = normalizeFileTargets(e.fileTargets, cleaned.fileChip, cleaned.fileFullPath, crudOp, cwd);
    const primaryFile = fileTargets[0] || null;
    const stageGroup = stageGroupForNode(e.targetNodeId, e.kind, e.badge);
    const stageMeta = STAGE_GROUP_META[stageGroup] || STAGE_GROUP_META.stage2;
    const { _seq, ...clean } = e;
    return {
      ...clean,
      status: rawStatus,
      stepIndex: idx + 1,
      stageGroup,
      stageTitle: stageMeta.title,
      actorLabel: actorLabelFor(e.badge, e.kind),
      cleanSubtitle: cleaned.text,
      crudOp,
      fileChip: primaryFile?.name || cleaned.fileChip || '',
      fileFullPath: primaryFile?.fullPath || cleaned.fileFullPath || '',
      fileTargets,
      outcomeBadge: outcomeBadgeFor(rawStatus),
      detail: cleaned.text || clean.detail,
      offsetMs,
      relDurationPct,
      barLeftPct,
      barWidthPct,
    };
  });

  return {
    entries: normalized,
    summary: {
      totalEvents: normalized.length,
      toolCalls: normalized.filter((e) => e.kind === 'tool').length,
      decisions: normalized.filter((e) => e.kind === 'decision').length,
      workflowRuns: wfRuns.length,
      errors: normalized.filter((e) => e.status === 'error' || e.status === 'warning').length,
      totalDurationMs: validTimes.length > 1 ? Math.max(0, maxEnd - minTs) : 0,
      maxStepDurationMs,
    },
  };
}
