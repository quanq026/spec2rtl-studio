/**
 * Native RTL Studio Tools (`defineTool` via @deepseek-ai/dsh-tools).
 * Registers 11 deterministic hardware engineering tools that work identically in
 * DSH Web UI sessions, headless mode, subagents, workflow-ptc, and tool-ralph.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveDshDep } from './dsh-resolve.mjs';

import {
  STATE_DIR,
  DICT_FILE,
  INGEST_FILE,
  SPEC_EXTRACTED_FILE,
  PLAN_FILE,
  QUARTUS_REPORT_FILE,
  TARGET_FLOWS,
  ensureSpec2RtlDir,
  atomicWriteFileSync,
  readJsonSafe,
  loadState,
  loadLessons,
  getReadySubfunctions,
  resolveTargetFlow,
  isSubfunctionVerified,
  ingestSpecText,
  verifySpecContractOrPseudocode,
  validateGoldenVectorsFile,
  classifyFileRole,
  matchSubfunctionForPath,
  isModuleGateLevelOnly,
  auditGateLevelVerilog,
  auditAntiVectorMemorization,
  normalizeRelPath,
  normalizeDictionaryEntries,
  extractVerilogModuleSignatures,
} from '../core/engine.mjs';
import {
  QUARTUS_DEFAULTS,
  normalizeClockDomain,
  generateQuartusProjectFiles,
  generateQuartusVwf,
  ensureVwfDataDuration,
  parseQuartusMapReport,
  verifyQuartusSimVcdOutputs,
} from '../core/quartus-project.mjs';
import {
  inspectVcdDelta,
  parseVcdSparse,
  compareCycles4State,
  generateGoldenVerilogTestbench,
  parseGoldenVectorBits,
  parseJsonPreservingLargeInts,
} from '../core/vcd-and-cycles.mjs';
import { retrieveHardwarePatterns, formatRagContextBlock } from '../rag/rag-corpus.mjs';
import { extractDocumentToMarkdown } from '../core/global-docs.mjs';
import {
  runEdaCommand,
  resolveEdaTool,
  resolvePythonTestRunner,
  getVerilatorMajorVersion,
  parseYosysStatOutput,
  extractYosysCoiSlice,
  winPathToWsl,
} from './eda-runner.mjs';

function resolveDefineTool() {
  return resolveDshDep('@deepseek-ai/dsh-tools').defineTool;
}

/**
 * Load `.spec2rtl/info_dictionary.json` ports + `.spec2rtl/golden/<mod>_vectors.json` for a module.
 */
function loadModuleGoldenSpec(cwd, targetName) {
  if (!cwd || !targetName) return null;
  try {
    const dictPath = path.join(cwd, STATE_DIR, DICT_FILE);
    const vecPath = path.join(cwd, STATE_DIR, 'golden', `${targetName}_vectors.json`);
    const rawVec = readJsonSafe(vecPath, null);
    if (!rawVec) return null;
    const vectors = (Array.isArray(rawVec) ? rawVec : rawVec?.vectors || []).filter((v) => v && typeof v === 'object');
    const hasExpected = vectors.some((v) => v.expected_outputs || v.outputs || v.expected || v.out);
    if (!hasExpected) return null;

    const dictRaw = readJsonSafe(dictPath, null);
    let de = null;
    if (dictRaw) {
      const entries = normalizeDictionaryEntries(dictRaw);
      de = entries.find((e) => e.name === targetName)
        || entries.find((e) => String(e.name || '').toLowerCase() === String(targetName).toLowerCase())
        || null;
    }

    const ports = de
      ? [
          ...(Array.isArray(de.inputs) ? de.inputs : []).map((p) => ({
            name: typeof p === 'string' ? p.split(/[:\s]/)[0].trim() : p.name,
            width: typeof p === 'string' ? 1 : Number(p.width || 1),
            dir: 'INPUT',
          })),
          ...(Array.isArray(de.outputs) ? de.outputs : []).map((p) => ({
            name: typeof p === 'string' ? p.split(/[:\s]/)[0].trim() : p.name,
            width: typeof p === 'string' ? 1 : Number(p.width || 1),
            dir: 'OUTPUT',
          })),
        ].filter((p) => p.name)
      : (Array.isArray(rawVec?.ports) ? rawVec.ports : [])
          .filter((p) => p?.name)
          .map((p) => ({
            name: String(p.name),
            width: Math.max(1, Number(p.width || 1)),
            dir: String(p.dir || p.direction || 'INPUT').toUpperCase(),
          }));

    if (ports.length === 0) return null;
    const clockDomain = normalizeClockDomain(
      de?.clock_domain ?? rawVec?.clock_domain,
      ports.filter((p) => p.dir !== 'OUTPUT')
    );
    const latencyCycles = Number.isInteger(de?.latency_cycles)
      ? de.latency_cycles
      : Number.isInteger(rawVec?.latency_cycles)
        ? rawVec.latency_cycles
        : 1;
    return {
      top: de?.name || targetName,
      ports,
      vectors,
      clockDomain: clockDomain || 'combinational',
      resetPolarity: de?.reset_polarity || rawVec?.reset_polarity || 'none',
      latencyCycles,
    };
  } catch {
    return null;
  }
}

/**
 * Convert arbitrary JS values cleanly to JsonValue-safe form for DSH tool output schemas.
 */
function toJsonSafe(val) {
  return JSON.parse(JSON.stringify(val ?? null));
}

