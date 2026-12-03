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
  'rtl-orchestrator': 'Orchestrator · Điều phối',
  'spec2rtl-orchestrator': 'Orchestrator · Điều phối',
  'spec-architect': 'Spec & DAG Architect',
  'spec-verifier': 'Contract & Spec Verifier',
  'pseudo-coder': 'Pseudocode Designer',
  'python-golden-coder': 'Python Golden & Vectors',
  'rtl-workhorse': 'RTL & EDA Engineer',
  'reflection-auditor': 'Waveform & Root-Cause Auditor',
  'subagent-worker': 'Sub-Agent Worker',
};

export const TOOL_LABELS_VI = {
  spec_ingest: 'Phân tách tài liệu đặc tả',
  spec_verify: 'Kiểm chứng & khoá hợp đồng',
  rtl_status: 'Đọc trạng thái pipeline',
  rtl_rag_query: 'Tra cứu mẫu RTL tham chiếu',
  python_golden_test: 'Chạy mô hình Python & xuất vector',
  rtl_lint: 'Kiểm tra cú pháp Verilator',
  rtl_sim: 'Mô phỏng Icarus & xuất VCD',
  rtl_compare_cycles: 'Đối chiếu 4 trạng thái theo nhịp',
  vcd_inspect: 'Đọc giản đồ xung VCD',
  yosys_synth: 'Tổng hợp Yosys 0-Latch',
  quartus_compile: 'Tổng hợp Quartus II (Cyclone II)',
  rtl_verify_all: 'Kiểm chứng gộp 3-Gate + Quartus',
  yosys_equiv: 'Chứng minh tương đương Yosys Equiv',
  cpp_diff_test: 'Đối chiếu mô hình C++ HLS',
  write_file: 'Ghi tệp mới',
  create_file: 'Tạo tệp mới',
  edit_file: 'Chỉnh sửa tệp',
  apply_patch: 'Cập nhật mã nguồn',
  read_file: 'Đọc tệp nguồn',
  subagent: 'Phân công tác tử xử lý',
  run_code: 'Thực thi Code Mode (TypeScript PTC)',
};

