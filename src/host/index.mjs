/**
 * Unified Host Cordis Plugin for Spec2RTL Studio (`spec2rtl-studio`).
 *
 * Composes:
 *   - 11 Native RTL / EDA Tools (`defineTool`)
 *   - Monotonic Runtime Guards (`ctx.tools.guard`) + Role Scopes (`child.ctx.tools.restrict`)
 *   - KV-cache-safe Hardware Pinout Contract (`systemPrompt.context`)
 *   - Provider Lock-In Guard (DeepSeek-only in strict mode, or DeepSeek + configured self-hosted)
 *   - System 1 Decision Router (`ctx.rtlDecisionRouter`) + Auto-RAG (K <= 2, 1200ms cap)
 *   - Realtime Web Cockpit HTTP + SSE Endpoints (`/api/rtl-studio/snapshot`, `/api/rtl-studio/stream`)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { resolveDshDep, importDshDep } from './dsh-resolve.mjs';

import {
  STATE_DIR,
  TRACE_FILE,
  DECISIONS_FILE,
  DICT_FILE,
  INGEST_FILE,
  TASK_BRIEF_FILE,
  SPEC_EXTRACTED_FILE,
  PPA_FILE,
  QUARTUS_REPORT_FILE,
  PHASES,
  KNOWN_ROLES,
  atomicWriteFileSync,
  readJsonSafe,
  loadState,
  loadLessons,
  resolveTargetFlow,
  isSubfunctionVerified,
  getActiveSubfunction,
  getReadySubfunctions,
  formatPinnedContractBlock,
  evaluatePreToolGateSync,
  handleHookEvent,
  normalizeDictionaryEntries,
  isModuleGateLevelOnly,
  isNoWorkspaceCwd,
  hasPipelineStarted,
} from '../core/engine.mjs';
import {
  DEFAULT_OPENROUTER_DECISIONS_URL,
  createDecisionRouter,
  parseToggleFlag,
  isDecisionModelEnabled,
  resolveConcreteModelSelection,
  maskDecisionKeyHint,
  probeDecisionConnection,
} from '../core/decision-router.mjs';
import { USAGE_FILE, calculateStepCost, summarizeWorkspaceCost } from '../core/cost-tracker.mjs';
import {
  ROLE_LABELS_VI,
  TOOL_LABELS_VI,
  resolveKitchenStationId,
  buildKitchenWorkflow,
  computeWorkflowVerdict,
  classifyCrudOp,
  extractToolFilePaths,
} from '../core/kitchen-graph.mjs';
import {
  CHATGPT_PROVIDER_ID,
  CHATGPT_CREDENTIAL_KEY,
  createChatGptOAuthManager,
  syncGrantToCredentialsYamlFile,
} from '../core/chatgpt-oauth.mjs';
import { retrieveHardwarePatterns, formatRagContextBlock } from '../rag/rag-corpus.mjs';
import {
  listGlobalDocs,
  uploadAndParseGlobalDoc,
  reparseGlobalDoc,
  readGlobalDocPreview,
  deleteGlobalDoc,
  toggleGlobalDoc,
  toggleAllGlobalDocs,
  probeMarkitdownAvailability,
} from '../core/global-docs.mjs';
import { probeAllEdaTools } from './eda-runner.mjs';
import { registerRtlTools } from './tools.mjs';

const schemasteryMod = resolveDshDep('@deepseek-ai/schemastery');
const z = schemasteryMod.default ?? schemasteryMod;

export const name = 'rtl-studio-host';
export const inject = [];

export const Config = z.object({
  strictDeepSeekOnly: z.boolean().default(false),
  strictMultiagent: z.boolean().default(true),
  decisionDriver: z.string().default(''),
  decisionModel: z.string().default(''),
  decisionApiUrl: z.string().default(''),
  codeMode: z.string().default(''),
  economyModel: z.string().default(''),
  frontierModel: z.string().default(''),
  watchWorkspace: z.string().default(''),
  persistSettings: z.boolean().default(false),
  settingsFilePath: z.string().default(''),
  credentialsFilePath: z.string().default(''),
  chatgptAccountsPath: z.string().default(''),
  codexAuthPath: z.string().default(''),
});

function readPersistedStudioSettings(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writePersistedStudioSettings(filePath, data) {
  if (!filePath) return;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    atomicWriteFileSync(filePath, JSON.stringify(data, null, 2) + '\n');
  } catch {
    // Never break HTTP config save on filesystem warning
  }
}

function readStoredDecisionApiKey(credPath) {
  if (!credPath || !fs.existsSync(credPath)) return '';
  try {
    const raw = fs.readFileSync(credPath, 'utf8');
    const m = raw.match(/^\s*OPENROUTER_API_KEY\s*:\s*(.+)$/m);
    if (!m) return '';
    return m[1].trim().replace(/^['"]|['"]$/g, '');
  } catch {
    return '';
  }
}

function writeStoredDecisionApiKey(credPath, nextKey) {
  if (!credPath) return;
  try {
    fs.mkdirSync(path.dirname(credPath), { recursive: true });
    const existing = fs.existsSync(credPath) ? fs.readFileSync(credPath, 'utf8') : '';
    const cleanedKey = String(nextKey || '').trim();
    const isV1Doc = /^\s*version\s*:\s*1\b/m.test(existing);
    if (isV1Doc) {
      const lines = existing.split(/\r?\n/);
      const filtered = lines.filter((l, idx) => !(idx === lines.length - 1 && l === '') && !/^\s*OPENROUTER_API_KEY\s*:/.test(l));
      if (cleanedKey) {
        const refsIdx = filtered.findIndex((l) => /^refs\s*:\s*$/.test(l));
        if (refsIdx >= 0) {
          filtered.splice(refsIdx + 1, 0, `  OPENROUTER_API_KEY: ${JSON.stringify(cleanedKey)}`);
        } else {
          const verIdx = filtered.findIndex((l) => /^version\s*:\s*1\b/.test(l));
          filtered.splice(verIdx >= 0 ? verIdx + 1 : 0, 0, 'refs:', `  OPENROUTER_API_KEY: ${JSON.stringify(cleanedKey)}`);
        }
      }
      atomicWriteFileSync(credPath, `${filtered.join('\n')}\n`);
    } else {
      const lines = existing ? existing.split(/\r?\n/) : [];
      const keyLineRe = /^\s*OPENROUTER_API_KEY\s*:/;
      const filtered = lines.filter((l, idx) => !(idx === lines.length - 1 && l === '') && !keyLineRe.test(l));
      if (cleanedKey) {
        filtered.push(`OPENROUTER_API_KEY: ${JSON.stringify(cleanedKey)}`);
      }
      const content = filtered.length > 0 ? filtered.join('\n') + '\n' : '';
      atomicWriteFileSync(credPath, content);
    }
    if (process.platform !== 'win32') {
      try { fs.chmodSync(credPath, 0o600); } catch {}
    }
  } catch {
    // Non-fatal
  }
}

function detectDecisionProviderPreset(driver, apiUrl) {
  const d = String(driver || '').trim().toLowerCase();
  if (d === 'calibrated-local' || d === 'none') return 'local';
  const u = String(apiUrl || DEFAULT_OPENROUTER_DECISIONS_URL).trim();
  try {
    const host = new URL(u).hostname;
    if (/(?:^|\.)openrouter\.ai$/i.test(host)) return 'openrouter';
  } catch {
    if (/(?:^|[/.])openrouter\.ai(?:\/|$)/i.test(u)) return 'openrouter';
  }
  return 'custom';
}

function parseHttpEndpointOrigin(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    if (!u.hostname) return null;
    return `${u.protocol}//${u.host.toLowerCase()}`;
  } catch {
    return null;
  }
}

function ensureOwnerPeer(res, peer) {
  if (peer !== undefined && peer?.principal?.kind !== 'owner') {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: false, error: 'Forbidden: owner session required.' }));
    return false;
  }
  return true;
}

const ROLE_SET = new Set(KNOWN_ROLES);
const CONTEXT_SOURCE = { kind: 'rtl-studio' };
const KITCHEN_ACTIVITY_FILE = 'kitchen_activity.json';
const MAX_PREVIEW_BYTES = 24576;
const FORBIDDEN_PREVIEW_RE = /(?:^|\/)(?:\.env(?:\.|$)|\.credentials(?:\.|$)|.*credentials.*\.(?:ya?ml|json|txt)$|id_rsa|id_ed25519|\.git(?:\/|$)|node_modules(?:\/|$))|\.(?:pem|key|p12|pfx|jks|keystore|kdbx)$/i;

/**
 * Collect hardware deliverables (`outputs`) and pipeline verification specs (`artifacts`)
 * inside a workspace for the right-side Session Panel.
 */
export function collectSessionOutputsAndArtifacts(targetCwd) {
  if (!targetCwd || isNoWorkspaceCwd(targetCwd)) return { outputs: [], artifacts: [] };
  const rootDir = path.resolve(targetCwd);
  if (!fs.existsSync(rootDir)) return { outputs: [], artifacts: [] };

  const state = loadState(rootDir);
  const subsByBase = new Map();
  for (const sf of state?.subfunctions || []) {
    if (sf?.name) subsByBase.set(String(sf.name).toLowerCase(), sf);
  }

  const outputs = [];
  const artifacts = [];
  const seenOut = new Set();
  const seenArt = new Set();

  const pushEntry = (list, seen, absPath, category, extra = {}) => {
    if (!absPath || !fs.existsSync(absPath)) return;
    let stat;
    try {
      stat = fs.statSync(absPath);
      if (!stat.isFile()) return;
    } catch {
      return;
    }
    const relPath = path.relative(rootDir, absPath).replace(/\\/g, '/');
    if (!relPath || relPath.startsWith('..') || FORBIDDEN_PREVIEW_RE.test(relPath)) return;
    const key = relPath.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const name = path.basename(absPath);
    const ext = path.extname(name).toLowerCase();
    list.push({
      id: `${category}:${relPath}`,
      name,
      label: extra.label || name,
      ext,
      relPath,
      fullPath: absPath,
      category,
      sizeBytes: stat.size,
      mtimeMs: Math.round(stat.mtimeMs || 0),
      statusBadge: extra.statusBadge || '',
    });
  };

  const scanFlatDir = (subDir, extRe, list, seen, category, resolver = null) => {
    const dirPath = subDir ? path.join(rootDir, subDir) : rootDir;
    if (!fs.existsSync(dirPath)) return;
    let entries;
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      if (!ent.isFile() || !extRe.test(ent.name)) continue;
      const full = path.join(dirPath, ent.name);
      const extra = typeof resolver === 'function' ? resolver(ent.name, full) : {};
      pushEntry(list, seen, full, category, extra);
      if (list.length >= 40) return;
    }
  };

  // 1. Outputs: RTL sources, testbenches, Quartus deliverables, VCD waveforms, signoff reports
  scanFlatDir('rtl', /\.(?:sv|v|svh|vh)$/i, outputs, seenOut, 'rtl', (fname) => {
    const modKey = fname.replace(/\.[^.]+$/, '').toLowerCase();
    const sf = subsByBase.get(modKey);
    const isPass = Boolean(sf && ((sf.lint_clean && sf.sv_verified && sf.synth_clean) || sf.quartus_verified) && Number(sf.latch_count ?? 0) === 0);
    return { statusBadge: isPass ? 'PASS' : '' };
  });
  scanFlatDir('tb', /\.(?:sv|v)$/i, outputs, seenOut, 'tb', (fname) => {
    const modKey = fname.replace(/^tb_/i, '').replace(/\.[^.]+$/, '').toLowerCase();
    const sf = subsByBase.get(modKey);
    return { statusBadge: sf?.sv_verified ? 'SIM OK' : '' };
  });
  scanFlatDir('quartus', /\.(?:qpf|qsf|vwf|bsf|sof|pof)$/i, outputs, seenOut, 'quartus');
  scanFlatDir('', /\.(?:sv|v|qpf|qsf|vwf|bsf|vcd)$/i, outputs, seenOut, 'output');
  scanFlatDir(STATE_DIR, /\.vcd$/i, outputs, seenOut, 'waveform');
  pushEntry(outputs, seenOut, path.join(rootDir, STATE_DIR, PPA_FILE), 'report', { statusBadge: 'PPA' });
  pushEntry(outputs, seenOut, path.join(rootDir, STATE_DIR, QUARTUS_REPORT_FILE), 'report', { statusBadge: 'Q2' });

  // 2. Artifacts: pipeline contracts, summaries, DAG plan, pseudocode, golden models & vectors
  const coreArtifacts = [
    [path.join(rootDir, STATE_DIR, 'plan.json'), 'Wave DAG Plan (plan.json)', 'contract'],
    [path.join(rootDir, STATE_DIR, DICT_FILE), 'Info Dictionary (info_dictionary.json)', 'contract'],
    [path.join(rootDir, STATE_DIR, 'summaries.md'), 'Spec Summaries (summaries.md)', 'spec'],
    [path.join(rootDir, STATE_DIR, INGEST_FILE), 'Ingested Spec (ingested_spec.json)', 'spec'],
    [path.join(rootDir, STATE_DIR, SPEC_EXTRACTED_FILE), 'Extracted Spec Text', 'spec'],
    [path.join(rootDir, STATE_DIR, TASK_BRIEF_FILE), 'Task Brief', 'spec'],
    [path.join(rootDir, STATE_DIR, 'prompt_lessons.json'), 'Reflection Lessons', 'reflection'],
  ];
  for (const [p, label, cat] of coreArtifacts) {
    pushEntry(artifacts, seenArt, p, cat, { label });
  }
  scanFlatDir(path.join(STATE_DIR, 'pseudocode'), /\.(?:md|txt)$/i, artifacts, seenArt, 'pseudocode');
  scanFlatDir(path.join(STATE_DIR, 'golden'), /\.(?:json|py)$/i, artifacts, seenArt, 'golden');
  scanFlatDir(path.join(STATE_DIR, 'checkpoints'), /\.(?:sv|v)$/i, artifacts, seenArt, 'checkpoint');

  return {
    outputs: outputs.slice(0, 40),
    artifacts: artifacts.slice(0, 40),
  };
}

/**
 * Safely read a workspace-relative text file for Inspector Sidebar preview.
 * Enforces workspace containment (post-realpath), secret denylist, binary guard, and 24KB read cap.
 */