function buildAutoVcdFailureSnippet(cwd, targetMod, rawOutput) {
  if (!cwd) return '';
  const candidates = [
    targetMod ? path.join(cwd, STATE_DIR, `sim_${targetMod}.vcd`) : null,
    path.join(cwd, 'sim.vcd'),
  ].filter(Boolean);
  const vcdPath = candidates.find((p) => fs.existsSync(p));
  if (!vcdPath) return '';
  try {
    const stat = fs.statSync(vcdPath);
    if (!stat.isFile() || stat.size === 0 || stat.size > 2 * 1024 * 1024) return '';
    const vcdText = fs.readFileSync(vcdPath, 'utf8');
    const cycleMatch = String(rawOutput || '').match(/\bcycle[=:\s#]+(\d+)/i);
    const failCycle = cycleMatch ? Number(cycleMatch[1]) : null;
    const vcdRes = inspectVcdDelta(vcdText, { failCycle, beforeCycles: 3, afterCycles: 1 });
    if (!vcdRes?.ok || !vcdRes.markdown) return '';
    return `[Auto-VCD Failure Window (${normalizeRelPath(cwd, vcdPath)})]\n${vcdRes.markdown.slice(0, 700)}`;
  } catch {
    return '';
  }
}

/**
 * Identify the failing RTL output port from Golden Oracle / testbench failure logs for Yosys COI slicing.
 */
function detectFailedOutputPort(rawOutput, goldenSpec, cwd, targetMod) {
  const text = String(rawOutput || '');
  let outputPorts = (goldenSpec?.ports || [])
    .filter((p) => String(p.dir || '').toUpperCase() === 'OUTPUT')
    .map((p) => String(p.name || '').trim())
    .filter(Boolean);

  if (outputPorts.length === 0 && cwd && targetMod) {
    const dictRaw = readJsonSafe(path.join(cwd, STATE_DIR, DICT_FILE), null);
    if (dictRaw) {
      const entries = normalizeDictionaryEntries(dictRaw);
      const de = entries.find((e) => e.name === targetMod)
        || entries.find((e) => String(e.name || '').toLowerCase() === String(targetMod).toLowerCase());
      if (de && Array.isArray(de.outputs)) {
        outputPorts = de.outputs
          .map((p) => (typeof p === 'string' ? p.split(/[:\s]/)[0].trim() : String(p?.name || '').trim()))
          .filter(Boolean);
      }
    }
  }

  const failLines = text
    .split(/\r?\n/)
    .filter((l) => /(?:FAIL|MISMATCH|ERROR|exp|expected|got|actual)/i.test(l));
  const searchText = failLines.length > 0 ? failLines.join('\n') : text;

  // Prefer matching known contract output ports inside failure lines
  for (const port of outputPorts) {
    const escaped = port.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`).test(searchText)) return port;
  }
  const explicitMatch =
    searchText.match(/\bport\s*[=:]\s*([A-Za-z_]\w*)/i) ||
    searchText.match(/MISMATCH[^\r\n]*?\b([A-Za-z_]\w+)\s*(?:=|!=|exp|got)/i) ||
    searchText.match(/\b([A-Za-z_]\w+)\s*(?:expected|exp|got)\s*[=:]/i);
  if (explicitMatch && /^[A-Za-z_]\w*$/.test(explicitMatch[1])) {
    const cand = explicitMatch[1];
    if (!/^(?:vec|cycle|time|pass|fail|mismatch|error|expected|actual|got|exp)$/i.test(cand)) return cand;
  }
  if (outputPorts.length === 1) return outputPorts[0];
  return outputPorts[0] || null;
}

/**
 * Resolve module ports + reset polarity from info_dictionary.json or ANSI Verilog header for non-invasive Formal BMC wrappers.
 */
function resolveFormalModuleInterface(cwd, files, top) {
  const dictRaw = readJsonSafe(path.join(cwd, STATE_DIR, DICT_FILE), null);
  if (dictRaw) {
    const entries = normalizeDictionaryEntries(dictRaw);
    const de = entries.find((e) => e.name === top)
      || entries.find((e) => String(e.name || '').toLowerCase() === String(top).toLowerCase());
    if (de) {
      const ports = [
        ...(Array.isArray(de.inputs) ? de.inputs : []).map((p) => ({
          name: typeof p === 'string' ? p.split(/[:\s]/)[0].trim() : String(p?.name || '').trim(),
          width: typeof p === 'string' ? 1 : Math.max(1, Number(p?.width || 1)),
          dir: 'input',
        })),
        ...(Array.isArray(de.outputs) ? de.outputs : []).map((p) => ({
          name: typeof p === 'string' ? p.split(/[:\s]/)[0].trim() : String(p?.name || '').trim(),
          width: typeof p === 'string' ? 1 : Math.max(1, Number(p?.width || 1)),
          dir: 'output',
        })),
      ].filter((p) => p.name);
      if (ports.length > 0) {
        return { ports, resetPolarity: String(de.reset_polarity || 'none') };
      }
    }
  }
  for (const f of Array.isArray(files) ? files : []) {
    const abs = path.isAbsolute(f) ? f : path.resolve(cwd, f);
    if (!fs.existsSync(abs)) continue;
    try {
      const src = fs.readFileSync(abs, 'utf8');
      const sigs = extractVerilogModuleSignatures(src);
      const hit = sigs.find((s) => s.name === top);
      if (hit && hit.ports.length > 0) {
        return {
          ports: hit.ports.map((p) => ({ name: p.name, dir: p.dir, width: Math.max(1, Number(p.width || 1)) })),
          resetPolarity: 'auto',
        };
      }
    } catch {
      // Try next file
    }
  }
  return null;
}

const simLocksByCwd = new Map();
const quartusLocksByCwd = new Map();

async function withWorkspaceLock(lockMap, cwd, fn) {
  const key = process.platform === 'win32' ? path.resolve(cwd).toLowerCase() : path.resolve(cwd);
  const prev = lockMap.get(key) || Promise.resolve();
  let release = () => {};
  const next = new Promise((res) => { release = res; });
  const tail = prev.catch(() => {}).then(() => next);
  lockMap.set(key, tail);
  await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    if (lockMap.get(key) === tail) lockMap.delete(key);
  }
}

/**
 * Fallback cycle-accurate Golden Vector simulation using Yosys `sat -seq ... -show-ports -dump_vcd`
 * (works on embedded `@yowasp/yosys` WASM when native/WSL `iverilog`/`vvp` is unavailable).
 */
async function runYosysSatGoldenSim(cwd, designFiles, goldenSpec, yosysTarget, generatedTbRel, exec) {
  const top = goldenSpec.top;
  const maxVecs = Math.min(goldenSpec.vectors.length, 48);
  const vecs = goldenSpec.vectors.slice(0, maxVecs);
  if (vecs.length === 0) {
    return {
      ok: false,
      available: true,
      stage: 'golden_oracle',
      backend: yosysTarget.backend,
      exitCode: 2,
      generated_tb: generatedTbRel,
      summary: `Yosys SAT Golden Sim (${top}): no golden vectors available to evaluate.`,
    };
  }

  const inputPorts = [];
  const outputPorts = [];
  for (const p of goldenSpec.ports || []) {
    if (!p?.name) continue;
    const width = Math.max(1, Number(p.width || 1));
    const dir = String(p.dir || p.direction || 'INPUT').toUpperCase();
    if (dir === 'OUTPUT') outputPorts.push({ name: String(p.name), width });
    else inputPorts.push({ name: String(p.name), width });
  }

  const rawClockDomain = String(goldenSpec.clockDomain || '').trim();
  const clockName =
    rawClockDomain && !/^(?:combinational|comb|none|async)$/i.test(rawClockDomain)
      ? (inputPorts.find((p) => p.name === rawClockDomain)?.name || rawClockDomain)
      : null;
  const nonClockInputs = inputPorts.filter((p) => p.name !== clockName);
  const readInputVal = (v, portName) => v?.[portName] ?? v?.inputs?.[portName] ?? v?.in?.[portName];
  const readExpectedObj = (v) => v?.expected_outputs || v?.outputs || v?.expected || v?.out || null;

  const resetPolarity = String(goldenSpec.resetPolarity || 'none').toLowerCase();
  const isMealyClocked = Boolean(clockName && goldenSpec.latencyCycles === 0);
  const syncResetActiveBit = resetPolarity === 'sync_active_low' ? '0' : resetPolarity === 'sync_active_high' ? '1' : null;
  const syncResetPort = syncResetActiveBit
    ? nonClockInputs.find((p) =>
        syncResetActiveBit === '0'
          ? /^(?:rst_n|reset_n|aresetn|preset_n|s_rst_n)$/i.test(p.name)
          : /^(?:rst|reset|s_rst)$/i.test(p.name)
      ) || nonClockInputs.find((p) => /rst|reset/i.test(p.name)) || null
    : null;
  const isSyncResetAsserted = (vec) => {
    if (!syncResetPort || !syncResetActiveBit) return false;
    const raw = readInputVal(vec, syncResetPort.name);
    if (raw === undefined || raw === null) return false;
    return parseGoldenVectorBits(raw, syncResetPort.width, { allowUnknown: true }) === syncResetActiveBit;
  };

  const seqSteps = clockName ? vecs.length + 1 : vecs.length;
  const setAtFlags = [];
  const pushStepInputs = (stepNum, vec) => {
    for (const p of nonClockInputs) {
      const rawBits = parseGoldenVectorBits(readInputVal(vec, p.name), p.width, { allowUnknown: true });
      const concreteBits = rawBits.replace(/[^01]/g, '0');
      setAtFlags.push(`-set-at ${stepNum} ${p.name} ${p.width}'b${concreteBits}`);
    }
  };
  for (let ci = 0; ci < vecs.length; ci++) {
    pushStepInputs(ci + 1, vecs[ci]);
  }
  if (clockName) {
    pushStepInputs(seqSteps, vecs[vecs.length - 1]);
  }

  ensureSpec2RtlDir(cwd);
  const vcdAbs = path.join(cwd, STATE_DIR, `sim_${top}.vcd`);
  const isWsl = yosysTarget.backend === 'wsl';
  const mapPath = (p) => (isWsl && /^[A-Za-z]:[\\/]/.test(String(p)) ? winPathToWsl(String(p)) : String(p).replace(/\\/g, '/'));
  const readCmds = designFiles
    .filter((f) => /\.(v|sv|vh|svh)$/i.test(String(f)))
    .map((f) => `read_verilog -sv "${mapPath(f).replace(/"/g, '\\"')}"`)
    .join('; ');
  const vcdForYosys = mapPath(vcdAbs).replace(/"/g, '\\"');
  const script =
    `${readCmds}; prep -top ${top} -flatten; async2sync; ` +
    `sat -seq ${seqSteps} -set-init-zero ${setAtFlags.join(' ')} -show-ports -dump_vcd "${vcdForYosys}"`;

  const yRes = await withWorkspaceLock(simLocksByCwd, cwd, () =>
    runEdaCommand('yosys', ['-p', script], { cwd, timeoutMs: 45000, signal: exec?.signal })
  );
  const rawOut = [yRes.stdout, yRes.stderr].filter(Boolean).join('\n');
  if (!yRes.ok || !/SAT solving finished - model found/i.test(rawOut)) {
    return {
      ok: false,
      available: true,
      stage: 'simulate',
      backend: yRes.backend,
      exitCode: yRes.exitCode || 1,
      generated_tb: generatedTbRel,
      summary: [
        `Yosys SAT Simulation FAILED for "${top}" (iverilog unavailable; embedded ${yRes.backend} fallback):`,
        rawOut.split(/\r?\n/).slice(-14).join('\n'),
        `[backend: ${yRes.backend || 'none'} | exit code: ${yRes.exitCode || 1}]`,
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 4000),
    };
  }

  const portBinsByStep = new Map();
  for (const line of String(yRes.stdout || '').split(/\r?\n/)) {
    const m = line.match(/^\s*(\d+)\s+\\(\S+)\s+\S+\s+\S+\s+([01xzXZ-]+)\s*$/);
    if (!m) continue;
    const step = Number(m[1]);
    const sigName = m[2];
    const binStr = m[3].toLowerCase();
    if (!portBinsByStep.has(step)) portBinsByStep.set(step, new Map());
    portBinsByStep.get(step).set(sigName, binStr);
  }

  for (let ci = 0; ci < vecs.length; ci++) {
    const vec = vecs[ci] || {};
    const expObj = readExpectedObj(vec);
    if (!expObj || typeof expObj !== 'object') continue;
    const sampleStep = !clockName
      ? ci + 1
      : isMealyClocked && !(ci === 0 && isSyncResetAsserted(vecs[0])) && vec?.sample_phase !== 'post_edge'
        ? ci + 1
        : ci + 2;
    const stepMap = portBinsByStep.get(sampleStep);
    if (!stepMap) continue;

    for (const p of outputPorts) {
      const expRaw = expObj[p.name];
      if (expRaw === undefined || expRaw === null) continue;
      const expBits = parseGoldenVectorBits(expRaw, p.width, { allowUnknown: true });
      if (/^[xz]+$/.test(expBits)) continue;
      const gotRaw = stepMap.get(p.name);
      if (!gotRaw) continue;
      const gotBits = gotRaw.length >= p.width ? gotRaw.slice(-p.width) : gotRaw.padStart(p.width, '0');
      let matched = true;
      for (let bi = 0; bi < p.width; bi++) {
        const eb = expBits[bi];
        if (eb === 'x' || eb === 'z') continue;
        if (gotBits[bi] !== eb) {
          matched = false;
          break;
        }
      }
      if (!matched) {
        const mismatchLine = `GOLDEN_ORACLE_MISMATCH cycle=${ci} port=${p.name} got=${p.width}'b${gotBits} exp=${p.width}'b${expBits}`;
        const vcdSnippet = buildAutoVcdFailureSnippet(cwd, top, mismatchLine);
        const coiRes = await extractYosysCoiSlice(cwd, designFiles, top, p.name, { signal: exec?.signal });
        return {
          ok: false,
          available: true,
          stage: 'golden_oracle',
          backend: yRes.backend,
          exitCode: 2,
          generated_tb: generatedTbRel,
          coi: coiRes?.ok ? coiRes : null,
          summary: [
            `Golden Oracle FAILED on "${top}" (${vecs.length} golden vectors via ${yRes.backend}):`,
            mismatchLine,
            vcdSnippet,
            coiRes?.summary || '',
            `[backend: ${yRes.backend || 'none'} | exit code: 2]`,
          ]
            .filter(Boolean)
            .join('\n')
            .slice(0, 4000),
        };
      }
    }
  }

  return {
    ok: true,
    available: true,
    stage: 'simulate',
    backend: yRes.backend,
    exitCode: 0,
    generated_tb: generatedTbRel,
    summary: [
      `GOLDEN_ORACLE_PASS: ${vecs.length} vectors verified on ${top} via Yosys SAT simulation`,
      `[Golden Oracle: PASS (${vecs.length} vectors verified)]`,
      `[backend: ${yRes.backend} | exit code: 0]`,
    ].join('\n'),
  };
}

export function registerRtlTools(ctx, resolveCwdFn, options = {}) {
  const tools = ctx.get?.('tools');
  const defineTool = options.defineTool ?? resolveDefineTool();
  if (!tools || typeof tools.register !== 'function' || !defineTool) return;

  const onlySet = Array.isArray(options.enabledTools) ? new Set(options.enabledTools) : null;
  const registeredDefs = new Map();
  const register = (definition) => {
    registeredDefs.set(definition.name, definition);
    if (!onlySet || onlySet.has(definition.name)) {
      tools.register(definition);
    }
  };

  const getCwd = async (exec) => {
    if (typeof resolveCwdFn === 'function') {
      const resolved = await resolveCwdFn(ctx, exec?.agent, exec?.signal);
      if (resolved) return resolved;
    }
    return options.cwd || process.cwd();
  };

  // 1. Stage 0 Spec Ingestion
  register(
    defineTool({
      name: 'spec_ingest',
      description:
        'Stage 0 Pre-Ingest: parse a hardware specification (.md, .txt, .json, .pdf, .docx, .xlsx, .pptx, .html) into .spec2rtl/ingested_spec.json with bit-widths, register tables, clock/reset hints, and headings.',
      parameters: {
        spec_path: { type: 'string', required: true, description: 'Relative or workspace path to specification file' },
        spec_text: { type: 'string', description: 'Optional raw specification Markdown/text to write to spec_path before ingesting when starting from a chat prompt in an empty workspace' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const abs = path.isAbsolute(args.spec_path) ? path.resolve(args.spec_path) : path.resolve(cwd, args.spec_path);
        const rawSpecText = typeof args.spec_text === 'string' ? args.spec_text : '';
        if (!fs.existsSync(abs) && rawSpecText.trim().length > 0) {
          const relCheck = path.relative(path.resolve(cwd), abs);
          if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
            return { ok: false, summary: `Error: spec_path must stay inside workspace when writing spec_text: ${args.spec_path}` };
          }
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          atomicWriteFileSync(abs, rawSpecText);
        }
        if (!fs.existsSync(abs)) {
          return { ok: false, summary: `Error: Spec file not found: ${args.spec_path}` };
        }

        let rawText = '';
        let extractedTextPath = null;
        let extractionEngine = null;
        const lowerExt = path.extname(abs).toLowerCase();
        if (['.pdf', '.docx', '.xlsx', '.xls', '.pptx', '.html', '.htm', '.rtf', '.epub', '.msg'].includes(lowerExt)) {
          const conv = await extractDocumentToMarkdown(abs, { cwd, signal: exec?.signal });
          if (!conv.ok) {
            return { ok: false, summary: conv.error || `Error extracting ${lowerExt} specification.` };
          }
          rawText = conv.markdown;
          extractionEngine = conv.engine;
          ensureSpec2RtlDir(cwd);
          extractedTextPath = `${STATE_DIR}/${SPEC_EXTRACTED_FILE}`;
          atomicWriteFileSync(path.join(cwd, STATE_DIR, SPEC_EXTRACTED_FILE), rawText);
        } else {
          rawText = fs.readFileSync(abs, 'utf8');
        }

        const rel = normalizeRelPath(cwd, abs);
        const ingested = ingestSpecText(cwd, rel, rawText, { extractedTextPath });
        const extractedHint = extractedTextPath
          ? ` Extracted full text (${extractionEngine}) -> ${extractedTextPath} (use read/grep on ${extractedTextPath} for exact section spans, tables, and test vectors).`
          : '';
        return {
          ok: true,
          spec_path: rel,
          extracted_text_path: extractedTextPath,
          ...(extractionEngine ? { extraction_engine: extractionEngine } : {}),
          char_count: ingested.char_count,
          table_count: ingested.table_count,
          width_signals_count: ingested.width_signals.length,
          clock_signals: ingested.clock_signals,
          reset_hints: ingested.reset_hints,
          summary: `Stage 0 Ingested "${rel}": ${ingested.headings.length} sections, ${ingested.table_count} tables, ${ingested.width_signals.length} bit-width signals, clocks=[${ingested.clock_signals.join(',')}], reset=[${ingested.reset_hints.join(',')}]. Saved .spec2rtl/ingested_spec.json.${extractedHint}`,
        };
      },
    })
  );

  // 2. Stage 1 / Stage 2.1 Propose-and-Verify Checker
  register(
    defineTool({
      name: 'spec_verify',
      description:
        'Verify Stage 1 Hardware Contract (.spec2rtl/summaries.md + plan.json + info_dictionary.json) or Stage 2.1 Pseudocode (.spec2rtl/pseudocode/<fn>.md) before unlocking next phase.',
      parameters: {
        target: {
          type: 'string',
          enum: ['contract', 'pseudocode'],
          description: 'What to verify: "contract" (Stage 1 Lock) or "pseudocode" (Stage 2.1 Gate)',
        },
        subfunction_name: {
          type: 'string',
          description: 'Required when target="pseudocode": exact module/subfunction name from plan.json, OR "all" to batch-verify every planned module',
        },
        subfunction_names: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of module names to batch-verify when target="pseudocode"',
        },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const mode = args.target === 'pseudocode' ? 'pseudocode' : 'contract';
        const targetArg = Array.isArray(args.subfunction_names) && args.subfunction_names.length > 0
          ? args.subfunction_names
          : (args.subfunction_name || null);
        const res = verifySpecContractOrPseudocode(cwd, mode, targetArg);
        const multiCount = Array.isArray(res.subfunctions) ? res.subfunctions.length : 0;
        return {
          ...res,
          summary: res.ok
            ? mode === 'pseudocode'
              ? multiCount > 1
                ? `Pseudocode VERIFIED for ${multiCount} modules: ${res.subfunctions.join(', ')}.`
                : `Pseudocode VERIFIED for "${res.subfunction}" (${res.path}).`
              : `Hardware Contract VERIFIED & READY TO LOCK (${res.subfunctions.length} modules: ${res.subfunctions.join(', ')}; top: ${res.top_module}).`
            : `Verification FAILED: ${res.error}`,
        };
      },
    })
  );

  // 3. RTL Studio Live Status
  register(
    defineTool({
      name: 'rtl_status',
      description: 'Inspect current Spec2RTL+ phase, Wave DAG readiness, 3-Gate status, PPA report, and learned hints.',
      parameters: {},
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
      },
      isConcurrencySafe: () => true,
      async execute(_args, exec) {
        const cwd = await getCwd(exec);
        const state = loadState(cwd);
        const lessons = loadLessons(cwd);
        const flow = resolveTargetFlow(state.target_flow);
        const ready = getReadySubfunctions(state).map((s) => `${s.name}(W${s.wave ?? 0})`);
        const verifiedCount = state.subfunctions.filter((s) => isSubfunctionVerified(s, flow)).length;
        const rows = state.subfunctions.map(
          (s) =>
            `  - ${s.name} [W${s.wave ?? 0}]: pseudo=${s.pseudocode_verified}, py=${s.python_verified}(vec=${s.vectors_count || 0}), lint=${s.lint_clean}, sim=${s.sv_verified}, synth0=${s.synth_clean}(lat=${s.latch_count ?? '?'})`
        );
        return {
          ok: true,
          phase: state.phase,
          target_flow: flow,
          top_module: state.top_module,
          contract_locked: state.contract_locked,
          verified_count: verifiedCount,
          total_subfunctions: state.subfunctions.length,
          ready_wave_targets: ready,
          lessons_count: lessons.length,
          summary: [
            `Phase: ${state.phase} | Flow: ${flow} | Verified: ${verifiedCount}/${state.subfunctions.length} | Locked: ${state.contract_locked}`,
            ready.length ? `Ready Wave Targets: ${ready.join(', ')}` : 'Ready Wave Targets: none',
            ...rows,
          ].join('\n'),
        };
      },
    })
  );

  // 4. Hardware Reference RAG
  register(
    defineTool({
      name: 'rtl_rag_query',
      description:
        'Retrieve up to K <= 2 matching snippets from built-in synthesizable SystemVerilog/HLS reference patterns AND user-uploaded Global Docs (Settings -> Global Docs).',
      parameters: {
        query: { type: 'string', required: true, description: 'Hardware concept or module keywords' },
        limit: { type: 'number', description: 'Max results (capped at 2)' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.formatted || JSON.stringify(val) }],
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const state = loadState(cwd);
        const res = await retrieveHardwarePatterns(args.query, {
          cwd,
          targetFlow: resolveTargetFlow(state.target_flow),
          limit: args.limit ?? 2,
          timeoutMs: 1500,
        });
        return {
          ok: true,
          source: res.source,
          count: res.patterns.length,
          patterns: res.patterns,
          formatted: formatRagContextBlock(res.patterns) || 'No matching hardware reference patterns found.',
        };
      },
    })
  );

  // 5. Python Golden Model Runner + Vector Gate Check
  register(
    defineTool({
      name: 'python_golden_test',
      description:
        'Execute Python golden model unit tests via pytest/unittest AND verify .spec2rtl/golden/<subfunction>_vectors.json exists with >= 4 vectors.',
      parameters: {
        test_path: { type: 'string', required: true, description: 'Relative path to Python test file' },
        subfunction_name: { type: 'string', description: 'Optional module name (or "all") for strict golden vector file check' },
        subfunction_names: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of module names for batch golden vector verification',
        },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const { pyCmd, usePytest } = await resolvePythonTestRunner(cwd, { signal: exec?.signal });
        const runner = usePytest ? 'pytest' : 'python';
        const testArgs = usePytest ? ['-m', 'pytest', '-q', args.test_path] : [args.test_path];
        const run = await runEdaCommand(pyCmd, testArgs, {
          cwd,
          timeoutMs: 30000,
          preferWsl: usePytest && pyCmd === 'python3',
          signal: exec?.signal,
        });
        let vecOk = true;
        let vecCount = 0;
        const verifiedSubfunctions = [];
        const vecMsgs = [];

        const batchTargets = Array.isArray(args.subfunction_names) && args.subfunction_names.length > 0
          ? args.subfunction_names.map((n) => String(n).trim()).filter(Boolean)
          : (args.subfunction_name === 'all' || args.subfunction_name === '*')
            ? loadState(cwd).subfunctions.map((s) => s.name).filter(Boolean)
            : null;

        if (run.ok && batchTargets && batchTargets.length > 0) {
          for (const name of batchTargets) {
            const r = validateGoldenVectorsFile(cwd, name);
            if (r.ok) {
              vecCount += Number(r.count || 0);
              verifiedSubfunctions.push(name);
            } else {
              vecOk = false;
              vecMsgs.push(`${name}: ${r.error}`);
            }
          }
          if (verifiedSubfunctions.length > 0) {
            vecMsgs.unshift(`Golden Vectors Verified (${verifiedSubfunctions.length} modules, ${vecCount} total vectors): ${verifiedSubfunctions.join(', ')}`);
          }
        } else if (run.ok && args.subfunction_name) {
          const vecRes = validateGoldenVectorsFile(cwd, args.subfunction_name);
          vecOk = vecRes.ok;
          vecCount = vecRes.count;
          if (vecRes.ok) {
            verifiedSubfunctions.push(args.subfunction_name);
            if (vecRes.path) vecMsgs.push(`Golden Vectors Verified: ${vecRes.path} (${vecRes.count} vectors)`);
          } else {
            vecMsgs.push(`Vector Gate Error: ${vecRes.error}`);
          }
        }

        const combined = [
          run.stdout,
          run.stderr,
          ...vecMsgs,
          `[backend: ${run.backend || 'none'} | exit code: ${run.exitCode}]`,
        ]
          .filter(Boolean)
          .join('\n');
        return {
          ok: Boolean(run.ok && vecOk),
          runner,
          backend: run.backend,
          exitCode: run.exitCode,
          vectors_ok: vecOk,
          vectors_count: vecCount,
          verified_subfunctions: verifiedSubfunctions,
          summary: combined.slice(0, 4000),
        };
      },
    })
  );

  // 6. Verilator Lint Gate (Windows or WSL transparent)
  register(
    defineTool({
      name: 'rtl_lint',
      description: 'Run Verilator (--lint-only -Wall -Wno-DECLFILENAME) on synthesizable Verilog/SystemVerilog design files (excluding tb_* testbenches).',
      parameters: {
        files: { type: 'array', items: { type: 'string' }, required: true, description: 'Synthesizable RTL .v/.sv files to lint (never pass tb_*.sv)' },
        top: { type: 'string', description: 'Optional top module name (--top-module) when linting multi-file hierarchies' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const rawFiles = Array.isArray(args.files) ? args.files : [];
        const tbFiles = [];
        const designFiles = [];
        for (const f of rawFiles) {
          const rel = normalizeRelPath(cwd, f);
          if (classifyFileRole(rel) === 'rtl_tb') tbFiles.push(f);
          else designFiles.push(f);
        }
        const lintTargets = designFiles.length > 0 ? designFiles : rawFiles;
        const filterNote = designFiles.length > 0 && tbFiles.length > 0
          ? `[Auto-Filtered Testbench] Excluded ${tbFiles.join(', ')} from Verilator synthesis lint (run testbenches with rtl_sim).`
          : '';

        // Deterministic 0ms Gate-Level Structural Audit when basic gates (NAND/NOR) were requested
        const stateNow = loadState(cwd);
        let dictEntries = [];
        const dictPath = path.join(cwd, STATE_DIR, DICT_FILE);
        if (fs.existsSync(dictPath)) {
          try { dictEntries = normalizeDictionaryEntries(JSON.parse(fs.readFileSync(dictPath, 'utf8'))); } catch {}
        }
        let ingestedSpec = null;
        const ingPath = path.join(cwd, STATE_DIR, INGEST_FILE);
        if (fs.existsSync(ingPath)) {
          try { ingestedSpec = JSON.parse(fs.readFileSync(ingPath, 'utf8')); } catch {}
        }
        for (const f of lintTargets) {
          const rel = normalizeRelPath(cwd, f);
          const absF = path.isAbsolute(f) ? f : path.resolve(cwd, f);
          const sf = matchSubfunctionForPath(stateNow, rel);
          const dictEntry = sf ? dictEntries.find((e) => e.name === sf.name) : null;
          if (sf && isModuleGateLevelOnly(dictEntry, sf, ingestedSpec) && fs.existsSync(absF)) {
            const audit = auditGateLevelVerilog(fs.readFileSync(absF, 'utf8'), sf.name);
            if (!audit.ok) {
              return {
                ok: false,
                available: true,
                backend: 'gate-guard',
                exitCode: 2,
                summary: `Gate-Level Structural Guard FAILED on ${rel}: ${audit.error}`,
              };
            }
          }
        }

        let resolvedTop = args.top ? String(args.top) : '';
        if (!resolvedTop && lintTargets.length > 1) {
          let bestSf = null;
          for (const f of lintTargets) {
            const sf = matchSubfunctionForPath(stateNow, normalizeRelPath(cwd, f));
            if (sf && (!bestSf || Number(sf.wave ?? 0) >= Number(bestSf.wave ?? 0))) {
              bestSf = sf;
            }
          }
          if (bestSf?.name) resolvedTop = bestSf.name;
        }
        const topArgs = resolvedTop ? ['--top-module', resolvedTop] : [];
        const vMajor = await getVerilatorMajorVersion({ cwd, signal: exec?.signal });
        const v5CompatFlags = vMajor >= 5 ? ['-Wno-EOFNEWLINE'] : [];

        const res = await runEdaCommand(
          'verilator',
          ['--lint-only', '-Wall', '-Wno-DECLFILENAME', '-Wno-TIMESCALEMOD', ...v5CompatFlags, ...topArgs, ...lintTargets],
          { cwd, timeoutMs: 30000, signal: exec?.signal }
        );
        if (!res.available) {
          const yosysTarget = await resolveEdaTool('yosys');
          if (yosysTarget.found) {
            const isWsl = yosysTarget.backend === 'wsl';
            const readCmds = lintTargets
              .filter((f) => /\.(v|sv|vh|svh)$/i.test(String(f)))
              .map((f) => {
                const p = isWsl && /^[A-Za-z]:[\\/]/.test(String(f)) ? winPathToWsl(String(f)) : String(f).replace(/\\/g, '/');
                return `read_verilog -sv "${p.replace(/"/g, '\\"')}"`;
              })
              .join('; ');
            const hierCmd = resolvedTop ? `hierarchy -check -top ${resolvedTop}` : 'hierarchy -check -auto-top';
            const yScript = `${readCmds}; ${hierCmd}; proc; check -assert`;
            const yRes = await runEdaCommand('yosys', ['-p', yScript], { cwd, timeoutMs: 30000, signal: exec?.signal });
            const yRaw = [yRes.stdout, yRes.stderr].filter(Boolean).join('\n');
            const yStats = parseYosysStatOutput(yRaw);
            const lintOk = Boolean(yRes.ok && yStats.latch_count === 0);
            const latchMsg = yStats.latch_count > 0
              ? `ERROR: Inferred ${yStats.latch_count} latch(es)! Assign default values to every signal at the top of always @(*) / always_comb and include a default: branch.`
              : '';
            return {
              ok: lintOk,
              available: true,
              backend: yRes.backend,
              exitCode: lintOk ? 0 : (yRes.exitCode || 1),
              summary: [
                filterNote,
                `[Verilator unavailable — ran Yosys structural lint via ${yRes.backend}]`,
                latchMsg,
                !lintOk ? yRaw.split(/\r?\n/).slice(-18).join('\n') : 'Yosys structural lint clean (0 errors, 0 latches).',
                `[backend: ${yRes.backend || 'none'} | exit code: ${lintOk ? 0 : (yRes.exitCode || 1)}]`,
              ]
                .filter(Boolean)
                .join('\n')
                .slice(0, 4000),
            };
          }
        }
        const rawText = [res.stdout, res.stderr].filter(Boolean).join('\n');
        const hints = [];
        if (!res.ok) {
          if (/UNOPT/i.test(rawText)) {
            const hasPrimGate = lintTargets.some((rel) => {
              try {
                const p = path.isAbsolute(rel) ? rel : path.resolve(cwd, rel);
                return fs.existsSync(p) && /\b(?:nand|nor)\s*(?:#[^;]*)?\(/i.test(fs.readFileSync(p, 'utf8'));
              } catch {
                return false;
              }
            });
            if (hasPrimGate) {
              hints.push('Hint: Intentional gate-level SR/DFF cross-coupled NAND/NOR feedback loops trigger Verilator UNOPT/UNOPTFLAT; wrap intentional latch primitives with /* verilator lint_off UNOPTFLAT */ and /* verilator lint_off UNOPT */.');
            }
          }
          if (/BLKSEQ/i.test(rawText)) hints.push('Hint: Use non-blocking <= inside clocked always @(posedge ...) blocks.');
          if (/COMBDLY/i.test(rawText)) hints.push('Hint: Use blocking = inside combinational always @(*)/always_comb blocks.');
          if (/STMTDLY/i.test(rawText)) hints.push('Hint: Remove #delay statements from synthesizable RTL files (keep delays only inside tb_*.sv).');
          if (/%(?:Error|Warning)-(?:WIDTH|WIDTHEXPAND|WIDTHTRUNC)/i.test(rawText)) {
            hints.push('Hint: Size literals and bit-slices explicitly to match left-hand operand bit width (Verilator -Wall WIDTH check).');
          }
          if (/%(?:Error|Warning)-(?:CASEINCOMPLETE|LATCH)/i.test(rawText)) {
            hints.push('Hint: Assign default values to every signal at the top of always @(*) and include a default: branch in every case.');
          }
          if (/%(?:Error|Warning)-MULTIDRIVEN/i.test(rawText)) {
            hints.push('Hint: Drive each reg/wire from exactly one always block or assign statement.');
          }
        }
        return {
          ok: res.ok,
          available: res.available,
          backend: res.backend,
          exitCode: res.exitCode,
          summary: [filterNote, res.stdout, res.stderr, ...hints, `[backend: ${res.backend || 'none'} | exit code: ${res.exitCode}]`]
            .filter(Boolean)
            .join('\n')
            .slice(0, 4000),
        };
      },
    })
  );

  // 7. Icarus Verilog Compile + VVP Simulation Gate + Hidden Golden Oracle (Windows or WSL transparent)
  register(
    defineTool({
      name: 'rtl_sim',
      description: 'Compile with Icarus Verilog (iverilog -g2012), run simulation (vvp), and enforce independent golden-vector oracle verification.',
      parameters: {
        files: { type: 'array', items: { type: 'string' }, required: true, description: 'RTL + testbench .v/.sv files (if tb_*.sv omitted and golden vectors exist, auto-generates tb/tb_<top>.sv)' },
        top: { type: 'string', description: 'Optional top module name for automatic testbench & golden oracle verification' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const stateNow = loadState(cwd);
        const rawFiles = Array.isArray(args.files) ? args.files : [];
        const designFiles = [];
        const tbFiles = [];
        for (const f of rawFiles) {
          const rel = normalizeRelPath(cwd, f);
          if (classifyFileRole(rel) === 'rtl_tb') tbFiles.push(f);
          else designFiles.push(f);
        }

        let targetMod = args.top ? String(args.top).trim() : '';
        if (!targetMod) {
          let bestSf = null;
          for (const f of designFiles) {
            const sf = matchSubfunctionForPath(stateNow, normalizeRelPath(cwd, f));
            if (sf && (!bestSf || Number(sf.wave ?? 0) >= Number(bestSf.wave ?? 0))) {
              bestSf = sf;
            }
          }
          targetMod = bestSf?.name || '';
        }

        const goldenSpec = targetMod && designFiles.length > 0 ? loadModuleGoldenSpec(cwd, targetMod) : null;
        if (goldenSpec) {
          for (const df of designFiles) {
            const absDf = path.isAbsolute(df) ? df : path.resolve(cwd, df);
            if (!fs.existsSync(absDf)) continue;
            const memAudit = auditAntiVectorMemorization(cwd, goldenSpec.top, fs.readFileSync(absDf, 'utf8'));
            if (!memAudit.ok) {
              return {
                ok: false,
                available: true,
                stage: 'anti_memorization',
                backend: 'guard',
                exitCode: 2,
                generated_tb: null,
                summary: memAudit.error,
              };
            }
          }
        }
        let generatedTbRel = null;
        let freshlyWrittenAutoTb = false;
        if (tbFiles.length === 0 && goldenSpec) {
          const autoRel = `tb/tb_${goldenSpec.top}.sv`;
          const autoAbs = path.join(cwd, autoRel);
          const tbText = generateGoldenVerilogTestbench({
            ...goldenSpec,
            tbModuleName: `tb_${goldenSpec.top}`,
            vcdPath: `.spec2rtl/sim_${goldenSpec.top}.vcd`,
          });
          if (!fs.existsSync(autoAbs)) {
            atomicWriteFileSync(autoAbs, tbText);
            freshlyWrittenAutoTb = true;
          } else {
            try {
              if (fs.readFileSync(autoAbs, 'utf8') === tbText) {
                freshlyWrittenAutoTb = true;
              }
            } catch {
              // Fall back to independent second-pass oracle check if unreadable
            }
          }
          tbFiles.push(autoRel);
          generatedTbRel = autoRel;
        }

        const compileFiles = [...designFiles, ...tbFiles];
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtl-sim-'));
        const outVvp = path.join(tmpDir, 'sim.vvp');
        try {
          const cRes = await runEdaCommand('iverilog', ['-g2012', '-Wall', '-o', outVvp, ...compileFiles], {
            cwd,
            timeoutMs: 30000,
            signal: exec?.signal,
          });
          if (!cRes.available) {
            const yosysTarget = await resolveEdaTool('yosys');
            if (yosysTarget.found && goldenSpec && designFiles.length > 0) {
              return runYosysSatGoldenSim(cwd, designFiles, goldenSpec, yosysTarget, generatedTbRel, exec);
            }
            if (yosysTarget.found) {
              return {
                ok: false,
                available: false,
                stage: 'compile',
                backend: yosysTarget.backend,
                exitCode: 127,
                generated_tb: generatedTbRel,
                summary: `iverilog not found natively/WSL and no .spec2rtl/golden/${targetMod || '<top>'}_vectors.json found for embedded ${yosysTarget.backend} cycle simulation; generate golden vectors or install OSS CAD Suite / Docker.`,
              };
            }
          }
          if (!cRes.available || !cRes.ok) {
            return {
              ok: false,
              available: cRes.available,
              stage: 'compile',
              backend: cRes.backend,
              exitCode: cRes.exitCode,
              generated_tb: generatedTbRel,
              summary: [cRes.stdout, cRes.stderr, `[backend: ${cRes.backend || 'none'} | exit code: ${cRes.exitCode}]`]
                .filter(Boolean)
                .join('\n')
                .slice(0, 4000),
            };
          }
          const sRes = await withWorkspaceLock(simLocksByCwd, cwd, () =>
            runEdaCommand('vvp', [outVvp], {
              cwd,
              timeoutMs: 30000,
              signal: exec?.signal,
            })
          );
          if (!sRes.ok) {
            const simLogs = `${sRes.stdout || ''}\n${sRes.stderr || ''}`;
            const vcdSnippet = buildAutoVcdFailureSnippet(cwd, targetMod, simLogs);
            const failedPort = targetMod ? detectFailedOutputPort(simLogs, goldenSpec, cwd, targetMod) : null;
            const coiRes =
              targetMod && failedPort && designFiles.length > 0
                ? await extractYosysCoiSlice(cwd, designFiles, targetMod, failedPort, { signal: exec?.signal })
                : null;
            return {
              ok: false,
              available: true,
              stage: 'simulate',
              backend: sRes.backend,
              exitCode: sRes.exitCode,
              generated_tb: generatedTbRel,
              coi: coiRes?.ok ? coiRes : null,
              summary: [
                sRes.stdout,
                sRes.stderr,
                vcdSnippet,
                coiRes?.summary || '',
                `[backend: ${sRes.backend || 'none'} | exit code: ${sRes.exitCode}]`,
              ]
                .filter(Boolean)
                .join('\n')
                .slice(0, 4000),
            };
          }

          // Uncheatable Golden Oracle check: independently verify RTL directly against `.spec2rtl/golden/<top>_vectors.json`
          let oracleNote = '';
          const usedFreshAutoTb = Boolean(freshlyWrittenAutoTb && /GOLDEN_ORACLE_PASS:/.test(sRes.stdout || ''));
          if (goldenSpec && !usedFreshAutoTb) {
            const oracleSv = path.join(tmpDir, `__spec2rtl_oracle_${goldenSpec.top}.sv`);
            const oracleVvp = path.join(tmpDir, 'oracle.vvp');
            const oracleText = generateGoldenVerilogTestbench({
              ...goldenSpec,
              tbModuleName: `__spec2rtl_golden_tb_${goldenSpec.top}`,
              vcdPath: `.spec2rtl/sim_${goldenSpec.top}.vcd`,
            });
            fs.writeFileSync(oracleSv, oracleText, 'utf8');
            const ocRes = await runEdaCommand('iverilog', ['-g2012', '-Wall', '-o', oracleVvp, ...designFiles, oracleSv], {
              cwd,
              timeoutMs: 30000,
              signal: exec?.signal,
            });
            if (!ocRes.ok) {
              return {
                ok: false,
                available: true,
                stage: 'golden_oracle',
                backend: ocRes.backend,
                exitCode: ocRes.exitCode,
                generated_tb: generatedTbRel,
                summary: [
                  `Golden Oracle Compile FAILED for "${goldenSpec.top}" (port mismatch against info_dictionary.json?):`,
                  ocRes.stdout,
                  ocRes.stderr,
                  `[backend: ${ocRes.backend || 'none'} | exit code: ${ocRes.exitCode || 2}]`,
                ]
                  .filter(Boolean)
                  .join('\n')
                  .slice(0, 4000),
              };
            }
            const osRes = await withWorkspaceLock(simLocksByCwd, cwd, () =>
              runEdaCommand('vvp', [oracleVvp], {
                cwd,
                timeoutMs: 30000,
                signal: exec?.signal,
              })
            );
            if (!osRes.ok || !/GOLDEN_ORACLE_PASS:/.test(osRes.stdout || '')) {
              const oracleLogs = `${osRes.stdout || ''}\n${osRes.stderr || ''}`;
              const vcdSnippet = buildAutoVcdFailureSnippet(cwd, goldenSpec.top, oracleLogs);
              const failedPort = detectFailedOutputPort(oracleLogs, goldenSpec, cwd, goldenSpec.top);
              const coiRes =
                failedPort && designFiles.length > 0
                  ? await extractYosysCoiSlice(cwd, designFiles, goldenSpec.top, failedPort, { signal: exec?.signal })
                  : null;
              return {
                ok: false,
                available: true,
                stage: 'golden_oracle',
                backend: osRes.backend,
                exitCode: osRes.exitCode || 2,
                generated_tb: generatedTbRel,
                coi: coiRes?.ok ? coiRes : null,
                summary: [
                  `Golden Oracle FAILED on "${goldenSpec.top}" (${goldenSpec.vectors.length} golden vectors — authoritative check uses locked golden vectors; do NOT edit tb/tb_*.sv, inspect .spec2rtl/sim_${goldenSpec.top}.vcd and fix rtl/${goldenSpec.top}.sv):`,
                  osRes.stdout,
                  osRes.stderr,
                  vcdSnippet,
                  coiRes?.summary || '',
                  `[backend: ${osRes.backend || 'none'} | exit code: ${osRes.exitCode || 2}]`,
                ]
                  .filter(Boolean)
                  .join('\n')
                  .slice(0, 4000),
              };
            }
            oracleNote = `[Golden Oracle: PASS (${goldenSpec.vectors.length} vectors verified)]`;
          }

          return {
            ok: true,
            available: true,
            stage: 'simulate',
            backend: sRes.backend,
            exitCode: sRes.exitCode,
            generated_tb: generatedTbRel,
            summary: [sRes.stdout, sRes.stderr, oracleNote, `[backend: ${sRes.backend || 'none'} | exit code: ${sRes.exitCode}]`]
              .filter(Boolean)
              .join('\n')
              .slice(0, 4000),
          };
        } finally {
          try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 }); } catch {}
        }
      },
    })
  );

  // 8. 4-State Cycle Trace Comparator (upgraded from apps/cli/local-rtl/compare-cycles.ts)
  register(
    defineTool({
      name: 'rtl_compare_cycles',
      description: 'Compare two clock-aligned 4-state (`0`, `1`, `X`, `Z`) traces and pinpoint the first divergence cycle window.',
      parameters: {
        expected: { type: 'array', items: { type: 'string' }, required: true, description: 'Golden bitstrings per cycle' },
        actual: { type: 'array', items: { type: 'string' }, required: true, description: 'Observed RTL bitstrings per cycle' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.markdown || val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      isConcurrencySafe: () => true,
      async execute(args) {
        try {
          return compareCycles4State(args.expected, args.actual);
        } catch (err) {
          return { ok: false, markdown: `Error: ${err.message}` };
        }
      },
    })
  );

  // 9. VCD Delta Inspector
  register(
    defineTool({
      name: 'vcd_inspect',
      description: 'Parse a .vcd waveform dump outside LLM context and return only a compact Markdown cycle window around the first failure (never marks healthy tail as FAIL).',
      parameters: {
        vcd_path: { type: 'string', required: true, description: 'Relative path to .vcd file' },
        fail_cycle: { type: 'number', description: 'Optional explicit fail clock cycle' },
        fail_time: { type: 'number', description: 'Optional explicit fail timestamp' },
        before_cycles: { type: 'number', description: 'Cycles before target (default: 5)' },
        after_cycles: { type: 'number', description: 'Cycles after target (default: 2)' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.markdown || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const full = path.isAbsolute(args.vcd_path) ? args.vcd_path : path.resolve(cwd, args.vcd_path);
        if (!fs.existsSync(full)) {
          return { ok: false, failureDetected: false, markdown: `Error: VCD file not found: ${args.vcd_path}` };
        }
        const vcdText = fs.readFileSync(full, 'utf8');
        return inspectVcdDelta(vcdText, {
          failCycle: args.fail_cycle ?? null,
          failTime: args.fail_time ?? null,
          beforeCycles: args.before_cycles ?? 5,
          afterCycles: args.after_cycles ?? 2,
        });
      },
    })
  );

  // 10. Yosys Zero-Latch Synthesis Gate (Yosys 0.9+ compatible)
  register(
    defineTool({
      name: 'yosys_synth',
      description:
        'Run Yosys synthesis & latch check (`hierarchy -check; proc; opt; stat`) on Verilog/SystemVerilog modules. Fails automatically if latch_count > 0.',
      parameters: {
        files: { type: 'array', items: { type: 'string' }, required: true, description: 'RTL .v/.sv source files (no testbenches)' },
        top: { type: 'string', required: true, description: 'Top module name for hierarchy -check -top' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        if (!/^[A-Za-z_]\w*$/.test(String(args.top || '').trim())) {
          return { ok: false, available: true, latch_count: null, summary: `Invalid top module name "${args.top}".` };
        }
        const target = await resolveEdaTool('yosys');
        if (!target.found) {
          return {
            ok: false,
            available: false,
            stats: { latch_count: null },
            summary: 'yosys not found on Windows PATH or WSL. Run scripts/setup-eda-wsl.ps1.',
          };
        }

        const isWsl = target.backend === 'wsl';
        const mappedFiles = args.files.map((f) => {
          const p = isWsl && /^[A-Za-z]:[\\/]/.test(f) ? winPathToWsl(f) : f.replace(/\\/g, '/');
          return `"${p.replace(/"/g, '\\"')}"`;
        });
        const readCmds = mappedFiles.map((f) => `read_verilog -sv ${f}`).join('; ');
        const script = `${readCmds}; hierarchy -check -top ${args.top}; proc; opt; memory; opt; stat; ltp -noff; scc -expect 0`;

        const res = await runEdaCommand('yosys', ['-p', script], { cwd, timeoutMs: 60000, signal: exec?.signal });
        const rawYosysOut = [res.stdout, res.stderr].filter(Boolean).join('\n');
        const stats = parseYosysStatOutput(rawYosysOut);
        const loopFree = (stats.comb_loops || 0) === 0;
        const latchFree = res.ok && stats.latch_count === 0 && loopFree;
        const yosysHints = [];
        if (!res.ok) {
          let hasHeavyCombLoop = false;
          for (const f of args.files) {
            try {
              const absF = path.isAbsolute(f) ? f : path.resolve(cwd, f);
              if (fs.existsSync(absF)) {
                const src = fs.readFileSync(absF, 'utf8')
                  .replace(/\/\*[\s\S]*?\*\//g, ' ')
                  .replace(/\/\/[^\r\n]*/g, ' ');
                if (
                  /\b(?:function|for)\b[\s\S]{0,1200}[/%]\s*[A-Za-z_\({]/.test(src) ||
                  /\bfunction\b[\s\S]{0,1600}\bfor\s*\([\s\S]{0,400}(?:[*/%]|\b[A-Za-z_]\w*\s*\()/.test(src)
                ) {
                  hasHeavyCombLoop = true;
                  break;
                }
              }
            } catch {
              // Ignore unreadable source file
            }
          }
          if (res.killed || /timed?\s*out/i.test(rawYosysOut) || hasHeavyCombLoop) {
            yosysHints.push(
              '[Yosys Synthesis Hint] Synthesis timed out or failed elaborating heavy unrolled combinational loops! NEVER put multi-iteration arithmetic/inversion/scalar loops (for-loops with *, /, %, or nested functions) inside combinational Verilog functions — Yosys unrolls every nested call into massive gate trees. Instead, step loops across clock cycles inside always @(posedge clk) (1 shift/add/halving step per clock cycle; start/busy/done Auto-TB waits dynamically up to 16,384 cycles per transaction!).'
            );
          }
          if (/TOK_TYPEDEF/i.test(rawYosysOut)) {
            yosysHints.push('[Yosys 0.9 Hint] Replace `typedef enum` with sized `localparam [W-1:0]` state constants.');
          }
          if (/TOK_LOGIC|unexpected TOK_ID,\s*expecting '='/i.test(rawYosysOut)) {
            yosysHints.push('[Yosys 0.9 Hint] Avoid `localparam int`, `parameter int`, and `function automatic logic ... return`; use `localparam NAME = ...;` and Verilog-2001 `function [W-1:0] fn; input ...; begin fn = ...; end endfunction`.');
          }
          if (/unexpected TOK_INT|for\s*\(\s*int\b/i.test(rawYosysOut)) {
            yosysHints.push('[Yosys 0.9 Hint] Declare `integer i;` outside the loop and write `for (i = 0; i < N; i = i + 1)`.');
          }
          if (/TOK_CONSTVAL|unsized|syntax error.*'0/i.test(rawYosysOut)) {
            yosysHints.push('[Yosys 0.9 Hint] Replace unsized `\'0`/`\'1` with explicit width replication `{W{1\'b0}}`/`{W{1\'b1}}`.');
          }
        }

        const msg = [
          `Yosys Synthesis (${args.top}) [${res.backend}]: ok=${latchFree}, cells=${stats.cells_total}, dff=${stats.dff_count}, latches=${stats.latch_count}, depth=${stats.logic_depth ?? 'n/a'}, loops=${stats.comb_loops ?? 0}, wires=${stats.wires}`,
          stats.latch_count > 0 ? `ERROR: Inferred ${stats.latch_count} latch(es)! Add default assignments in always @(*) and else/default branches.` : '',
          !loopFree ? `ERROR: Combinational loop detected (${stats.comb_loops} SCC)! Break cyclic combinational assignments with a register.` : '',
          ...yosysHints,
          res.stderr ? res.stderr.trim() : '',
          stats.latch_warnings?.length ? stats.latch_warnings.join('\n') : '',
        ]
          .filter(Boolean)
          .join('\n')
          .slice(0, 4000);

        return {
          ok: latchFree,
          available: true,
          backend: res.backend,
          exitCode: latchFree ? res.exitCode : (res.exitCode || 2),
          latch_count: stats.latch_count,
          logic_depth: stats.logic_depth,
          comb_loops: stats.comb_loops,
          stats,
          summary: msg,
        };
      },
    })
  );

  // 11. C++ HLS Differential Test Runner (for Dual / hls_cpp flows)
  register(
    defineTool({
      name: 'cpp_diff_test',
      description: 'Compile C++ implementation and differential testbench (g++/clang++) and run with 30s timeout.',
      parameters: {
        sources: { type: 'array', items: { type: 'string' }, required: true, description: 'Relative C++ files' },
        std: { type: 'string', description: 'C++ standard (default: c++17)' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const compiler = (await resolveEdaTool('g++')).found ? 'g++' : 'clang++';
        const stdFlag = `-std=${args.std || 'c++17'}`;
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtl-cpp-'));
        const target = await resolveEdaTool(compiler);
        const exeWin = path.join(tmpDir, target.backend === 'win32' ? 'tb.exe' : 'tb');
        try {
          const cRes = await runEdaCommand(compiler, [stdFlag, '-O2', '-Wall', ...args.sources, '-o', exeWin], {
            cwd,
            timeoutMs: 30000,
            signal: exec?.signal,
          });
          if (!cRes.ok) {
            return {
              ok: false,
              available: cRes.available,
              stage: 'compile',
              backend: cRes.backend,
              exitCode: cRes.exitCode,
              summary: [cRes.stdout, cRes.stderr, `[exit code: ${cRes.exitCode}]`].filter(Boolean).join('\n').slice(0, 4000),
            };
          }
          let rRes;
          if (target.backend === 'wsl') {
            const wslExe = winPathToWsl(exeWin);
            const { execFile } = await import('node:child_process');
            const { promisify } = await import('node:util');
            const execFileAsync = promisify(execFile);
            try {
              const out = await execFileAsync('wsl.exe', ['-d', target.distro, '--', wslExe], { cwd, timeout: 30000, encoding: 'utf8', windowsHide: true });
              rRes = { ok: true, exitCode: 0, stdout: out.stdout || '', stderr: out.stderr || '', backend: 'wsl' };
            } catch (err) {
              rRes = {
                ok: false,
                exitCode: typeof err?.code === 'number' ? err.code : 1,
                stdout: err?.stdout ? String(err.stdout) : '',
                stderr: err?.stderr ? String(err.stderr) : err?.message || '',
                backend: 'wsl',
              };
            }
          } else {
            rRes = await runEdaCommand(exeWin, [], { cwd, timeoutMs: 30000, signal: exec?.signal });
          }
          return {
            ok: rRes.ok,
            available: true,
            stage: 'run',
            backend: target.backend,
            exitCode: rRes.exitCode,
            summary: [rRes.stdout, rRes.stderr, `[backend: ${target.backend} | exit code: ${rRes.exitCode}]`]
              .filter(Boolean)
              .join('\n')
              .slice(0, 4000),
          };
        } finally {
          try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 }); } catch {}
        }
      },
    })
  );

  // 12. Altera Quartus II 13.0sp1 (Cyclone II) Synthesis, BSF Symbol & Functional VWF Simulation
  register(
    defineTool({
      name: 'quartus_compile',
      description:
        'Compile Verilog/SystemVerilog/BDF designs in Altera Quartus II 13.0sp1 Web Edition for Cyclone II (EP2C35F672C6). Generates .qpf/.qsf/.bsf/.vwf, verifies 0 latches via quartus_map, and runs quartus_sim functional VWF simulation.',
      parameters: {
        top: { type: 'string', required: true, description: 'Top-level entity/module name' },
        files: { type: 'array', items: { type: 'string' }, required: true, description: 'Design source files (.v, .sv, .bdf, .vhd) excluding testbenches' },
        family: { type: 'string', description: 'FPGA family (default: Cyclone II)' },
        device: { type: 'string', description: 'Target device part (default: EP2C35F672C6)' },
        vectors_path: { type: 'string', description: 'Optional path to golden vectors JSON for automatic .vwf stimulus generation' },
        vwf_path: { type: 'string', description: 'Optional existing .vwf file path' },
        regenerate_vwf: { type: 'boolean', description: 'Regenerate .vwf from golden vectors even if a cached .vwf already exists (default: false)' },
        generate_bsf: { type: 'boolean', description: 'Generate .bsf block symbol for top HDL module if absent (default: true)' },
        run_fitter: { type: 'boolean', description: 'Also run quartus_fit + quartus_sta after synthesis (default: false)' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const top = String(args.top || '').trim();
        if (!/^[A-Za-z_]\w*$/.test(top)) {
          return { ok: false, available: true, latch_count: null, summary: `Invalid top module name "${args.top}".` };
        }

        const qMap = await resolveEdaTool('quartus_map');
        if (!qMap.found) {
          return {
            ok: false,
            available: false,
            latch_count: null,
            summary: 'quartus_map not found (checked C:\\altera\\13.0sp1\\quartus\\bin64 and PATH).',
          };
        }

        return withWorkspaceLock(quartusLocksByCwd, cwd, async () => {
        const family = String(args.family || QUARTUS_DEFAULTS.family).trim();
        const device = String(args.device || QUARTUS_DEFAULTS.device).trim();
        const logs = [];

        // 1. Audit any BDF schematic files using bundled geometry checker when present
        const bdfFiles = (args.files || []).filter((f) => /\.bdf$/i.test(String(f)));
        let bdfAuditOk = true;
        const bdfHelper = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'migrated-settings', 'skills', 'quartus', 'scripts', 'bdf_geometry.py');
        if (bdfFiles.length > 0 && fs.existsSync(bdfHelper)) {
          const absBdfs = bdfFiles.map((f) => (path.isAbsolute(f) ? f : path.resolve(cwd, f)));
          const pyExe = (await resolveEdaTool('python')).found ? 'python' : 'python3';
          const auditRes = await runEdaCommand(pyExe, [bdfHelper, 'audit', ...absBdfs], { cwd, timeoutMs: 15000, signal: exec?.signal });
          bdfAuditOk = auditRes.ok;
          logs.push(`[BDF Geometry Audit] ok=${auditRes.ok}\n${auditRes.stdout || auditRes.stderr}`.trim());
        }

        // 2. Load golden vectors + port contract (for VWF generation & post-synth VCD verification)
        let loadedVectors = [];
        let loadedPorts = [];
        let loadedClockDomain = null;
        let loadedResetPolarity = 'none';
        const defaultVec = args.vectors_path
          ? (path.isAbsolute(args.vectors_path) ? args.vectors_path : path.resolve(cwd, args.vectors_path))
          : path.join(cwd, STATE_DIR, 'golden', `${top}_vectors.json`);
        if (fs.existsSync(defaultVec)) {
          try {
            const vecRaw = parseJsonPreservingLargeInts(fs.readFileSync(defaultVec, 'utf8'));
            loadedVectors = (Array.isArray(vecRaw) ? vecRaw : vecRaw?.vectors || []).map((v) =>
              v && typeof v === 'object' ? { ...v, inputs: v.inputs || v.in || undefined } : v
            );
            const dictFile = path.join(cwd, STATE_DIR, DICT_FILE);
            if (fs.existsSync(dictFile)) {
              const dictParsed = JSON.parse(fs.readFileSync(dictFile, 'utf8'));
              const entries = normalizeDictionaryEntries(dictParsed);
              const de = entries.find((e) => e.name === top);
              if (de) {
                loadedClockDomain = normalizeClockDomain(de.clock_domain, de.inputs);
                loadedResetPolarity = de.reset_polarity || 'none';
                loadedPorts = [
                  ...(de.inputs || []).map((p) => ({ name: p.name, width: p.width || 1, dir: 'INPUT' })),
                  ...(de.outputs || []).map((p) => ({ name: p.name, width: p.width || 1, dir: 'OUTPUT' })),
                ];
              }
            }
          } catch {
            // Non-fatal: continue synthesis even if vector/contract JSON could not parse
          }
        }

        // Determine or auto-generate .vwf waveform file
        let vwfRel = args.vwf_path ? normalizeRelPath(cwd, args.vwf_path) : null;
        if (!vwfRel) {
          const candidateVwf = path.join(cwd, `${top}.vwf`);
          if (!args.regenerate_vwf && fs.existsSync(candidateVwf)) {
            vwfRel = `${top}.vwf`;
          } else if (loadedPorts.length > 0 && loadedVectors.length > 0) {
            const genVwf = generateQuartusVwf(cwd, {
              top,
              ports: loadedPorts,
              vectors: loadedVectors,
              clockDomain: loadedClockDomain,
              outPath: `${top}.vwf`,
            });
            vwfRel = genVwf.vwfRel;
            logs.push(`[VWF Generated] ${vwfRel} (${genVwf.cycles} cycles, ${genVwf.simTimeNs} ns)`);
          }
        }
        if (vwfRel) {
          const vwfAbs = path.isAbsolute(vwfRel) ? vwfRel : path.resolve(cwd, vwfRel);
          if (ensureVwfDataDuration(vwfAbs)) {
            logs.push(`[VWF Header Patched] Added DATA_DURATION to ${vwfRel}`);
          }
        }

        // 3. Emit/update <top>.qpf, <top>.qsf & optional <top>.sdc / DE2 pinout (Cyclone II EP2C35F672C6)
        const proj = generateQuartusProjectFiles(cwd, {
          top,
          files: args.files,
          family,
          device,
          vwfFile: vwfRel,
          clockDomain: loadedClockDomain,
          clockPeriodNs: QUARTUS_DEFAULTS.clockPeriodNs,
          ports: loadedPorts,
        });

        // 4. Run quartus_map synthesis
        const mapRes = await runEdaCommand('quartus_map', [top, '--write_settings_files=off'], {
          cwd,
          timeoutMs: 90000,
          signal: exec?.signal,
        });
        logs.push(mapRes.stdout || '', mapRes.stderr || '');

        // 5. Optionally generate .bsf symbol for top HDL design
        const bsfRel = `${top}.bsf`;
        let bsfGenerated = fs.existsSync(path.join(cwd, bsfRel));
        if (mapRes.ok && args.generate_bsf !== false && !bsfGenerated) {
          const topHdl = proj.designFiles.find((f) => /\.(v|sv|vhd|vhdl)$/i.test(f) && path.posix.basename(f).replace(/\.[^.]+$/, '') === top)
            || proj.designFiles.find((f) => /\.(v|sv|vhd|vhdl)$/i.test(f));
          if (topHdl) {
            const bsfRes = await runEdaCommand('quartus_map', [top, '--write_settings_files=off', `--generate_symbol=${topHdl}`], {
              cwd,
              timeoutMs: 60000,
              signal: exec?.signal,
            });
            bsfGenerated = fs.existsSync(path.join(cwd, bsfRel));
            if (!bsfRes.ok) logs.push(bsfRes.stderr || bsfRes.stdout || '');
          }
        }

        // 6. Run functional simulation via quartus_sim + generate ModelSim GUI netlist when VWF exists
        let simOk = true;
        let vcdOutRel = null;
        let vcdCheck = null;
        const qSim = await resolveEdaTool('quartus_sim');
        if (mapRes.ok && vwfRel && qSim.found) {
          simOk = false;
          const netRes = await runEdaCommand('quartus_map', [top, '--generate_functional_sim_netlist', '--write_settings_files=off'], {
            cwd,
            timeoutMs: 90000,
            signal: exec?.signal,
          });
          logs.push(netRes.stdout || '', netRes.stderr || '');
          if (netRes.ok) {
            const simRes = await runEdaCommand('quartus_sim', [top, '--mode=functional', `--vector_source=${vwfRel}`], {
              cwd,
              timeoutMs: 90000,
              signal: exec?.signal,
            });
            logs.push(simRes.stdout || '', simRes.stderr || '');
            simOk = simRes.ok;

            // Run ModelSim QSim netlist export & VCD conversion concurrently after simulation
            const qEda = await resolveEdaTool('quartus_eda');
            const edaTask = qEda.found
              ? runEdaCommand('quartus_eda', [top, '--functional=on', '--simulation=on', '--tool=modelsim_oem', '--format=verilog', '--write_settings_files=off'], {
                  cwd,
                  timeoutMs: 60000,
                  signal: exec?.signal,
                })
              : Promise.resolve(null);

            const simVecFile = [
              path.join(cwd, 'db', `${top}.sim.cvwf`),
              path.join(cwd, 'output_files', `${top}.sim.vwf`),
              path.join(cwd, vwfRel),
            ].find((p) => fs.existsSync(p));

            const vcdTask = simOk && simVecFile
              ? (async () => {
                  const tclTmp = path.join(os.tmpdir(), `q2_vcd_${process.pid}_${Date.now()}.tcl`);
                  const relIn = normalizeRelPath(cwd, simVecFile);
                  try {
                    fs.writeFileSync(tclTmp, `puts [convert_vector -file "${relIn}" -format vcd]\n`, 'utf8');
                    const vcdRes = await runEdaCommand('quartus_sim', ['-t', tclTmp], { cwd, timeoutMs: 30000, signal: exec?.signal });
                    const vcdStem = path.basename(relIn, path.extname(relIn));
                    const producedVcd = [
                      path.join(path.dirname(simVecFile), `${vcdStem}.vcd`),
                      path.join(cwd, `${vcdStem}.vcd`),
                    ].find((p) => fs.existsSync(p));
                    if (vcdRes.ok && producedVcd) {
                      vcdOutRel = normalizeRelPath(cwd, producedVcd);
                      if (loadedVectors.length > 0 && loadedPorts.length > 0) {
                        vcdCheck = verifyQuartusSimVcdOutputs(fs.readFileSync(producedVcd, 'utf8'), {
                          vectors: loadedVectors,
                          ports: loadedPorts,
                          clockPeriodNs: QUARTUS_DEFAULTS.clockPeriodNs,
                          clockDomain: loadedClockDomain,
                          resetPolarity: loadedResetPolarity,
                        });
                        if (vcdCheck.verified && vcdCheck.mismatches > 0) {
                          simOk = false;
                        }
                      }
                    }
                  } finally {
                    try { fs.rmSync(tclTmp, { force: true }); } catch {}
                  }
                })()
              : Promise.resolve();

            await Promise.all([edaTask, vcdTask]);
          }
        }

        // 7. Optional Fit & Static Timing Analysis
        let fitOk = true;
        if (mapRes.ok && args.run_fitter === true) {
          const fitRes = await runEdaCommand('quartus_fit', [top, '--write_settings_files=off'], {
            cwd,
            timeoutMs: 120000,
            signal: exec?.signal,
          });
          fitOk = fitRes.ok;
          logs.push(fitRes.stdout || '', fitRes.stderr || '');
          if (fitRes.ok) {
            const staRes = await runEdaCommand('quartus_sta', [top], { cwd, timeoutMs: 60000, signal: exec?.signal });
            logs.push(staRes.stdout || '', staRes.stderr || '');
          }
        }

        const combinedLog = logs.filter(Boolean).join('\n');
        const stats = parseQuartusMapReport(cwd, top, combinedLog);
        let vcdDiagnostic = '';
        if (vcdCheck) {
          stats.vcd_check = vcdCheck;
          if (vcdCheck.verified && vcdCheck.mismatches > 0 && vcdCheck.firstMismatch) {
            const fm = vcdCheck.firstMismatch;
            vcdDiagnostic = `ERROR [Quartus Post-Synth VCD Mismatch]: ${vcdCheck.mismatches} output mismatch(es) across ${vcdCheck.checkedCycles} cycle(s). First mismatch at cycle ${fm.cycle} (${fm.timeNs.toFixed(1)}ns) on "${fm.signal}": got=${fm.got}, expected=${fm.expected}.${fm.hasUnknown ? ' (Post-synthesis output is X/Z — check uninitialized feedback loops, missing synthesis keep, or unconnected wires)' : ''}`;
            stats.errors.push(vcdDiagnostic);
            stats.error_count = stats.errors.length;
          } else if (vcdCheck.verified && vcdCheck.mismatches === 0) {
            vcdDiagnostic = `VCD Golden Check: PASS (${vcdCheck.checkedCycles} cycles, 0 mismatches)`;
          }
        }
        const latchFree = stats.latch_count === 0;
        const ok = Boolean(mapRes.ok && latchFree && bdfAuditOk && simOk && fitOk && stats.error_count === 0);

        const qReportPath = path.join(cwd, STATE_DIR, QUARTUS_REPORT_FILE);
        let prevReport = null;
        if (fs.existsSync(qReportPath)) {
          try { prevReport = JSON.parse(fs.readFileSync(qReportPath, 'utf8')); } catch {}
        }
        const compiledAt = new Date().toISOString();
        const prevModules = prevReport?.modules && typeof prevReport.modules === 'object' ? prevReport.modules : {};
        const reportObj = {
          ok,
          backend: 'quartus_13sp1',
          family: stats.family,
          device: stats.device,
          quartus_version: stats.quartus_version,
          top_module: top,
          sim_ok: simOk,
          bdf_audit_ok: bdfAuditOk,
          fit_ran: Boolean(args.run_fitter),
          fit_ok: fitOk,
          artifacts: {
            qpf: proj.qpfRel,
            qsf: proj.qsfRel,
            vwf: vwfRel,
            bsf: bsfGenerated ? bsfRel : null,
            vcd: vcdOutRel,
            summary: stats.summary_path,
            sim_report: stats.sim_report_path,
          },
          stats,
          modules: {
            ...prevModules,
            [top]: {
              ok,
              sim_ok: simOk,
              fit_ran: Boolean(args.run_fitter),
              fit_ok: fitOk,
              artifacts: {
                qpf: proj.qpfRel,
                qsf: proj.qsfRel,
                vwf: vwfRel,
                bsf: bsfGenerated ? bsfRel : null,
                vcd: vcdOutRel,
                summary: stats.summary_path,
                sim_report: stats.sim_report_path,
              },
              stats,
              compiled_at: compiledAt,
            },
          },
          compiled_at: compiledAt,
        };
        atomicWriteFileSync(qReportPath, JSON.stringify(reportObj, null, 2) + '\n');

        const staText = stats.fmax_mhz !== null
          ? `, Fmax=${stats.fmax_mhz}MHz${stats.worst_setup_slack_ns !== null ? ` (Slack=${stats.worst_setup_slack_ns}ns)` : ''}`
          : stats.max_prop_delay_ns !== null
            ? `, MaxDelay=${stats.max_prop_delay_ns}ns`
            : '';

        const summary = [
          `Quartus II 13.0sp1 (${stats.family} ${stats.device}) [${top}]: ok=${ok}, LE=${stats.total_logic_elements}, Comb=${stats.combinational_functions}, Reg=${stats.total_registers}, Pins=${stats.total_pins}, Latches=${stats.latch_count}${staText}`,
          vwfRel ? `Functional VWF Sim (${vwfRel}): ok=${simOk}${stats.sim_coverage ? ` (${stats.sim_coverage})` : ''}` : 'No VWF vector source attached',
          vcdDiagnostic,
          stats.latch_count > 0 ? `ERROR: Inferred ${stats.latch_count} latch(es)! ${stats.latch_warnings.join('; ')}` : '',
          stats.errors.length ? stats.errors.slice(0, 6).join('\n') : '',
          `Saved .spec2rtl/${QUARTUS_REPORT_FILE} + ${proj.qpfRel} / ${proj.qsfRel}`,
        ]
          .filter(Boolean)
          .join('\n')
          .slice(0, 4000);

        return {
          ok,
          available: true,
          backend: 'quartus_13sp1',
          family: stats.family,
          device: stats.device,
          latch_count: stats.latch_count,
          sim_ok: simOk,
          artifacts: reportObj.artifacts,
          stats,
          summary,
        };
        });
      },
    })
  );

  // 13. Composite Parallel 3-Gate + Quartus Closure Tool
  register(
    defineTool({
      name: 'rtl_verify_all',
      description:
        'Run Verilator lint (rtl_lint), Icarus simulation (rtl_sim on tb_* files), Yosys 0-latch synthesis (yosys_synth), and Quartus II Cyclone II compilation+VWF+VCD verification (when applicable) concurrently in ONE call.',
      parameters: {
        top: { type: 'string', required: true, description: 'Target module name to verify' },
        files: {
          type: 'array',
          items: { type: 'string' },
          required: true,
          description: 'Design RTL files (.v/.sv) plus testbench (tb/tb_*.sv); testbenches are auto-routed ONLY to rtl_sim',
        },
        run_quartus: {
          type: 'boolean',
          description: 'Optional override for Quartus II Cyclone II compile+VWF+VCD check (auto-enabled for quartus_cyclone2 standalone/top deliverables)',
        },
        regenerate_vwf: {
          type: 'boolean',
          description: 'Regenerate .vwf from golden vectors when Quartus runs (default: true)',
        },
        run_fitter: {
          type: 'boolean',
          description: 'Run quartus_fit + quartus_sta when Quartus runs (default: false)',
        },
        assertions: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional formal safety assertions verified in parallel via Yosys BMC (Gate 4)',
        },
        formal_depth: {
          type: 'number',
          description: 'Optional BMC depth when formal assertions are evaluated (default: 8)',
        },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const top = String(args.top || '').trim();
        if (!/^[A-Za-z_]\w*$/.test(top)) {
          return { ok: false, available: true, latch_count: null, summary: `Error: Invalid top module name "${args.top}".` };
        }

        const rawFiles = Array.isArray(args.files) ? args.files : [];
        const tbFiles = [];
        const designFiles = [];
        for (const f of rawFiles) {
          const rel = normalizeRelPath(cwd, f);
          if (classifyFileRole(rel) === 'rtl_tb') tbFiles.push(f);
          else designFiles.push(f);
        }
        if (designFiles.length === 0) {
          return {
            ok: false,
            available: true,
            latch_count: null,
            summary: 'Error: files must contain at least one synthesizable design file.',
          };
        }

        const state = loadState(cwd);
        const planObj = readJsonSafe(path.join(cwd, STATE_DIR, PLAN_FILE), null);
        let shouldRunQuartus = false;
        if (typeof args.run_quartus === 'boolean') {
          shouldRunQuartus = args.run_quartus;
        } else if (resolveTargetFlow(state.target_flow) === TARGET_FLOWS.QUARTUS_CYCLONE2) {
          const qMap = await resolveEdaTool('quartus_map');
          if (qMap.found) {
            const isStandalone = Array.isArray(planObj?.standalone_designs) && planObj.standalone_designs.includes(top);
            shouldRunQuartus = top === state.top_module || isStandalone || state.subfunctions.length <= 1;
          }
        }

        const canRunSim = tbFiles.length > 0 || Boolean(loadModuleGoldenSpec(cwd, top));
        const hdlDesignFiles = designFiles.filter((f) => /\.(v|sv|vh|svh)$/i.test(String(f)));
        let effectiveAssertions = (Array.isArray(args.assertions) ? args.assertions : [])
          .map((s) => String(s || '').trim())
          .filter(Boolean);
        if (effectiveAssertions.length === 0) {
          const dictRaw = readJsonSafe(path.join(cwd, STATE_DIR, DICT_FILE), null);
          const dictEntry = normalizeDictionaryEntries(dictRaw).find((e) => e.name === top) || null;
          if (Array.isArray(dictEntry?.assertions) && dictEntry.assertions.length > 0) {
            effectiveAssertions = dictEntry.assertions.map((s) => String(s || '').trim()).filter(Boolean);
          }
        }
        const shouldRunFormal = effectiveAssertions.length > 0 && hdlDesignFiles.length > 0;

        // Phase A (Fast-Fail Static Gate): run Verilator lint (~0.2s) BEFORE launching sim/Yosys/Quartus so syntax/width/unused-wire bugs never burn 60s timeouts
        const lintRes =
          hdlDesignFiles.length > 0
            ? await registeredDefs.get('rtl_lint').execute({ files: designFiles, top }, exec)
            : { ok: true, available: true, backend: 'skipped', summary: '[rtl_lint skipped: non-HDL schematic files]' };

        if (hdlDesignFiles.length > 0 && lintRes && lintRes.available !== false && !lintRes.ok) {
          const fastSummary = [
            `rtl_verify_all (${top}): ok=false, lint=false, sim=false, yosys=false, quartus=true, latches=0 [fast-fail: skipped sim/synth because Verilator lint failed]`,
            `[rtl_lint]\n${lintRes.summary || 'Lint failure'}`,
            '[exit code: 1]',
          ]
            .join('\n')
            .slice(0, 4000);
          return {
            ok: false,
            available: true,
            backend: lintRes.backend || 'wsl',
            latch_count: 0,
            sim_ok: false,
            generated_tb: null,
            gates: {
              lint_ok: false,
              sim_ran: false,
              sim_ok: false,
              yosys_ran: false,
              yosys_ok: false,
              quartus_ran: false,
              quartus_ok: true,
              formal_ran: false,
              formal_ok: true,
            },
            artifacts: null,
            stats: { latch_count: 0 },
            summary: fastSummary,
          };
        }

        // Phase B (Concurrent Closure): lint is clean -> launch simulation, Yosys 0-latch synthesis, optional Quartus, and optional Formal BMC in parallel
        const [simRes, yosysRes, qRes, formalRes] = await Promise.all([
          canRunSim
            ? registeredDefs.get('rtl_sim').execute({ files: [...designFiles, ...tbFiles], top }, exec)
            : Promise.resolve({ ok: true, skipped: true, summary: '[rtl_sim skipped: no tb_* or golden vectors found]' }),
          hdlDesignFiles.length > 0
            ? registeredDefs.get('yosys_synth').execute({ files: hdlDesignFiles, top }, exec)
            : Promise.resolve({ ok: true, skipped: true, latch_count: 0, stats: { latch_count: 0 } }),
          shouldRunQuartus
            ? registeredDefs
                .get('quartus_compile')
                .execute(
                  {
                    top,
                    files: designFiles,
                    regenerate_vwf: args.regenerate_vwf !== false,
                    run_fitter: Boolean(args.run_fitter),
                  },
                  exec
                )
            : Promise.resolve(null),
          shouldRunFormal
            ? registeredDefs
                .get('rtl_formal_check')
                .execute(
                  {
                    top,
                    files: hdlDesignFiles,
                    assertions: effectiveAssertions,
                    depth: Number(args.formal_depth ?? 8),
                  },
                  exec
                )
            : Promise.resolve(null),
        ]);

        const lintOk = Boolean(lintRes?.ok);
        const simRan = Boolean(canRunSim && !simRes?.skipped);
        const generatedTbRel = simRes?.generated_tb || null;
        const simOk = simRan ? Boolean(simRes?.ok) : qRes ? Boolean(qRes.sim_ok) : true;
        const yosysRan = hdlDesignFiles.length > 0;
        const yosysOk = yosysRan ? Boolean(yosysRes?.ok) : true;
        const quartusRan = Boolean(shouldRunQuartus && qRes);
        const quartusOk = quartusRan ? Boolean(qRes?.ok) : true;
        const formalRan = Boolean(shouldRunFormal && formalRes && formalRes.available !== false);
        const formalOk = formalRan ? Boolean(formalRes?.ok) : true;
        const latchCount = Math.max(Number(yosysRes?.latch_count ?? 0), Number(qRes?.latch_count ?? 0));
        const ok = Boolean(lintOk && (!simRan || simOk) && yosysOk && quartusOk && formalOk && latchCount === 0);
        const gates = {
          lint_ok: lintOk,
          sim_ran: simRan,
          sim_ok: simOk,
          yosys_ran: yosysRan,
          yosys_ok: yosysOk,
          quartus_ran: quartusRan,
          quartus_ok: quartusOk,
          formal_ran: formalRan,
          formal_ok: formalOk,
        };
        const stats = quartusRan && qRes?.stats
          ? { ...qRes.stats, logic_depth: yosysRes?.stats?.logic_depth ?? null, comb_loops: yosysRes?.stats?.comb_loops ?? 0 }
          : yosysRes?.stats || { latch_count: latchCount };

        let summary;
        if (ok) {
          summary = [
            `rtl_verify_all (${top}): ok=true, latches=0`,
            `Lint: PASS | Sim: ${simRan ? `PASS${generatedTbRel ? ` (auto ${generatedTbRel})` : ''}` : 'VWF'} | Yosys: ${yosysRan ? `PASS (cells=${yosysRes?.stats?.cells_total ?? 0}, depth=${yosysRes?.stats?.logic_depth ?? 'n/a'}, latches=0)` : 'skipped'}${formalRan ? ` | Formal BMC: PASS (${effectiveAssertions.length} asserts)` : ''}`,
            quartusRan
              ? `Quartus II 13.0sp1 (${qRes.family} ${qRes.device}): PASS (LE=${qRes.stats?.total_logic_elements ?? 0}, Reg=${qRes.stats?.total_registers ?? 0}, Pins=${qRes.stats?.total_pins ?? 0}${qRes.stats?.vcd_check?.verified ? `, VCD=${qRes.stats.vcd_check.checkedCycles}c` : ''})`
              : '',
            '[exit code: 0]',
          ]
            .filter(Boolean)
            .join('\n')
            .slice(0, 4000);
        } else {
          const failParts = [];
          if (!lintOk) failParts.push(`[rtl_lint]\n${lintRes?.summary || 'Lint failure'}`);
          if (simRan && !simOk) failParts.push(`[rtl_sim]\n${simRes?.summary || 'Simulation failure'}`);
          if (yosysRan && !yosysOk) failParts.push(`[yosys_synth]\n${yosysRes?.summary || 'Synthesis failure'}`);
          if (quartusRan && !quartusOk) failParts.push(`[quartus_compile]\n${qRes?.summary || 'Quartus failure'}`);
          if (formalRan && !formalOk) failParts.push(`[rtl_formal_check]\n${formalRes?.summary || 'Formal BMC counterexample'}`);
          summary = [
            `rtl_verify_all (${top}): ok=false, lint=${lintOk}, sim=${simOk}, yosys=${yosysOk}, quartus=${quartusOk}${formalRan ? `, formal=${formalOk}` : ''}, latches=${latchCount}`,
            ...failParts,
            '[exit code: 1]',
          ]
            .filter(Boolean)
            .join('\n')
            .slice(0, 4000);
        }

        return {
          ok,
          available: true,
          backend: quartusRan ? 'quartus_13sp1' : yosysRes?.backend || lintRes?.backend || 'wsl',
          ...(qRes?.family ? { family: qRes.family } : {}),
          ...(qRes?.device ? { device: qRes.device } : {}),
          latch_count: latchCount,
          sim_ok: simOk,
          generated_tb: generatedTbRel,
          ...(simRes?.coi ? { coi: simRes.coi } : {}),
          ...(formalRes?.cex_vectors_path ? { cex_vectors_path: formalRes.cex_vectors_path, cex_vectors_count: formalRes.cex_vectors_count } : {}),
          gates,
          artifacts: qRes?.artifacts || null,
          stats,
          summary,
        };
      },
    })
  );

  // 14. Yosys Formal SAT / Induction Equivalence Checker (`equiv_make` + `equiv_induct`)
  register(
    defineTool({
      name: 'yosys_equiv',
      description:
        'Formally prove equivalence between two RTL modules (gold_top vs gate_top) using Yosys equiv_make + equiv_simple + equiv_induct + equiv_status.',
      parameters: {
        files: { type: 'array', items: { type: 'string' }, required: true, description: 'Verilog/SystemVerilog files containing both gold_top and gate_top' },
        gold_top: { type: 'string', required: true, description: 'Golden reference module name' },
        gate_top: { type: 'string', required: true, description: 'Implementation module name' },
        induct_steps: { type: 'number', description: 'Sequential induction steps (1-32, default: 8)' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const goldTop = String(args.gold_top || '').trim();
        const gateTop = String(args.gate_top || '').trim();
        if (!/^[A-Za-z_]\w*$/.test(goldTop) || !/^[A-Za-z_]\w*$/.test(gateTop)) {
          return { ok: false, available: true, summary: 'Invalid gold_top or gate_top module identifier.' };
        }
        const target = await resolveEdaTool('yosys');
        if (!target.found) {
          return {
            ok: false,
            available: false,
            summary: 'yosys not found on Windows PATH or WSL.',
          };
        }
        const steps = Math.min(32, Math.max(1, Number(args.induct_steps ?? 8)));
        const isWsl = target.backend === 'wsl';
        const readCmds = (args.files || [])
          .map((f) => {
            const p = isWsl && /^[A-Za-z]:[\\/]/.test(f) ? winPathToWsl(f) : String(f).replace(/\\/g, '/');
            return `read_verilog -sv "${p.replace(/"/g, '\\"')}"`;
          })
          .join('; ');
        const script =
          `${readCmds}; hierarchy -top ${goldTop}; proc; flatten; memory -nomap; techmap; opt; design -stash __spec2rtl_gold_stash; ` +
          `${readCmds}; hierarchy -top ${gateTop}; proc; flatten; memory -nomap; techmap; opt; design -copy-from __spec2rtl_gold_stash -as __spec2rtl_gold ${goldTop}; ` +
          `equiv_make __spec2rtl_gold ${gateTop} __spec2rtl_eq; hierarchy -top __spec2rtl_eq; equiv_simple; equiv_induct -seq ${steps}; equiv_status -assert`;
        const res = await runEdaCommand('yosys', ['-p', script], { cwd, timeoutMs: 30000, signal: exec?.signal });
        const rawText = [res.stdout, res.stderr].filter(Boolean).join('\n');
        const foundMatch = rawText.match(/Found\s+(\d+)\s+\$equiv cells/i);
        const provenMatch = rawText.match(/Of those cells\s+(\d+)\s+are proven and\s+(\d+)\s+are unproven/i);
        const equivCells = foundMatch ? Number(foundMatch[1]) : 0;
        const provenCells = provenMatch ? Number(provenMatch[1]) : 0;
        const unprovenCells = provenMatch ? Number(provenMatch[2]) : (res.ok ? 0 : equivCells || 1);
        const provenBanner = /Equivalence successfully proven!/i.test(rawText);
        const ok = Boolean(res.ok && unprovenCells === 0 && (provenBanner || equivCells > 0));

        return {
          ok,
          available: true,
          backend: res.backend,
          equiv_cells: equivCells,
          proven_cells: provenCells,
          unproven_cells: unprovenCells,
          summary: [
            `Yosys Formal Equivalence (${goldTop} vs ${gateTop}): ok=${ok}, equiv_cells=${equivCells}, proven=${provenCells}, unproven=${unprovenCells}`,
            !ok ? rawText.split(/\r?\n/).slice(-12).join('\n') : '',
            `[backend: ${res.backend || 'none'} | exit code: ${ok ? 0 : res.exitCode || 1}]`,
          ]
            .filter(Boolean)
            .join('\n')
            .slice(0, 4000),
        };
      },
    })
  );

  // 15. Zero-Install Yosys Built-in Formal Bounded Model Checker (EzSAT `sat -prove-asserts`)
  register(
    defineTool({
      name: 'rtl_formal_check',
      description:
        'Prove hardware safety invariants mathematically across all possible inputs up to `depth` cycles using Yosys built-in EzSAT (`sat -prove-asserts -set-assumes`). Generates a non-invasive temporary wrapper in os.tmpdir() so rtl/*.sv stays pure Verilog-2001 for Quartus II 13.0sp1. On violation, saves counterexample VCD to .spec2rtl/formal_cex_<top>.vcd.',
      parameters: {
        top: { type: 'string', required: true, description: 'Top RTL module name to verify' },
        files: { type: 'array', items: { type: 'string' }, required: true, description: 'Synthesizable RTL .v/.sv source files (no testbenches)' },
        assertions: { type: 'array', items: { type: 'string' }, description: 'Boolean Verilog invariant expressions that must hold outside reset (e.g. ["q <= 4\'d9", "!(full && empty)"])' },
        assumptions: { type: 'array', items: { type: 'string' }, description: 'Optional input environment assumptions (`assume(...)`)' },
        reset_expr: { type: 'string', description: 'Optional active-reset guard expression (e.g. "!rst_n" or "rst"); pass "" to disable reset masking' },
        depth: { type: 'number', description: 'Sequential BMC unrolling depth in cycles (1-32, default: 10)' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const top = String(args.top || '').trim();
        if (!/^[A-Za-z_]\w*$/.test(top)) {
          return { ok: false, available: true, top, summary: `Error: Invalid top module name "${args.top}".` };
        }
        const target = await resolveEdaTool('yosys');
        if (!target.found) {
          return { ok: false, available: false, top, summary: 'yosys not found on Windows PATH or WSL.' };
        }
        const rawFiles = Array.isArray(args.files) ? args.files.filter(Boolean) : [];
        if (rawFiles.length === 0) {
          return { ok: false, available: true, top, summary: 'Error: files must contain at least one RTL source file.' };
        }
        const assertions = (Array.isArray(args.assertions) ? args.assertions : []).map((s) => String(s || '').trim()).filter(Boolean);
        const assumptions = (Array.isArray(args.assumptions) ? args.assumptions : []).map((s) => String(s || '').trim()).filter(Boolean);
        const depth = Math.min(32, Math.max(1, Number(args.depth ?? 10)));
        const isWsl = target.backend === 'wsl';
        const mapPath = (p) => (isWsl && /^[A-Za-z]:[\\/]/.test(String(p)) ? winPathToWsl(String(p)) : String(p).replace(/\\/g, '/'));

        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtl-formal-'));
        const cexTmp = path.join(tmpDir, 'formal_cex.vcd');
        try {
          const formalFiles = [...rawFiles];
          let formalTop = top;
          let cexIface = null;
          if (assertions.length > 0 || assumptions.length > 0) {
            const iface = resolveFormalModuleInterface(cwd, rawFiles, top);
            cexIface = iface;
            if (!iface || !iface.ports.length) {
              return {
                ok: false,
                available: true,
                top,
                depth,
                summary: `Error: Could not resolve port interface for "${top}" from info_dictionary.json or ANSI Verilog header.`,
              };
            }
            let resetPortName = null;
            let resetGuard = '';
            if (typeof args.reset_expr === 'string') {
              resetGuard = args.reset_expr.trim();
            } else {
              const rstPort = iface.ports.find(
                (p) => p.dir === 'input' && /^(?:rst|rst_n|reset|reset_n|aresetn|s_rst|s_rst_n)$/i.test(p.name)
              );
              if (rstPort) {
                resetPortName = rstPort.name;
                const pol = String(iface.resetPolarity || '').toLowerCase();
                const isLow = pol.includes('active_low') || (!pol.includes('active_high') && /(?:_n$|aresetn)/i.test(rstPort.name));
                resetGuard = isLow ? `!${rstPort.name}` : rstPort.name;
              }
            }
            const portDecls = iface.ports.map((p) => {
              const range = p.width > 1 ? `[${p.width - 1}:0] ` : '';
              return `  ${p.dir === 'output' ? 'output wire' : 'input  wire'} ${range}${p.name}`;
            });
            const portMaps = iface.ports.map((p) => `    .${p.name}(${p.name})`);
            const stmtLines = [];
            for (const expr of assumptions) {
              stmtLines.push(`    assume(${expr});`);
            }
            const unmaskedAsserts = [];
            const maskedAsserts = [];
            for (const expr of assertions) {
              const mentionsReset = resetPortName && new RegExp(`\\b${resetPortName}\\b`).test(expr);
              if (!resetGuard || mentionsReset) unmaskedAsserts.push(expr);
              else maskedAsserts.push(expr);
            }
            for (const expr of unmaskedAsserts) {
              stmtLines.push(`    assert(${expr});`);
            }
            if (maskedAsserts.length > 0) {
              stmtLines.push(`    if (!(${resetGuard})) begin`);
              for (const expr of maskedAsserts) {
                stmtLines.push(`      assert(${expr});`);
              }
              stmtLines.push('    end');
            }
            const wrapSv = path.join(tmpDir, `__spec2rtl_formal_wrap_${top}.sv`);
            const wrapCode = [
              `module __spec2rtl_formal_wrap_${top} (`,
              portDecls.join(',\n'),
              ');',
              `  ${top} dut (`,
              portMaps.join(',\n'),
              '  );',
              '  always @(*) begin',
              ...stmtLines,
              '  end',
              'endmodule',
              '',
            ].join('\n');
            fs.writeFileSync(wrapSv, wrapCode, 'utf8');
            formalFiles.push(wrapSv);
            formalTop = `__spec2rtl_formal_wrap_${top}`;
          }

          const readCmds = formalFiles.map((f) => `read_verilog -sv -formal "${mapPath(f).replace(/"/g, '\\"')}"`).join('; ');
          const cexForYosys = mapPath(cexTmp).replace(/"/g, '\\"');
          const script =
            `${readCmds}; prep -top ${formalTop} -flatten; async2sync; ` +
            `sat -verify-no-timeout -timeout 15 -seq ${depth} -prove-asserts -set-assumes -set-init-zero -show-ports -show-regs -dump_vcd "${cexForYosys}"`;

          const res = await runEdaCommand('yosys', ['-p', script], { cwd, timeoutMs: 25000, signal: exec?.signal });
          const rawText = [res.stdout, res.stderr].filter(Boolean).join('\n');
          const timedOut = Boolean(res.killed || (!res.ok && /\b(?:SAT\s+solving\s+timed\s+out|Proof\s+timed\s+out|Solver\s+timed\s+out|TIMED\s+OUT)\b/i.test(rawText)));
          const proven = Boolean(
            res.ok &&
              !timedOut &&
              /(?:SAT proof finished - no model found:\s*SUCCESS!|SUCCESS!\s*Proof succeeded!|Q\.E\.D\.)/i.test(rawText)
          );

          let cexVcdRel = null;
          let cexMarkdown = '';
          let cexFailCycle = null;
          let cexVectorsRel = null;
          let cexVectorsCount = 0;
          if (!proven && fs.existsSync(cexTmp)) {
            const vcdText = fs.readFileSync(cexTmp, 'utf8');
            if (vcdText.trim().length > 0) {
              ensureSpec2RtlDir(cwd);
              cexVcdRel = `${STATE_DIR}/formal_cex_${top}.vcd`;
              atomicWriteFileSync(path.join(cwd, cexVcdRel), vcdText);
              const parsed = inspectVcdDelta(vcdText, { beforeCycles: 5, afterCycles: 2 });
              if (parsed?.ok && parsed.markdown) {
                cexMarkdown = parsed.markdown.slice(0, 1200);
                cexFailCycle = parsed.failCycle ?? null;
              }
              // Counterexample-to-Vector: extract concrete failing input stimulus for regression replay
              const activeIface = cexIface || resolveFormalModuleInterface(cwd, rawFiles, top);
              if (activeIface?.ports?.length > 0) {
                const { signals, events } = parseVcdSparse(vcdText);
                const cleanSig = (n) => String(n || '').replace(/^\\/, '').replace(/\s*\[\d+(?::\d+)?\]\s*$/, '').trim();
                const sortedSigs = [...signals.values()].sort((a, b) => a.fullName.length - b.fullName.length);
                const sigByPort = new Map();
                for (const p of activeIface.ports) {
                  const matched = sortedSigs.find((s) => {
                    const sn = cleanSig(s.name);
                    return sn === p.name || sn.endsWith(`.${p.name}`);
                  });
                  if (matched) sigByPort.set(p.name, matched);
                }
                if (sigByPort.size > 0 && events.length > 0) {
                  const live = new Map();
                  const cexVectors = [];
                  const maxSteps = Math.min(events.length, depth + 2);
                  for (let ei = 0; ei < maxSteps; ei++) {
                    const ev = events[ei];
                    for (const [id, val] of ev.changes) live.set(id, val);
                    const inputs = {};
                    const observedOutputs = {};
                    for (const p of activeIface.ports) {
                      const sig = sigByPort.get(p.name);
                      if (!sig) continue;
                      const rawBits = String(live.get(sig.id) ?? '0').replace(/[^01]/gi, '0');
                      const w = Math.max(1, Number(p.width || sig.width || 1));
                      const cleanBits = rawBits.slice(-w).padStart(w, '0');
                      const val = w <= 31 ? Number(BigInt(`0b${cleanBits}`)) : `0x${BigInt(`0b${cleanBits}`).toString(16)}`;
                      if (p.dir === 'output') observedOutputs[p.name] = val;
                      else inputs[p.name] = val;
                    }
                    cexVectors.push({
                      cycle: ei,
                      time: ev.time,
                      source: 'formal_cex',
                      inputs,
                      observed_outputs: observedOutputs,
                    });
                  }
                  if (cexVectors.length > 0) {
                    cexVectorsRel = `${STATE_DIR}/golden/${top}_cex_vectors.json`;
                    atomicWriteFileSync(
                      path.join(cwd, cexVectorsRel),
                      JSON.stringify(
                        {
                          top,
                          source: 'rtl_formal_check',
                          depth,
                          assertions,
                          fail_cycle: cexFailCycle ?? Math.max(0, cexVectors.length - 1),
                          vectors: cexVectors,
                        },
                        null,
                        2
                      ) + '\n'
                    );
                    cexVectorsCount = cexVectors.length;
                  }
                }
              }
            }
          }

          const summary = [
            `Yosys Formal BMC (${top}, depth=${depth}, assertions=${assertions.length || 'embedded'}): ok=${proven}, proven=${proven}${timedOut ? ', timed_out=true' : ''}`,
            proven ? 'Q.E.D. — All assertions proved hold across every input sequence within bounded depth.' : '',
            cexVcdRel ? `[Counterexample VCD saved: ${cexVcdRel}]` : '',
            cexVectorsRel ? `[CEX Micro-Test Vectors exported: ${cexVectorsRel} (${cexVectorsCount} cycles)]` : '',
            cexMarkdown,
            !proven && !cexMarkdown ? rawText.split(/\r?\n/).slice(-14).join('\n') : '',
            `[backend: ${res.backend || 'none'} | exit code: ${proven ? 0 : res.exitCode || 1}]`,
          ]
            .filter(Boolean)
            .join('\n')
            .slice(0, 4000);

          return {
            ok: proven,
            proven,
            timed_out: timedOut,
            available: true,
            backend: res.backend,
            top,
            depth,
            assertions_count: assertions.length,
            cex_vcd: cexVcdRel,
            cex_fail_cycle: cexFailCycle,
            cex_markdown: cexMarkdown,
            cex_vectors_path: cexVectorsRel,
            cex_vectors_count: cexVectorsCount,
            summary,
          };
        } finally {
          try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 }); } catch {}
        }
      },
    })
  );

  // 16. MAGE Best-of-k Candidate Tournament Ranker & Atomic Winner Promoter
  register(
    defineTool({
      name: 'rtl_rank_candidates',
      description:
        'MAGE Best-of-k RTL Tournament: evaluate 2-4 candidate implementations of `top` across rtl_lint, rtl_sim (Golden Oracle), yosys_synth (0-latch, logic_depth, cells), and optional rtl_formal_check; rank deterministically and optionally atomically promote the winning candidate to `promote_to`.',
      parameters: {
        top: { type: 'string', required: true, description: 'Top module name implemented by every candidate' },
        candidates: { type: 'array', items: { type: 'string' }, required: true, description: '2-4 candidate RTL file paths (e.g. ["rtl/alu_c1.sv", "rtl/alu_c2.sv"])' },
        dep_files: { type: 'array', items: { type: 'string' }, description: 'Optional shared submodule dependency files' },
        tb_files: { type: 'array', items: { type: 'string' }, description: 'Optional explicit testbench files (auto-uses Golden Oracle when omitted)' },
        promote_to: { type: 'string', description: 'Optional relative destination path inside workspace (e.g. "rtl/alu.sv") to atomically promote the winning candidate if passAll=true' },
        assertions: { type: 'array', items: { type: 'string' }, description: 'Optional formal safety invariants evaluated via rtl_formal_check' },
        formal_depth: { type: 'number', description: 'Optional BMC depth for formal assertions (default: 8)' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => [{ type: 'text', text: val.summary || JSON.stringify(val) }],
        presentationMeta: (_args, val) => toJsonSafe(val),
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const cwd = await getCwd(exec);
        const top = String(args.top || '').trim();
        if (!/^[A-Za-z_]\w*$/.test(top)) {
          return { ok: false, top, summary: `Error: Invalid top module name "${args.top}".` };
        }
        const candList = (Array.isArray(args.candidates) ? args.candidates : [])
          .map((c) => String(c || '').trim())
          .filter(Boolean)
          .slice(0, 4);
        if (candList.length < 1) {
          return { ok: false, top, summary: 'Error: candidates must contain 1-4 RTL candidate file paths.' };
        }
        const depFiles = (Array.isArray(args.dep_files) ? args.dep_files : []).filter(Boolean);
        const tbFiles = (Array.isArray(args.tb_files) ? args.tb_files : []).filter(Boolean);
        const assertions = (Array.isArray(args.assertions) ? args.assertions : []).map((s) => String(s || '').trim()).filter(Boolean);
        const canRunSim = tbFiles.length > 0 || Boolean(loadModuleGoldenSpec(cwd, top));

        const evaluateOne = async (candFile) => {
          const absCand = path.isAbsolute(candFile) ? path.resolve(candFile) : path.resolve(cwd, candFile);
          if (!fs.existsSync(absCand)) {
            return {
              file: candFile,
              exists: false,
              passAll: false,
              lint_ok: false,
              sim_ran: false,
              sim_ok: false,
              yosys_ok: false,
              formal_ran: false,
              formal_ok: false,
              latch_count: null,
              comb_loops: null,
              logic_depth: null,
              cells_total: null,
              dff_count: null,
              error: `Candidate file not found: ${candFile}`,
            };
          }
          const designFiles = [...depFiles, candFile];
          const lintRes = await registeredDefs.get('rtl_lint').execute({ files: designFiles, top }, exec);
          const lintOk = Boolean(lintRes?.ok);
          if (!lintOk) {
            return {
              file: candFile,
              exists: true,
              passAll: false,
              lint_ok: false,
              sim_ran: false,
              sim_ok: false,
              yosys_ok: false,
              formal_ran: false,
              formal_ok: false,
              latch_count: null,
              comb_loops: null,
              logic_depth: null,
              cells_total: null,
              dff_count: null,
              error: String(lintRes?.summary || 'Lint failed').slice(0, 240),
            };
          }
          const [simRes, yosysRes, formalRes] = await Promise.all([
            canRunSim
              ? registeredDefs.get('rtl_sim').execute({ files: [...designFiles, ...tbFiles], top }, exec)
              : Promise.resolve({ skipped: true, ok: true }),
            registeredDefs.get('yosys_synth').execute({ files: designFiles, top }, exec),
            assertions.length > 0
              ? registeredDefs.get('rtl_formal_check').execute({ top, files: designFiles, assertions, depth: args.formal_depth ?? 8 }, exec)
              : Promise.resolve({ skipped: true, ok: true }),
          ]);
          const simRan = canRunSim && !simRes?.skipped;
          const simOk = simRan ? Boolean(simRes?.ok) : true;
          const yosysOk = Boolean(yosysRes?.ok);
          const latchCount = yosysRes?.latch_count ?? yosysRes?.stats?.latch_count ?? null;
          const combLoops = yosysRes?.comb_loops ?? yosysRes?.stats?.comb_loops ?? 0;
          const logicDepth = yosysRes?.logic_depth ?? yosysRes?.stats?.logic_depth ?? null;
          const cellsTotal = yosysRes?.stats?.cells_total ?? null;
          const dffCount = yosysRes?.stats?.dff_count ?? null;
          const formalRan = assertions.length > 0 && !formalRes?.skipped;
          const formalOk = formalRan ? Boolean(formalRes?.ok) : true;
          const latchFree = Boolean(yosysOk && latchCount === 0 && combLoops === 0);
          const passAll = Boolean(lintOk && (!simRan || simOk) && latchFree && (!formalRan || formalOk));
          return {
            file: candFile,
            exists: true,
            passAll,
            latchFree,
            lint_ok: lintOk,
            sim_ran: simRan,
            sim_ok: simOk,
            yosys_ok: yosysOk,
            formal_ran: formalRan,
            formal_ok: formalOk,
            latch_count: latchCount,
            comb_loops: combLoops,
            logic_depth: logicDepth,
            cells_total: cellsTotal,
            dff_count: dffCount,
            error: passAll ? null : [
              !simOk ? `sim: ${String(simRes?.summary || '').slice(0, 140)}` : '',
              !latchFree ? `yosys: ${String(yosysRes?.summary || '').slice(0, 140)}` : '',
              !formalOk ? `formal: ${String(formalRes?.summary || '').slice(0, 140)}` : '',
            ].filter(Boolean).join(' | '),
          };
        };

        // Evaluate sequentially to prevent auto-TB / sim VCD filename collisions inside the same workspace
        const evaluated = [];
        for (const cand of candList) {
          evaluated.push(await evaluateOne(cand));
        }

        const numOrInf = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : Number.POSITIVE_INFINITY);
        const ranked = [...evaluated].sort((a, b) => {
          if (Boolean(b.passAll) !== Boolean(a.passAll)) return b.passAll ? 1 : -1;
          if (Boolean(b.latchFree) !== Boolean(a.latchFree)) return b.latchFree ? 1 : -1;
          if (Boolean(b.formal_ok) !== Boolean(a.formal_ok)) return b.formal_ok ? 1 : -1;
          if (Boolean(b.sim_ok) !== Boolean(a.sim_ok)) return b.sim_ok ? 1 : -1;
          if (Boolean(b.lint_ok) !== Boolean(a.lint_ok)) return b.lint_ok ? 1 : -1;
          const depthDiff = numOrInf(a.logic_depth) - numOrInf(b.logic_depth);
          if (depthDiff !== 0) return depthDiff;
          return numOrInf(a.cells_total) - numOrInf(b.cells_total);
        });

        const winner = ranked[0] || null;
        let promoted = null;
        if (args.promote_to && winner?.passAll) {
          const destAbs = path.isAbsolute(args.promote_to) ? path.resolve(args.promote_to) : path.resolve(cwd, args.promote_to);
          const relCheck = path.relative(path.resolve(cwd), destAbs);
          if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
            return { ok: false, top, winner, leaderboard: ranked, summary: `Error: promote_to must stay inside workspace: ${args.promote_to}` };
          }
          const srcAbs = path.isAbsolute(winner.file) ? path.resolve(winner.file) : path.resolve(cwd, winner.file);
          if (path.resolve(srcAbs) !== path.resolve(destAbs)) {
            atomicWriteFileSync(destAbs, fs.readFileSync(srcAbs, 'utf8'));
          }
          promoted = normalizeRelPath(cwd, destAbs);
        }

        const rows = ranked.map((r, idx) =>
          `#${idx + 1} ${r.file} | passAll=${r.passAll} | lint=${r.lint_ok} sim=${r.sim_ran ? r.sim_ok : 'skip'} yosys=${r.yosys_ok}(lat=${r.latch_count ?? '?'}) formal=${r.formal_ran ? r.formal_ok : 'skip'} | depth=${r.logic_depth ?? 'n/a'} cells=${r.cells_total ?? 'n/a'}`
        );

        return {
          ok: Boolean(winner?.passAll),
          top,
          winner,
          promoted,
          leaderboard: ranked,
          summary: [
            `Best-of-${ranked.length} Tournament (${top}): ok=${Boolean(winner?.passAll)}${promoted ? `, promoted=${promoted}` : ''}`,
            ...rows,
          ].join('\n').slice(0, 4000),
        };
      },
    })
  );
}