const ARCH_PROFILE_VI = {
  comb_logic: 'Mạch tổ hợp 0 chu kỳ',
  pipeline_datapath: 'Đường ống theo xung nhịp',
  fsm_control: 'Máy trạng thái FSM',
  memory_fifo: 'Bộ đệm / FIFO',
};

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
  if (toolName === 'rtl_rag_query') return 'block_wave_sched';
  if (toolName === 'rtl_lint' || toolName === 'rtl_sim') return 'block_eda_gates';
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
  if (toolName === 'yosys_equiv') {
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

function mergeStationTelemetry(baseNode, liveStation = null, options = {}) {
  if (!liveStation) return baseNode;
  const { isCompleted = false, hasActiveAgent = false, nowMs = Date.now() } = options;
  const updatedMs = liveStation.updatedAt ? Date.parse(liveStation.updatedAt) : 0;
  const isFreshRunning = Boolean(
    !isCompleted &&
      liveStation.status === 'running' &&
      (hasActiveAgent || !updatedMs || nowMs - updatedMs < 120_000)
  );
  const rawCalls = Array.isArray(liveStation.toolCalls) && liveStation.toolCalls.length > 0
    ? liveStation.toolCalls
    : baseNode.toolCalls;
  const toolCalls = isFreshRunning || !Array.isArray(rawCalls)
    ? rawCalls
    : rawCalls.map((c) => (c && c.status === 'running' ? { ...c, status: 'done', resultSummary: c.resultSummary || 'Hoàn tất' } : c));
  const ingredients = [...baseNode.ingredients];
  if (liveStation.inputBrief && !ingredients.some((x) => x.includes(liveStation.inputBrief.slice(0, 40)))) {
    ingredients.unshift(`Yêu cầu đầu vào: ${liveStation.inputBrief}`);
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
    chefLabel: liveStation.chefLabel || baseNode.chefLabel,
    liveThinking: liveStation.liveThinking || baseNode.liveThinking,
    thinkingNote: liveStation.liveThinking ? liveStation.liveThinking : baseNode.thinkingNote,
    toolCalls,
    moduleItems,
    ingredients,
    handoffNote: liveStation.handoffNote || baseNode.handoffNote,
    updatedAt: liveStation.updatedAt || baseNode.updatedAt,
  };
}

function deriveBlockToolCalls(blockId, subs, state, ppaReport, quartusReport = null) {
  const calls = [];
  if (blockId === 'block_ingest' && state?.artifacts?.ingested_ready) {
    calls.push({
      tool: 'spec_ingest',
      label: TOOL_LABELS_VI.spec_ingest,
      argsSummary: state.spec_path || 'SPEC.md',
      status: 'done',
      resultSummary: 'Đã tách cấu trúc & thông số kỹ thuật đầu vào',
    });
  } else if (blockId === 'block_decompose' && (state?.artifacts?.summaries_ready || state?.artifacts?.plan_ready)) {
    if (subs.length === 1) {
      const sf = subs[0];
      calls.push({
        tool: 'plan_dag',
        label: `DAG Node · ${sf.name}`,
        argsSummary: `Wave ${sf.wave ?? 0} · calls=[${(sf.calls || []).join(', ') || 'leaf'}]`,
        status: state?.artifacts?.plan_ready ? 'done' : 'running',
        resultSummary: `Arch profile: ${ARCH_PROFILE_VI[sf.arch_profile] || sf.arch_profile || 'module'}`,
      });
    } else if (state?.artifacts?.summaries_ready || subs.length > 0) {
      calls.push({
        tool: 'write_file',
        label: 'Tóm tắt & phân rã DAG',
        argsSummary: '.spec2rtl/summaries.md, .spec2rtl/plan.json',
        status: state?.artifacts?.plan_ready ? 'done' : 'running',
        resultSummary: `Phân rã ${subs.length} module theo Wave DAG`,
      });
    }
  } else if (blockId === 'block_dict' && (state?.artifacts?.dictionary_ready || state?.artifacts?.dictionary_verified)) {
    if (subs.length === 1) {
      const sf = subs[0];
      calls.push({
        tool: 'spec_verify',
        label: `Pinout Contract · ${sf.name}`,
        argsSummary: '.spec2rtl/info_dictionary.json',
        status: state?.artifacts?.dictionary_verified ? 'done' : 'running',
        resultSummary: state?.artifacts?.dictionary_verified ? 'Đã khoá cổng I/O & clock/reset domain' : 'Đang đối chiếu pinout',
      });
    } else {
      calls.push({
        tool: 'spec_verify',
        label: TOOL_LABELS_VI.spec_verify,
        argsSummary: 'target="contract"',
        status: state?.artifacts?.dictionary_verified ? 'done' : 'running',
        resultSummary: state?.artifacts?.dictionary_verified ? 'Khoá giao diện cổng & ràng buộc chu kỳ' : 'Đang kiểm duyệt pinout',
      });
    }
  } else if (blockId === 'block_wave_sched') {
    for (const sf of subs) {
      calls.push({
        tool: 'wave_slot',
        label: `Wave ${sf.wave ?? 0} · ${sf.name}`,
        argsSummary: (sf.calls || []).length ? `waits on: ${sf.calls.join(', ')}` : 'Wave 0 parallel leaf',
        status: sf.synth_clean && sf.sv_verified ? 'done' : state?.contract_locked ? 'running' : 'idle',
        resultSummary: sf.synth_clean && sf.sv_verified ? 'Hoàn tất trong Wave DAG' : state?.contract_locked ? 'Đã xếp lịch thực thi' : 'Chờ khoá hợp đồng',
      });
    }
  } else if (blockId === 'block_pseudo') {
    for (const sf of subs) {
      if (sf.pseudocode_drafted || sf.pseudocode_verified) {
        calls.push({
          tool: 'spec_verify',
          label: `Duyệt pseudocode · ${sf.name}`,
          argsSummary: sf.pseudocode_path || `.spec2rtl/pseudocode/${sf.name}.md`,
          status: sf.pseudocode_verified ? 'done' : 'running',
          resultSummary: sf.pseudocode_verified ? 'Giải thuật khớp đặc tả' : 'Đang kiểm chứng',
        });
      }
    }
  } else if (blockId === 'block_python') {
    for (const sf of subs) {
      if (sf.python_verified || sf.vectors_path) {
        calls.push({
          tool: 'python_golden_test',
          label: `Mô hình Python · ${sf.name}`,
          argsSummary: sf.vectors_path || `.spec2rtl/golden/${sf.name}_vectors.json`,
          status: sf.python_verified ? 'done' : 'running',
          resultSummary: `Xuất ${sf.vectors_count || 0} golden vectors`,
        });
      }
    }
  } else if (blockId === 'block_rtl_coder') {
    for (const sf of subs) {
      if (sf.sv_path) {
        calls.push({
          tool: 'write_file',
          label: `Sinh RTL & TB · ${sf.name}`,
          argsSummary: `${sf.sv_path}, ${sf.tb_path || `tb/tb_${sf.name}.sv`}`,
          status: sf.sv_verified || sf.quartus_verified ? 'done' : 'running',
          resultSummary: `${sf.coding_attempts || 1} lượt · ${sf.cells_total ?? 0} cells`,
        });
      }
    }
  } else if (blockId === 'block_eda_gates') {
    for (const sf of subs) {
      if (sf.lint_clean) calls.push({ tool: 'rtl_lint', label: `Verilator · ${sf.name}`, argsSummary: sf.sv_path || `rtl/${sf.name}.sv`, status: 'done', resultSummary: '0 warnings' });
      if (sf.sv_verified) calls.push({ tool: 'rtl_sim', label: `Icarus Sim · ${sf.name}`, argsSummary: sf.tb_path || `tb/tb_${sf.name}.sv`, status: 'done', resultSummary: `PASS ${sf.vectors_count || 0} vec` });
      if (sf.synth_clean) calls.push({ tool: 'yosys_synth', label: `Yosys 0-Latch · ${sf.name}`, argsSummary: `top="${sf.name}"`, status: sf.latch_count === 0 ? 'done' : 'error', resultSummary: `${sf.cells_total ?? 0} cells, ${sf.latch_count ?? 0} latch` });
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
          : 'Tổng hợp toàn mạch 0-latch',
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
  const isCompleted = state?.phase === PHASES.COMPLETED && !hasActiveAgent;
  const mergeOpts = { isCompleted, hasActiveAgent, nowMs: Date.now() };
  const mergeLive = (baseNode, liveStation = null) => mergeStationTelemetry(baseNode, liveStation, mergeOpts);

  // Decision telemetry
  const d1Decisions = decisionsTail.filter((d) => d.kind === 'D1_subfunction_profile');
  const d2Decisions = decisionsTail.filter((d) => d.kind === 'D2_failure_category');
  const d3Decisions = decisionsTail.filter((d) => d.kind === 'D3_reflection_route');
  const d4Decisions = decisionsTail.filter((d) => d.kind === 'D4_next_preset');
  const lastD2 = d2Decisions[d2Decisions.length - 1] || null;
  const lastD3 = d3Decisions[d3Decisions.length - 1] || null;

  // ── ZONE 1: ĐỌC HIỂU & KHÓA CONTRACT ──────────────────────────────────────────
  const ingestDone = Boolean(state?.artifacts?.ingested_ready || state?.artifacts?.summaries_ready);
  const ingestRunning = Boolean(!ingestDone && (liveStations.block_ingest?.status === 'running' || (state?.phase === PHASES.STAGE0_INGEST && state?.spec_path)));
  const nIngest = mergeLive(makeNode('block_ingest', {
    zoneId: 'zone_understand',
    stepLabel: 'Zone 1 · Stage 0',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: 'rtl-orchestrator',
    title: 'Spec Ingest',
    subtitle: 'rtl-orchestrator · spec_ingest',
    status: ingestDone ? 'done' : ingestRunning ? 'running' : 'idle',
    progressPct: ingestDone ? 100 : ingestRunning ? 45 : 0,
    chefPreset: 'rtl-orchestrator',
    chefLabel: ROLE_LABELS_VI['rtl-orchestrator'],
    checkpoints: [
      { label: 'Nạp SPEC', ok: Boolean(state?.spec_path), state: state?.spec_path ? 'done' : 'idle' },
      { label: 'spec_ingest', ok: Boolean(state?.artifacts?.ingested_ready), state: state?.artifacts?.ingested_ready ? 'done' : 'idle' },
    ],
    metricText: ingestedSpec?.line_count ? `${ingestedSpec.line_count} dòng · ${ingestedSpec.table_count || 0} bảng` : state?.spec_path || 'Chờ SPEC.md',
    ingredients: [
      state?.spec_path ? `Đặc tả gốc: ${state.spec_path}` : 'Chưa chọn tệp SPEC.md',
      `Workspace: ${path.basename(resolvedCwd)}`,
    ],
    thinkingNote: ingestedSpec
      ? `Trích xuất ${ingestedSpec.headings?.length ?? 0} mục, ${ingestedSpec.table_count ?? 0} bảng, ${ingestedSpec.width_signals?.length ?? 0} tín hiệu bit-width.`
      : 'Đọc PDF/Markdown, tách bảng thanh ghi, độ rộng bit, clock/reset hints vào .spec2rtl/ingested_spec.json.',
    toolCalls: deriveBlockToolCalls('block_ingest', subs, state, ppaReport),
    handoff: [state?.artifacts?.ingested_ready ? '.spec2rtl/ingested_spec.json' : 'Chưa xuất gói đầu vào'],
    handoffNote: state?.artifacts?.ingested_ready ? 'Chuyển cấu trúc đặc tả chuẩn hoá sang Understand & DAG.' : '',
  }), liveStations.block_ingest || liveStations.station_ingest);

  const planDone = Boolean(state?.artifacts?.plan_ready && subs.length > 0);
  const summariesExcerpt = readTextExcerpt(path.join(specDir, 'summaries.md'), 600);
  const nDecompose = mergeLive(makeNode('block_decompose', {
    zoneId: 'zone_understand',
    stepLabel: 'Zone 1 · Stage 1',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: 'spec-architect',
    title: 'Understand & DAG',
    subtitle: 'spec-architect · D1 Profile',
    status: planDone ? 'done' : state?.phase === PHASES.UNDERSTANDING ? 'running' : 'idle',
    progressPct: planDone ? 100 : state?.artifacts?.summaries_ready ? 55 : 0,
    chefPreset: 'spec-architect',
    chefLabel: ROLE_LABELS_VI['spec-architect'],
    checkpoints: [
      { label: 'summaries.md', ok: Boolean(state?.artifacts?.summaries_ready), state: state?.artifacts?.summaries_ready ? 'done' : 'idle' },
      { label: 'plan.json DAG', ok: planDone, state: planDone ? 'done' : 'idle' },
    ],
    metricText: subs.length > 0 ? `${subs.length} mod · ${waveCols} Wave` : 'Phân rã calls DAG',
    ingredients: ['.spec2rtl/ingested_spec.json', `D1 Router (${d1Decisions.length} quyết định)`],
    thinkingNote: summariesExcerpt || (d1Decisions.length > 0
      ? `Phân loại D1: ${d1Decisions.map((d) => `${d.choice} (${d.driver})`).join(', ')}`
      : 'Tóm tắt chương spec và phân rã Sub-Func kèm danh sách phụ thuộc `calls` để lập lịch Wave.'),
    toolCalls: deriveBlockToolCalls('block_decompose', subs, state, ppaReport),
    handoff: planDone ? [`.spec2rtl/plan.json (${subs.length} mod, ${waveCols} Wave)`, '.spec2rtl/summaries.md'] : ['Chờ lập plan.json'],
    moduleItems: subs.map((sf) => ({
      name: sf.name,
      wave: sf.wave ?? 0,
      status: planDone ? 'done' : 'idle',
      summary: `Wave ${sf.wave ?? 0} · ${ARCH_PROFILE_VI[sf.arch_profile] || sf.arch_profile || 'module'}`,
      thinkingNote: `calls=[${(sf.calls || []).join(', ') || 'none'}] · profile=${sf.arch_profile || '-'}`,
      toolCalls: deriveBlockToolCalls('block_decompose', [sf], state, ppaReport),
    })),
  }), liveStations.block_decompose);

  const dictDone = Boolean(state?.artifacts?.dictionary_verified);
  const nDict = mergeLive(makeNode('block_dict', {
    zoneId: 'zone_understand',
    stepLabel: 'Zone 1 · Propose-Verify',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: 'spec-verifier',
    title: 'Info Dictionary',
    subtitle: 'spec-architect ↔ spec_verify',
    status: dictDone ? 'done' : state?.artifacts?.dictionary_ready ? 'running' : 'idle',
    progressPct: dictDone ? 100 : state?.artifacts?.dictionary_ready ? 60 : 0,
    chefPreset: 'spec-verifier',
    chefLabel: ROLE_LABELS_VI['spec-verifier'],
    checkpoints: [
      { label: 'Pinout JSON', ok: Boolean(state?.artifacts?.dictionary_ready), state: state?.artifacts?.dictionary_ready ? 'done' : 'idle' },
      { label: 'spec_verify', ok: dictDone, state: dictDone ? 'done' : 'idle' },
    ],
    metricText: dictEntries.length > 0 ? `${dictEntries.length} pinout khoá` : 'Kiểm duyệt I/O',
    ingredients: ['.spec2rtl/plan.json', '.spec2rtl/summaries.md'],
    thinkingNote: 'Đối chiếu độc lập tên cổng, bit-width, clock_domain, reset_polarity, latency_cycles; chặn placeholder TBD/TODO.',
    toolCalls: deriveBlockToolCalls('block_dict', subs, state, ppaReport),
    handoff: dictDone ? [`.spec2rtl/info_dictionary.json (${dictEntries.length} bản ghi)`] : ['Chờ spec_verify PASS'],
    moduleItems: subs.map((sf) => {
      const de = dictByName.get(sf.name);
      return {
        name: sf.name,
        wave: sf.wave ?? 0,
        status: dictDone ? 'done' : 'idle',
        summary: de ? `${de.inputs?.length || 0} in / ${de.outputs?.length || 0} out` : 'Chờ pinout',
        thinkingNote: de ? `IN(${formatPortList(de.inputs)}) -> OUT(${formatPortList(de.outputs)})\nclk=${de.clock_domain || 'none'} · rst=${de.reset_polarity || 'none'} · lat=${de.latency_cycles ?? 0}` : 'Chưa có pinout.',
        toolCalls: deriveBlockToolCalls('block_dict', [sf], state, ppaReport),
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
    subtitle: 'systemPrompt.section · bất biến',
    status: contractDone ? 'done' : 'idle',
    progressPct: contractDone ? 100 : 0,
    chefPreset: 'spec-architect',
    chefLabel: 'Pinned Hardware Contract',
    checkpoints: [
      { label: 'Bất biến Compaction', ok: contractDone, state: contractDone ? 'done' : 'idle' },
      { label: 'Prefix Cache', ok: contractDone, state: contractDone ? 'done' : 'idle' },
    ],
    metricText: contractDone ? `Ghim ${dictEntries.length} module` : 'Chờ khoá hợp đồng',
    ingredients: ['.spec2rtl/info_dictionary.json'],
    thinkingNote: 'Ghim cố định toàn bộ chữ ký module vào `ctx.systemPrompt.context({ name: "spec2rtl:contract", interpolate: false })` để sống sót qua compaction và không lệch chân cắm ở Top-Level.',
    toolCalls: contractDone
      ? [{
          tool: 'systemPrompt.context',
          label: 'Pin Module Signatures',
          argsSummary: 'spec2rtl:contract (interpolate: false)',
          status: 'done',
          resultSummary: `Ghim cố định ${dictEntries.length} module chống trôi ngữ cảnh`,
        }]
      : [],
    handoff: contractDone ? ['Pinned contract injected to all subagents'] : ['Chưa phát hành contract'],
  }), liveStations.block_contract_lock);

  // ── ZONE 2A: ĐIỀU PHỐI WAVE & GUARD ───────────────────────────────────────────
  const waveReady = contractDone && subs.length > 0;
  const nWaveSched = mergeLive(makeNode('block_wave_sched', {
    zoneId: 'zone_wave',
    stepLabel: 'Zone 2A · DAG Scheduler',
    kind: 'stage',
    executorKind: 'scheduler',
    executorBadge: 'wave-dag + auto-rag',
    title: 'Wave Scheduler',
    subtitle: 'W0 song song → W1..N · Auto-RAG',
    status: waveReady ? 'done' : contractDone ? 'running' : 'idle',
    progressPct: waveReady ? 100 : contractDone ? 50 : 0,
    chefPreset: 'rtl-orchestrator',
    chefLabel: 'DAG & Auto-RAG Scheduler',
    checkpoints: [
      { label: 'Wave 0 song song', ok: w0Count > 0 && waveReady, state: waveReady ? 'done' : 'idle' },
      { label: 'Auto-RAG <=1.2s', ok: waveReady, state: waveReady ? 'done' : 'idle' },
    ],
    metricText: subs.length > 0 ? `W0:${w0Count} · W1+:${w1PlusCount}` : 'Chưa có Wave',
    ingredients: ['Pinned Contract', '.spec2rtl/plan.json (DAG)', `D4 Preset Router (${d4Decisions.length})`],
    thinkingNote: `Wave 0 (${w0Count} leaf) mở phòng sạch chạy song song; Wave 1+ (${w1PlusCount} caller) chờ toàn bộ callee PASS mới mở khoá.`,
    toolCalls: [
      ...(waveReady ? deriveBlockToolCalls('block_wave_sched', subs, state, ppaReport) : []),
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
      status: sf.synth_clean && sf.sv_verified ? 'done' : contractDone ? 'partial' : 'idle',
      summary: `Wave ${sf.wave ?? 0} · calls=${(sf.calls || []).length}`,
      thinkingNote: `Phụ thuộc: ${(sf.calls || []).join(', ') || 'Độc lập (Wave 0)'}`,
      toolCalls: deriveBlockToolCalls('block_wave_sched', [sf], state, ppaReport),
    })),
  }), liveStations.block_wave_sched);

  const frozenCount = subs.filter((s) => s.python_verified).length + subs.filter((s) => s.synth_clean && s.latch_count === 0 && s.sv_verified).length;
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
    subtitle: 'ctx.tools.guard() · khoá pass',
    status: frozenCount > 0 ? 'done' : contractDone ? 'partial' : 'idle',
    progressPct: subs.length > 0 ? Math.min(100, Math.round((frozenCount / (subs.length * 2)) * 100)) : 0,
    chefPreset: 'rtl-orchestrator',
    chefLabel: 'Monotonic Artifact Guard',
    checkpoints: [
      { label: 'Khoá golden/', ok: subs.some((s) => s.python_verified), state: subs.some((s) => s.python_verified) ? 'done' : 'idle' },
      { label: 'Khoá module PASS', ok: subs.some((s) => s.synth_clean), state: subs.some((s) => s.synth_clean) ? 'done' : 'idle' },
    ],
    metricText: `${frozenCount} chốt khoá`,
    ingredients: ['evaluatePreToolGateSync()', 'child.ctx.tools.restrict()'],
    thinkingNote: 'Chặn cứng ghi đè .spec2rtl/golden/*, module đã Pass và tách quyền theo vai (chỉ rtl-workhorse được ghi rtl/*.sv).',
    toolCalls: [
      ...freezeTraceEvents,
      ...(contractDone || frozenCount > 0
        ? [{
            tool: 'ctx.tools.guard',
            label: 'Monotonic Write Lock',
            argsSummary: 'golden/* · verified rtl/*',
            status: frozenCount > 0 ? 'done' : 'running',
            resultSummary: `Đang khoá bảo vệ ${frozenCount} mốc đã PASS`,
          }]
        : []),
    ],
    handoff: ['Monotonic role & freeze protection active'],
  }), liveStations.block_freeze_guard);

  // ── ZONE 2B: CODE TỪNG BƯỚC & VÒNG LẶP 3-GATE ─────────────────────────────────
  const pseudoDone = subs.filter((s) => s.pseudocode_verified).length;
  const pseudoDraft = subs.filter((s) => s.pseudocode_drafted).length;
  const pseudoRunning = subs.length > 0 && state?.phase === PHASES.CODING && subs.some((s) => s.name === state?.active_subfunction && !s.pseudocode_verified);
  const nPseudo = mergeLive(makeNode('block_pseudo', {
    zoneId: 'zone_coding',
    stepLabel: 'Zone 2B · Stage 2.1',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: 'pseudo-coder',
    title: 'Pseudocode',
    subtitle: 'pseudo-coder · spec_verify',
    status: subs.length === 0 ? 'idle' : pseudoDone === subs.length ? 'done' : pseudoRunning ? 'running' : pseudoDraft > 0 ? 'partial' : 'idle',
    progressPct: subs.length === 0 ? 0 : Math.round(((pseudoDone + (pseudoDraft - pseudoDone) * 0.5) / subs.length) * 100),
    chefPreset: 'pseudo-coder',
    chefLabel: ROLE_LABELS_VI['pseudo-coder'],
    checkpoints: [
      { label: '.md drafted', ok: subs.length > 0 && pseudoDraft === subs.length, state: pseudoDraft > 0 ? 'done' : 'idle' },
      { label: 'spec_verify', ok: subs.length > 0 && pseudoDone === subs.length, state: pseudoRunning ? 'running' : 'idle' },
    ],
    metricText: subs.length > 0 ? `${pseudoDone}/${subs.length} md` : '0 module',
    ingredients: ['Pinned Contract', 'Wave DAG order'],
    thinkingNote: 'Mô tả tường minh thanh ghi, độ trễ và FSM từng chu kỳ vào `.spec2rtl/pseudocode/<mod>.md`.',
    toolCalls: deriveBlockToolCalls('block_pseudo', subs, state, ppaReport),
    handoff: subs.map((s) => s.pseudocode_path || `.spec2rtl/pseudocode/${s.name}.md`),
    moduleItems: subs.map((sf) => ({
      name: sf.name,
      wave: sf.wave ?? 0,
      status: sf.pseudocode_verified ? 'done' : sf.pseudocode_drafted ? 'running' : 'idle',
      summary: sf.pseudocode_verified ? 'Đã duyệt' : 'Chờ duyệt',
      thinkingNote: readTextExcerpt(path.join(resolvedCwd, sf.pseudocode_path || `${STATE_DIR}/pseudocode/${sf.name}.md`), 720) || 'Chưa có nội dung.',
      toolCalls: deriveBlockToolCalls('block_pseudo', [sf], state, ppaReport),
    })),
  }), liveStations.block_pseudo || liveStations.station_pseudo);

  const pyDone = subs.filter((s) => s.python_verified).length;
  const totalVec = subs.reduce((acc, s) => acc + Number(s.vectors_count || 0), 0);
  const pyRunning = subs.length > 0 && state?.phase === PHASES.CODING && subs.some((s) => s.name === state?.active_subfunction && s.pseudocode_verified && !s.python_verified);
  const nPython = mergeLive(makeNode('block_python', {
    zoneId: 'zone_coding',
    stepLabel: 'Zone 2B · Stage 2.2',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: 'python-golden-coder',
    title: 'Python Golden',
    subtitle: 'python-golden-coder · pytest',
    status: subs.length === 0 ? 'idle' : pyDone === subs.length ? 'done' : pyRunning ? 'running' : pyDone > 0 ? 'partial' : 'idle',
    progressPct: subs.length === 0 ? 0 : Math.round((pyDone / subs.length) * 100),
    chefPreset: 'python-golden-coder',
    chefLabel: ROLE_LABELS_VI['python-golden-coder'],
    checkpoints: [
      { label: 'Golden PY', ok: subs.length > 0 && pyDone === subs.length, state: pyRunning ? 'running' : 'idle' },
      { label: 'Vectors JSON', ok: totalVec > 0 && pyDone === subs.length, state: pyDone > 0 ? 'done' : 'idle' },
    ],
    metricText: totalVec > 0 ? `${totalVec} vec · ${pyDone}/${subs.length}` : '0 vectors',
    ingredients: subs.length > 0 && subs.length <= 6
      ? subs.map((s) => s.pseudocode_path || `.spec2rtl/pseudocode/${s.name}.md`)
      : ['.spec2rtl/pseudocode/*.md'],
    thinkingNote: `Sinh mô hình tham chiếu bit-accurate & xuất ${totalVec} golden vectors làm chân lý đối chiếu.`,
    toolCalls: deriveBlockToolCalls('block_python', subs, state, ppaReport),
    handoff: subs
      .filter((s) => s.python_verified)
      .map((s) => `${s.vectors_path || `.spec2rtl/golden/${s.name}_vectors.json`} (${s.vectors_count || 0} vec)`),
    moduleItems: subs.map((sf) => ({
      name: sf.name,
      wave: sf.wave ?? 0,
      status: sf.python_verified ? 'done' : 'idle',
      summary: sf.python_verified ? `${sf.vectors_count || 0} vectors` : 'Chờ Python',
      thinkingNote: sf.vectors_path || `.spec2rtl/golden/${sf.name}_vectors.json`,
      toolCalls: deriveBlockToolCalls('block_python', [sf], state, ppaReport),
    })),
  }), liveStations.block_python || liveStations.station_python);

  const svDone = subs.filter((s) => Boolean(s.sv_path)).length;
  const rtlDone = subs.filter((s) => s.lint_clean && s.sv_verified && s.synth_clean && s.latch_count === 0).length;
  const hasLatchErr = subs.some((s) => Number(s.latch_count ?? 0) > 0);
  const rtlRunning = subs.length > 0 && state?.phase === PHASES.CODING && contractDone && rtlDone < subs.length && !pyRunning && !pseudoRunning;
  const nRtlCoder = mergeLive(makeNode('block_rtl_coder', {
    zoneId: 'zone_coding',
    stepLabel: 'Zone 2B · Stage 2.3',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: 'rtl-workhorse',
    title: 'SystemVerilog',
    subtitle: 'rtl-workhorse · rtl/*.sv',
    status: hasLatchErr ? 'error' : subs.length === 0 ? 'idle' : rtlDone === subs.length ? 'done' : rtlRunning ? 'running' : svDone > 0 ? 'partial' : 'idle',
    progressPct: subs.length === 0 ? 0 : Math.round((svDone / subs.length) * 100),
    chefPreset: 'rtl-workhorse',
    chefLabel: ROLE_LABELS_VI['rtl-workhorse'],
    checkpoints: [
      { label: 'rtl/*.sv', ok: subs.length > 0 && svDone === subs.length, state: rtlRunning ? 'running' : 'idle' },
      { label: 'tb/tb_*.sv', ok: subs.length > 0 && subs.every((s) => s.sv_verified), state: rtlRunning ? 'running' : 'idle' },
    ],
    metricText: subs.length > 0 ? `${svDone}/${subs.length} .sv` : '0 tệp .sv',
    ingredients: subs.length > 0 && subs.length <= 4
      ? [...subs.map((s) => s.vectors_path || `.spec2rtl/golden/${s.name}_vectors.json`), 'Pinned Contract']
      : [`${totalVec} golden vectors`, 'Pinned Contract'],
    thinkingNote: 'Sinh SystemVerilog tổng hợp được (IEEE 1800-2017) & testbench đối chiếu từng chu kỳ.',
    toolCalls: deriveBlockToolCalls('block_rtl_coder', subs, state, ppaReport),
    handoff: subs.filter((s) => s.sv_path).map((s) => s.sv_path),
    moduleItems: subs.map((sf) => ({
      name: sf.name,
      wave: sf.wave ?? 0,
      status: Number(sf.latch_count ?? 0) > 0 ? 'error' : sf.sv_verified ? 'done' : 'idle',
      summary: `${sf.sv_path || `rtl/${sf.name}.sv`}`,
      thinkingNote: `Thử: ${sf.coding_attempts || 0} · Sửa: ${sf.local_retries || 0}`,
      toolCalls: deriveBlockToolCalls('block_rtl_coder', [sf], state, ppaReport),
    })),
  }), liveStations.block_rtl_coder || liveStations.station_rtl);

  const rtlPct = subs.length === 0
    ? 0
    : Math.round(subs.reduce((acc, s) => acc + (s.lint_clean ? 33 : 0) + (s.sv_verified ? 33 : 0) + (s.synth_clean && s.latch_count === 0 ? 34 : 0), 0) / subs.length);
  const nEdaGates = mergeLive(makeNode('block_eda_gates', {
    zoneId: 'zone_coding',
    stepLabel: 'DSH Layer 3 · post-execute',
    kind: 'stage',
    executorKind: 'subagent',
    executorBadge: 'rtl-workhorse · 3-gate',
    title: '3-Gate EDA',
    subtitle: 'rtl_lint · rtl_sim · yosys_synth',
    status: hasLatchErr ? 'error' : subs.length === 0 ? 'idle' : rtlDone === subs.length ? 'done' : rtlRunning ? 'running' : 'idle',
    progressPct: rtlPct,
    chefPreset: 'rtl-workhorse',
    chefLabel: '3-Gate EDA Verifier',
    checkpoints: [
      { label: 'Verilator Lint', ok: subs.length > 0 && subs.every((s) => s.lint_clean), state: rtlRunning ? 'running' : 'idle' },
      { label: 'Icarus Sim', ok: subs.length > 0 && subs.every((s) => s.sv_verified), state: rtlRunning ? 'running' : 'idle' },
      { label: 'Yosys 0-Latch', ok: subs.length > 0 && subs.every((s) => s.synth_clean && s.latch_count === 0), state: hasLatchErr ? 'error' : 'idle' },
    ],
    metricText: subs.length > 0 ? `${rtlDone}/${subs.length} 0-Latch` : 'Verilator+Icarus+Yosys',
    ingredients: subs.length > 0 && subs.length <= 4
      ? [...subs.map((s) => s.sv_path || `rtl/${s.name}.sv`), ...subs.slice(0, 2).map((s) => s.tb_path || `tb/tb_${s.name}.sv`), 'post-execute auto-trigger']
      : ['rtl/*.sv', 'tb/tb_*.sv', 'post-execute auto-trigger'],
    thinkingNote: 'Tự động kích hoạt qua `tools/post-execute` ngay khi lưu file `.sv`: Verilator Lint -> Icarus Sim -> Yosys 0-Latch.',
    toolCalls: deriveBlockToolCalls('block_eda_gates', subs, state, ppaReport),
    handoff: subs.map((s) => `${s.name}: ${s.cells_total ?? 0}c / ${s.latch_count ?? 0}L`),
    moduleItems: subs.map((sf) => ({
      name: sf.name,
      wave: sf.wave ?? 0,
      status: sf.synth_clean && sf.latch_count === 0 && sf.sv_verified ? 'done' : 'idle',
      summary: `${sf.cells_total ?? 0} cells · ${sf.dff_count ?? 0} DFF · ${sf.latch_count ?? 0} latch`,
      thinkingNote: `Lint=${sf.lint_clean} · Sim=${sf.sv_verified} · Yosys=${sf.synth_clean}`,
      toolCalls: deriveBlockToolCalls('block_eda_gates', [sf], state, ppaReport),
    })),
  }), liveStations.block_eda_gates);

  const totalRetries = subs.reduce((acc, s) => acc + Number(s.local_retries || 0), 0);
  const hasReflectionErrors = totalRetries > 0 || lessons.length > 0 || state?.phase === PHASES.REFLECTION || Boolean(state?.reflection?.awaiting_human);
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
      { label: 'Ghi bài học', ok: lessons.length > 0, state: lessons.length > 0 ? 'done' : 'standby' },
    ],
    metricText: lessons.length > 0 ? `${lessons.length} bài học` : 'Dự phòng',
    ingredients: ['EDA Failure Logs', '.spec2rtl/prompt_lessons.json'],
    thinkingNote: lessons.length > 0
      ? lessons.slice(-3).map((l) => `[${l.subfunction}] ${l.category}: ${l.hint}`).join('\n')
      : 'Rút gọn nguyên nhân lỗi từ 3-Gate và bơm vào `additionalContext` để coder vá cục bộ.',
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
    subtitle: 'agent.steer() · cấm dừng sớm',
    status: rtlDone === subs.length && subs.length > 0 ? 'done' : stopBlocks > 0 ? 'warning' : 'standby',
    progressPct: rtlDone === subs.length && subs.length > 0 ? 100 : null,
    chefPreset: 'rtl-orchestrator',
    chefLabel: '3-Gate Completion Guard',
    checkpoints: [
      { label: 'Đủ 3-Gate', ok: subs.length > 0 && rtlDone === subs.length, state: stopBlocks > 0 ? 'warning' : 'idle' },
    ],
    metricText: `${stopBlocks} lần chặn`,
    ingredients: ['agent/turn-stopping listener', `max_stop_blocks=${state?.reflection?.max_stop_blocks ?? 4}`],
    thinkingNote: 'Nếu Agent định dừng khi chưa Pass đủ 3 cổng Lint/Sim/Yosys 0-Latch, hệ thống gọi `agent.steer()` ép sửa tiếp.',
    toolCalls: [
      ...stopTraceEvents,
      ...(subs.length > 0 || stopBlocks > 0
        ? [{
            tool: 'agent/turn-stopping',
            label: '3-Gate Exit Check',
            argsSummary: `stop_blocks=${stopBlocks}/${state?.reflection?.max_stop_blocks ?? 4}`,
            status: rtlDone === subs.length && subs.length > 0 ? 'done' : stopBlocks > 0 ? 'warning' : 'standby',
            resultSummary: rtlDone === subs.length && subs.length > 0
              ? '100% module 0-Latch PASS -> cho phép concludeTurn()'
              : `Đã chặn dừng sớm ${stopBlocks} lần`,
          }]
        : []),
    ],
    handoff: ['Chỉ mở khoá concludeTurn() khi 100% module PASS'],
  }), liveStations.block_turn_guard);

  // ── ZONE 4: TỔNG HỢP & SIGNOFF ───────────────────────────────────────────────
  const signoffDone = Boolean((state?.phase === PHASES.COMPLETED && state?.hls?.hls_verified) || (subs.length === 0 && quartusReport?.ok));
  const allSubsSynth = subs.length > 0 && subs.every((s) => (s.synth_clean || s.quartus_verified) && s.latch_count === 0);
  const q2VerifiedCount = subs.filter((s) => Boolean(s.quartus_verified)).length;
  const q2Stats = quartusReport?.stats || null;
  const flow = resolveTargetFlow(state?.target_flow);
  const topSynthStatus = signoffDone
    ? 'done'
    : state?.phase === PHASES.SYNTHESIS_SIGNOFF
      ? 'running'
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
      { label: 'hierarchy -check', ok: Boolean(ppaReport || quartusReport?.ok || signoffDone), state: state?.phase === PHASES.SYNTHESIS_SIGNOFF ? 'running' : 'idle' },
      { label: '0-Latch Top', ok: Boolean((ppaReport && ppaReport.top_stats?.latch_count === 0) || (q2Stats && q2Stats.latch_count === 0)), state: 'idle' },
      ...(quartusReport ? [{ label: 'Cyclone II VWF', ok: Boolean(quartusReport.ok && quartusReport.sim_ok), state: quartusReport.ok ? 'done' : 'error' }] : []),
    ],
    metricText: q2Stats
      ? `C2 · ${q2Stats.total_logic_elements ?? 0} LE · ${q2Stats.total_registers ?? 0} Reg${q2Stats.fmax_mhz ? ` · ${Math.round(q2Stats.fmax_mhz)}MHz` : q2Stats.max_prop_delay_ns ? ` · ${q2Stats.max_prop_delay_ns}ns` : ''}`
      : ppaReport?.top_stats
        ? `${ppaReport.top_stats.cells_total ?? 0}c · ${ppaReport.top_stats.dff_count ?? 0} DFF`
        : 'Chờ Top Synth',
    ingredients: subs.map((s) => s.sv_path || `rtl/${s.name}.sv`),
    thinkingNote: q2Stats
      ? `Quartus II 13.0sp1 (${quartusReport.family} ${quartusReport.device}): ${q2Stats.total_logic_elements ?? 0} LE, ${q2Stats.total_registers ?? 0} Reg, ${q2Stats.total_pins ?? 0} Pins, ${q2Stats.latch_count ?? 0} latch${q2Stats.fmax_mhz ? `, Fmax=${q2Stats.fmax_mhz}MHz` : q2Stats.max_prop_delay_ns ? `, Delay=${q2Stats.max_prop_delay_ns}ns` : ''} · VWF Sim=${quartusReport.sim_ok ? 'PASS' : 'FAIL'}.`
      : ppaReport?.top_stats
        ? `Top ${ppaReport.top_module}: ${ppaReport.top_stats.wires ?? 0} wires, ${ppaReport.top_stats.cells_total ?? 0} cells, ${ppaReport.top_stats.dff_count ?? 0} DFF, 0 latch.`
        : 'Tổng hợp toàn phân cấp thiết kế bằng Yosys / Quartus II 13.0sp1 để xác nhận 0-latch khi tích hợp Top-Level.',
    toolCalls: deriveBlockToolCalls('block_top_synth', subs, state, ppaReport, quartusReport),
    handoff: [
      ...(ppaReport ? ['.spec2rtl/ppa_report.json'] : []),
      ...(quartusReport?.artifacts
        ? [quartusReport.artifacts.qpf, quartusReport.artifacts.qsf, quartusReport.artifacts.bsf, quartusReport.artifacts.vwf].filter(Boolean)
        : !ppaReport ? ['Chưa xuất PPA'] : []),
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
        toolCalls: deriveBlockToolCalls('block_top_synth', [sf], state, ppaReport, modQ2),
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
    metricText: signoffDone ? (quartusReport ? 'Cyclone II PASS' : '0-Latch PASS') : 'Chờ Signoff',
    ingredients: [
      '.spec2rtl/ppa_report.json',
      ...(quartusReport ? ['.spec2rtl/quartus_report.json', quartusReport.artifacts?.vwf].filter(Boolean) : ['sim.vcd']),
    ],
    thinkingNote: signoffDone
      ? `Hoàn tất Signoff 5 tầng cho ${state?.top_module || 'RTL'}: đạt ${quartusReport ? `Quartus II (${quartusReport.family} ${quartusReport.device})` : 'Verilator + Icarus + Yosys'} 0-Latch.`
      : 'Chốt kết quả thiết kế và gọi `concludeTurn()` kết thúc pipeline.',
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
    handoff: signoffDone ? [`${state?.top_module || 'top'}: PASS 100%`] : ['Chờ xác nhận cuối'],
  }), liveStations.block_signoff || liveStations.station_signoff);

  // ── ZONE 3: PHẢN TƯ & ĐỊNH TUYẾN 4 NHÁNH ─────────────────────────────────────
  const nVcdD2 = mergeLive(makeNode('block_vcd_d2', {
    zoneId: 'zone_reflection',
    stepLabel: 'Zone 3 · VCD + D2',
    kind: 'reflection',
    executorKind: 'subagent',
    executorBadge: 'reflection-auditor',
    title: 'VCD & D2 Audit',
    subtitle: 'reflection-auditor · vcd_inspect',
    status: state?.phase === PHASES.REFLECTION ? 'running' : hasReflectionErrors ? 'done' : 'standby',
    progressPct: hasReflectionErrors ? 100 : null,
    chefPreset: 'reflection-auditor',
    chefLabel: ROLE_LABELS_VI['reflection-auditor'],
    checkpoints: [
      { label: 'vcd_inspect', ok: Boolean(state?.latest_vcd), state: hasReflectionErrors ? 'done' : 'standby' },
      { label: 'D2 (8 lỗi)', ok: Boolean(lastD2 || state?.reflection?.last_failure_category), state: hasReflectionErrors ? 'done' : 'standby' },
    ],
    metricText: lastD2?.choice || state?.reflection?.last_failure_category || 'Dự phòng',
    ingredients: [
      state?.reflection?.last_error_summary || 'Chưa có lỗi EDA phát sinh',
      state?.latest_vcd ? `${state.latest_vcd.vcd_path || 'sim.vcd'} (failCycle=${state.latest_vcd.failCycle ?? 'none'})` : 'VCD cửa sổ K-5..K+2',
    ],
    thinkingNote: state?.latest_vcd?.markdown || 'Cắt lát sóng VCD quanh chu kỳ lỗi đầu tiên và phân loại D2 (8 nhóm lỗi phần cứng).',
    toolCalls: d2Decisions.slice(-4).map((d) => ({
      tool: 'D2_failure_category',
      label: 'Phân loại lỗi D2',
      argsSummary: d.driver,
      status: d.abstained ? 'warning' : 'done',
      resultSummary: `${d.choice} (${Math.round((d.confidence || 0) * 100)}%)`,
    })),
    handoff: [lastD2 ? `D2: ${lastD2.choice}` : 'Chuyển vector lỗi sang D3'],
  }), liveStations.block_vcd_d2 || liveStations.station_reflection);

  const nD3Router = mergeLive(makeNode('block_d3_router', {
    zoneId: 'zone_reflection',
    stepLabel: 'System 1 · D3 Router',
    kind: 'reflection',
    executorKind: 'router',
    executorBadge: 'hybrid · D3',
    title: 'D3 Hybrid Router',
    subtitle: 'hybrid · abstain < 0.60',
    status: state?.phase === PHASES.REFLECTION ? 'running' : d3Decisions.length > 0 || hasReflectionErrors ? 'done' : 'standby',
    progressPct: d3Decisions.length > 0 ? 100 : null,
    chefPreset: 'reflection-auditor',
    chefLabel: 'DecisionRouter (System 1)',
    checkpoints: [
      { label: 'Fast-path 0ms', ok: d3Decisions.some((d) => d.fastPath), state: 'standby' },
      { label: 'OpenRouter HTTP', ok: d3Decisions.some((d) => d.driver === 'openrouter'), state: 'standby' },
    ],
    metricText: lastD3?.choice || state?.reflection?.last_choice || 'Sẵn sàng',
    ingredients: ['D2 failure category', 'DAG calls[]', 'consec_failures'],
    thinkingNote: 'Định tuyến 1 trong 4 chiến lược Choice 1..4; tự động giữ quyền cho con người (abstain) nếu confidence < 0.60.',
    toolCalls: d3Decisions.slice(-4).map((d) => ({
      tool: 'D3_reflection_route',
      label: 'Định tuyến D3',
      argsSummary: d.driver,
      status: d.abstained ? 'warning' : 'done',
      resultSummary: `${d.choice} (${Math.round((d.confidence || 0) * 100)}%)`,
    })),
    handoff: [lastD3 ? `Đã chọn ${lastD3.choice}` : '4 nhánh Choice 1..4'],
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
      status: id === 'block_choice_4' && state?.reflection?.awaiting_human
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
      metricText: choiceHit(choiceKey) ? 'Đã kích hoạt' : 'Nhánh dự phòng',
      ingredients: ['Kết quả định tuyến từ D3 Hybrid Router'],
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

  const nC1 = makeChoiceNode('block_choice_1', 'choice_1_spec', 'C1 · Fix Spec', 'Back to Zone 1 · dictionary', 'Mâu thuẫn đặc tả/pinout -> quay về Info Dictionary (Zone 1) cập nhật và khoá lại.');
  const nC2 = makeChoiceNode('block_choice_2', 'choice_2_upstream', 'C2 · Rollback Wave', 'Unlock guard() · Zone 2A', 'Lỗi từ callee ở Wave trước -> mở khoá Freeze Guard và quay lui đúng Wave trước đó.');
  const nC3 = makeChoiceNode('block_choice_3', 'choice_3_current', 'C3 · Local Patch', 'Back to Zone 2B · AST patch', 'Lỗi cục bộ tại module hiện tại -> bơm prompt_lessons.json và vá cục bộ ở Zone 2B.');
  const nC4 = makeChoiceNode('block_choice_4', 'choice_4_human', 'C4 · Human Gate', 'awaiting_human · D3 < 0.60', 'Confidence < 0.60 hoặc bế tắc vượt ngưỡng -> leo thang hỏi kỹ sư con người.');

  const nodes = [
    nIngest, nDecompose, nDict, nContractLock,
    nWaveSched, nFreezeGuard,
    nPseudo, nPython, nRtlCoder, nEdaGates, nPromptOpt, nTurnGuard,
    nTopSynth, nSignoff,
    nVcdD2, nD3Router, nC1, nC2, nC3, nC4,
  ];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  // ── ORTHOGONAL EDGES & FEEDBACK LOOPS ─────────────────────────────────────────
  const edges = [];
  const resolveEdgeStatus = (a, b) => {
    if ((a?.status === 'done' || a?.status === 'running') && b?.status === 'running') return 'in_transit';
    if (a?.status === 'done') return 'delivered';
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
        countLabel: `${items.length} mục`,
        status: pktStatus,
        items,
      },
    });
  };

  // Zone 1 vertical spine (x=127)
  addEdge({ id: 'ingest->decompose', from: 'block_ingest', to: 'block_decompose', axis: 'y', hopOrder: 0, pts: [[127, 132], [127, 168]], pillX: 127, pillY: 150, badge: ingestedSpec?.line_count ? `${ingestedSpec.line_count} dòng` : 'SPEC', shortBadge: ingestedSpec?.line_count ? `${ingestedSpec.line_count}d` : 'SPEC', items: nIngest.handoff });
  addEdge({ id: 'decompose->dict', from: 'block_decompose', to: 'block_dict', axis: 'y', hopOrder: 1, pts: [[127, 242], [127, 278]], pillX: 127, pillY: 260, badge: subs.length ? `${subs.length} mod` : 'DAG', shortBadge: subs.length ? `${subs.length}m` : 'DAG', items: nDecompose.handoff });
  addEdge({ id: 'dict->lock', from: 'block_dict', to: 'block_contract_lock', axis: 'y', hopOrder: 2, pts: [[127, 352], [127, 388]], pillX: 127, pillY: 370, badge: 'pinout', shortBadge: 'pin', items: nDict.handoff });

  // Zone 1 (Contract Lock) -> Zone 2A (Wave Scheduler) through Corridor 1 (x=260)
  addEdge({ id: 'lock->wave', from: 'block_contract_lock', to: 'block_wave_sched', axis: 'x', hopOrder: 3, pts: [[215, 425], [260, 425], [260, 93], [356, 93]], pillX: 260, pillY: 258, badge: subs.length ? `${subs.length} hợp đồng` : 'Contract', shortBadge: subs.length ? `${subs.length} hd` : 'Lock', items: nContractLock.handoff });

  // Zone 2A internal: Wave Scheduler -> Freeze Guard
  addEdge({ id: 'wave->guard', from: 'block_wave_sched', to: 'block_freeze_guard', axis: 'x', hopOrder: 4, pts: [[532, 93], [656, 93]], pillX: 594, pillY: 93, badge: waveCols ? `${waveCols} Wave` : 'Wave', shortBadge: waveCols ? `${waveCols}W` : 'W0+', items: nWaveSched.handoff });

  // Zone 2A -> Zone 2B (into Pseudocode)
  addEdge({ id: 'wave->pseudo', from: 'block_wave_sched', to: 'block_pseudo', axis: 'y', hopOrder: 5, pts: [[386, 130], [386, 226]], pillX: 386, pillY: 166, badge: 'phòng sạch', shortBadge: 'W0→1', items: ['Fresh context per Sub-Func'] });

  // Zone 2B Progressive Coding Row 1
  addEdge({ id: 'pseudo->python', from: 'block_pseudo', to: 'block_python', axis: 'x', hopOrder: 6, pts: [[474, 263], [520, 263]], pillX: 497, pillY: 263, badge: `${pseudoDone}/${subs.length} md`, shortBadge: `${pseudoDone}/${subs.length}`, items: nPseudo.handoff });
  addEdge({ id: 'python->rtl', from: 'block_python', to: 'block_rtl_coder', axis: 'x', hopOrder: 7, pts: [[696, 263], [742, 263]], pillX: 719, pillY: 263, badge: `${totalVec} vec`, shortBadge: `${totalVec}v`, items: nPython.handoff });

  // Zone 2B Internal Coder Design Loop (Row 1 <-> Row 2)
  addEdge({ id: 'rtl->gates', from: 'block_rtl_coder', to: 'block_eda_gates', axis: 'y', hopOrder: 8, pts: [[830, 300], [830, 352]], pillX: 830, pillY: 326, badge: 'post-exec', shortBadge: '3-Gate', items: nRtlCoder.handoff });
  addEdge({ id: 'gates->opt', from: 'block_eda_gates', to: 'block_prompt_opt', axis: 'x', hopOrder: 8, kind: hasReflectionErrors ? 'feedback' : 'flow', pts: [[742, 389], [696, 389]], pillX: 719, pillY: 389, badge: lessons.length ? `${lessons.length} lỗi` : 'bài học', shortBadge: lessons.length ? `${lessons.length}L` : 'opt', items: nPromptOpt.ingredients, activeOverride: hasReflectionErrors, statusOverride: hasReflectionErrors ? 'delivered' : 'standby' });
  addEdge({ id: 'opt->turnguard', from: 'block_prompt_opt', to: 'block_turn_guard', axis: 'x', hopOrder: 8, kind: hasReflectionErrors ? 'feedback' : 'flow', pts: [[520, 389], [474, 389]], pillX: 497, pillY: 389, badge: 'steer', shortBadge: 'fix', items: nTurnGuard.ingredients, activeOverride: hasReflectionErrors, statusOverride: hasReflectionErrors ? 'delivered' : 'standby' });
  addEdge({ id: 'turnguard->rtl', from: 'block_turn_guard', to: 'block_rtl_coder', axis: 'y', hopOrder: 8, kind: 'feedback_return', pts: [[386, 352], [386, 326], [780, 326], [780, 300]], pillX: 608, pillY: 326, badge: 'ép sửa tiếp', shortBadge: 'retry', items: ['agent.steer()'], activeOverride: stopBlocks > 0 || hasReflectionErrors, statusOverride: stopBlocks > 0 || hasReflectionErrors ? 'delivered' : 'standby' });

  // Zone 2B (3-Gate PASS) -> Zone 4 (Top Synth -> RTL Signoff) through Corridor 2 (x=952)
  addEdge({ id: 'gates->topsynth', from: 'block_eda_gates', to: 'block_top_synth', axis: 'x', hopOrder: 9, pts: [[918, 389], [952, 389], [952, 93], [996, 93]], pillX: 952, pillY: 166, badge: `${rtlDone}/${subs.length} PASS`, shortBadge: `${rtlDone}/${subs.length}ok`, items: nEdaGates.handoff });
  addEdge({ id: 'topsynth->signoff', from: 'block_top_synth', to: 'block_signoff', axis: 'x', hopOrder: 10, pts: [[1172, 93], [1216, 93]], pillX: 1194, pillY: 93, badge: 'PPA', shortBadge: 'PPA', items: nTopSynth.handoff });

  // Zone 2B (3-Gate FAIL) -> Zone 3 (VCD & D2 -> D3 Router -> 4 Choices)
  addEdge({ id: 'gates->vcdd2', from: 'block_eda_gates', to: 'block_vcd_d2', axis: 'x', hopOrder: 9, kind: 'feedback', pts: [[918, 405], [964, 405], [964, 263], [996, 263]], pillX: 964, pillY: 334, badge: 'Fail Log+VCD', shortBadge: hasReflectionErrors ? `${totalRetries}x` : 'Fail', items: nVcdD2.ingredients, activeOverride: hasReflectionErrors, statusOverride: state?.phase === PHASES.REFLECTION ? 'in_transit' : hasReflectionErrors ? 'delivered' : 'standby' });
  addEdge({ id: 'vcdd2->d3', from: 'block_vcd_d2', to: 'block_d3_router', axis: 'x', hopOrder: 9, kind: 'feedback', pts: [[1172, 263], [1216, 263]], pillX: 1194, pillY: 263, badge: 'D2→D3', shortBadge: 'D3', items: nVcdD2.handoff, activeOverride: hasReflectionErrors, statusOverride: hasReflectionErrors ? 'delivered' : 'standby' });
  addEdge({ id: 'd3->c1', from: 'block_d3_router', to: 'block_choice_1', axis: 'y', hopOrder: 10, kind: 'feedback', pts: [[1268, 300], [1268, 315], [1084, 315], [1084, 332]], pillX: 1152, pillY: 315, badge: 'C1', shortBadge: 'C1', activeOverride: choiceHit('choice_1_spec'), statusOverride: choiceHit('choice_1_spec') ? 'delivered' : 'standby' });
  addEdge({ id: 'd3->c2', from: 'block_d3_router', to: 'block_choice_2', axis: 'y', hopOrder: 10, kind: 'feedback', pts: [[1304, 300], [1304, 332]], pillX: 1304, pillY: 316, badge: 'C2', shortBadge: 'C2', activeOverride: choiceHit('choice_2_upstream'), statusOverride: choiceHit('choice_2_upstream') ? 'delivered' : 'standby' });
  addEdge({ id: 'd3->c3', from: 'block_d3_router', to: 'block_choice_3', axis: 'y', hopOrder: 10, kind: 'feedback', pts: [[1240, 300], [1240, 315], [1194, 315], [1194, 422], [1172, 422]], pillX: 1194, pillY: 374, badge: 'C3', shortBadge: 'C3', activeOverride: choiceHit('choice_3_current'), statusOverride: choiceHit('choice_3_current') ? 'delivered' : 'standby' });
  addEdge({ id: 'd3->c4', from: 'block_d3_router', to: 'block_choice_4', axis: 'y', hopOrder: 10, kind: 'feedback', pts: [[1356, 300], [1356, 315], [1398, 315], [1398, 432], [1392, 432]], pillX: 1356, pillY: 315, badge: 'C4', shortBadge: 'C4', activeOverride: choiceHit('choice_4_human') || Boolean(state?.reflection?.awaiting_human), statusOverride: (choiceHit('choice_4_human') || state?.reflection?.awaiting_human) ? 'delivered' : 'standby' });

  // Choice 1..3 Feedback Return Loops along bottom corridor (y=502, y=522)
  addEdge({ id: 'c1->dict', from: 'block_choice_1', to: 'block_dict', axis: 'y', hopOrder: 11, kind: 'feedback_return', pts: [[1030, 388], [1030, 502], [248, 502], [248, 315], [215, 315]], pillX: 608, pillY: 502, badge: 'C1: Quay sửa Dictionary (Khối 1)', shortBadge: 'C1→K1', activeOverride: choiceHit('choice_1_spec'), statusOverride: choiceHit('choice_1_spec') ? 'delivered' : 'standby' });
  addEdge({ id: 'c2->wave', from: 'block_choice_2', to: 'block_wave_sched', axis: 'y', hopOrder: 11, kind: 'feedback_return', pts: [[1304, 388], [1304, 522], [270, 522], [270, 112], [356, 112]], pillX: 720, pillY: 522, badge: 'C2: Rollback Wave trước (Khối 2A)', shortBadge: 'C2→2A', activeOverride: choiceHit('choice_2_upstream'), statusOverride: choiceHit('choice_2_upstream') ? 'delivered' : 'standby' });
  addEdge({ id: 'c3->rtl', from: 'block_choice_3', to: 'block_rtl_coder', axis: 'x', hopOrder: 11, kind: 'feedback_return', pts: [[996, 432], [940, 432], [940, 263], [918, 263]], pillX: 940, pillY: 432, badge: 'C3: Vá cục bộ (Khối 2B)', shortBadge: 'C3→2B', activeOverride: hasReflectionErrors || choiceHit('choice_3_current'), statusOverride: (hasReflectionErrors || choiceHit('choice_3_current')) ? 'delivered' : 'standby' });

  const avgModPct = subs.length > 0 ? subs.reduce((acc, s) => acc + calcModuleProgress(s), 0) / subs.length : 0;
  const doneModules = subs.filter((s) => (s.synth_clean || s.quartus_verified) && s.latch_count === 0 && (s.sv_verified || s.quartus_verified)).length;
  const overallPercent = state?.phase === PHASES.COMPLETED
    ? 100
    : Math.round(nIngest.progressPct * 0.1 + nDict.progressPct * 0.15 + avgModPct * 0.6 + nSignoff.progressPct * 0.15);

  const runningNode = nodes.find((n) => n.status === 'running') || null;
  const activeAction = runningNode
    ? `Đang chạy: ${runningNode.chefLabel} (${runningNode.title})`
    : state?.phase === PHASES.COMPLETED
      ? quartusReport?.stats
        ? `Hoàn tất ${doneModules}/${subs.length} module · Cyclone II ${quartusReport.stats.total_logic_elements ?? 0} LE · 0 latch`
        : `Hoàn tất ${doneModules}/${subs.length} module · ${ppaReport?.top_stats?.cells_total ?? 0} cells · 0 latch`
      : contractDone
        ? `Sẵn sàng thiết kế (${doneModules}/${subs.length} module hoàn tất)`
        : 'Chờ cung cấp Spec để bắt đầu luồng';

  return {
    workspace: resolvedCwd,
    phase: state?.phase || PHASES.STAGE0_INGEST,
    topModule: state?.top_module || null,
    activeStationId: resolveKitchenStationId({ state }),
    lastPacketEvent: activity?.lastPacketEvent || null,
    summary: {
      totalModules: subs.length,
      doneModules,
      waveCount: waveCols,
      totalRetries,
      cellsTotal: ppaReport?.top_stats?.cells_total ?? null,
      dffCount: ppaReport?.top_stats?.dff_count ?? null,
    },
    pipeline: {
      percent: overallPercent,
      activeAction,
      stages: [
        { id: 'ingest', label: '1. Understand & Contract', status: contractDone ? 'done' : nIngest.status, percent: nContractLock.progressPct, targetNodeId: 'block_dict' },
        { id: 'wave', label: '2A. Wave & Guard', status: nWaveSched.status, percent: nWaveSched.progressPct, targetNodeId: 'block_wave_sched' },
        { id: 'coding', label: '2B. Progressive + 3-Gate', status: hasLatchErr ? 'error' : subs.length === 0 ? 'idle' : rtlDone === subs.length ? 'done' : contractDone ? 'running' : 'idle', percent: Math.round(avgModPct), targetNodeId: 'block_eda_gates' },
        { id: 'reflection', label: '3. Reflection (C1..C4)', status: nD3Router.status, percent: nD3Router.progressPct, targetNodeId: 'block_d3_router' },
        { id: 'signoff', label: '4. Synth & Signoff', status: nSignoff.status, percent: nSignoff.progressPct, targetNodeId: 'block_signoff' },
      ],
    },
    bounds: { ...FIXED_BOUNDS },
    zones: FIXED_ZONES,
    nodes,
    edges,
  };
}