export function readWorkspacePreviewFile(targetCwd, rawRelPath) {
  if (!targetCwd) return { ok: false, status: 400, error: 'Workspace directory missing.' };
  const cleaned = String(rawRelPath || '').trim().replace(/\\/g, '/');
  if (!cleaned || cleaned.includes('\0') || cleaned.length > 260) {
    return { ok: false, status: 400, error: 'Invalid file path.' };
  }
  if (path.isAbsolute(cleaned) || /^[A-Za-z]:/.test(cleaned)) {
    return { ok: false, status: 403, error: 'Absolute paths are not allowed.' };
  }

  const rootDir = path.resolve(targetCwd);
  let rootReal = rootDir;
  try {
    rootReal = fs.realpathSync(rootDir);
  } catch {
    return { ok: false, status: 404, error: 'Workspace directory not found.' };
  }

  const candidate = path.resolve(rootDir, cleaned);
  const relFromRoot = path.relative(rootDir, candidate);
  if (!relFromRoot || relFromRoot.startsWith('..') || path.isAbsolute(relFromRoot)) {
    return { ok: false, status: 403, error: 'Path escapes active workspace boundary.' };
  }
  const relSlash = relFromRoot.replace(/\\/g, '/');
  if (FORBIDDEN_PREVIEW_RE.test(relSlash)) {
    return { ok: false, status: 403, error: 'Access to restricted or secret file is blocked.' };
  }

  if (!fs.existsSync(candidate)) {
    return { ok: false, status: 404, error: `File not found: ${relSlash}` };
  }

  let realFile;
  try {
    realFile = fs.realpathSync(candidate);
  } catch {
    return { ok: false, status: 404, error: `File not accessible: ${relSlash}` };
  }
  const realRel = path.relative(rootReal, realFile);
  if (!realRel || realRel.startsWith('..') || path.isAbsolute(realRel)) {
    return { ok: false, status: 403, error: 'Symlink escapes workspace boundary.' };
  }
  const realSlash = realRel.replace(/\\/g, '/');
  if (FORBIDDEN_PREVIEW_RE.test(realSlash)) {
    return { ok: false, status: 403, error: 'Access to restricted or secret file is blocked.' };
  }

  let stat;
  let fd;
  try {
    stat = fs.statSync(realFile);
    if (!stat.isFile()) {
      return { ok: false, status: 400, error: 'Target path is not a regular file.' };
    }
    const bytesToRead = Math.min(stat.size, MAX_PREVIEW_BYTES);
    const buf = Buffer.alloc(bytesToRead);
    fd = fs.openSync(realFile, 'r');
    const bytesRead = bytesToRead > 0 ? fs.readSync(fd, buf, 0, bytesToRead, 0) : 0;
    const slice = buf.subarray(0, bytesRead);
    if (slice.includes(0)) {
      return { ok: false, status: 415, error: 'Binary file cannot be previewed as text.' };
    }
    return {
      ok: true,
      status: 200,
      path: realSlash,
      size: stat.size,
      truncated: stat.size > MAX_PREVIEW_BYTES,
      content: slice.toString('utf8'),
    };
  } catch (err) {
    return { ok: false, status: 500, error: err?.message || String(err) };
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

function clipText(str, maxLen = 600) {
  const s = String(str || '').trim();
  if (!s) return '';
  return s.length > maxLen ? `${s.slice(0, maxLen)}...` : s;
}

function summarizeToolArgs(toolInput = {}) {
  if (!toolInput || typeof toolInput !== 'object') return '';
  const raw =
    toolInput.description ||
    toolInput.path ||
    toolInput.file_path ||
    toolInput.target_file ||
    toolInput.vcd_path ||
    toolInput.test_path ||
    toolInput.top ||
    toolInput.subfunction_name ||
    (Array.isArray(toolInput.files) ? toolInput.files.join(', ') : '') ||
    (Array.isArray(toolInput.sources) ? toolInput.sources.join(', ') : '') ||
    toolInput.query ||
    toolInput.target ||
    toolInput.label ||
    toolInput.command ||
    '';
  return clipText(raw, 96);
}

function summarizeToolResult(responseText = '') {
  const firstLine = String(responseText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean) || '';
  return clipText(firstLine, 140);
}

function makeMessage(text) {
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: CONTEXT_SOURCE,
  };
}

function blocksToText(content) {
  if (!Array.isArray(content)) return '';
  return content.filter((b) => b?.type === 'text').map((b) => b.text).join('');
}

async function resolveAgentCwd(ctx, agent, signal, committedOnly = false) {
  const wd = ctx.get?.('workingDirectory');
  if (wd && agent?.session) {
    try {
      const dir = committedOnly ? wd.get?.(agent.session) : await wd.ensure?.(agent, signal);
      if (dir) return dir;
    } catch {
      // Fallback to session header
    }
  }
  return agent?.session?.header?.cwd || process.cwd();
}

function resolveAgentCwdSync(ctx, agent) {
  const wd = ctx.get?.('workingDirectory');
  if (wd && agent?.session) {
    try {
      const dir = wd.get?.(agent.session);
      if (dir) return dir;
    } catch {
      // Fallback
    }
  }
  return agent?.session?.header?.cwd || process.cwd();
}

function isChildSubagent(agent) {
  const h = agent?.session?.header;
  return Boolean(h && (Number(h.delegationDepth) > 0 || h.origin === 'subagent' || h.parentSession));
}

function resolveAgentRole(ctx, agent, explicitName = '') {
  if (!agent && !explicitName) return null;
  let resolved = null;
  const headerPreset = agent?.session?.header?.agentPreset;
  if (typeof headerPreset === 'string' && ROLE_SET.has(headerPreset)) {
    resolved = headerPreset;
  }

  if (!resolved) {
    const presetSvc = ctx.get?.('agentPresets');
    if (presetSvc?.composedPreset && agent?.ctx) {
      try {
        const p = presetSvc.composedPreset(agent.ctx);
        if (typeof p === 'string' && ROLE_SET.has(p)) resolved = p;
      } catch {
        // Ignore miss
      }
    }
    if (!resolved && presetSvc?.projection?.stateOf && agent?.session) {
      try {
        const p = presetSvc.projection.stateOf(agent.session);
        if (typeof p === 'string' && ROLE_SET.has(p)) resolved = p;
      } catch {
        // Ignore miss
      }
    }
  }

  if (!resolved) {
    const hint = `${explicitName || ''} ${agent?.id || ''}`.toLowerCase();
    for (const r of ROLE_SET) {
      if (hint.includes(r)) {
        resolved = r;
        break;
      }
    }
  }

  if (isChildSubagent(agent) && (resolved === 'rtl-orchestrator' || resolved === 'spec2rtl-orchestrator')) {
    return 'subagent-worker';
  }
  return resolved;
}

function readTailJsonl(filePath, limit = 25) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  try {
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean);
    return lines
      .slice(-limit)
      .map((l) => {
        try {
          return JSON.parse(l);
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
 * Check whether an LLM provider id complies with Studio lock-in rules.
 */
export function isProviderAllowed(provider, strictDeepSeekOnly) {
  if (!provider) return true;
  const p = String(provider).toLowerCase();
  if (p.startsWith('deepseek')) return true;
  if (!strictDeepSeekOnly) return true;
  return false;
}

/**
 * Build a zero-cold-start briefing injected once on subagent creation so child workers
 * skip redundant glob/read/rtl_status/skill lookups and immediately write or verify artifacts.
 */
export function buildSubagentFastStartBrief(cwd, role, state = null, opts = {}) {
  const resolvedCwd = cwd || process.cwd();
  const s = state || loadState(resolvedCwd);
  const flow = resolveTargetFlow(s?.target_flow);
  const subs = Array.isArray(s?.subfunctions) ? s.subfunctions : [];
  const specDir = path.join(resolvedCwd, STATE_DIR);
  const sortedSubs = [...subs].sort((a, b) => Number(a.wave ?? 0) - Number(b.wave ?? 0));

  const lines = [
    `[RTL Studio Child Subagent | Role: ${role || 'worker'} | Phase: ${s?.phase || PHASES.STAGE0_INGEST} | Flow: ${flow} | Top: ${s?.top_module || 'unset'}${opts?.codeMode ? ' | CodeMode: ON (run_code)' : ''}]`,
    'FAST-START RULE: Stage 1 contract (<spec2rtl_pinned_contract>), workspace file tree, golden vectors, DAG wave order, summaries, and flow rules are ALREADY preloaded below. Do NOT waste turns calling glob, rtl_status, skill, or re-reading summaries.md / plan.json / info_dictionary.json / *_vectors.json unless debugging a failure.',
  ];
  if (opts?.codeMode) {
    lines.push(
      'CODE MODE DEV LOOP: Execute writes AND verification (`spec_verify` / `python_golden_test` / `rtl_verify_all` / `quartus_compile`) in ONE `run_code` program (`timeoutMs: 240000` for EDA), `inspect()` ONLY compact pass/fail summaries, and finish with a 1-sentence reply (NEVER call `send_message` or `glob`).'
    );
  }

  // Preload compact workspace tree so workers skip initial glob scans
  const workspaceFiles = [];
  const skipDirs = new Set(['.git', 'node_modules', 'db', 'incremental_db', 'simulation', 'output_files']);
  const scanDirShallow = (relDir) => {
    const absDir = relDir ? path.join(resolvedCwd, relDir) : resolvedCwd;
    if (!fs.existsSync(absDir)) return;
    try {
      for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
        if (workspaceFiles.length >= 28) return;
        if (!entry.isFile()) continue;
        if (!relDir && entry.name.startsWith('.') && entry.name !== '.spec2rtl') continue;
        if (skipDirs.has(entry.name)) continue;
        workspaceFiles.push(relDir ? `${relDir}/${entry.name}` : entry.name);
      }
    } catch {
      // Ignore unreadable dir
    }
  };
  for (const subDir of ['', 'rtl', 'tb', 'golden', 'tests', `${STATE_DIR}/pseudocode`, `${STATE_DIR}/golden`]) {
    scanDirShallow(subDir);
  }
  if (workspaceFiles.length > 0) {
    lines.push(`<workspace_files>\n${workspaceFiles.sort().slice(0, 28).join(', ')}\n</workspace_files>`);
  }

  const ingSpec = readJsonSafe(path.join(specDir, INGEST_FILE), null);
  const taskBriefPath = path.join(specDir, TASK_BRIEF_FILE);
  if (fs.existsSync(taskBriefPath)) {
    try {
      const briefRaw = fs.readFileSync(taskBriefPath, 'utf8').trim();
      if (briefRaw) {
        const briefCap = role === 'spec-architect' || role === 'spec-verifier' ? 3200 : 1800;
        lines.push(`<spec2rtl_user_task_brief>\n${briefRaw.slice(0, briefCap)}\n</spec2rtl_user_task_brief>`);
      }
    } catch {
      // Ignore unreadable task brief
    }
  }
  if (role === 'spec-architect' && ingSpec) {
    let rawSpecExcerpt = '';
    const specCandidate = ingSpec.spec_path || s?.spec_path;
    const isPdfSpec = Boolean(specCandidate && String(specCandidate).toLowerCase().endsWith('.pdf'));
    const extractedRel = ingSpec.extracted_text_path || (isPdfSpec ? `${STATE_DIR}/${SPEC_EXTRACTED_FILE}` : null);
    const extractedAbs = extractedRel ? path.resolve(resolvedCwd, extractedRel) : null;
    if (extractedAbs && fs.existsSync(extractedAbs)) {
      try {
        rawSpecExcerpt = fs.readFileSync(extractedAbs, 'utf8').trim();
      } catch {
        // Ignore unreadable extracted spec text
      }
    } else if (specCandidate && !isPdfSpec) {
      const absSpec = path.isAbsolute(specCandidate) ? path.resolve(specCandidate) : path.resolve(resolvedCwd, specCandidate);
      const relCheck = path.relative(path.resolve(resolvedCwd), absSpec);
      if (!relCheck.startsWith('..') && !path.isAbsolute(relCheck) && fs.existsSync(absSpec)) {
        try {
          rawSpecExcerpt = fs.readFileSync(absSpec, 'utf8').trim();
        } catch {
          // Ignore unreadable raw spec
        }
      }
    } else if (isPdfSpec && Array.isArray(ingSpec.sections) && ingSpec.sections.length > 0) {
      rawSpecExcerpt = ingSpec.sections
        .slice(0, 12)
        .map((sec) => `## ${sec.title}\n${sec.excerpt || ''}`)
        .join('\n\n')
        .trim();
    }
    if (!rawSpecExcerpt) {
      rawSpecExcerpt = JSON.stringify(ingSpec, null, 2);
    }
    const excerptLimit = 4200;
    const isLargeSpec = rawSpecExcerpt.length > excerptLimit || Number(ingSpec.char_count || 0) > excerptLimit;
    const sectionIndex = Array.isArray(ingSpec.sections) && ingSpec.sections.length > 0 && isLargeSpec
      ? `\n<spec2rtl_section_index>\n${ingSpec.sections.map((sec) => `- [L${sec.start_line}-L${sec.end_line}] ${sec.title}`).join('\n')}\n</spec2rtl_section_index>`
      : '';
    const tablesPreview = Array.isArray(ingSpec.tables) && ingSpec.tables.length > 0 && isLargeSpec
      ? `\n<spec2rtl_extracted_tables>\n${ingSpec.tables.slice(0, 4).map((t) => t.join('\n')).join('\n\n').slice(0, 1200)}\n</spec2rtl_extracted_tables>`
      : '';
    const lineSpanTarget = extractedRel && fs.existsSync(extractedAbs) ? extractedRel : (specCandidate || 'the spec file');
    lines.push(
      `<spec2rtl_ingested_spec flow="${ingSpec.recommended_flow || flow}" gate_level="${Boolean(ingSpec.gate_level_requested)}" exhaustive_inputs="${Boolean(ingSpec.exhaustive_inputs_requested)}">\n${rawSpecExcerpt.slice(0, excerptLimit)}\n</spec2rtl_ingested_spec>${sectionIndex}${tablesPreview}`,
      `ARCHITECT FAST-START: spec_ingest ALREADY ran (see <spec2rtl_user_task_brief> and <spec2rtl_ingested_spec> above; if truncated, read exact line spans from "${lineSpanTarget}" using <spec2rtl_section_index>). Do NOT call glob or spec_ingest again — preserve exact top_module and port names/widths from <spec2rtl_user_task_brief>, set "clock_domain" to the exact bare clock port identifier (e.g. "clk", NEVER prose like "clk, active rising edge") or "combinational", write .spec2rtl/summaries.md + .spec2rtl/plan.json + .spec2rtl/info_dictionary.json in ONE parallel batch, then call spec_verify(target="contract").`
    );
  }

  if (sortedSubs.length > 0) {
    const dagRows = sortedSubs.map((sf) =>
      `- W${sf.wave ?? 0} ${sf.name} (calls=[${(sf.calls || []).join(',')}]): pseudo=${Boolean(sf.pseudocode_verified)} py=${Boolean(sf.python_verified)}(${sf.vectors_count || 0}v) lint=${Boolean(sf.lint_clean)} sim=${Boolean(sf.sv_verified)} synth=${Boolean(sf.synth_clean)} q2=${Boolean(sf.quartus_verified)}`
    );
    const planObj = readJsonSafe(path.join(specDir, 'plan.json'), null);
    const standalone = Array.isArray(planObj?.standalone_designs) && planObj.standalone_designs.length > 0
      ? `\nStandalone Deliverables: ${planObj.standalone_designs.join(', ')}`
      : '';
    lines.push(`<spec2rtl_wave_dag>\n${dagRows.join('\n')}${standalone}\n</spec2rtl_wave_dag>`);

    const dictEntries = normalizeDictionaryEntries(readJsonSafe(path.join(specDir, DICT_FILE), null));
    const dictByName = new Map(dictEntries.map((d) => [d.name, d]));
    const gateModules = sortedSubs
      .filter((sf) => isModuleGateLevelOnly(dictByName.get(sf.name), sf, ingSpec))
      .map((sf) => sf.name);
    if (gateModules.length > 0) {
      lines.push(`MANDATORY GATE-LEVEL MODULES: [${gateModules.join(', ')}] (pure structural nand/nor/not gates ONLY; behavioral always/reg/?: is HARD-BLOCKED)`);
    }
    if (ingSpec?.exhaustive_inputs_requested) {
      const exhTargets = (Array.isArray(planObj?.standalone_designs) && planObj.standalone_designs.length > 0
        ? planObj.standalone_designs
        : sortedSubs.length === 1 ? [sortedSubs[0].name] : [s?.top_module].filter(Boolean));
      if (exhTargets.length > 0) {
        lines.push(`MANDATORY EXHAUSTIVE INPUT COVERAGE: [${exhTargets.join(', ')}] (export ALL 2^B non-clock input combinations in golden/*_vectors.json — partial vectors are HARD-BLOCKED)`);
      }
    }

    if (role === 'rtl-workhorse') {
      if (sortedSubs.some((sf) => Number(sf.wave ?? 0) > 0)) {
        lines.push(
          'WAVE DAG WRITE RULE: Wave 0 leaf modules MUST be written and pass rtl_verify_all BEFORE creating any Wave 1+ file — NEVER combine Wave 0 and unverified-callee Wave 1+ RTL files in one apply_patch or the entire patch will be rejected.'
        );
      }
      const vecBlocks = [];
      let vecChars = 0;
      for (const sf of sortedSubs) {
        if (!sf.python_verified || isSubfunctionVerified(sf, flow) || vecChars >= 1600) continue;
        const vecRel = sf.vectors_path || `${STATE_DIR}/golden/${sf.name}_vectors.json`;
        const vecAbs = path.isAbsolute(vecRel) ? vecRel : path.resolve(resolvedCwd, vecRel);
        const vecRaw = readJsonSafe(vecAbs, null);
        const vecs = Array.isArray(vecRaw) ? vecRaw : (Array.isArray(vecRaw?.vectors) ? vecRaw.vectors : []);
        if (vecs.length === 0) continue;
        const redactVectorForWorkhorse = (v) => {
          if (!v || typeof v !== 'object') return v;
          const outKey = v.expected_outputs ? 'expected_outputs' : v.outputs ? 'outputs' : v.expected ? 'expected' : v.out ? 'out' : null;
          if (!outKey || !v[outKey] || typeof v[outKey] !== 'object') return v;
          const masked = {};
          for (const [k, rawVal] of Object.entries(v[outKey])) {
            const sVal = String(rawVal ?? '').trim().toLowerCase();
            if (sVal === 'x' || sVal === 'z' || sVal === '0' || sVal === '1' || rawVal === 0 || rawVal === 1 || typeof rawVal === 'boolean') {
              masked[k] = rawVal;
            } else if (typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal >= 0 && rawVal <= 255) {
              masked[k] = rawVal;
            } else if (/^\d+$/.test(sVal) && BigInt(sVal) <= 255n) {
              masked[k] = rawVal;
            } else if (/^0x[0-9a-f]{1,2}$/.test(sVal)) {
              masked[k] = rawVal;
            } else {
              masked[k] = '<oracle-hidden>';
            }
          }
          return { ...v, [outKey]: masked };
        };
        let body = '';
        if (vecs.length <= 20) {
          body = vecs.map((v) => JSON.stringify(redactVectorForWorkhorse(v))).join('\n');
        } else {
          let doneIdx = -1;
          const isCompletionKey = /^(?:done|.*_done|valid_out|out_valid|m_valid|ready_out)$/i;
          for (let vi = 3; vi < vecs.length - 2; vi++) {
            const expObj = vecs[vi]?.expected_outputs || vecs[vi]?.outputs || vecs[vi]?.expected || vecs[vi]?.out || null;
            if (!expObj || typeof expObj !== 'object') continue;
            const hit = Object.entries(expObj).some(([k, val]) => {
              if (!isCompletionKey.test(k)) return false;
              if (val === 1 || val === true) return true;
              const sVal = String(val ?? '').trim().toLowerCase();
              return sVal === '1' || sVal === '0x1' || sVal === "1'b1";
            });
            if (hit) {
              doneIdx = vi;
              break;
            }
          }
          const samples = [
            ...vecs.slice(0, 3).map((v) => JSON.stringify(redactVectorForWorkhorse(v))),
            ...(doneIdx >= 0 ? [`[first completion at index=${doneIdx}] ${JSON.stringify(redactVectorForWorkhorse(vecs[doneIdx]))}`] : []),
            ...vecs.slice(-2).map((v) => JSON.stringify(redactVectorForWorkhorse(v))),
          ];
          body = `[total=${vecs.length} vectors in ${vecRel}; sample first 3${doneIdx >= 0 ? ' + first completion' : ''} + last 2]\n` +
            samples.join('\n');
        }
        const entry = `[${sf.name} (${vecs.length} vectors)]\n${body}`;
        const remaining = 1600 - vecChars;
        if (remaining <= 0) break;
        const clipped = entry.length > remaining ? `${entry.slice(0, Math.max(0, remaining - 4))}\n...` : entry;
        vecBlocks.push(clipped);
        vecChars += clipped.length;
      }
      const hasStartBusyDone = sortedSubs.some((sf) => {
        const d = dictByName.get(sf.name);
        if (!d) return false;
        const ins = (d.inputs || []).map((p) => (typeof p === 'string' ? p.split(/[:\s]/)[0].trim() : p?.name));
        const outs = (d.outputs || []).map((p) => (typeof p === 'string' ? p.split(/[:\s]/)[0].trim() : p?.name));
        return ins.includes('start') && outs.includes('busy') && outs.includes('done');
      });
      if (hasStartBusyDone) {
        lines.push(
          '[HANDSHAKE AUTO-TB: For start/busy/done FSMs, auto-generated tb waits dynamically for done===1\'b1 (up to 16,384 cycles/tx) — NEVER unroll multi-step arithmetic into combinational for-loops; execute 1 iteration per posedge clk so Yosys synthesizes cleanly in seconds!]'
        );
      }
      if (vecBlocks.length > 0) {
        lines.push(`<spec2rtl_golden_vectors>\n${vecBlocks.join('\n')}\n</spec2rtl_golden_vectors>`);
      }
    }
  }

  const summariesPath = path.join(specDir, 'summaries.md');
  if (fs.existsSync(summariesPath)) {
    try {
      const sumText = fs.readFileSync(summariesPath, 'utf8').trim();
      if (sumText) {
        lines.push(`<spec2rtl_summaries_excerpt>\n${sumText.slice(0, 1500)}\n</spec2rtl_summaries_excerpt>`);
      }
    } catch {
      // Ignore unreadable summary
    }
  } else {
    try {
      const rootSpecs = fs.readdirSync(resolvedCwd, { withFileTypes: true })
        .filter((e) => e.isFile() && /\.(?:md|txt|pdf)$/i.test(e.name))
        .map((e) => e.name)
        .slice(0, 8);
      if (rootSpecs.length > 0) {
        lines.push(`Workspace spec files: ${rootSpecs.join(', ')}`);
      }
    } catch {
      // Ignore unreadable cwd
    }
  }

  if (flow === 'quartus_cyclone2' && ['spec-architect', 'python-golden-coder', 'rtl-workhorse', 'reflection-auditor'].includes(role)) {
    lines.push([
      '<quartus_cyclone2_fast_rules>',
      '- Target: Altera Quartus II 13.0sp1 Web Edition, Cyclone II EP2C35F672C6. Prefer clean Verilog-2001 explicit sized literals (e.g. 4\'d0), 0 behavioral latches (Warning 10240).',
      '- Gate-Level Fidelity: Whenever basic gates (NAND/NOR) are requested, implement true structural gates (e.g. 6-NAND SN7474 posedge D-FF with `wire n1, s_bar, r_bar, n4, q_n /* synthesis keep */;`, wrapped in `/* verilator lint_off UNOPTFLAT */` and `/* verilator lint_off UNOPT */`), NEVER behavioral `always @(posedge clk)`.',
      '- X-Safe Testbench & Exhaustive VWF: Initialize `clk = 1\'b0;` with initial inputs and wait `#2;` BEFORE the first rising edge so cross-coupled gates settle out of `X`; start golden vector sweeps with reset/write-init cycles and wrap data `[1..max, 0]` for 100% 0/1 toggle coverage; pass `regenerate_vwf: true` to `quartus_compile` instead of writing scratch VWF scripts.',
      '- Vector Clock Rule: ALWAYS use 1 vector = 1 rising clock cycle — OMIT `clk` from vector `inputs` and NEVER add dummy `rising_edge: false` / `null` rows! Quartus VWF automatically pulses `clk` `0->1` at `10ns, 30ns, 50ns...` and samples at `12ns, 32ns, 52ns...` (AFTER each rising edge), so `cycle: 0` ALREADY captures Cycle-0 inputs (e.g. `d=0 -> expected_outputs: {q: 0}` or `reset=1 -> expected_outputs: {q: 0}`). Ensure every output bit toggles both `0->1` and `1->0` across vectors for 100% Quartus Simulation Coverage.',
      '- One-Call Parallel Closure: Write `rtl/<mod>.v` (omit `tb/tb_<mod>.sv` when standard synchronous vectors suffice — `rtl_verify_all` auto-generates `tb/tb_<mod>.sv` from `.spec2rtl/golden/<mod>_vectors.json` cleanly!), then call `rtl_verify_all(top="<mod>", files=["rtl/<mod>.v", ...submodules])` sequentially across Waves (for `<= 3` modules, ONE `rtl-workhorse` handles `W0 -> W1 -> top` cleanly).',
      '</quartus_cyclone2_fast_rules>',
    ].join('\n'));
  }

  const out = lines.join('\n');
  return out.length > 9600 ? `${out.slice(0, 9596)}\n...` : out;
}

/**
 * Mirror DSH `session-persistence-jsonl`'s `projectKey(cwd)` so host authorization can verify
 * whether an Ungrouped session directory actually belongs to a persisted DSH session bucket.
 */
export function dshSessionProjectKey(cwd) {
  const raw = String(cwd || '');
  if (!raw) return '';
  let readable = '';
  let separatorRun = false;
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    const ch = String.fromCharCode(code);
    if (ch === '/' || ch === '\\' || ch === ':') {
      if (!separatorRun) readable += '-';
      separatorRun = true;
    } else if (ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)) {
      readable += ch;
      separatorRun = false;
    } else {
      readable += `~${code.toString(16).toUpperCase().padStart(4, '0')}`;
      separatorRun = false;
    }
  }
  const slug = readable.replace(/^-+/, '') || 'root';
  return `--${slug.slice(0, 251)}--`;
}

const workspaceOwnerCache = new Map();

function readWorkspaceOwnerInfo(resolvedCwd, loadedState = null) {
  if (!resolvedCwd) return { ownerSessionIds: [], stateMtimeMs: 0 };
  const specDir = path.join(resolvedCwd, STATE_DIR);
  const statePath = path.join(specDir, 'state.json');
  const usagePath = path.join(specDir, USAGE_FILE);
  let stateMtimeMs = 0;
  let usageMtimeMs = 0;
  try { stateMtimeMs = fs.statSync(statePath).mtimeMs; } catch {}
  try { usageMtimeMs = fs.statSync(usagePath).mtimeMs; } catch {}
  const cacheKey = process.platform === 'win32' ? resolvedCwd.toLowerCase() : resolvedCwd;
  const cached = workspaceOwnerCache.get(cacheKey);
  if (cached && cached.stateMtimeMs === stateMtimeMs && cached.usageMtimeMs === usageMtimeMs) {
    return { ownerSessionIds: cached.ownerSessionIds, stateMtimeMs };
  }
  const state = loadedState || (stateMtimeMs > 0 ? loadState(resolvedCwd) : null);
  const idSet = new Set();
  const addId = (val) => {
    const s = String(val || '').trim();
    if (s) idSet.add(s);
  };
  if (Array.isArray(state?.session_ids)) {
    for (const s of state.session_ids) addId(s);
  }
  if (state?.owner_session_id) addId(state.owner_session_id);
  if (usageMtimeMs > 0) {
    try {
      const raw = fs.readFileSync(usagePath, 'utf8');
      const lines = raw.split(/\r?\n/);
      for (const line of lines) {
        if (!line || !line.includes('"sessionId"')) continue;
        try {
          const rec = JSON.parse(line);
          const sid = String(rec?.sessionId || '').trim();
          if (sid && (sid.startsWith('session-') || rec?.isSubagent === false)) {
            addId(sid);
          }
        } catch {
          // ignore malformed jsonl line
        }
      }
    } catch {
      // ignore unreadable usage file
    }
  }
  const ownerSessionIds = [...idSet];
  workspaceOwnerCache.set(cacheKey, { stateMtimeMs, usageMtimeMs, ownerSessionIds });
  while (workspaceOwnerCache.size > 128) {
    const first = workspaceOwnerCache.keys().next().value;
    if (first === undefined) break;
    workspaceOwnerCache.delete(first);
  }
  return { ownerSessionIds, stateMtimeMs };
}

export async function buildStudioSnapshot(cwd, edaStatusPromise, lockInfo, extra = {}) {
  const resolvedCwd = cwd || process.cwd();
  const noWs = isNoWorkspaceCwd(resolvedCwd);
  const state = loadState(resolvedCwd);
  const lessons = loadLessons(resolvedCwd);
  const specDir = path.join(resolvedCwd, STATE_DIR);
  const dictionary = readJsonSafe(path.join(specDir, DICT_FILE), null);
  const ppaReport = readJsonSafe(path.join(specDir, PPA_FILE), null);
  const quartusReport = readJsonSafe(path.join(specDir, QUARTUS_REPORT_FILE), null);
  const traceTail = readTailJsonl(path.join(specDir, TRACE_FILE), 30);
  const decisionsTail = readTailJsonl(path.join(specDir, DECISIONS_FILE), 40);
  const kitchenActivity = extra.kitchenActivity || readJsonSafe(path.join(specDir, KITCHEN_ACTIVITY_FILE), null);
  const kitchen = buildKitchenWorkflow(resolvedCwd, {
    state,
    dictionary,
    ppaReport,
    quartusReport,
    traceTail,
    decisionsTail,
    lessons,
    activity: kitchenActivity,
    isNoWorkspace: noWs,
  });
  const edaTools = edaStatusPromise ? await edaStatusPromise : {};
  const costSummary = summarizeWorkspaceCost(resolvedCwd);
  const ownerInfo = readWorkspaceOwnerInfo(resolvedCwd, state);

  return {
    ok: true,
    workspace: resolvedCwd,
    isNoWorkspace: noWs,
    verdict: kitchen.verdict,
    ownerSessionIds: ownerInfo.ownerSessionIds,
    availableWorkspaces: Array.isArray(extra.availableWorkspaces) ? extra.availableWorkspaces : [],
    lockIn: lockInfo,
    featureFlags: extra.featureFlags || null,
    costSummary,
    edaTools,
    state,
    readyWaveTargets: getReadySubfunctions(state).map((s) => s.name),
    dictionary,
    ppaReport,
    quartusReport,
    lessons: lessons.slice(-8),
    traceTail,
    decisionsTail,
    kitchen,
    ts: new Date().toISOString(),
  };
}

export function apply(ctx, config = {}) {
  const strictDeepSeekOnly = Boolean(config.strictDeepSeekOnly || process.env.SPEC2RTL_STRICT_DEEPSEEK === '1');
  const persistSettings = Boolean(config.persistSettings);
  const settingsFilePath = config.settingsFilePath || path.join(os.homedir(), '.dsh', 'spec2rtl-studio.json');
  const credentialsFilePath = config.credentialsFilePath || path.join(os.homedir(), '.dsh', '.credentials.yaml');
  const persisted = persistSettings ? readPersistedStudioSettings(settingsFilePath) : {};

  const decisionDriver =
    process.env.SPEC2RTL_DECISION_DRIVER ||
    (persistSettings && typeof persisted.decisionDriver === 'string' && persisted.decisionDriver.trim() ? persisted.decisionDriver.trim() : '') ||
    config.decisionDriver ||
    'hybrid';
  const hasExplicitDecisionEnv = process.env.SPEC2RTL_DECISION_MODEL !== undefined && process.env.SPEC2RTL_DECISION_MODEL !== '';
  const initialDecisionEnabled = isDecisionModelEnabled({
    enabled: hasExplicitDecisionEnv
      ? process.env.SPEC2RTL_DECISION_MODEL
      : (config.decisionModel !== undefined && config.decisionModel !== ''
        ? config.decisionModel
        : (persistSettings && persisted.decisionModel !== undefined ? persisted.decisionModel : undefined)),
    driver: decisionDriver,
  });
  const hasExplicitCodeEnv = process.env.SPEC2RTL_CODE_MODE !== undefined && process.env.SPEC2RTL_CODE_MODE !== '';
  let codeModeEnabled = parseToggleFlag(
    hasExplicitCodeEnv
      ? process.env.SPEC2RTL_CODE_MODE
      : (config.codeMode !== undefined && config.codeMode !== ''
        ? config.codeMode
        : (persistSettings && persisted.codeMode !== undefined ? persisted.codeMode : undefined)),
    false
  );
  const initialDecisionModelId =
    process.env.OPENROUTER_DECISION_MODEL ||
    (persistSettings && typeof persisted.decisionModelId === 'string' && persisted.decisionModelId.trim() ? persisted.decisionModelId.trim() : '') ||
    '';
  const initialDecisionApiUrl =
    process.env.OPENROUTER_DECISION_URL ||
    (persistSettings && typeof persisted.decisionApiUrl === 'string' && persisted.decisionApiUrl.trim() ? persisted.decisionApiUrl.trim() : '') ||
    config.decisionApiUrl ||
    DEFAULT_OPENROUTER_DECISIONS_URL;
  let storedDecisionApiKey = config.credentialsFilePath
    ? readStoredDecisionApiKey(credentialsFilePath)
    : ((persistSettings ? readStoredDecisionApiKey(credentialsFilePath) : '') ||
      String(process.env.OPENROUTER_API_KEY || '').trim());
  const currentDecisionApiKey = () =>
    String(storedDecisionApiKey || (persistSettings || config.credentialsFilePath ? '' : (process.env.OPENROUTER_API_KEY || ''))).trim();

  const router = createDecisionRouter({
    driver: decisionDriver,
    enabled: initialDecisionEnabled,
    ...(initialDecisionModelId ? { openrouterModel: initialDecisionModelId } : {}),
    ...(initialDecisionApiUrl ? { openrouterUrl: initialDecisionApiUrl } : {}),
    ...(persistSettings ? { openrouterKey: storedDecisionApiKey } : (storedDecisionApiKey ? { openrouterKey: storedDecisionApiKey } : {})),
    ...(config.fetchImpl ? { fetchImpl: config.fetchImpl } : {}),
  });
  const studioEvents = new EventEmitter();
  const trackedCwds = new Set();
  const liveAgentsById = new Map();
  const attemptUsageById = new Map();
  const providerCatalogCache = new Map();
  const modelEffortsCache = new Map();
  const agentComputeState = new Map();

  let dshCredentialsMod = null;
  try { dshCredentialsMod = resolveDshDep('@deepseek-ai/dsh-credentials'); } catch {}
  const makeCredentialKey = (scope, id) =>
    typeof dshCredentialsMod?.credentialKey === 'function'
      ? dshCredentialsMod.credentialKey(scope, id)
      : `${scope}/${id}`;
  const makeCredentialRef = (ref) =>
    typeof dshCredentialsMod?.credentialRef === 'function'
      ? dshCredentialsMod.credentialRef(ref)
      : ref;

  const chatgptPersist = Boolean(persistSettings || config.chatgptAccountsPath);
  const chatgptAccountsPath = config.chatgptAccountsPath || (persistSettings ? path.join(os.homedir(), '.dsh', 'spec2rtl-chatgpt-accounts.json') : '');
  let piAiProvidersSvc = null;
  let chatGptRouteHandle = null;
  let syncingChatGptCreds = false;
  let chatgptOAuth = null;

  const syncChatGptToDshRuntime = async () => {
    if (!chatgptOAuth) return;
    const grant = chatgptOAuth.getActiveGrant();
    const credsSvc = ctx.get?.('credentials');
    const credKey = makeCredentialKey('llm-pi-ai', CHATGPT_PROVIDER_ID);

    if (credsSvc && typeof credsSvc.modifyRecord === 'function') {
      syncingChatGptCreds = true;
      try {
        if (grant) {
          await credsSvc.modifyRecord(credKey, async () => ({ kind: 'grant', payload: grant }));
        } else if (typeof credsSvc.deleteRecord === 'function') {
          await credsSvc.deleteRecord(credKey);
        }
      } catch (err) {
        ctx.logger?.warn?.(`rtl-studio: failed syncing ChatGPT OAuth grant to credentials store: ${err?.message || err}`);
      } finally {
        syncingChatGptCreds = false;
      }
    } else if (persistSettings || config.credentialsFilePath) {
      try {
        syncGrantToCredentialsYamlFile(credentialsFilePath, grant);
      } catch (err) {
        ctx.logger?.warn?.(`rtl-studio: failed syncing ChatGPT OAuth grant to .credentials.yaml: ${err?.message || err}`);
      }
    }

    if (piAiProvidersSvc && typeof piAiProvidersSvc.register === 'function') {
      if (grant && !chatGptRouteHandle) {
        try {
          chatGptRouteHandle = piAiProvidersSvc.register(CHATGPT_PROVIDER_ID, { displayName: 'ChatGPT (OAuth)' });
          providerCatalogCache.delete(CHATGPT_PROVIDER_ID);
        } catch (err) {
          ctx.logger?.warn?.(`rtl-studio: failed registering openai-codex provider route: ${err?.message || err}`);
        }
      } else if (!grant && chatGptRouteHandle) {
        const handle = chatGptRouteHandle;
        chatGptRouteHandle = null;
        try { handle(); } catch {}
        providerCatalogCache.delete(CHATGPT_PROVIDER_ID);
      }
    }

    studioEvents.emit('updated', { cwd: lastActiveCwd || process.cwd() });
  };

  chatgptOAuth = createChatGptOAuthManager({
    persist: chatgptPersist,
    accountsFilePath: chatgptAccountsPath,
    ...(config.codexAuthPath ? { codexAuthFilePath: config.codexAuthPath } : {}),
    ...(config.fetchImpl ? { fetchImpl: config.fetchImpl } : {}),
    ...(Array.isArray(config.chatgptCallbackPorts) ? { callbackPorts: config.chatgptCallbackPorts } : {}),
    ...(config.bindCallbackServer !== undefined ? { bindCallbackServer: config.bindCallbackServer } : {}),
    ...(config.callbackBindHost ? { callbackBindHost: config.callbackBindHost } : {}),
    ...(config.devicePollDelayMs !== undefined ? { devicePollDelayMs: config.devicePollDelayMs } : {}),
    onChange: syncChatGptToDshRuntime,
  });

  if (persistSettings) {
    const bootAcc = chatgptOAuth.getActiveAccount();
    if (bootAcc && bootAcc.refresh && bootAcc.expires > 0 && bootAcc.expires <= Date.now() + 5 * 60 * 1000) {
      void chatgptOAuth.refreshAccountToken(bootAcc.id, { force: true }).then(() => syncChatGptToDshRuntime()).catch(() => {});
    }
  }

  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => {
      chatgptOAuth.dispose();
    });
  }
  let economyModelSpec = String(
    process.env.SPEC2RTL_ECONOMY_MODEL ||
    config.economyModel ||
    (persistSettings && typeof persisted.economyModel === 'string' ? persisted.economyModel : '') ||
    ''
  ).trim();
  let frontierModelSpec = String(
    process.env.SPEC2RTL_FRONTIER_MODEL ||
    config.frontierModel ||
    (persistSettings && typeof persisted.frontierModel === 'string' ? persisted.frontierModel : '') ||
    ''
  ).trim();

  const initialInfo = router.driverInfo();
  const initialPreset = detectDecisionProviderPreset(initialInfo.requestedDriver, initialInfo.apiUrl);
  let lastConnectionCheck = {
    ok: false,
    connected: false,
    status: initialPreset === 'local' ? 'local_only' : (initialInfo.hasApiKey ? 'unchecked' : 'missing_key'),
    providerLabel: initialPreset === 'local' ? 'Local Heuristic' : (initialPreset === 'openrouter' ? 'OpenRouter' : 'Custom API'),
    message: initialPreset === 'local'
      ? 'External API disabled (local heuristic only)'
      : (initialInfo.hasApiKey ? 'Checking connection...' : 'API key missing'),
    latencyMs: 0,
    checkedAt: null,
  };

  const persistCurrentStudioSettings = () => {
    if (!persistSettings) return;
    const info = router.driverInfo();
    writePersistedStudioSettings(settingsFilePath, {
      codeMode: codeModeEnabled,
      decisionModel: Boolean(info.enabled),
      decisionDriver: info.requestedDriver || 'hybrid',
      decisionModelId: info.model || 'liquid/d1.3-ultra',
      decisionApiUrl: info.apiUrl || DEFAULT_OPENROUTER_DECISIONS_URL,
      economyModel: economyModelSpec,
      frontierModel: frontierModelSpec,
      updatedAt: new Date().toISOString(),
    });
  };

  const refreshDecisionConnection = async (overrideOpts = {}, { updateCache = true } = {}) => {
    const info = router.driverInfo();
    const probeOpts = {
      driver: overrideOpts.driver !== undefined ? overrideOpts.driver : info.requestedDriver,
      apiUrl: overrideOpts.apiUrl !== undefined ? overrideOpts.apiUrl : info.apiUrl,
      apiKey: overrideOpts.apiKey !== undefined ? overrideOpts.apiKey : currentDecisionApiKey(),
      model: overrideOpts.model !== undefined ? overrideOpts.model : info.model,
      ...(config.fetchImpl ? { fetchImpl: config.fetchImpl } : {}),
    };
    const result = await probeDecisionConnection(probeOpts);
    if (updateCache) {
      lastConnectionCheck = result;
      studioEvents.emit('updated', { cwd: lastActiveCwd || process.cwd() });
    }
    return result;
  };
  const appendControlPlaneRecord = (cwd, record) => {
    if (!cwd || !record) return;
    const resolved = path.resolve(cwd);
    if (isNoWorkspaceCwd(resolved) && !hasPipelineStarted(loadState(resolved))) return;
    try {
      const specDir = path.join(resolved, STATE_DIR);
      fs.mkdirSync(specDir, { recursive: true });
      fs.appendFileSync(path.join(specDir, DECISIONS_FILE), JSON.stringify(record) + '\n', 'utf8');
    } catch {
      // Never block agent lifecycle on control-plane telemetry
    }
  };
  const ensureProviderCatalog = async (provider, modelId = '') => {
    const llmSvc = ctx.get?.('llm');
    if (!llmSvc || !provider) return;
    if (!providerCatalogCache.has(provider) && typeof llmSvc.listModels === 'function') {
      try {
        const list = await llmSvc.listModels(provider);
        if (Array.isArray(list) && list.length > 0) {
          providerCatalogCache.set(provider, new Set(list.map((m) => String(m.id))));
        }
      } catch {
        // Ignore catalog miss (e.g. unit tests or lazy route)
      }
    }
    const effortKey = `${provider}:${modelId}`;
    if (modelId && !modelEffortsCache.has(effortKey) && typeof llmSvc.resolveModelInfo === 'function') {
      try {
        const info = await llmSvc.resolveModelInfo(provider, modelId);
        const efforts = Array.isArray(info?.reasoning?.efforts)
          ? info.reasoning.efforts.map((e) => String(e.id)).filter(Boolean)
          : [];
        modelEffortsCache.set(effortKey, efforts);
      } catch {
        modelEffortsCache.set(effortKey, []);
      }
    }
  };
  const applyAgentComputePolicy = (agent, { cwd, role, trigger = 'created' } = {}) => {
    if (!router.isEnabled()) return null;
    if (!agent?.model || typeof agent.model.current !== 'function' || typeof agent.model.select !== 'function') {
      return null;
    }
    const aid = agent?.session?.id || agent?.id;
    const currentSel = agent.model.current();
    if (!currentSel?.provider || !currentSel?.model) return null;

    const prevEntry = aid ? agentComputeState.get(aid) : null;
    const baseSelection = prevEntry?.baseSelection || {
      provider: currentSel.provider,
      model: currentSel.model,
      ...(currentSel.reasoningEffort !== undefined ? { reasoningEffort: currentSel.reasoningEffort } : {}),
    };
    const isInitialStep = trigger === 'created' || trigger === 'subagent_start';
    const previousRank = !isInitialStep && prevEntry ? prevEntry.rank : -1;

    const state = cwd ? loadState(cwd) : {};
    const specDir = cwd ? path.join(path.resolve(cwd), STATE_DIR) : null;
    const dictRaw = specDir ? readJsonSafe(path.join(specDir, DICT_FILE), null) : null;
    const dictionaryEntries = dictRaw ? normalizeDictionaryEntries(dictRaw) : [];
    const ingestedSpec = specDir ? readJsonSafe(path.join(specDir, INGEST_FILE), null) : null;
    const existingMetaForRole = aid ? agentMetaById.get(aid) : null;
    const effectiveRole = role || existingMetaForRole?.role || (isChildSubagent(agent) ? 'subagent-worker' : 'rtl-orchestrator');

    const allocation = router.decideComputeAllocation({
      role: effectiveRole,
      state,
      dictionaryEntries,
      ingestedSpec,
      previousRank,
    });
    if (!allocation?.enabled) return null;

    const effKey = `${baseSelection.provider}:${baseSelection.model}`;
    const nextSel = resolveConcreteModelSelection({
      allocation,
      baseSelection,
      catalogModelsByProvider: providerCatalogCache.size > 0 ? providerCatalogCache : null,
      modelReasoningEfforts: modelEffortsCache.get(effKey) || null,
      economyModelSpec,
      frontierModelSpec,
    });
    if (!nextSel) return null;

    const changed =
      nextSel.provider !== currentSel.provider ||
      nextSel.model !== currentSel.model ||
      (nextSel.reasoningEffort ?? undefined) !== (currentSel.reasoningEffort ?? undefined);

    if (changed) {
      try {
        agent.model.select(nextSel);
      } catch (err) {
        ctx.logger?.warn?.(`rtl-studio: control-plane model.select failed for "${nextSel.provider}/${nextSel.model}": ${err?.message || err}`);
        return null;
      }
    }

    const updated = {
      rank: allocation.rank,
      tier: allocation.tier,
      effort: allocation.effort,
      pool: allocation.pool,
      provider: nextSel.provider,
      model: nextSel.model,
      reasoningEffort: nextSel.reasoningEffort,
      baseSelection,
    };
    if (aid) {
      agentComputeState.set(aid, updated);
      capCollection(agentComputeState, 256);
      const existingMeta = agentMetaById.get(aid) || {};
      agentMetaById.set(aid, {
        ...existingMeta,
        provider: nextSel.provider,
        model: nextSel.model,
        computeTier: allocation.tier,
      });
    }

    if (changed || !prevEntry) {
      appendControlPlaneRecord(cwd, {
        decisionId: randomUUID().slice(0, 8),
        kind: 'CP_compute_allocation',
        driver: 'control-plane',
        trigger,
        role: effectiveRole,
        tier: allocation.tier,
        effort: allocation.effort,
        pool: allocation.pool,
        escalated: Boolean(allocation.escalated),
        reason: allocation.reason,
        provider: nextSel.provider,
        model: nextSel.model,
        ...(nextSel.reasoningEffort !== undefined ? { reasoningEffort: nextSel.reasoningEffort } : {}),
        ts: new Date().toISOString(),
      });
    }
    return { allocation, selection: nextSel, changed };
  };
  let cachedPtcRegistryClass = undefined;
  void importDshDep('@deepseek-ai/dsh-tool-registry-ptc')
    .then((mod) => {
      if (mod?.PtcToolRegistry) cachedPtcRegistryClass = mod.PtcToolRegistry;
    })
    .catch(() => {});
  const getPtcRegistryClass = () => {
    if (cachedPtcRegistryClass !== undefined) return cachedPtcRegistryClass;
    try {
      const mod = resolveDshDep('@deepseek-ai/dsh-tool-registry-ptc');
      cachedPtcRegistryClass = mod?.PtcToolRegistry || null;
    } catch (err) {
      ctx.logger?.warn?.(`rtl-studio: unable to load @deepseek-ai/dsh-tool-registry-ptc: ${err?.message || err}`);
      cachedPtcRegistryClass = null;
    }
    return cachedPtcRegistryClass;
  };
  const syncAgentCodeMode = (agent) => {
    const aid = agent?.session?.id || agent?.id;
    if (!aid || !agent?.ctx) return false;
    let entry = liveAgentsById.get(aid);
    if (!entry) {
      entry = { agent, disposePtc: null };
      liveAgentsById.set(aid, entry);
      capCollection(liveAgentsById, 256);
    } else {
      entry.agent = agent;
    }
    if (codeModeEnabled) {
      if (!entry.disposePtc) {
        const PtcToolRegistry = getPtcRegistryClass();
        if (PtcToolRegistry && agent.ctx.get?.('ptcRuntime')) {
          try {
            entry.disposePtc = new PtcToolRegistry(agent.ctx, { name: 'run_code' }).mountRoot();
          } catch (err) {
            ctx.logger?.warn?.(`rtl-studio: failed mounting Code Mode on agent "${aid}": ${err?.message || err}`);
          }
        }
      }
    } else if (entry.disposePtc) {
      try {
        entry.disposePtc();
      } catch {
        // Ignore already-disposed PTC root
      }
      entry.disposePtc = null;
    }
    return Boolean(entry.disposePtc);
  };
  const syncAllLiveAgentsCodeMode = () => {
    for (const [aid, entry] of liveAgentsById.entries()) {
      if (!entry?.agent || entry.agent.disposed) {
        liveAgentsById.delete(aid);
        continue;
      }
      syncAgentCodeMode(entry.agent);
    }
  };
  const appendUsageRecord = (cwd, record) => {
    if (!cwd || !record) return;
    const resolved = path.resolve(cwd);
    if (isNoWorkspaceCwd(resolved) && !hasPipelineStarted(loadState(resolved))) return;
    try {
      const specDir = path.join(resolved, STATE_DIR);
      fs.mkdirSync(specDir, { recursive: true });
      fs.appendFileSync(path.join(specDir, USAGE_FILE), JSON.stringify(record) + '\n', 'utf8');
    } catch {
      // Never block streaming on usage logging
    }
  };
  const capCollection = (col, max) => {
    while (col.size > max) {
      const oldest = col.keys().next().value;
      if (oldest === undefined) break;
      col.delete(oldest);
    }
  };
  const normKey = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
  let lastActiveCwd = null;
  const recordActiveCwd = (dir) => {
    if (!dir) return;
    const resolved = path.resolve(dir);
    trackedCwds.add(resolved);
    capCollection(trackedCwds, 64);
    lastActiveCwd = resolved;
  };
  if (config.watchWorkspace) trackedCwds.add(path.resolve(config.watchWorkspace));
  if (process.env.SPEC2RTL_WATCH_CWD) trackedCwds.add(path.resolve(process.env.SPEC2RTL_WATCH_CWD));

  const kitchenByCwd = new Map();
  const agentMetaById = new Map();
  const activeSubagents = new Map();
  const lastStreamPushByCwd = new Map();
  const lastActivityDiskSaveByCwd = new Map();
  const initialBannerInjected = new Set();
  const ragInjectedByAgent = new Map();

  function hasActiveChildSubagent(parentId, cwd) {
    if (activeSubagents.size === 0) return false;
    const now = Date.now();
    const targetNorm = cwd ? normKey(cwd) : null;
    const agentsSvc = ctx.get?.('agents');
    const canCheckLive = typeof agentsSvc?.get === 'function';
    for (const [sid, entry] of activeSubagents.entries()) {
      if (canCheckLive) {
        const live = agentsSvc.get(sid);
        if (!live || live.disposed) {
          activeSubagents.delete(sid);
          continue;
        }
      } else if (now - entry.startedAt > 7_200_000) {
        activeSubagents.delete(sid);
        continue;
      }
      if (parentId && entry.parentSessionId && entry.parentSessionId === parentId) return true;
      if (targetNorm && entry.cwd && normKey(entry.cwd) === targetNorm) return true;
    }
    return false;
  }

  function activeStationIdsForCwd(dir) {
    const out = new Set();
    if (!dir) return out;
    const targetNorm = normKey(dir);
    for (const meta of agentMetaById.values()) {
      if (meta?.cwd && normKey(meta.cwd) === targetNorm && meta.stationId) {
        out.add(meta.stationId);
      }
    }
    return out;
  }

  function hasActiveAgentInCwd(dir) {
    return Boolean(hasActiveChildSubagent(null, dir) || activeStationIdsForCwd(dir).size > 0);
  }

  function resolveRootSessionId(agent) {
    const aid = agent?.session?.id || agent?.id || null;
    if (aid && activeSubagents.has(aid)) {
      return activeSubagents.get(aid)?.parentSessionId || agent?.session?.parentId || null;
    }
    if (agent?.session?.parentId) return String(agent.session.parentId);
    return aid ? String(aid) : null;
  }

  function recordSessionOwnershipOnState(cwd, rootSessionId) {
    if (!cwd || !rootSessionId) return;
    const resolved = path.resolve(cwd);
    const statePath = path.join(resolved, STATE_DIR, 'state.json');
    if (!fs.existsSync(statePath)) return;
    try {
      const state = loadState(resolved);
      if (isNoWorkspaceCwd(resolved) && !hasPipelineStarted(state)) return;
      const existingIds = Array.isArray(state.session_ids) ? state.session_ids.map(String) : [];
      if (state.owner_session_id === rootSessionId && existingIds.includes(rootSessionId)) return;
      const nextIds = [...new Set([...existingIds, rootSessionId])].slice(-16);
      state.owner_session_id = rootSessionId;
      state.session_ids = nextIds;
      atomicWriteFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
      workspaceOwnerCache.delete(normKey(resolved));
    } catch {
      // Non-fatal metadata stamp
    }
  }

  function settleKitchenStations(dir, { exceptStationIds = new Set(), finalStatus = 'done' } = {}) {
    if (!dir) return false;
    const act = kitchenByCwd.get(normKey(dir));
    if (!act || !act.stations || typeof act.stations !== 'object') return false;
    let changed = false;
    for (const [stId, st] of Object.entries(act.stations)) {
      if (!st || typeof st !== 'object' || exceptStationIds.has(stId)) continue;
      if (st.status === 'running') {
        st.status = finalStatus;
        changed = true;
      }
      if (Array.isArray(st.toolCalls)) {
        for (const tc of st.toolCalls) {
          if (tc && tc.status === 'running') {
            tc.status = 'done';
            if (!tc.resultSummary) tc.resultSummary = 'Done';
            changed = true;
          }
        }
      }
    }
    return changed;
  }

  function getKitchenActivity(dir) {
    if (!dir) return { stations: {}, workflowRuns: [] };
    const key = normKey(dir);
    if (!kitchenByCwd.has(key)) {
      const disk = readJsonSafe(path.join(path.resolve(dir), STATE_DIR, KITCHEN_ACTIVITY_FILE), null);
      const base = disk && typeof disk === 'object' && disk.stations ? disk : { stations: {} };
      if (!Array.isArray(base.workflowRuns)) base.workflowRuns = [];
      kitchenByCwd.set(key, base);
      capCollection(kitchenByCwd, 32);
      if (!hasActiveAgentInCwd(dir) && settleKitchenStations(dir)) {
        saveKitchenActivity(dir);
      }
    }
    const cur = kitchenByCwd.get(key);
    if (!Array.isArray(cur.workflowRuns)) cur.workflowRuns = [];
    return cur;
  }

  function saveKitchenActivity(dir) {
    if (!dir) return;
    const specDir = path.join(path.resolve(dir), STATE_DIR);
    if (!fs.existsSync(specDir)) return;
    try {
      atomicWriteFileSync(path.join(specDir, KITCHEN_ACTIVITY_FILE), JSON.stringify(getKitchenActivity(dir), null, 2) + '\n');
    } catch {
      // Never block hook lifecycle on activity persistence
    }
  }

  function ensureKitchenStation(dir, stationId) {
    const act = getKitchenActivity(dir);
    if (!act.stations[stationId]) {
      act.stations[stationId] = {
        status: 'idle',
        chefPreset: null,
        chefLabel: null,
        inputBrief: '',
        liveThinking: '',
        liveReplyDraft: '',
        handoffNote: '',
        toolCalls: [],
        updatedAt: null,
      };
    }
    return act.stations[stationId];
  }

  function recordPacketEvent(dir, stationId, tool = '') {
    if (!dir) return;
    const act = getKitchenActivity(dir);
    act.lastPacketEvent = {
      seq: Number(act.lastPacketEvent?.seq || 0) + 1,
      stationId,
      tool,
      ts: new Date().toISOString(),
    };
  }

  function emitKitchenStreamThrottled(cwd) {
    const key = normKey(cwd);
    const now = Date.now();
    const prev = lastStreamPushByCwd.get(key) || 0;
    if (now - prev >= 250) {
      lastStreamPushByCwd.set(key, now);
      capCollection(lastStreamPushByCwd, 32);
      studioEvents.emit('updated', { cwd });
    }
  }

  let cachedEdaProbePromise = null;
  const getEdaStatus = () => {
    if (!cachedEdaProbePromise) cachedEdaProbePromise = probeAllEdaTools();
    return cachedEdaProbePromise;
  };

  const getFeatureFlags = () => {
    const info = router.driverInfo();
    const providerPreset = detectDecisionProviderPreset(info.requestedDriver, info.apiUrl);
    const keyVal = currentDecisionApiKey();
    return {
      codeMode: codeModeEnabled,
      decisionModel: Boolean(info.enabled),
      decisionModelId: info.model || 'liquid/d1.3-ultra',
      activeDecisionDriver: info.activeDriver,
      decisionConfig: {
        providerPreset,
        driver: info.requestedDriver || 'hybrid',
        modelId: info.model || 'liquid/d1.3-ultra',
        apiUrl: info.apiUrl || DEFAULT_OPENROUTER_DECISIONS_URL,
        hasApiKey: Boolean(keyVal),
        apiKeyHint: maskDecisionKeyHint(keyVal),
        connection: { ...lastConnectionCheck },
      },
      controlPlane: {
        active: Boolean(info.enabled),
        economyModel: economyModelSpec || null,
        frontierModel: frontierModelSpec || null,
      },
      chatgptOAuth: chatgptOAuth.getPublicStatus(),
    };
  };

  const getLockInfo = () => {
    const info = router.driverInfo();
    return {
      strictDeepSeekOnly,
      modeLabel: strictDeepSeekOnly ? 'DEEPSEEK STRICT LOCK-IN' : 'DEEPSEEK + ACTIVE STUDIO MODEL',
      decisionDriver: info.activeDriver,
      decisionModel: Boolean(info.enabled),
      decisionModelId: info.model || 'liquid/d1.3-ultra',
      codeMode: codeModeEnabled,
    };
  };

  function listAvailableWorkspaces() {
    const out = [];
    const seen = new Set();
    const pushDir = (dir, title) => {
      if (!dir) return;
      let resolved;
      try {
        resolved = path.resolve(dir);
      } catch {
        return;
      }
      if (!fs.existsSync(resolved)) return;
      if (isNoWorkspaceCwd(resolved) && !fs.existsSync(path.join(resolved, STATE_DIR, 'state.json'))) return;
      const key = normKey(resolved);
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ path: resolved, title: title || path.basename(resolved) || resolved });
    };

    try {
      const reg = ctx.get?.('workspaceRegistry');
      const items = typeof reg?.list === 'function' ? reg.list() : [];
      for (const w of items) {
        if (w?.path) pushDir(w.path, w.title);
      }
    } catch {
      // ignore if workspaceRegistry is not initialized yet
    }
    try {
      const liveSessions = ctx.get?.('sessions')?.list?.();
      if (Array.isArray(liveSessions)) {
        for (const s of liveSessions) {
          if (s?.header?.cwd) pushDir(s.header.cwd);
        }
      }
    } catch {
      // ignore if sessions service is unavailable
    }
    for (const dir of trackedCwds) pushDir(dir);
    pushDir(ctx.get?.('workingDirectory')?.defaultDirectory);
    pushDir(process.cwd());
    return out;
  }

  function hasPersistedDshSessionBucket(resolvedCwd) {
    if (!resolvedCwd) return false;
    const roots = [
      config.dshSessionsDir || null,
      process.env.DSH_HOME ? path.join(process.env.DSH_HOME, 'sessions') : null,
      path.join(os.homedir(), '.dsh', 'sessions'),
    ].filter(Boolean);
    const variants = [resolvedCwd];
    if (process.platform === 'win32' && /^[A-Za-z]:/.test(resolvedCwd)) {
      const upper = resolvedCwd[0].toUpperCase() + resolvedCwd.slice(1);
      const lower = resolvedCwd[0].toLowerCase() + resolvedCwd.slice(1);
      if (!variants.includes(upper)) variants.push(upper);
      if (!variants.includes(lower)) variants.push(lower);
    }
    for (const root of roots) {
      if (!fs.existsSync(root)) continue;
      for (const v of variants) {
        const key = dshSessionProjectKey(v);
        if (!key) continue;
        try {
          if (fs.existsSync(path.join(root, key))) return true;
        } catch {
          // ignore unreadable entry
        }
      }
    }
    return false;
  }

  function isAuthorizedStudioCwd(dir) {
    if (!dir) return false;
    let resolved;
    try {
      resolved = path.resolve(dir);
    } catch {
      return false;
    }
    if (isNoWorkspaceCwd(resolved)) return true;
    const target = normKey(resolved);
    const allowed = new Set();
    const addAllowed = (p) => {
      if (!p) return;
      try { allowed.add(normKey(path.resolve(p))); } catch {}
    };
    addAllowed(config.watchWorkspace);
    addAllowed(process.env.SPEC2RTL_WATCH_CWD);
    addAllowed(ctx.get?.('workingDirectory')?.defaultDirectory);
    addAllowed(process.cwd());
    for (const d of trackedCwds) addAllowed(d);
    try {
      const reg = ctx.get?.('workspaceRegistry');
      const items = typeof reg?.list === 'function' ? reg.list() : [];
      for (const w of items) addAllowed(w?.path);
    } catch {}
    try {
      const liveSessions = ctx.get?.('sessions')?.list?.();
      if (Array.isArray(liveSessions)) {
        for (const s of liveSessions) addAllowed(s?.header?.cwd);
      }
    } catch {}
    if (allowed.has(target)) return true;
    return hasPersistedDshSessionBucket(resolved);
  }

  if (typeof ctx.on === 'function') {
    try {
      ctx.on('session/created', (session) => {
        const sCwd = session?.header?.cwd;
        if (sCwd) trackedCwds.add(path.resolve(sCwd));
      }, { global: true });
    } catch {
      // Optional event on lightweight test contexts
    }
  }

  function resolveSnapshotWorkspace(explicitCwd) {
    if (explicitCwd === '::no-workspace') {
      return path.join(os.homedir(), '.dsh', 'no-workspace', '__idle__');
    }
    if (explicitCwd && isAuthorizedStudioCwd(explicitCwd)) return path.resolve(explicitCwd);
    const wdDefault = ctx.get?.('workingDirectory')?.defaultDirectory;
    const rawCandidates = [
      ...listAvailableWorkspaces().map((w) => w.path),
      ...trackedCwds,
      wdDefault,
      process.cwd(),
    ].filter(Boolean);
    const seen = new Set();
    const candidates = [];
    for (const c of rawCandidates) {
      const resolved = path.resolve(c);
      const key = normKey(resolved);
      if (!seen.has(key)) {
        seen.add(key);
        candidates.push(resolved);
      }
    }

    let best = candidates[0] || process.cwd();
    let bestScore = -1;
    const watchNorm = process.env.SPEC2RTL_WATCH_CWD ? normKey(process.env.SPEC2RTL_WATCH_CWD) : null;
    const lastNorm = lastActiveCwd ? normKey(lastActiveCwd) : null;

    for (const dir of candidates) {
      let mt = 0;
      let hasWork = false;
      const stFile = path.join(dir, STATE_DIR, 'state.json');
      if (fs.existsSync(stFile)) {
        try {
          mt = fs.statSync(stFile).mtimeMs;
          const parsed = readJsonSafe(stFile, {});
          hasWork = Boolean(
            (parsed?.subfunctions && parsed.subfunctions.length > 0) ||
              (parsed?.phase && parsed.phase !== PHASES.STAGE0_INGEST) ||
              parsed?.artifacts?.ingested_ready
          );
        } catch {
          // ignore
        }
      }
      const key = normKey(dir);
      const isLast = Boolean(lastNorm && key === lastNorm);
      const isWatch = Boolean(watchNorm && key === watchNorm);
      const score = (isLast && hasWork ? 2e15 : hasWork ? 1e15 : isLast ? 5e14 : 0) + mt + (isWatch ? 1 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = dir;
      }
    }
    return best;
  }

  const HEADLESS_ORCHESTRATOR_INSTRUCTIONS =
    'ROLE: Spec2RTL+ Orchestrator. Do not write implementation files directly; delegate via `subagent` across Waves (ALWAYS pass explicit `agent_preset="spec-architect" | "python-golden-coder" | "rtl-workhorse" | "reflection-auditor"` in EVERY `subagent(...)` call):\n' +
    '1. Stage 0-1: Call `spec_ingest`, then delegate `subagent(agent_preset="spec-architect", ...)` -> `.spec2rtl/summaries.md`, coarse acyclic DAG `.spec2rtl/plan.json` (do NOT split <10-line combinational glue into extra modules), `.spec2rtl/info_dictionary.json`, and pass `spec_verify(target="contract")`.\n' +
    '2. Stage 2 Wave Coding:\n' +
    '   - Wait for `subagent(agent_preset="python-golden-coder", ...)` to finish and pass `python_golden_test` BEFORE spawning `rtl-workhorse` (never spawn both simultaneously).\n' +
    '   - Same-Wave Parallel Leaf Fan-Out (`native_sv` with >= 2 Wave-0 leaves): When `target_flow === "native_sv"` and Wave 0 has `>= 2` independent leaf modules (`calls: []`), spawn **parallel `subagent(agent_preset="rtl-workhorse", ...)` calls in ONE turn** (1 worker per Wave-0 leaf, each scoped strictly to its own `rtl/<leaf>.sv` + `rtl_verify_all`), wait for all Wave-0 leaves to pass, and ONLY THEN spawn 1 `subagent(agent_preset="rtl-workhorse", ...)` for Wave 1 (`top_module`). For multi-wave SoC DAGs (`>= 3` modules), you may also coordinate Waves via the native `workflow` tool (`phase()` / `parallel()`) once Stage 1 contract is locked.\n' +
    '   - Single-Leaf / `quartus_cyclone2` Compact Pipeline: Dispatch ONE `subagent(agent_preset="rtl-workhorse", ...)` implementing & closing `W0 -> W1 -> top` strictly Wave-by-Wave (never combine unverified Wave 0 and Wave 1+ files in one patch).\n' +
    '3. Stage 3 Reflection: Only dispatch `subagent(agent_preset="reflection-auditor", ...)` (`vcd_inspect`, `rtl_compare_cycles`, `rtl_formal_check`) when `lint_clean=true` and simulation/waveform failed (`sv_verified=false`); when `lint_clean=false` (compile/width/latch error), dispatch `rtl-workhorse` directly. NEVER spawn `rtl-workhorse` while `reflection-auditor` is still running.\n' +
    '4. Stage 4 Signoff: Confirm `rtl_verify_all` / `yosys_synth` / `quartus_compile` 0-latch signoff on `top_module` and `.spec2rtl/ppa_report.json`.\n' +
    'CHAT / NO-WORKSPACE RULE: If `<spec2rtl_no_workspace_mode>` is active or the user asks a conceptual/explanation question without requesting file creation or EDA verification, answer directly in chat without calling `spec_ingest` or spawning subagents.\n' +
    'SPEED RULES: End your turn immediately after spawning `subagent(...)`; never poll `wait_agent`/`list_agents` or repeat `read`/`glob`; once COMPLETED, reply immediately.';

  // 1. Register 11 Native RTL Tools & Monotonic Contract Guard on `tools`
  if (typeof ctx.inject === 'function') {
    ctx.inject(['tools'], (toolsCtx) => {
      try {
        registerRtlTools(toolsCtx, resolveAgentCwd, { decisionRouter: router });
      } catch (err) {
        ctx.logger?.warn?.(`rtl-studio: failed registering tools: ${err?.message || err}`);
      }

      if (typeof toolsCtx.tools?.guard === 'function') {
        toolsCtx.tools.guard((exec) => {
          const cwd = resolveAgentCwdSync(ctx, exec.agent);
          recordActiveCwd(cwd);
          const role =
            resolveAgentRole(ctx, exec.agent) ||
            (config?.strictMultiagent !== false && exec.agent && !isChildSubagent(exec.agent) ? 'rtl-orchestrator' : null);
          const res = evaluatePreToolGateSync(cwd, {
            cwd,
            tool_name: exec.name,
            tool_input: exec.arguments || {},
            agent_role: role,
          });
          if (res.decision === 'deny') {
            return {
              reason: res.reason || 'Blocked by RTL Studio Monotonic Contract Guard.',
              info: { name: 'Spec2RTLContractGuard', code: 'RTL_CONTRACT_DENIED' },
            };
          }
          return undefined;
        });
      }
    });

    // 2. Register KV-cache-safe Hardware Pinout Contract & Headless Orchestrator fallback instructions
    ctx.inject(['systemPrompt'], (spCtx) => {
      if (typeof spCtx.systemPrompt?.context === 'function') {
        spCtx.systemPrompt.context({
          name: 'spec2rtl:headless-orchestrator',
          order: 120,
          required: false,
          interpolate: false,
          text: (assembleCtx) =>
            config?.strictMultiagent === false || !assembleCtx?.agent || isChildSubagent(assembleCtx.agent) || resolveAgentRole(ctx, assembleCtx.agent)
              ? ''
              : HEADLESS_ORCHESTRATOR_INSTRUCTIONS,
        });
        spCtx.systemPrompt.context({
          name: 'spec2rtl:contract',
          order: 190,
          required: true,
          interpolate: false,
          text: (assembleCtx) => {
            const cwd = resolveAgentCwdSync(ctx, assembleCtx?.agent);
            const state = loadState(cwd);
            if (isNoWorkspaceCwd(cwd) && !hasPipelineStarted(state)) {
              return '<spec2rtl_no_workspace_mode>Not work in workspace: no project folder attached. Answer conceptual/Verilog questions or short code snippets directly in chat without calling spec_ingest, spawning subagents, or writing files unless the user explicitly asks to simulate/synthesize hardware.</spec2rtl_no_workspace_mode>';
            }
            return formatPinnedContractBlock(cwd, state) || '';
          },
        });
      }
    });

    // 3. Register Web Cockpit Snapshot + Realtime SSE Stream routes on `webServer`
    ctx.inject(['webServer'], (wsCtx) => {
      const server = wsCtx.webServer;
      if (!server || typeof server.register !== 'function') return;

      const verdictCache = new Map();
      const computeAuthorizedCwdVerdict = (rawCwd) => {
        if (!rawCwd) return null;
        let resolved;
        try { resolved = path.resolve(rawCwd); } catch { return null; }
        const noWs = isNoWorkspaceCwd(resolved);
        if (!noWs && !isAuthorizedStudioCwd(resolved)) return null;
        const active = hasActiveAgentInCwd(resolved);
        const statePath = path.join(resolved, STATE_DIR, 'state.json');
        let stateMtimeMs = 0;
        try { stateMtimeMs = fs.statSync(statePath).mtimeMs; } catch {}
        const key = normKey(resolved);
        const cached = verdictCache.get(key);
        if (cached && cached.stateMtimeMs === stateMtimeMs && cached.active === active) {
          return cached.entry;
        }
        const state = stateMtimeMs > 0 ? loadState(resolved) : {};
        const specDir = path.join(resolved, STATE_DIR);
        const ppaReport = stateMtimeMs > 0 ? readJsonSafe(path.join(specDir, PPA_FILE), null) : null;
        const quartusReport = stateMtimeMs > 0 ? readJsonSafe(path.join(specDir, QUARTUS_REPORT_FILE), null) : null;
        const verdictObj = computeWorkflowVerdict(state, {
          hasActiveAgent: active,
          isNoWorkspace: noWs,
          quartusReport,
          ppaReport,
        });
        const ownerInfo = readWorkspaceOwnerInfo(resolved, state);
        const entry = {
          cwd: resolved,
          isNoWorkspace: noWs,
          verdictObj,
          ownerSessionIds: ownerInfo.ownerSessionIds,
          stateMtimeMs: ownerInfo.stateMtimeMs || stateMtimeMs,
        };
        verdictCache.set(key, { stateMtimeMs, active, entry });
        while (verdictCache.size > 128) {
          const first = verdictCache.keys().next().value;
          if (first === undefined) break;
          verdictCache.delete(first);
        }
        return entry;
      };

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/verdicts',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          try {
            let requestedSessions = [];
            if (req.method === 'POST') {
              const chunks = [];
              let bytes = 0;
              for await (const chunk of req) {
                bytes += chunk.length;
                if (bytes > 65536) {
                  res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
                  res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
                  return;
                }
                chunks.push(chunk);
              }
              const body = chunks.length > 0 ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
              if (Array.isArray(body.sessions)) {
                requestedSessions = body.sessions.slice(0, 250);
              }
            } else if (req.method !== 'GET') {
              res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
              res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
              return;
            }

            const byCwd = {};
            const infoByCwdKey = new Map();
            const registerCwd = (dir) => {
              if (!dir) return null;
              const info = computeAuthorizedCwdVerdict(dir);
              if (!info) return null;
              const k = normKey(info.cwd);
              infoByCwdKey.set(k, info);
              byCwd[info.cwd] = {
                ...info.verdictObj,
                ownerSessionIds: info.ownerSessionIds,
                stateMtimeMs: info.stateMtimeMs,
              };
              return info;
            };

            for (const ws of listAvailableWorkspaces()) registerCwd(ws.path);
            for (const d of trackedCwds) registerCwd(d);

            // Group non-blank requested sessions by normalized cwd for legacy multi-session disambiguation
            const nonBlankByCwd = new Map();
            for (const s of requestedSessions) {
              if (!s || typeof s !== 'object' || !s.id) continue;
              if (s.cwd) registerCwd(s.cwd);
              if (!s.blank && s.cwd) {
                let k;
                try { k = normKey(path.resolve(s.cwd)); } catch { continue; }
                if (!nonBlankByCwd.has(k)) nonBlankByCwd.set(k, []);
                nonBlankByCwd.get(k).push(s);
              }
            }

            const bySessionId = {};
            for (const s of requestedSessions) {
              if (!s || typeof s !== 'object' || !s.id) continue;
              const sid = String(s.id);
              const rawCwd = s.cwd ? String(s.cwd) : '';
              if (s.blank || !rawCwd) {
                bySessionId[sid] = {
                  verdict: 'idle',
                  dotState: 'idle',
                  shortBadge: !rawCwd ? 'Chat only' : 'No RTL',
                  labelVi: !rawCwd ? 'Chat only · No RTL run' : 'No RTL run yet',
                  reason: '',
                  doneModules: 0,
                  totalModules: 0,
                  topModule: null,
                  pipelineStarted: false,
                  sharedFromOtherSession: false,
                  ownerSessionId: null,
                };
                continue;
              }
              let k;
              try { k = normKey(path.resolve(rawCwd)); } catch { continue; }
              const info = infoByCwdKey.get(k) || registerCwd(rawCwd);
              if (!info) continue;
              const v = info.verdictObj;
              if (!v.pipelineStarted) {
                bySessionId[sid] = {
                  ...v,
                  sharedFromOtherSession: false,
                  ownerSessionId: null,
                };
                continue;
              }
              let sharedFromOtherSession = false;
              let ownerSessionId = info.ownerSessionIds.length > 0
                ? info.ownerSessionIds[info.ownerSessionIds.length - 1]
                : sid;
              if (info.ownerSessionIds.length > 0 && !info.ownerSessionIds.includes(sid)) {
                sharedFromOtherSession = true;
              } else if (info.ownerSessionIds.length === 0 && info.stateMtimeMs > 0) {
                const peers = nonBlankByCwd.get(k) || [];
                if (peers.length >= 2) {
                  const createdMs = Number(s.createdAt || 0);
                  const olderPeer = peers.find((p) => {
                    const pCreated = Number(p.createdAt || 0);
                    return p.id !== sid && pCreated > 0 && pCreated <= info.stateMtimeMs + 60_000;
                  });
                  if (createdMs > info.stateMtimeMs + 60_000 && olderPeer) {
                    sharedFromOtherSession = true;
                    ownerSessionId = String(olderPeer.id);
                  }
                }
              }
              if (sharedFromOtherSession) {
                bySessionId[sid] = {
                  verdict: 'other_session',
                  dotState: 'idle',
                  shortBadge: 'Chat only',
                  labelVi: 'Chat only (Workspace holds RTL run from another session)',
                  reason: '',
                  doneModules: 0,
                  totalModules: v.totalModules,
                  topModule: v.topModule,
                  pipelineStarted: false,
                  sharedFromOtherSession: true,
                  ownerSessionId,
                  workspaceVerdict: v,
                };
              } else {
                bySessionId[sid] = {
                  ...v,
                  sharedFromOtherSession: false,
                  ownerSessionId: sid,
                };
              }
            }

            res.writeHead(200, {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            });
            res.end(JSON.stringify({ ok: true, byCwd, bySessionId }));
          } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/snapshot',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          try {
            const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
            const targetCwd = resolveSnapshotWorkspace(urlObj.searchParams.get('cwd'));
            const snap = await buildStudioSnapshot(targetCwd, getEdaStatus(), getLockInfo(), {
              availableWorkspaces: listAvailableWorkspaces(),
              featureFlags: getFeatureFlags(),
              kitchenActivity: { ...getKitchenActivity(targetCwd), hasActiveAgent: hasActiveAgentInCwd(targetCwd) },
            });
            const body = JSON.stringify(snap);
            res.writeHead(200, {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            });
            res.end(body);
          } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/file',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          try {
            const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
            const explicitCwd = urlObj.searchParams.get('cwd');
            if (explicitCwd && !isAuthorizedStudioCwd(explicitCwd)) {
              res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
              res.end(JSON.stringify({ ok: false, status: 403, error: 'Forbidden: directory is not a registered workspace.' }));
              return;
            }
            const targetCwd = resolveSnapshotWorkspace(explicitCwd);
            const relPath = urlObj.searchParams.get('path') || '';
            const preview = readWorkspacePreviewFile(targetCwd, relPath);
            res.writeHead(preview.status || (preview.ok ? 200 : 400), {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            });
            res.end(JSON.stringify(preview));
          } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/config',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          try {
            if (req.method === 'GET') {
              res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
              res.end(JSON.stringify({ ok: true, featureFlags: getFeatureFlags() }));
              return;
            }
            if (req.method !== 'POST') {
              res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
              return;
            }
            const chunks = [];
            let bytes = 0;
            for await (const chunk of req) {
              bytes += chunk.length;
              if (bytes > 4096) {
                res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
                return;
              }
              chunks.push(chunk);
            }
            const body = chunks.length > 0 ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
            const prevOrigin = parseHttpEndpointOrigin(router.driverInfo().apiUrl);
            let nextOrigin = prevOrigin;
            if (typeof body.decisionApiUrl === 'string' && body.decisionApiUrl.trim()) {
              const parsedOrigin = parseHttpEndpointOrigin(body.decisionApiUrl);
              if (!parsedOrigin) {
                res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
                res.end(JSON.stringify({ ok: false, error: 'decisionApiUrl must be a valid http(s) URL without embedded credentials.' }));
                return;
              }
              nextOrigin = parsedOrigin;
            }
            let decisionProviderChanged = false;
            if (body.codeMode !== undefined) {
              codeModeEnabled = parseToggleFlag(body.codeMode, codeModeEnabled);
              process.env.SPEC2RTL_CODE_MODE = codeModeEnabled ? 'on' : 'off';
              syncAllLiveAgentsCodeMode();
            }
            if (body.decisionModel !== undefined) {
              const nextDec = parseToggleFlag(body.decisionModel, router.isEnabled());
              router.setEnabled(nextDec);
              process.env.SPEC2RTL_DECISION_MODEL = nextDec ? 'on' : 'off';
            }
            if (typeof body.decisionDriver === 'string' && body.decisionDriver.trim()) {
              const nextDriver = body.decisionDriver.trim().toLowerCase();
              router.configure({ driver: nextDriver });
              process.env.SPEC2RTL_DECISION_DRIVER = nextDriver;
              decisionProviderChanged = true;
            }
            if (typeof body.decisionModelId === 'string' && body.decisionModelId.trim()) {
              const nextModelId = body.decisionModelId.trim();
              router.configure({ model: nextModelId });
              process.env.OPENROUTER_DECISION_MODEL = nextModelId;
              decisionProviderChanged = true;
            }
            if (typeof body.decisionApiUrl === 'string' && body.decisionApiUrl.trim()) {
              const nextApiUrl = body.decisionApiUrl.trim();
              router.configure({ apiUrl: nextApiUrl });
              process.env.OPENROUTER_DECISION_URL = nextApiUrl;
              decisionProviderChanged = true;
            }
            const originChanged = Boolean(nextOrigin && prevOrigin && nextOrigin !== prevOrigin);
            const hasFreshKey = typeof body.decisionApiKey === 'string' && body.decisionApiKey.trim().length > 0;
            if (body.clearDecisionApiKey === true || (originChanged && !hasFreshKey)) {
              storedDecisionApiKey = '';
              router.configure({ clearApiKey: true });
              if (!config.credentialsFilePath) delete process.env.OPENROUTER_API_KEY;
              if (persistSettings) {
                const credsSvc = ctx.get?.('credentials');
                if (credsSvc && typeof credsSvc.unset === 'function') {
                  try { await credsSvc.unset(makeCredentialRef('OPENROUTER_API_KEY')); } catch {}
                } else {
                  writeStoredDecisionApiKey(credentialsFilePath, '');
                }
              }
              decisionProviderChanged = true;
            } else if (hasFreshKey) {
              storedDecisionApiKey = body.decisionApiKey.trim();
              router.configure({ apiKey: storedDecisionApiKey });
              if (!config.credentialsFilePath) process.env.OPENROUTER_API_KEY = storedDecisionApiKey;
              if (persistSettings) {
                const credsSvc = ctx.get?.('credentials');
                if (credsSvc && typeof credsSvc.set === 'function') {
                  try { await credsSvc.set(makeCredentialRef('OPENROUTER_API_KEY'), storedDecisionApiKey); } catch {}
                } else {
                  writeStoredDecisionApiKey(credentialsFilePath, storedDecisionApiKey);
                }
              }
              decisionProviderChanged = true;
            }
            if (typeof body.economyModel === 'string') {
              economyModelSpec = body.economyModel.trim();
              process.env.SPEC2RTL_ECONOMY_MODEL = economyModelSpec;
            }
            if (typeof body.frontierModel === 'string') {
              frontierModelSpec = body.frontierModel.trim();
              process.env.SPEC2RTL_FRONTIER_MODEL = frontierModelSpec;
            }
            persistCurrentStudioSettings();
            if (decisionProviderChanged || body.testConnection === true) {
              await refreshDecisionConnection();
            } else {
              studioEvents.emit('updated', { cwd: lastActiveCwd || process.cwd() });
            }
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ ok: true, featureFlags: getFeatureFlags() }));
          } catch (err) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/decision-test',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          try {
            if (req.method !== 'POST') {
              res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
              return;
            }
            const chunks = [];
            let bytes = 0;
            for await (const chunk of req) {
              bytes += chunk.length;
              if (bytes > 4096) {
                res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
                return;
              }
              chunks.push(chunk);
            }
            const body = chunks.length > 0 ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
            const info = router.driverInfo();
            const probeDriver = typeof body.driver === 'string' && body.driver.trim() ? body.driver.trim().toLowerCase() : info.requestedDriver;
            const probeApiUrl = typeof body.apiUrl === 'string' && body.apiUrl.trim() ? body.apiUrl.trim() : info.apiUrl;
            const probeOrigin = parseHttpEndpointOrigin(probeApiUrl);
            if (probeDriver !== 'calibrated-local' && probeDriver !== 'none' && !probeOrigin) {
              res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
              res.end(JSON.stringify({ ok: false, error: 'apiUrl must be a valid http(s) URL without embedded credentials.' }));
              return;
            }
            const savedOrigin = parseHttpEndpointOrigin(info.apiUrl);
            const sameOrigin = Boolean(probeOrigin && savedOrigin && probeOrigin === savedOrigin);
            const probeModel = typeof body.modelId === 'string' && body.modelId.trim() ? body.modelId.trim() : info.model;
            const hasDraftKey = typeof body.apiKey === 'string' && body.apiKey.trim().length > 0;
            const probeApiKey = hasDraftKey ? body.apiKey.trim() : (body.clearApiKey === true || !sameOrigin ? '' : currentDecisionApiKey());
            const isActiveConfig =
              !hasDraftKey &&
              body.clearApiKey !== true &&
              probeDriver === info.requestedDriver &&
              probeApiUrl === info.apiUrl;
            const connection = await refreshDecisionConnection(
              { driver: probeDriver, apiUrl: probeApiUrl, apiKey: probeApiKey, model: probeModel },
              { updateCache: isActiveConfig || body.updateCache === true }
            );
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ ok: true, connection, featureFlags: getFeatureFlags() }));
          } catch (err) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
          }
        },
      });

      if (persistSettings || config.fetchImpl) {
        void refreshDecisionConnection().catch(() => {});
      }

      const readJsonBodyCapped = async (req, res, maxBytes = 16384) => {
        const chunks = [];
        let bytes = 0;
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > maxBytes) {
            res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
            return null;
          }
          chunks.push(chunk);
        }
        return chunks.length > 0 ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
      };

      const sendJsonNoStore = (res, status, payload) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(payload));
      };

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/chatgpt-oauth/status',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'GET') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          sendJsonNoStore(res, 200, { ok: true, chatgptOAuth: chatgptOAuth.getPublicStatus() });
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/chatgpt-oauth/start',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'POST') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          try {
            const body = await readJsonBodyCapped(req, res, 4096);
            if (body === null) return;
            const mode = String(body.mode || 'browser').trim().toLowerCase();
            if (mode !== 'browser' && mode !== 'device') {
              sendJsonNoStore(res, 400, { ok: false, error: 'mode must be "browser" or "device".' });
              return;
            }
            const flow = mode === 'device'
              ? await chatgptOAuth.startDeviceFlow()
              : await chatgptOAuth.startBrowserFlow();
            sendJsonNoStore(res, 200, { ok: true, flow, chatgptOAuth: chatgptOAuth.getPublicStatus() });
          } catch (err) {
            sendJsonNoStore(res, 400, { ok: false, error: err?.message || String(err) });
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/chatgpt-oauth/complete',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'POST') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          try {
            const body = await readJsonBodyCapped(req, res, 8192);
            if (body === null) return;
            const account = await chatgptOAuth.completeManualCallback(body.callbackInput);
            await syncChatGptToDshRuntime();
            sendJsonNoStore(res, 200, { ok: true, account, chatgptOAuth: chatgptOAuth.getPublicStatus() });
          } catch (err) {
            sendJsonNoStore(res, 400, { ok: false, error: err?.message || String(err) });
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/chatgpt-oauth/cancel',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'POST') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          try {
            const status = await chatgptOAuth.cancelPendingFlow();
            sendJsonNoStore(res, 200, { ok: true, chatgptOAuth: status });
          } catch (err) {
            sendJsonNoStore(res, 400, { ok: false, error: err?.message || String(err) });
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/chatgpt-oauth/import',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'POST') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          try {
            const body = await readJsonBodyCapped(req, res, 16384);
            if (body === null) return;
            const source = String(body.source || 'codex-cli').trim().toLowerCase();
            const account = await chatgptOAuth.importAuth({ source, rawJson: body.rawJson || '' });
            await syncChatGptToDshRuntime();
            sendJsonNoStore(res, 200, { ok: true, account, chatgptOAuth: chatgptOAuth.getPublicStatus() });
          } catch (err) {
            sendJsonNoStore(res, 400, { ok: false, error: err?.message || String(err) });
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/chatgpt-oauth/accounts',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'POST') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          try {
            const body = await readJsonBodyCapped(req, res, 4096);
            if (body === null) return;
            const action = String(body.action || '').trim().toLowerCase();
            const accountId = String(body.accountId || '').trim();
            if (!accountId) {
              sendJsonNoStore(res, 400, { ok: false, error: 'accountId is required.' });
              return;
            }
            if (action === 'activate') {
              await chatgptOAuth.activateAccount(accountId);
            } else if (action === 'refresh') {
              await chatgptOAuth.refreshAccountToken(accountId, { force: true });
            } else if (action === 'quota') {
              await chatgptOAuth.refreshAccountQuota(accountId, { silent: false });
            } else if (action === 'remove') {
              await chatgptOAuth.removeAccount(accountId);
            } else {
              sendJsonNoStore(res, 400, { ok: false, error: 'action must be activate, refresh, quota, or remove.' });
              return;
            }
            await syncChatGptToDshRuntime();
            sendJsonNoStore(res, 200, { ok: true, chatgptOAuth: chatgptOAuth.getPublicStatus() });
          } catch (err) {
            sendJsonNoStore(res, 400, { ok: false, error: err?.message || String(err) });
          }
        },
      });

      // Global Docs (Knowledge Base) CRUD & Auto-Parse API
      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/global-docs',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'GET') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          try {
            const markitdown = await probeMarkitdownAvailability();
            sendJsonNoStore(res, 200, { ok: true, ...listGlobalDocs(), markitdown });
          } catch (err) {
            sendJsonNoStore(res, 500, { ok: false, error: err?.message || String(err) });
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/global-docs/upload',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'POST') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          try {
            const body = await readJsonBodyCapped(req, res, 36 * 1024 * 1024);
            if (!body) return;
            const uploaded = await uploadAndParseGlobalDoc({
              filename: body.filename,
              contentBase64: body.contentBase64,
            });
            if (!uploaded.ok) {
              sendJsonNoStore(res, 400, uploaded);
              return;
            }
            const markitdown = await probeMarkitdownAvailability();
            studioEvents.emit('updated', { cwd: lastActiveCwd || process.cwd() });
            sendJsonNoStore(res, 200, { ok: true, doc: uploaded.doc, ...listGlobalDocs(), markitdown });
          } catch (err) {
            sendJsonNoStore(res, 400, { ok: false, error: err?.message || String(err) });
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/global-docs/reparse',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'POST') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          try {
            const body = await readJsonBodyCapped(req, res, 8192);
            if (!body) return;
            const reparsed = await reparseGlobalDoc(body.id);
            if (!reparsed.ok) {
              sendJsonNoStore(res, 400, reparsed);
              return;
            }
            const markitdown = await probeMarkitdownAvailability(true);
            sendJsonNoStore(res, 200, { ok: true, doc: reparsed.doc, ...listGlobalDocs(), markitdown });
          } catch (err) {
            sendJsonNoStore(res, 400, { ok: false, error: err?.message || String(err) });
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/global-docs/delete',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'POST') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          try {
            const body = await readJsonBodyCapped(req, res, 8192);
            if (!body) return;
            const deleted = deleteGlobalDoc(body.id);
            if (!deleted.ok) {
              sendJsonNoStore(res, 404, deleted);
              return;
            }
            const markitdown = await probeMarkitdownAvailability();
            sendJsonNoStore(res, 200, { ok: true, id: deleted.id, ...listGlobalDocs(), markitdown });
          } catch (err) {
            sendJsonNoStore(res, 400, { ok: false, error: err?.message || String(err) });
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/global-docs/preview',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'GET') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          try {
            const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
            const id = urlObj.searchParams.get('id') || '';
            const preview = readGlobalDocPreview(id);
            if (!preview.ok) {
              sendJsonNoStore(res, 404, preview);
              return;
            }
            sendJsonNoStore(res, 200, preview);
          } catch (err) {
            sendJsonNoStore(res, 400, { ok: false, error: err?.message || String(err) });
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/global-docs/toggle',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'POST') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          try {
            const body = await readJsonBodyCapped(req, res, 8192);
            if (!body) return;
            if (body.all === true) {
              toggleAllGlobalDocs(Boolean(body.enabled));
            } else {
              const toggled = toggleGlobalDoc(body.id, Boolean(body.enabled));
              if (!toggled.ok) {
                sendJsonNoStore(res, 404, toggled);
                return;
              }
            }
            const markitdown = await probeMarkitdownAvailability();
            sendJsonNoStore(res, 200, { ok: true, ...listGlobalDocs(), markitdown });
          } catch (err) {
            sendJsonNoStore(res, 400, { ok: false, error: err?.message || String(err) });
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/session-files',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          if (req.method !== 'GET') {
            sendJsonNoStore(res, 405, { ok: false, error: 'Method not allowed' });
            return;
          }
          try {
            const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
            const explicitCwd = urlObj.searchParams.get('cwd') || '';
            if (explicitCwd && isNoWorkspaceCwd(explicitCwd)) {
              sendJsonNoStore(res, 200, { ok: true, cwd: '', outputs: [], artifacts: [] });
              return;
            }
            if (explicitCwd && !isAuthorizedStudioCwd(explicitCwd)) {
              sendJsonNoStore(res, 403, { ok: false, error: 'Forbidden: directory is not a registered workspace.' });
              return;
            }
            const targetCwd = explicitCwd ? path.resolve(explicitCwd) : resolveSnapshotWorkspace('');
            const files = collectSessionOutputsAndArtifacts(targetCwd);
            sendJsonNoStore(res, 200, { ok: true, cwd: targetCwd || '', ...files });
          } catch (err) {
            sendJsonNoStore(res, 500, { ok: false, error: err?.message || String(err) });
          }
        },
      });

      server.register({
        kind: 'exact',
        path: '/api/rtl-studio/stream',
        auth: 'required',
        handler: async (req, res, peer) => {
          if (!ensureOwnerPeer(res, peer)) return;
          const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
          const explicitCwd = urlObj.searchParams.get('cwd');
          let currentCwd = resolveSnapshotWorkspace(explicitCwd);

          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-store, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
          });

          let closed = false;
          let debounceTimer = null;
          let watcher = null;
          let watchedDir = null;

          const pushSnapshot = async () => {
            if (closed) return;
            try {
              currentCwd = resolveSnapshotWorkspace(explicitCwd);
              ensureWatcher(currentCwd);
              const snap = await buildStudioSnapshot(currentCwd, getEdaStatus(), getLockInfo(), {
                availableWorkspaces: listAvailableWorkspaces(),
                featureFlags: getFeatureFlags(),
                kitchenActivity: { ...getKitchenActivity(currentCwd), hasActiveAgent: hasActiveAgentInCwd(currentCwd) },
              });
              res.write(`event: snapshot\ndata: ${JSON.stringify(snap)}\n\n`);
            } catch {
              // ignore closed stream writes
            }
          };

          const schedulePush = () => {
            if (closed || debounceTimer) return;
            debounceTimer = setTimeout(() => {
              debounceTimer = null;
              void pushSnapshot();
            }, 80);
          };

          const ensureWatcher = (dir) => {
            const targetSpecDir = path.join(dir, STATE_DIR);
            if (watchedDir === targetSpecDir || !fs.existsSync(targetSpecDir)) return;
            if (watcher) {
              try { watcher.close(); } catch {}
              watcher = null;
            }
            watchedDir = targetSpecDir;
            try {
              watcher = fs.watch(targetSpecDir, () => schedulePush());
            } catch {
              // fallback polling handles it cleanly if fs.watch fails
            }
          };

          let lastWsCount = listAvailableWorkspaces().length;
          const onStudioUpdate = () => schedulePush();
          studioEvents.on('updated', onStudioUpdate);
          const pollTimer = setInterval(() => {
            if (closed) return;
            const wsCount = listAvailableWorkspaces().length;
            if (wsCount !== lastWsCount) {
              lastWsCount = wsCount;
              schedulePush();
              return;
            }
            res.write(': keepalive\n\n');
          }, 5000);

          req.on('close', () => {
            closed = true;
            studioEvents.off('updated', onStudioUpdate);
            clearInterval(pollTimer);
            if (debounceTimer) clearTimeout(debounceTimer);
            if (watcher) {
              try { watcher.close(); } catch {}
            }
          });

          await pushSnapshot();
        },
      });
    });

    // 3b. Auto-register watched RTL benchmark workspace into Web UI Workspaces list
    ctx.inject(['workspaceRegistry'], (regCtx) => {
      const targetDir = config.watchWorkspace || process.env.SPEC2RTL_WATCH_CWD || process.cwd();
      if (targetDir && !isNoWorkspaceCwd(targetDir) && fs.existsSync(targetDir)) {
        regCtx.workspaceRegistry?.create?.(path.resolve(targetDir)).catch(() => {});
      }
    });

    // 3c. Suppress auto-generated settings namespace so ModelsSection does not render an API-key editor for openai-codex
    ctx.inject(['settings'], (sCtx) => {
      sCtx.effect?.(() => sCtx.settings?.configure?.({ auto: false }, ctx.fiber));
    });

    // 3d. Sync active ChatGPT OAuth grant into DSH credentials and dynamically register openai-codex on piAiProviders
    ctx.inject(['credentials'], () => {
      if (chatgptOAuth.getActiveGrant()) {
        void syncChatGptToDshRuntime();
      }
    });

    ctx.inject(['piAiProviders'], (piCtx) => {
      piAiProvidersSvc = piCtx.piAiProviders;
      void syncChatGptToDshRuntime();
      piCtx.effect?.(() => () => {
        if (chatGptRouteHandle) {
          try { chatGptRouteHandle(); } catch {}
          chatGptRouteHandle = null;
        }
        piAiProvidersSvc = null;
      });
    });
  }

  // Keep multi-account pool synchronized if pi-ai rotates tokens mid-turn
  ctx.on('credentials/record-updated', async (key) => {
    if (syncingChatGptCreds || String(key) !== CHATGPT_CREDENTIAL_KEY) return;
    try {
      const rec = await ctx.get?.('credentials')?.readRecord?.(key);
      if (rec?.kind === 'grant' && rec.payload && chatgptOAuth.ingestExternalGrantRotate(rec.payload)) {
        studioEvents.emit('updated', { cwd: lastActiveCwd || process.cwd() });
      }
    } catch {
      // Non-fatal
    }
  });

  // Automatic multi-account failover on HTTP 429 / quota exhaustion for openai-codex
  ctx.on('llm/stream', (options, next) => {
    if (options?.provider !== CHATGPT_PROVIDER_ID || chatgptOAuth.getPublicStatus().accountCount < 2) {
      return next();
    }
    const runWithFailover = async function* () {
      let emittedVisible = false;
      try {
        for await (const chunk of next()) {
          if (chunk && (chunk.type === 'text-delta' || chunk.type === 'tool-call' || chunk.type === 'tool-call-start' || chunk.type === 'reasoning-delta')) {
            emittedVisible = true;
          }
          yield chunk;
        }
      } catch (err) {
        const status = err?.status ?? err?.failure?.status;
        const code = String(err?.code ?? err?.failure?.code ?? '');
        const msg = String(err?.message || '');
        const isRateLimit = status === 429 || code === 'RATE_LIMIT' || /\b429\b|rate_limit|usage_limit|quota/i.test(msg);
        if (!emittedVisible && isRateLimit) {
          const switched = await chatgptOAuth.failoverFromActiveAccount('rate_limit');
          if (switched) {
            await syncChatGptToDshRuntime();
            ctx.logger?.warn?.(`rtl-studio: ChatGPT OAuth 429 failover switched to account "${switched.email || switched.accountHint || switched.id}".`);
            for await (const retryChunk of next()) {
              yield retryChunk;
            }
            return;
          }
        }
        throw err;
      }
    };
    return runWithFailover();
  });

  // 4. Agent Lifecycle Hooks
  ctx.on('agent/created', async ({ agent, source, signal }) => {
    syncAgentCodeMode(agent);
    const cwd = await resolveAgentCwd(ctx, agent, signal);
    recordActiveCwd(cwd);
    const role = resolveAgentRole(ctx, agent);
    const curSel = agent?.model?.current?.();
    if (curSel?.provider) {
      await ensureProviderCatalog(curSel.provider, curSel.model);
    }
    for (const spec of [economyModelSpec, frontierModelSpec]) {
      const idx = spec.indexOf(':');
      if (idx > 0 && !spec.includes('://')) {
        await ensureProviderCatalog(spec.slice(0, idx).trim(), spec.slice(idx + 1).trim());
      }
    }
    applyAgentComputePolicy(agent, { cwd, role, trigger: 'created' });
    // ACI Tool Schema Pruning: hide specialist-only EDA tools from orchestrator in strict multi-agent mode
    if (
      config?.strictMultiagent !== false &&
      !isChildSubagent(agent) &&
      (!role || role === 'rtl-orchestrator' || role === 'spec2rtl-orchestrator') &&
      agent?.ctx?.tools?.restrict
    ) {
      try {
        agent.ctx.tools.restrict({
          deny: ['python_golden_test', 'cpp_diff_test', 'rtl_lint', 'rtl_sim', 'yosys_equiv', 'rtl_formal_check', 'rtl_rank_candidates', 'vcd_inspect', 'rtl_compare_cycles', 'rtl_rag_query'],
        });
      } catch {
        // Non-fatal: role guard in tools.guard still enforces isolation.
      }
    }
    const res = await handleHookEvent('SessionStart', { source, agent_role: role }, cwd, { decisionRouter: router });
    studioEvents.emit('updated', { cwd });
    if (res.additionalContext) {
      agent.inject(makeMessage(res.additionalContext));
      const aid = agent?.session?.id || agent?.id;
      if (aid) {
        initialBannerInjected.add(aid);
        capCollection(initialBannerInjected, 256);
      }
    }
  });

  // Step-boundary Provider Lock-In + Stage Context + Bounded Auto-RAG (K <= 2, 1200ms)
  ctx.on('agent/pre-step', async ({ agent, messages, signal, modelSelection }, next) => {
    if (!isProviderAllowed(modelSelection?.provider, strictDeepSeekOnly)) {
      ctx.logger?.warn?.(`rtl-studio: blocked non-allowed provider "${modelSelection?.provider}" under lock-in policy.`);
      return { kind: 'reject' };
    }
    const aidPreStep = agent?.session?.id || agent?.id;
    const preStepCwd = await resolveAgentCwd(ctx, agent, signal);
    recordActiveCwd(preStepCwd);
    const preStepRole = resolveAgentRole(ctx, agent);
    if (aidPreStep) {
      const existingMeta = agentMetaById.get(aidPreStep) || {};
      agentMetaById.set(aidPreStep, {
        ...existingMeta,
        cwd: preStepCwd,
        role: preStepRole || existingMeta.role || (isChildSubagent(agent) ? 'subagent-worker' : 'rtl-orchestrator'),
        provider: modelSelection?.provider || existingMeta.provider || '',
        model: modelSelection?.model || existingMeta.model || '',
      });
      capCollection(agentMetaById, 256);
    }
    if (!messages || messages.length === 0) return next();

    const cwd = preStepCwd;
    const role = preStepRole;
    const childSub = isChildSubagent(agent);
    const aid = aidPreStep;
    const externalMessages = messages.filter((m) => m?.source?.kind !== 'rtl-studio');
    const stateNow = loadState(cwd);

    if (childSub && stateNow.phase === PHASES.COMPLETED) {
      const fastAbort = [
        makeMessage('[FAST-ABORT: Pipeline ALREADY reached COMPLETED with 0 latches in another worker. Do NOT call any tools — return a 1-sentence completion note immediately.]'),
      ];
      const downstream = await next();
      if (downstream.kind !== 'enter') return downstream;
      return {
        ...downstream,
        messages: [...downstream.messages, ...fastAbort],
      };
    }

    if (router.isEnabled() && stateNow.reflection?.awaiting_human === true) {
      const isWakeupNow = externalMessages.every(
        (m) => m?.source?.kind === 'subagent-settled' || m?.source?.kind === 'agent-message'
      );
      if (childSub || isWakeupNow) {
        const abstentionStop = [
          makeMessage(
            childSub
              ? '[HARD-ABSTENTION-STOP: DecisionRouter escalated to human review (choice_4_human). Do NOT call tools — return a 2-sentence summary of the blocker and design question immediately.]'
              : '[HARD-ABSTENTION-STOP: Pipeline awaiting human review (choice_4_human). Do NOT spawn subagents — present the concise blocker summary and design question to the user immediately.]'
          ),
        ];
        const downstream = await next();
        if (downstream.kind !== 'enter') return downstream;
        return {
          ...downstream,
          messages: [...downstream.messages, ...abstentionStop],
        };
      }
    }

    if (externalMessages.length === 0) {
      return next();
    }

    const promptText = blocksToText(externalMessages.flatMap((m) => m.content || []));
    const isInternalWakeup = externalMessages.every(
      (m) => m?.source?.kind === 'subagent-settled' || m?.source?.kind === 'agent-message'
    );
    const res = await handleHookEvent(
      'UserPromptSubmit',
      { prompt: promptText, agent_role: role, is_subagent: childSub, is_internal_wakeup: isInternalWakeup },
      cwd,
      { decisionRouter: router }
    );
    const stateAfterPrompt = loadState(cwd);
    const stationId = resolveKitchenStationId({ role, promptText, state: stateAfterPrompt });
    const station = ensureKitchenStation(cwd, stationId);
    const childMeta = aid ? agentMetaById.get(aid) : null;
    const prevStationId = childMeta?.stationId;
    if (aid) {
      agentMetaById.set(aid, {
        ...(childMeta || {}),
        cwd,
        role: role || childMeta?.role || 'rtl-orchestrator',
        label: childMeta?.label || '',
        stationId,
      });
      capCollection(agentMetaById, 256);
    }
    if (prevStationId && prevStationId !== stationId) {
      settleKitchenStations(cwd, { exceptStationIds: activeStationIdsForCwd(cwd) });
    }
    station.status = 'running';
    station.chefPreset = role || childMeta?.role || station.chefPreset || 'rtl-orchestrator';
    station.chefLabel = ROLE_LABELS_VI[station.chefPreset] || childMeta?.label || station.chefPreset;
    if (promptText.trim() && !isInternalWakeup && (!station.inputBrief || isChildSubagent(agent))) {
      station.inputBrief = clipText(promptText, 480);
    }
    station.liveThinking = '';
    station.liveReplyDraft = '';
    station.updatedAt = new Date().toISOString();
    studioEvents.emit('updated', { cwd });

    const extraMessages = [];
    if (aid && initialBannerInjected.has(aid)) {
      initialBannerInjected.delete(aid);
    } else if (res.additionalContext) {
      extraMessages.push(makeMessage(res.additionalContext));
    }

    const state = loadState(cwd);
    const ragEligibleRole =
      !role ||
      role === 'rtl-workhorse' ||
      role === 'coder-workhorse' ||
      role === 'reflection-auditor' ||
      role === 'cross-auditor' ||
      role === 'subagent-worker';
    if (ragEligibleRole && (state.phase === PHASES.CODING || state.phase === PHASES.REFLECTION)) {
      const readySfs = getReadySubfunctions(state);
      const active = getActiveSubfunction(state);
      const targetSfs = readySfs.length > 0 ? readySfs.slice(0, 3) : (active ? [active] : []);
      const ragKey = `${state.phase}:${targetSfs.map((s) => s.name).join(',') || 'none'}`;
      let injectedSet = aid ? ragInjectedByAgent.get(aid) : null;
      if (!injectedSet && aid) {
        injectedSet = new Set();
        ragInjectedByAgent.set(aid, injectedSet);
        capCollection(ragInjectedByAgent, 256);
      }
      if (!injectedSet || !injectedSet.has(ragKey)) {
        const dictRaw = readJsonSafe(path.join(cwd, STATE_DIR, DICT_FILE), null);
        const dictByName = new Map(normalizeDictionaryEntries(dictRaw).map((e) => [e.name, e]));
        const contractHints = targetSfs
          .map((sf) => {
            const de = dictByName.get(sf.name);
            return [
              sf.name,
              de?.handshake && de.handshake !== 'none' ? de.handshake : '',
              de?.functionality || '',
              de?.reference || '',
            ]
              .filter(Boolean)
              .join(' ');
          })
          .join(' ')
          .slice(0, 260);
        const query = [contractHints || active?.name, promptText.slice(0, 140)].filter(Boolean).join(' ');
        if (query.trim()) {
          try {
            const rag = await retrieveHardwarePatterns(query, {
              cwd,
              targetFlow: resolveTargetFlow(state.target_flow),
              limit: 2,
              timeoutMs: 1200,
            });
            const block = formatRagContextBlock(rag.patterns);
            if (block) {
              extraMessages.push(makeMessage(block));
              injectedSet?.add(ragKey);
            }
          } catch {
            // Never stall step on RAG
          }
        }
      }
    }

    const downstream = await next();
    if (downstream.kind !== 'enter' || extraMessages.length === 0) return downstream;
    return {
      ...downstream,
      messages: [...downstream.messages, ...extraMessages],
    };
  });

  ctx.on('agent/assistant-stream', ({ agent, frame }) => {
    const aid = agent?.session?.id || agent?.id;
    const meta = aid ? agentMetaById.get(aid) : null;
    const cwd = meta?.cwd || (agent ? resolveAgentCwdSync(ctx, agent) : lastActiveCwd);
    const role = meta?.role || resolveAgentRole(ctx, agent) || (isChildSubagent(agent) ? 'subagent-worker' : 'rtl-orchestrator');

    if (frame?.type === 'start' && frame.attemptId) {
      attemptUsageById.set(frame.attemptId, {
        cwd,
        sessionId: aid || null,
        role,
        isSubagent: isChildSubagent(agent),
        turn: frame.turn ?? 0,
        step: frame.step ?? 0,
        provider: meta?.provider || '',
        model: meta?.model || '',
        usage: null,
        startedAt: Date.now(),
      });
      capCollection(attemptUsageById, 512);
    } else if (frame?.type === 'chunk' && frame.chunk?.type === 'usage' && frame.attemptId) {
      const rec = attemptUsageById.get(frame.attemptId);
      if (rec) {
        rec.usage = frame.chunk.usage;
      } else {
        attemptUsageById.set(frame.attemptId, {
          cwd,
          sessionId: aid || null,
          role,
          isSubagent: isChildSubagent(agent),
          turn: 0,
          step: 0,
          provider: meta?.provider || '',
          model: meta?.model || '',
          usage: frame.chunk.usage,
          startedAt: Date.now(),
        });
      }
    } else if (frame?.type === 'end' && frame.attemptId) {
      const rec = attemptUsageById.get(frame.attemptId);
      attemptUsageById.delete(frame.attemptId);
      if (rec && rec.usage && frame.outcome?.kind === 'committed') {
        const targetCwd = rec.cwd || cwd;
        const calc = calculateStepCost(rec.usage, rec.model);
        appendUsageRecord(targetCwd, {
          attemptId: frame.attemptId,
          sessionId: rec.sessionId,
          role: rec.role,
          isSubagent: rec.isSubagent,
          turn: rec.turn,
          step: rec.step,
          eventType: frame.outcome.eventType || 'assistant/message',
          provider: rec.provider,
          model: rec.model,
          codeMode: codeModeEnabled,
          decisionModel: router.isEnabled(),
          uncachedInputTokens: calc.uncachedInputTokens,
          cacheReadTokens: calc.cacheReadTokens,
          cacheWriteTokens: calc.cacheWriteTokens,
          outputTokens: calc.outputTokens,
          totalTokens: calc.totalTokens,
          costUsd: calc.totalCostUsd,
          durationMs: Math.max(0, Date.now() - rec.startedAt),
          ts: new Date().toISOString(),
        });
        if (targetCwd) emitKitchenStreamThrottled(targetCwd);
      }
    }

    if (!cwd || !frame?.chunk) return;
    const stationId = meta?.stationId || resolveKitchenStationId({ role, state: loadState(cwd) });
    const station = ensureKitchenStation(cwd, stationId);
    const chunk = frame.chunk;
    if (chunk.type === 'reasoning-delta' && chunk.text) {
      station.status = 'running';
      station.liveThinking = `${station.liveThinking || ''}${chunk.text}`.slice(-1200);
      station.updatedAt = new Date().toISOString();
      emitKitchenStreamThrottled(cwd);
      const diskKey = normKey(cwd);
      const nowMs = Date.now();
      if (nowMs - (lastActivityDiskSaveByCwd.get(diskKey) || 0) >= 10_000) {
        lastActivityDiskSaveByCwd.set(diskKey, nowMs);
        capCollection(lastActivityDiskSaveByCwd, 32);
        saveKitchenActivity(cwd);
      }
    } else if (chunk.type === 'text-delta' && chunk.text) {
      station.liveReplyDraft = `${station.liveReplyDraft || ''}${chunk.text}`.slice(-800);
      station.updatedAt = new Date().toISOString();
      const diskKey = normKey(cwd);
      const nowMs = Date.now();
      if (nowMs - (lastActivityDiskSaveByCwd.get(diskKey) || 0) >= 10_000) {
        lastActivityDiskSaveByCwd.set(diskKey, nowMs);
        capCollection(lastActivityDiskSaveByCwd, 32);
        saveKitchenActivity(cwd);
      }
    }
  });

  ctx.on('tools/pre-execute', async (exec, next) => {
    const cwd = resolveAgentCwdSync(ctx, exec.agent);
    recordActiveCwd(cwd);
    const role = resolveAgentRole(ctx, exec.agent);
    const preState = loadState(cwd);
    const stIdPre = resolveKitchenStationId({
      role,
      toolName: exec.name,
      toolInput: exec.arguments || {},
      state: preState,
    });
    const aidPre = exec.agent?.session?.id || exec.agent?.id;
    const prevMeta = aidPre ? agentMetaById.get(aidPre) : null;
    const prevStationId = prevMeta?.stationId;
    if (aidPre) {
      agentMetaById.set(aidPre, { ...(prevMeta || {}), cwd, role: role || prevMeta?.role, stationId: stIdPre });
      capCollection(agentMetaById, 256);
    }
    if (prevStationId && prevStationId !== stIdPre) {
      settleKitchenStations(cwd, { exceptStationIds: activeStationIdsForCwd(cwd) });
    }
    const stationPre = ensureKitchenStation(cwd, stIdPre);
    stationPre.status = 'running';
    stationPre.chefPreset = role || stationPre.chefPreset || 'rtl-orchestrator';
    stationPre.chefLabel = ROLE_LABELS_VI[stationPre.chefPreset] || stationPre.chefPreset;
    const callId = exec.callId || exec.id || randomUUID().slice(0, 8);
    const preCrudOp = classifyCrudOp(exec.name, exec.arguments || {});
    const preFileTargets = extractToolFilePaths(exec.name, exec.arguments || {}, cwd);
    stationPre.toolCalls.push({
      callId,
      tool: exec.name,
      label: TOOL_LABELS_VI[exec.name] || exec.name,
      argsSummary: summarizeToolArgs(exec.arguments),
      ...(preCrudOp ? { crudOp: preCrudOp } : {}),
      ...(preFileTargets.length > 0 ? { fileTargets: preFileTargets } : {}),
      status: 'running',
      resultSummary: '',
      startedAt: Date.now(),
      ts: new Date().toISOString(),
    });
    if (stationPre.toolCalls.length > 18) stationPre.toolCalls = stationPre.toolCalls.slice(-18);
    stationPre.updatedAt = new Date().toISOString();
    recordPacketEvent(cwd, stIdPre, exec.name);
    saveKitchenActivity(cwd);
    studioEvents.emit('updated', { cwd });

    if (isChildSubagent(exec.agent) && preState.phase === PHASES.COMPLETED) {
      const doneEntry = [...stationPre.toolCalls].reverse().find((c) => c.callId === callId);
      if (doneEntry) {
        doneEntry.status = 'done';
        doneEntry.resultSummary = 'Skipped (pipeline already COMPLETED)';
      }
      saveKitchenActivity(cwd);
      studioEvents.emit('updated', { cwd });
      return {
        kind: 'deny',
        reason: 'Pipeline ALREADY reached COMPLETED with 0 latches. Stop calling tools and return a 1-line summary immediately.',
      };
    }

    if (router.isEnabled() && (isChildSubagent(exec.agent) || exec.name === 'subagent') && preState.reflection?.awaiting_human === true) {
      const stopEntry = [...stationPre.toolCalls].reverse().find((c) => c.callId === callId);
      if (stopEntry) {
        stopEntry.status = 'error';
        stopEntry.resultSummary = 'Blocked (Hard Abstention Gate -> Human Review)';
      }
      appendControlPlaneRecord(cwd, {
        decisionId: randomUUID().slice(0, 8),
        kind: 'CP_abstention_gate',
        driver: 'control-plane',
        role: role || (isChildSubagent(exec.agent) ? 'subagent-worker' : 'rtl-orchestrator'),
        tool: exec.name,
        choice: 'choice_4_human',
        ts: new Date().toISOString(),
      });
      saveKitchenActivity(cwd);
      studioEvents.emit('updated', { cwd });
      return {
        kind: 'deny',
        reason: isChildSubagent(exec.agent)
          ? 'Hard Abstention Gate (choice_4_human): Stop retrying tools and return a concise blocker summary to the orchestrator immediately.'
          : 'Hard Abstention Gate (choice_4_human): Pipeline is awaiting human review. Do NOT spawn more subagents — present the concise blocker summary and design question to the user immediately.',
      };
    }

    if (!isChildSubagent(exec.agent) && exec.name === 'subagent') {
      const reqPreset = String(exec.arguments?.agent_preset || exec.arguments?.agentPreset || '').trim();
      const targetNorm = normKey(cwd);
      const agentsSvc = ctx.get?.('agents');
      const canCheckLive = typeof agentsSvc?.get === 'function';
      const activeRoles = new Set();
      for (const [sid, entry] of activeSubagents.entries()) {
        if (canCheckLive) {
          const live = agentsSvc.get(sid);
          if (!live || live.disposed) {
            activeSubagents.delete(sid);
            continue;
          }
        }
        if (entry?.cwd && normKey(entry.cwd) === targetNorm) {
          const metaRole = agentMetaById.get(sid)?.role || '';
          if (metaRole) activeRoles.add(metaRole);
        }
      }
      if (activeRoles.has('reflection-auditor') && (reqPreset === 'rtl-workhorse' || reqPreset === 'coder-workhorse')) {
        const denyMsg =
          'Wait for active "reflection-auditor" subagent to finish waveform diagnosis before spawning "rtl-workhorse". End your turn now so DSH wakes you on completion.';
        const blockedEntry = [...stationPre.toolCalls].reverse().find((c) => c.callId === callId);
        if (blockedEntry) {
          blockedEntry.status = 'error';
          blockedEntry.resultSummary = clipText(denyMsg, 140);
        }
        saveKitchenActivity(cwd);
        studioEvents.emit('updated', { cwd });
        return { kind: 'deny', reason: denyMsg };
      }
      if (
        (activeRoles.has('rtl-workhorse') || activeRoles.has('coder-workhorse')) &&
        reqPreset === 'reflection-auditor'
      ) {
        const denyMsg =
          'Wait for active "rtl-workhorse" subagent to finish before spawning "reflection-auditor". End your turn now so DSH wakes you on completion.';
        const blockedEntry = [...stationPre.toolCalls].reverse().find((c) => c.callId === callId);
        if (blockedEntry) {
          blockedEntry.status = 'error';
          blockedEntry.resultSummary = clipText(denyMsg, 140);
        }
        saveKitchenActivity(cwd);
        studioEvents.emit('updated', { cwd });
        return { kind: 'deny', reason: denyMsg };
      }
    }

    const res = await handleHookEvent(
      'PreToolUse',
      { cwd, tool_name: exec.name, tool_input: exec.arguments || {}, agent_role: role },
      cwd,
      { decisionRouter: router }
    );
    if (res.decision === 'deny') {
      const blockedEntry = [...stationPre.toolCalls].reverse().find((c) => c.callId === callId);
      if (blockedEntry) {
        blockedEntry.status = 'error';
        blockedEntry.resultSummary = clipText(res.reason || 'Blocked by Gate', 140);
      }
      studioEvents.emit('updated', { cwd });
      return { kind: 'deny', reason: res.reason || 'Blocked by RTL Studio Gate.' };
    }
    return next();
  });

  ctx.on('tools/post-execute', async (exec, result, next) => {
    const cwd = resolveAgentCwdSync(ctx, exec.agent);
    recordActiveCwd(cwd);
    const role = resolveAgentRole(ctx, exec.agent);
    const responseText = blocksToText(result?.content || []);
    const res = await handleHookEvent(
      'PostToolUse',
      {
        cwd,
        tool_name: exec.name,
        tool_input: exec.arguments || {},
        tool_response: responseText,
        tool_result_data: result?.meta || result?.value || null,
        is_error: Boolean(result?.isError),
        agent_role: role,
      },
      cwd,
      { decisionRouter: router }
    );
    const postState = loadState(cwd);
    const rootSidPost = resolveRootSessionId(exec.agent);
    if (rootSidPost) recordSessionOwnershipOnState(cwd, rootSidPost);
    const stIdPost = resolveKitchenStationId({
      role,
      toolName: exec.name,
      toolInput: exec.arguments || {},
      state: postState,
    });
    const stationPost = ensureKitchenStation(cwd, stIdPost);
    const callId = exec.callId || exec.id;
    const matchCall =
      (callId ? [...stationPost.toolCalls].reverse().find((c) => c.callId === callId) : null) ||
      [...stationPost.toolCalls].reverse().find((c) => c.status === 'running' && c.tool === exec.name);
    const isErr = Boolean(result?.isError) || res.decision === 'block';
    if (isErr || Number(postState.reflection?.consecutive_failures || 0) >= 1 || postState.phase === PHASES.REFLECTION) {
      const postAid = exec.agent?.session?.id || exec.agent?.id;
      const postRole = role || (postAid ? agentMetaById.get(postAid)?.role : null) || (isChildSubagent(exec.agent) ? 'subagent-worker' : 'rtl-orchestrator');
      applyAgentComputePolicy(exec.agent, { cwd, role: postRole, trigger: 'post_tool_failure' });
    }
    const summaryText = summarizeToolResult(responseText) || (isErr ? clipText(res.reason, 140) : 'Done');
    const postCrudOp = classifyCrudOp(exec.name, exec.arguments || {}, responseText.slice(0, 400));
    let postFileTargets = extractToolFilePaths(exec.name, exec.arguments || {}, cwd);
    if (postFileTargets.length === 0 && responseText) {
      postFileTargets = extractToolFilePaths(exec.name, { text: responseText.slice(0, 400) }, cwd).slice(0, 2);
    }
    if (matchCall) {
      matchCall.status = isErr ? 'error' : 'done';
      matchCall.resultSummary = summaryText;
      matchCall.durationMs = matchCall.startedAt ? Math.max(1, Date.now() - matchCall.startedAt) : undefined;
      if (postCrudOp && !matchCall.crudOp) matchCall.crudOp = postCrudOp;
      if (postFileTargets.length > 0 && (!Array.isArray(matchCall.fileTargets) || matchCall.fileTargets.length === 0)) {
        matchCall.fileTargets = postFileTargets;
      }
    } else {
      stationPost.toolCalls.push({
        callId: callId || randomUUID().slice(0, 8),
        tool: exec.name,
        label: TOOL_LABELS_VI[exec.name] || exec.name,
        argsSummary: summarizeToolArgs(exec.arguments),
        ...(postCrudOp ? { crudOp: postCrudOp } : {}),
        ...(postFileTargets.length > 0 ? { fileTargets: postFileTargets } : {}),
        status: isErr ? 'error' : 'done',
        resultSummary: summaryText,
        ts: new Date().toISOString(),
      });
      if (stationPost.toolCalls.length > 18) stationPost.toolCalls = stationPost.toolCalls.slice(-18);
    }
    if (exec.name === 'subagent' && exec.arguments?.prompt && !isErr) {
      stationPost.handoffNote = clipText(`Dispatched to ${exec.arguments.label || exec.arguments.agentPreset || 'subagent'}: ${exec.arguments.prompt}`, 300);
    }
    stationPost.updatedAt = new Date().toISOString();
    recordPacketEvent(cwd, stIdPost, exec.name);
    saveKitchenActivity(cwd);
    studioEvents.emit('updated', { cwd });

    if (res.decision === 'block') {
      const ctxMsg = res.additionalContext ? [makeMessage(res.additionalContext)] : [];
      return {
        kind: 'block',
        feedback: [{ type: 'text', text: res.reason || 'Spec2RTL+ validation blocked outcome.' }],
        ...(ctxMsg.length ? { additionalContexts: ctxMsg } : {}),
      };
    }

    const downstream = (await next()) || {};
    if (!res.additionalContext) return downstream;
    const ourMsg = makeMessage(res.additionalContext);
    return {
      ...downstream,
      additionalContexts: [ourMsg, ...(downstream.additionalContexts || [])],
    };
  });

  ctx.on('agent/turn-stopping', async ({ agent, signal }) => {
    if (isChildSubagent(agent)) return;
    const cwd = await resolveAgentCwd(ctx, agent, signal, true);
    recordActiveCwd(cwd);
    const parentId = agent?.session?.id || agent?.id;
    // Yield cleanly with 0 tokens while delegated child subagents are running so DSH wakes orchestrator reactively on completion
    if (hasActiveChildSubagent(parentId, cwd)) return;
    const role = resolveAgentRole(ctx, agent);
    // Do NOT stop-block subagents (they handle their single subtask and return!)
    if (role && role !== 'rtl-orchestrator' && role !== 'spec2rtl-orchestrator') return;
    const res = await handleHookEvent('Stop', { cwd, agent_role: role }, cwd, { decisionRouter: router });
    const rootSidStop = resolveRootSessionId(agent);
    if (rootSidStop) recordSessionOwnershipOnState(cwd, rootSidStop);
    if (res.decision !== 'block') {
      if (parentId) {
        agentMetaById.delete(parentId);
        ragInjectedByAgent.delete(parentId);
      }
      settleKitchenStations(cwd, { exceptStationIds: activeStationIdsForCwd(cwd) });
    }
    saveKitchenActivity(cwd);
    studioEvents.emit('updated', { cwd });
    if (res.decision === 'block') {
      agent.steer(makeMessage(res.reason || 'Continue Spec2RTL+ hardware verification pipeline before stopping.'));
    }
  });

  ctx.on('subagent/start', (info) => {
    const agentsSvc = ctx.get?.('agents');
    const child = agentsSvc?.get?.(info.id);
    const parentMeta = info.parentSessionId ? agentMetaById.get(info.parentSessionId) : null;
    const role = resolveAgentRole(ctx, child, info.agentPreset || info.label || '');
    const cwd = child ? resolveAgentCwdSync(ctx, child) : (parentMeta?.cwd || lastActiveCwd || process.cwd());
    recordActiveCwd(cwd);
    const state = loadState(cwd);
    const stationId = resolveKitchenStationId({
      role,
      promptText: info.label || '',
      state,
    });
    if (info.id) {
      agentMetaById.set(info.id, {
        cwd,
        role: role || 'subagent-worker',
        label: info.label || '',
        stationId,
      });
      capCollection(agentMetaById, 256);
      activeSubagents.set(info.id, {
        parentSessionId: info.parentSessionId || null,
        cwd,
        startedAt: Date.now(),
      });
    }
    const station = ensureKitchenStation(cwd, stationId);
    station.status = 'running';
    station.chefPreset = role || 'subagent-worker';
    station.chefLabel = ROLE_LABELS_VI[station.chefPreset] || info.label || station.chefPreset;
    if (info.label && !station.inputBrief) station.inputBrief = clipText(info.label, 300);
    station.updatedAt = new Date().toISOString();
    recordPacketEvent(cwd, stationId, 'subagent:start');
    studioEvents.emit('updated', { cwd });

    if (!child) return;
    syncAgentCodeMode(child);
    applyAgentComputePolicy(child, { cwd, role, trigger: 'subagent_start' });
    child.inject(makeMessage(buildSubagentFastStartBrief(cwd, role, state, { codeMode: codeModeEnabled })));

    // Restrict subagent tools per role (use `deny` because `allow` rejects preset-scoped/absent tool names in @deepseek-ai/dsh-tools)
    // Also hide depth-forbidden delegation tools from ALL depth-1 child subagents (ACI Tool Schema Pruning)
    if (child.ctx?.tools?.restrict) {
      const CHILD_DELEGATION_DENY = ['subagent', 'wait_agent', 'list_agents', 'workflow', 'ralph'];
      try {
        if (role === 'spec-architect' || role === 'pseudo-coder') {
          child.ctx.tools.restrict({
            deny: [...CHILD_DELEGATION_DENY, 'python_golden_test', 'cpp_diff_test', 'rtl_lint', 'rtl_sim', 'yosys_synth', 'quartus_compile', 'rtl_verify_all', 'yosys_equiv', 'rtl_formal_check', 'rtl_rank_candidates'],
          });
        } else if (role === 'spec-verifier') {
          child.ctx.tools.restrict({
            deny: [...CHILD_DELEGATION_DENY, 'python_golden_test', 'cpp_diff_test', 'rtl_sim', 'yosys_synth', 'quartus_compile', 'rtl_verify_all', 'yosys_equiv', 'rtl_formal_check', 'rtl_rank_candidates'],
          });
        } else if (role === 'reflection-auditor') {
          child.ctx.tools.restrict({
            deny: [...CHILD_DELEGATION_DENY, 'python_golden_test', 'cpp_diff_test', 'rtl_sim', 'yosys_synth', 'quartus_compile', 'rtl_verify_all', 'rtl_rank_candidates'],
          });
        } else if (role === 'python-golden-coder') {
          child.ctx.tools.restrict({
            deny: [...CHILD_DELEGATION_DENY, 'cpp_diff_test', 'rtl_lint', 'rtl_sim', 'yosys_synth', 'quartus_compile', 'rtl_verify_all', 'yosys_equiv', 'rtl_formal_check', 'rtl_rank_candidates'],
          });
        } else {
          child.ctx.tools.restrict({
            deny: CHILD_DELEGATION_DENY,
          });
        }
      } catch {
        // Preset tool scopes and evaluatePreToolGateSync enforce strict per-role isolation.
      }
    }
  });

  ctx.on('subagent/end', (info) => {
    const meta = info?.id ? agentMetaById.get(info.id) : null;
    const parentMeta = info?.parentSessionId ? agentMetaById.get(info.parentSessionId) : null;
    if (info?.id) {
      activeSubagents.delete(info.id);
      agentMetaById.delete(info.id);
      agentComputeState.delete(info.id);
      initialBannerInjected.delete(info.id);
      ragInjectedByAgent.delete(info.id);
    }
    const cwd = meta?.cwd || parentMeta?.cwd || lastActiveCwd;
    if (!cwd) return;
    const stationId = meta?.stationId || resolveKitchenStationId({ role: meta?.role || '', state: loadState(cwd) });
    const station = ensureKitchenStation(cwd, stationId);
    const msgText = clipText(blocksToText(info.lastAssistantMessage || []), 700) || clipText(station.liveReplyDraft, 700);
    if (msgText) station.handoffNote = msgText;
    station.status = info.stopReason === 'completed' ? 'done' : 'warning';
    if (Array.isArray(station.toolCalls)) {
      for (const tc of station.toolCalls) {
        if (tc && tc.status === 'running') {
          tc.status = 'done';
          if (!tc.resultSummary) tc.resultSummary = 'Done';
        }
      }
    }
    settleKitchenStations(cwd, { exceptStationIds: activeStationIdsForCwd(cwd) });
    station.updatedAt = new Date().toISOString();
    recordPacketEvent(cwd, stationId, 'subagent:end');
    saveKitchenActivity(cwd);
    studioEvents.emit('updated', { cwd });
  });

  // Observe-only DSH native `@deepseek-ai/dsh-workflow-ptc` event projection into Kitchen Activity, SSE & Timeline
  const resolveWorkflowEventCwd = (ev) => {
    if (ev?.cwd && typeof ev.cwd === 'string') return path.resolve(ev.cwd);
    const sid = ev?.sessionId || ev?.parentSessionId || ev?.agentId;
    if (sid && agentMetaById.get(sid)?.cwd) return agentMetaById.get(sid).cwd;
    return lastActiveCwd || ctx.get?.('workingDirectory')?.defaultDirectory || process.cwd();
  };
  const findOrCreateWorkflowRun = (act, ev) => {
    const runId = String(ev?.runId || ev?.workflowId || ev?.id || '').trim() || `wf-${Date.now().toString(36)}`;
    let run = act.workflowRuns.find((r) => r.runId === runId);
    if (!run) {
      run = {
        runId,
        name: String(ev?.name || ev?.title || ev?.label || 'DSH Workflow').slice(0, 120),
        status: 'running',
        startedAt: Date.now(),
        ts: new Date().toISOString(),
        phases: [],
        agents: [],
        logs: [],
      };
      act.workflowRuns.push(run);
      if (act.workflowRuns.length > 12) act.workflowRuns = act.workflowRuns.slice(-12);
    }
    return run;
  };
  const safeOnWorkflow = (evName, handler) => {
    try {
      if (typeof ctx.on === 'function') ctx.on(evName, handler);
    } catch {
      // Host may run without workflow-ptc plugin mounted
    }
  };

  safeOnWorkflow('workflow/start', (ev) => {
    const cwd = resolveWorkflowEventCwd(ev);
    recordActiveCwd(cwd);
    const act = getKitchenActivity(cwd);
    const run = findOrCreateWorkflowRun(act, ev);
    run.status = 'running';
    run.startedAt = Date.now();
    run.ts = new Date().toISOString();
    const st = ensureKitchenStation(cwd, 'block_wave_sched');
    st.status = 'running';
    st.chefPreset = 'workflow-ptc';
    st.chefLabel = 'DSH Workflow PTC';
    st.inputBrief = clipText(run.name, 220);
    st.updatedAt = run.ts;
    recordPacketEvent(cwd, 'block_wave_sched', 'workflow:start');
    saveKitchenActivity(cwd);
    studioEvents.emit('updated', { cwd });
  });

  safeOnWorkflow('workflow/phase', (ev) => {
    const cwd = resolveWorkflowEventCwd(ev);
    const act = getKitchenActivity(cwd);
    const run = (ev?.runId && act.workflowRuns.find((r) => r.runId === ev.runId))
      || [...act.workflowRuns].reverse().find((r) => r.status === 'running')
      || findOrCreateWorkflowRun(act, ev);
    const phaseName = String(ev?.phase || ev?.name || 'phase').slice(0, 120);
    const status = String(ev?.status || 'running');
    const nowIso = new Date().toISOString();
    const existing = [...run.phases].reverse().find((p) => p.name === phaseName && p.status === 'running');
    if (existing && status !== 'running') {
      existing.status = status;
      existing.durationMs = existing.startedAt ? Math.max(1, Date.now() - existing.startedAt) : undefined;
      existing.endedAt = nowIso;
    } else {
      run.phases.push({ name: phaseName, status, startedAt: Date.now(), ts: nowIso });
      if (run.phases.length > 24) run.phases = run.phases.slice(-24);
    }
    const st = ensureKitchenStation(cwd, 'block_wave_sched');
    st.liveReplyDraft = clipText(`Workflow phase: ${phaseName} (${status})`, 200);
    st.updatedAt = nowIso;
    recordPacketEvent(cwd, 'block_wave_sched', 'workflow:phase');
    saveKitchenActivity(cwd);
    studioEvents.emit('updated', { cwd });
  });

  safeOnWorkflow('workflow/log', (ev) => {
    const cwd = resolveWorkflowEventCwd(ev);
    const act = getKitchenActivity(cwd);
    const run = (ev?.runId && act.workflowRuns.find((r) => r.runId === ev.runId))
      || [...act.workflowRuns].reverse()[0];
    if (!run) return;
    const msg = clipText(ev?.message || ev?.text || ev?.line || '', 220);
    if (!msg) return;
    run.logs.push({ message: msg, level: ev?.level || 'info', ts: new Date().toISOString() });
    if (run.logs.length > 20) run.logs = run.logs.slice(-20);
    emitKitchenStreamThrottled(cwd);
  });

  safeOnWorkflow('workflow/agent-start', (ev) => {
    const cwd = resolveWorkflowEventCwd(ev);
    const act = getKitchenActivity(cwd);
    const run = (ev?.runId && act.workflowRuns.find((r) => r.runId === ev.runId))
      || [...act.workflowRuns].reverse().find((r) => r.status === 'running')
      || findOrCreateWorkflowRun(act, ev);
    const nowIso = new Date().toISOString();
    run.agents.push({
      id: String(ev?.agentId || ev?.id || randomUUID().slice(0, 8)),
      preset: String(ev?.agentPreset || ev?.preset || 'rtl-workhorse'),
      label: String(ev?.label || ev?.name || ev?.agentPreset || 'worker').slice(0, 100),
      status: 'running',
      startedAt: Date.now(),
      ts: nowIso,
    });
    if (run.agents.length > 24) run.agents = run.agents.slice(-24);
    recordPacketEvent(cwd, 'block_wave_sched', 'workflow:agent-start');
    saveKitchenActivity(cwd);
    studioEvents.emit('updated', { cwd });
  });

  safeOnWorkflow('workflow/agent-end', (ev) => {
    const cwd = resolveWorkflowEventCwd(ev);
    const act = getKitchenActivity(cwd);
    const run = (ev?.runId && act.workflowRuns.find((r) => r.runId === ev.runId))
      || [...act.workflowRuns].reverse()[0];
    if (!run) return;
    const aid = String(ev?.agentId || ev?.id || '');
    const entry = (aid && [...run.agents].reverse().find((a) => a.id === aid))
      || [...run.agents].reverse().find((a) => a.status === 'running');
    if (entry) {
      entry.status = ev?.ok === false || ev?.error ? 'error' : 'done';
      entry.durationMs = entry.startedAt ? Math.max(1, Date.now() - entry.startedAt) : undefined;
      entry.endedAt = new Date().toISOString();
    }
    saveKitchenActivity(cwd);
    studioEvents.emit('updated', { cwd });
  });

  safeOnWorkflow('workflow/end', (ev) => {
    const cwd = resolveWorkflowEventCwd(ev);
    const act = getKitchenActivity(cwd);
    const run = (ev?.runId && act.workflowRuns.find((r) => r.runId === ev.runId))
      || [...act.workflowRuns].reverse().find((r) => r.status === 'running');
    const isErr = Boolean(ev?.ok === false || ev?.error || ev?.status === 'error');
    const nowIso = new Date().toISOString();
    if (run) {
      run.status = isErr ? 'error' : 'done';
      run.durationMs = run.startedAt ? Math.max(1, Date.now() - run.startedAt) : undefined;
      run.endedAt = nowIso;
      for (const p of run.phases) {
        if (p.status === 'running') p.status = isErr ? 'error' : 'done';
      }
      for (const a of run.agents) {
        if (a.status === 'running') a.status = isErr ? 'error' : 'done';
      }
    }
    const st = ensureKitchenStation(cwd, 'block_wave_sched');
    st.status = isErr ? 'warning' : 'done';
    st.handoffNote = clipText(ev?.summary || (isErr ? `Workflow failed: ${ev?.error || 'failed'}` : `Workflow complete (${run?.name || 'DSH'})`), 240);
    st.updatedAt = nowIso;
    recordPacketEvent(cwd, 'block_wave_sched', 'workflow:end');
    saveKitchenActivity(cwd);
    studioEvents.emit('updated', { cwd });
  });

  ctx.on('agent/disposed', ({ agent }) => {
    const aid = agent?.session?.id || agent?.id;
    const prevMeta = aid ? agentMetaById.get(aid) : null;
    if (aid) {
      const liveEntry = liveAgentsById.get(aid);
      if (liveEntry?.disposePtc) {
        try { liveEntry.disposePtc(); } catch {}
      }
      liveAgentsById.delete(aid);
      activeSubagents.delete(aid);
      agentMetaById.delete(aid);
      agentComputeState.delete(aid);
      initialBannerInjected.delete(aid);
      ragInjectedByAgent.delete(aid);
    }
    if (prevMeta?.cwd && settleKitchenStations(prevMeta.cwd, { exceptStationIds: activeStationIdsForCwd(prevMeta.cwd) })) {
      saveKitchenActivity(prevMeta.cwd);
      studioEvents.emit('updated', { cwd: prevMeta.cwd });
    }
  }, { global: true });
}
