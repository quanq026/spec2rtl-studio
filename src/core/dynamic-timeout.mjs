/**
 * Smart Multi-Scenario Dynamic Timeout Engine for Spec2RTL Studio (`spec2rtl-studio`).
 *
 * Replaces rigid wall-clock timeouts with a hardware-aware, progress-driven watchdog
 * covering 7 runtime scenarios with zero benchmark-specific rules:
 *   1. Pre-Stage-1 Startup Window
 *   2. Post-Stage-1 Complexity-Adaptive Budget (module count, waves, width, FSM, flow, spec size)
 *   3. One-Time Monotonic Milestone Lease Renewal (anti-infinite-loop)
 *   4. Last-Mile Grace ("Overtime" for in-flight EDA tools or fresh unverified RTL edits)
 *   5. True Dead-Hang / Zombie Detection (combined stream + disk + streaming heartbeat liveness)
 *   6. Identical-Error Spin-Loop & Settled Human-Escalation Early Stop
 *   7. Post-COMPLETED Harvest Settle (never falsely mark an already-completed run as timed out)
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  STATE_DIR,
  DICT_FILE,
  INGEST_FILE,
  TRACE_FILE,
  DECISIONS_FILE,
  PHASES,
  TARGET_FLOWS,
  readJsonSafe,
  loadState,
  normalizeDictionaryEntries,
  resolveTargetFlow,
} from './engine.mjs';
import { normalizeClockDomain } from './quartus-project.mjs';
import { USAGE_FILE } from './cost-tracker.mjs';

const KITCHEN_ACTIVITY_FILE = 'kitchen_activity.json';

export const VERIFICATION_TOOLS = new Set([
  'rtl_verify_all',
  'rtl_sim',
  'yosys_synth',
  'quartus_compile',
  'python_golden_test',
  'spec_verify',
]);

export const RTL_VERIFY_POST_TOOLS = new Set([
  'rtl_verify_all',
  'rtl_sim',
  'yosys_synth',
  'quartus_compile',
]);

/**
 * Normalize an EDA/tool error excerpt into a stable signature for identical-error spin detection.
 * Strips ephemeral temp paths and ISO timestamps while keeping exact file/line/signal context.
 */
export function normalizeErrorSignature(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s
    .toLowerCase()
    .replace(/\d{4}-\d{2}-\d{2}t\d{2}:\d{2}:\d{2}(?:\.\d+)?z/g, '<ts>')
    .replace(/[a-z]:[\\/][^\s"']*?[\\/](?:rtl-sim|rtl-cpp|tmp)-[a-z0-9_-]+/gi, '<tmp>')
    .replace(/\/(?:tmp|mnt\/[a-z]\/users\/[^/\s]+\/appdata\/local\/temp)\/rtl-(?:sim|cpp)-[a-z0-9_-]+/gi, '<tmp>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

/**
 * Compute a complexity-adaptive run budget (seconds) strictly from universal Stage-1 hardware metadata.
 */
export function computeComplexityBudgetSec({
  state = null,
  dictionaryEntries = [],
  ingestedSpec = null,
  minBudgetSec = 420,
  hardMaxSec = 2880,
} = {}) {
  const subs = Array.isArray(state?.subfunctions) ? state.subfunctions : [];
  const entries = Array.isArray(dictionaryEntries) ? dictionaryEntries : [];
  const entryByName = new Map(entries.map((e) => [String(e?.name || ''), e]));

  let sec = 480;

  // 1. Module count (capped at 6) + Wave depth
  const modCount = Math.min(6, Math.max(1, subs.length || entries.length || 1));
  sec += 180 * modCount;

  const maxWave = subs.reduce((mx, s) => Math.max(mx, Number(s?.wave ?? 0)), 0);
  sec += 120 * Math.max(0, maxWave);

  // 2. Max port width + iterative/sequential datapath count
  let globalMaxWidth = 0;
  let iterativeCount = 0;

  const toPortList = (arr) =>
    (Array.isArray(arr) ? arr : [])
      .map((p) =>
        typeof p === 'string'
          ? { name: p.split(/[:\s]/)[0].trim(), width: 1 }
          : { name: String(p?.name || '').trim(), width: Math.max(1, Number(p?.width || 1)) }
      )
      .filter((p) => p.name);

  const inspectedNames = new Set();
  const evaluateModule = (name, sf, de) => {
    const ins = toPortList(de?.inputs);
    const outs = toPortList(de?.outputs);
    let modMaxWidth = 0;
    for (const p of [...ins, ...outs]) {
      if (p.width > modMaxWidth) modMaxWidth = p.width;
      if (p.width > globalMaxWidth) globalMaxWidth = p.width;
    }
    const normClk = de ? normalizeClockDomain(de.clock_domain, de.inputs) : null;
    const isClocked = Boolean(normClk && !/^(?:combinational|comb|none|async)$/i.test(normClk));
    const hasStartBusyDone =
      ins.some((p) => p.name === 'start') &&
      outs.some((p) => p.name === 'busy') &&
      outs.some((p) => p.name === 'done');
    const isIterativeProfile = ['pipeline_datapath', 'fsm_control'].includes(String(sf?.arch_profile || ''));
    if (isClocked && modMaxWidth >= 16 && (hasStartBusyDone || isIterativeProfile)) {
      iterativeCount += 1;
    }
    inspectedNames.add(name);
  };

  for (const sf of subs) {
    evaluateModule(sf.name, sf, entryByName.get(sf.name) || null);
  }
  for (const de of entries) {
    const name = String(de?.name || '');
    if (name && !inspectedNames.has(name)) {
      evaluateModule(name, null, de);
    }
  }

  if (globalMaxWidth >= 256) sec += 240;
  else if (globalMaxWidth >= 64) sec += 120;

  sec += Math.min(720, 360 * iterativeCount);

  // 3. Target flow overhead (Quartus Cyclone II compile/VWF/VCD or Dual C++ + SV)
  const flow = resolveTargetFlow(state?.target_flow);
  if (flow === TARGET_FLOWS.QUARTUS_CYCLONE2 || flow === TARGET_FLOWS.DUAL) {
    sec += 240;
  }

  // 4. Large spec document overhead
  if (Number(ingestedSpec?.char_count || 0) >= 50000) {
    sec += 120;
  }

  const floor = Math.max(120, Number(minBudgetSec || 420));
  const ceil = Math.max(floor, Number(hardMaxSec || 2880));
  return Math.max(floor, Math.min(ceil, Math.round(sec)));
}

function safeStatMtimeMs(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return 0;
    return fs.statSync(filePath).mtimeMs || 0;
  } catch {
    return 0;
  }
}

function readTraceTail(tracePath, limit = 50) {
  if (!tracePath || !fs.existsSync(tracePath)) return [];
  try {
    const lines = fs.readFileSync(tracePath, 'utf8').split(/\r?\n/).filter(Boolean);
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

function scanLatestRtlMtimeMs(cwd) {
  let latest = 0;
  const checkDir = (dirPath, allowSubExtensions) => {
    if (!fs.existsSync(dirPath)) return;
    try {
      for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        if (!allowSubExtensions.test(entry.name)) continue;
        const mt = safeStatMtimeMs(path.join(dirPath, entry.name));
        if (mt > latest) latest = mt;
      }
    } catch {
      // Ignore transient filesystem races
    }
  };
  checkDir(path.join(cwd, 'rtl'), /\.(?:sv|v|vh|svh)$/i);
  checkDir(cwd, /\.(?:sv|v|bdf)$/i);
  return latest;
}

/**
 * Collect a non-throwing workspace telemetry snapshot for dynamic watchdog evaluation.
 */
export function inspectWorkspaceWatchdogSnapshot(cwd, nowMs = Date.now()) {
  const specDir = path.join(cwd, STATE_DIR);
  const state = loadState(cwd);
  const dictRaw = readJsonSafe(path.join(specDir, DICT_FILE), null);
  const dictionaryEntries = dictRaw ? normalizeDictionaryEntries(dictRaw) : [];
  const ingestedSpec = readJsonSafe(path.join(specDir, INGEST_FILE), null);
  const kitchen = readJsonSafe(path.join(specDir, KITCHEN_ACTIVITY_FILE), null);
  const traceTail = readTraceTail(path.join(specDir, TRACE_FILE), 60);

  let latestArtifactMtimeMs = 0;
  for (const rel of ['state.json', TRACE_FILE, USAGE_FILE, DECISIONS_FILE, KITCHEN_ACTIVITY_FILE]) {
    const mt = safeStatMtimeMs(path.join(specDir, rel));
    if (mt > latestArtifactMtimeMs) latestArtifactMtimeMs = mt;
  }

  let inFlightTool = null;
  if (kitchen?.stations && typeof kitchen.stations === 'object') {
    for (const st of Object.values(kitchen.stations)) {
      if (!Array.isArray(st?.toolCalls)) continue;
      for (let i = st.toolCalls.length - 1; i >= 0; i--) {
        const tc = st.toolCalls[i];
        if (!tc || tc.status !== 'running' || !VERIFICATION_TOOLS.has(tc.tool)) continue;
        const startedAt = Number(tc.startedAt || (tc.ts ? new Date(tc.ts).getTime() : 0));
        if (startedAt > 0 && nowMs - startedAt <= 150_000) {
          if (!inFlightTool || startedAt > inFlightTool.startedAt) {
            inFlightTool = { tool: tc.tool, startedAt, source: 'kitchen_activity' };
          }
        }
      }
    }
  }

  // Also check trace.jsonl tail for unmatched PreToolUse of a verification tool & latest RTL verify PostToolUse
  let latestVerifyPostMs = 0;
  const openPreByTool = new Map();
  for (const ev of traceTail) {
    const evTs = ev?.ts ? new Date(ev.ts).getTime() : 0;
    const tName = String(ev?.toolName || '');
    if (ev?.event === 'PreToolUse' && VERIFICATION_TOOLS.has(tName)) {
      openPreByTool.set(tName, evTs);
    } else if (ev?.event === 'PostToolUse') {
      if (openPreByTool.has(tName)) openPreByTool.delete(tName);
      if (RTL_VERIFY_POST_TOOLS.has(tName) && evTs > latestVerifyPostMs) {
        latestVerifyPostMs = evTs;
      }
    }
  }
  if (!inFlightTool && openPreByTool.size > 0) {
    for (const [tool, startedAt] of openPreByTool.entries()) {
      if (startedAt > 0 && nowMs - startedAt <= 150_000) {
        if (!inFlightTool || startedAt > inFlightTool.startedAt) {
          inFlightTool = { tool, startedAt, source: 'trace' };
        }
      }
    }
  }

  const latestRtlMtimeMs = scanLatestRtlMtimeMs(cwd);

  return {
    state,
    dictionaryEntries,
    ingestedSpec,
    latestArtifactMtimeMs,
    latestRtlMtimeMs,
    latestVerifyPostMs,
    inFlightTool,
  };
}

/**
 * Create a mutable pure tracker object for `evaluateWatchdogTick` (unit-testable without timers).
 */
export function createWatchdogTracker({
  startedAtMs = Date.now(),
  baseTimeoutSec = 1800,
  maxTimeoutSec = 0,
  minBudgetSec = 240,
  idleStallSec = 420,
  spinSameErrorLimit = 6,
  maxGraceGrants = 2,
  milestoneHeadroomSec = 480,
  completedSettleSec = 45,
  awaitingHumanSettleSec = 45,
} = {}) {
  const safeBase = Math.max(120, Number(baseTimeoutSec || 1800));
  const hardMaxSec =
    Number(maxTimeoutSec) > 0
      ? Math.max(safeBase, Math.round(Number(maxTimeoutSec)))
      : Math.max(Math.round(safeBase * 1.6), 2700);
  const initialBudgetSec = Math.max(
    Math.min(minBudgetSec, safeBase),
    Math.min(safeBase, 900, hardMaxSec)
  );

  return {
    startedAtMs,
    baseTimeoutSec: safeBase,
    hardMaxSec,
    minBudgetSec: Math.min(minBudgetSec, safeBase),
    initialBudgetSec,
    complexityBudgetSec: null,
    currentBudgetSec: initialBudgetSec,
    idleStallSec: Math.max(60, Number(idleStallSec || 420)),
    spinSameErrorLimit: Math.max(3, Number(spinSameErrorLimit || 6)),
    maxGraceGrants: Math.max(0, Number(maxGraceGrants ?? 2)),
    milestoneHeadroomSec: Math.max(60, Number(milestoneHeadroomSec || 480)),
    completedSettleSec: Math.max(5, Number(completedSettleSec || 45)),
    awaitingHumanSettleSec: Math.max(5, Number(awaitingHumanSettleSec || 45)),
    graceGrants: 0,
    unlockedMilestones: new Set(),
    extensionLog: [],
    lastStreamChunkMs: startedAtMs,
    lastLivenessMs: startedAtMs,
    completedFirstSeenMs: null,
    awaitingHumanFirstSeenMs: null,
    lastObservedFailCount: 0,
    lastSpinSignature: '',
    spinSameErrorStreak: 0,
    terminated: false,
    timedOut: false,
    terminationReason: null,
  };
}

/**
 * Pure single-tick watchdog evaluator over a workspace snapshot.
 * Mutates `tracker` deterministically and returns `{ shouldStop, timedOut, reason, extended, extensionReason }`.
 */
export function evaluateWatchdogTick(tracker, snapshot, nowMs = Date.now()) {
  if (tracker.terminated) {
    return {
      shouldStop: false,
      timedOut: tracker.timedOut,
      reason: tracker.terminationReason,
      extended: false,
      extensionReason: null,
    };
  }

  const state = snapshot?.state || {};
  const elapsedSec = Math.max(0, (nowMs - tracker.startedAtMs) / 1000);
  const inFlightTool = snapshot?.inFlightTool || null;

  // Update liveness timestamp across stream, workspace telemetry, RTL writes, and active EDA tools
  const candidates = [
    tracker.lastLivenessMs,
    tracker.lastStreamChunkMs,
    Number(snapshot?.latestArtifactMtimeMs || 0),
    Number(snapshot?.latestRtlMtimeMs || 0),
  ];
  if (inFlightTool && nowMs - inFlightTool.startedAt <= 150_000) {
    candidates.push(nowMs);
  }
  tracker.lastLivenessMs = Math.max(...candidates);

  let extended = false;
  let extensionReason = null;

  // Scenario 2 & 3: Monotonic One-Time Milestone Unlock & Complexity Budget Adoption
  const newMilestones = [];
  const tryUnlock = (key) => {
    if (!tracker.unlockedMilestones.has(key)) {
      tracker.unlockedMilestones.add(key);
      newMilestones.push(key);
    }
  };

  if (state?.artifacts?.ingested_ready) tryUnlock('stage0:ingested');
  if (state?.contract_locked) tryUnlock('stage1:contract_locked');
  for (const sf of Array.isArray(state?.subfunctions) ? state.subfunctions : []) {
    if (!sf?.name) continue;
    if (sf.pseudocode_verified) tryUnlock(`pseudo:${sf.name}`);
    if (sf.python_verified) tryUnlock(`python:${sf.name}`);
    if (sf.lint_clean) tryUnlock(`lint:${sf.name}`);
    if (sf.synth_clean && Number(sf.latch_count ?? 0) === 0) tryUnlock(`synth0:${sf.name}`);
    if (sf.sv_verified) tryUnlock(`sim:${sf.name}`);
    if (sf.quartus_verified) tryUnlock(`quartus:${sf.name}`);
  }

  if (state?.contract_locked && tracker.complexityBudgetSec === null) {
    const computed = computeComplexityBudgetSec({
      state,
      dictionaryEntries: snapshot?.dictionaryEntries || [],
      ingestedSpec: snapshot?.ingestedSpec || null,
      minBudgetSec: Math.max(tracker.minBudgetSec, 420),
      hardMaxSec: tracker.hardMaxSec,
    });
    tracker.complexityBudgetSec = computed;
    if (computed > tracker.currentBudgetSec) {
      tracker.currentBudgetSec = Math.min(tracker.hardMaxSec, computed);
      extended = true;
      extensionReason = `stage1_complexity_budget(${computed}s)`;
      tracker.extensionLog.push({
        atSec: Number(elapsedSec.toFixed(1)),
        reason: extensionReason,
        newBudgetSec: tracker.currentBudgetSec,
      });
    }
  }

  if (newMilestones.length > 0) {
    // New genuine milestone resets identical-error spin streak
    tracker.spinSameErrorStreak = 0;
    tracker.lastSpinSignature = '';

    const desiredBudget = Math.min(
      tracker.hardMaxSec,
      Math.ceil(elapsedSec + tracker.milestoneHeadroomSec)
    );
    if (desiredBudget > tracker.currentBudgetSec) {
      tracker.currentBudgetSec = desiredBudget;
      extended = true;
      extensionReason = `milestone_lease(${newMilestones.join(',')})`;
      tracker.extensionLog.push({
        atSec: Number(elapsedSec.toFixed(1)),
        reason: extensionReason,
        newBudgetSec: tracker.currentBudgetSec,
      });
    }
  }

  // Scenario 7: Post-COMPLETED Harvest Settle (never falsely mark completed run as timed out)
  if (state?.phase === PHASES.COMPLETED) {
    if (tracker.completedFirstSeenMs === null) {
      tracker.completedFirstSeenMs = nowMs;
    }
    const sinceCompletedMs = nowMs - tracker.completedFirstSeenMs;
    const sinceStreamMs = nowMs - tracker.lastStreamChunkMs;
    if (!inFlightTool && sinceCompletedMs >= tracker.completedSettleSec * 1000 && sinceStreamMs >= 10_000) {
      tracker.terminated = true;
      tracker.timedOut = false;
      tracker.terminationReason = 'COMPLETED_SETTLE_HARVEST';
      return { shouldStop: true, timedOut: false, reason: 'COMPLETED_SETTLE_HARVEST', extended, extensionReason };
    }
    // While COMPLETED is settling, never kill for timeout
    return { shouldStop: false, timedOut: false, reason: null, extended, extensionReason };
  } else {
    tracker.completedFirstSeenMs = null;
  }

  // Scenario 6b: Settled Human Escalation (`awaiting_human === true`)
  if (state?.reflection?.awaiting_human === true) {
    if (tracker.awaitingHumanFirstSeenMs === null) {
      tracker.awaitingHumanFirstSeenMs = nowMs;
    }
    const sinceAwaitMs = nowMs - tracker.awaitingHumanFirstSeenMs;
    const sinceStreamMs = nowMs - tracker.lastStreamChunkMs;
    if (!inFlightTool && sinceAwaitMs >= tracker.awaitingHumanSettleSec * 1000 && sinceStreamMs >= 15_000) {
      tracker.terminated = true;
      tracker.timedOut = false;
      tracker.terminationReason = 'AWAITING_HUMAN_SETTLED';
      return { shouldStop: true, timedOut: false, reason: 'AWAITING_HUMAN_SETTLED', extended, extensionReason };
    }
  } else {
    tracker.awaitingHumanFirstSeenMs = null;
  }

  // Scenario 6a: Identical-Error Spin-Loop Early Stop
  const curFailCount = Number(state?.reflection?.consecutive_failures || 0);
  if (curFailCount === 0) {
    tracker.lastObservedFailCount = 0;
    tracker.spinSameErrorStreak = 0;
    tracker.lastSpinSignature = '';
  } else if (curFailCount > tracker.lastObservedFailCount) {
    const delta = curFailCount - tracker.lastObservedFailCount;
    tracker.lastObservedFailCount = curFailCount;
    const sig = normalizeErrorSignature(state?.reflection?.last_error_summary || '');
    if (sig && sig === tracker.lastSpinSignature) {
      tracker.spinSameErrorStreak += delta;
    } else if (sig) {
      tracker.lastSpinSignature = sig;
      tracker.spinSameErrorStreak = 1;
    }
    if (tracker.spinSameErrorStreak >= tracker.spinSameErrorLimit && !inFlightTool) {
      tracker.terminated = true;
      tracker.timedOut = true;
      tracker.terminationReason = 'IDENTICAL_ERROR_SPIN_TIMEOUT';
      return { shouldStop: true, timedOut: true, reason: 'IDENTICAL_ERROR_SPIN_TIMEOUT', extended, extensionReason };
    }
  }

  // Scenario 5: True Dead-Hang / Zombie Detection
  const idleSec = (nowMs - tracker.lastLivenessMs) / 1000;
  if (idleSec > tracker.idleStallSec) {
    tracker.terminated = true;
    tracker.timedOut = true;
    tracker.terminationReason = 'IDLE_STALL_TIMEOUT';
    return { shouldStop: true, timedOut: true, reason: 'IDLE_STALL_TIMEOUT', extended, extensionReason };
  }

  // Hard Ceiling Check
  if (elapsedSec >= tracker.hardMaxSec) {
    tracker.terminated = true;
    tracker.timedOut = true;
    tracker.terminationReason = 'HARD_MAX_TIMEOUT';
    return { shouldStop: true, timedOut: true, reason: 'HARD_MAX_TIMEOUT', extended, extensionReason };
  }

  // Scenario 4: Current Budget Exhausted -> Evaluate Last-Mile Grace ("Overtime")
  if (elapsedSec >= tracker.currentBudgetSec) {
    if (tracker.graceGrants < tracker.maxGraceGrants) {
      // 4a. In-Flight Verification Tool
      if (inFlightTool && nowMs - inFlightTool.startedAt <= 150_000) {
        tracker.graceGrants += 1;
        tracker.currentBudgetSec = Math.min(tracker.hardMaxSec, Math.ceil(elapsedSec + 120));
        const reason = `in_flight_eda_grace(${inFlightTool.tool})`;
        tracker.extensionLog.push({
          atSec: Number(elapsedSec.toFixed(1)),
          reason,
          newBudgetSec: tracker.currentBudgetSec,
        });
        return { shouldStop: false, timedOut: false, reason: null, extended: true, extensionReason: reason };
      }
      // 4b. Fresh Unverified RTL Edit within last 75s
      const latestRtl = Number(snapshot?.latestRtlMtimeMs || 0);
      const latestVerifyPost = Number(snapshot?.latestVerifyPostMs || 0);
      if (latestRtl > 0 && nowMs - latestRtl <= 75_000 && latestRtl > latestVerifyPost + 500) {
        tracker.graceGrants += 1;
        tracker.currentBudgetSec = Math.min(tracker.hardMaxSec, Math.ceil(elapsedSec + 180));
        const reason = 'fresh_rtl_last_mile_grace';
        tracker.extensionLog.push({
          atSec: Number(elapsedSec.toFixed(1)),
          reason,
          newBudgetSec: tracker.currentBudgetSec,
        });
        return { shouldStop: false, timedOut: false, reason: null, extended: true, extensionReason: reason };
      }
    }

    tracker.terminated = true;
    tracker.timedOut = true;
    tracker.terminationReason = 'DYNAMIC_BUDGET_TIMEOUT';
    return { shouldStop: true, timedOut: true, reason: 'DYNAMIC_BUDGET_TIMEOUT', extended, extensionReason };
  }

  return { shouldStop: false, timedOut: false, reason: null, extended, extensionReason };
}

/**
 * Attach a live dynamic watchdog timer to a spawned headless `dsh` child process.
 */
export function createDynamicRunWatchdog({
  cwd,
  child,
  baseTimeoutSec = 1800,
  maxTimeoutSec = 0,
  pollIntervalMs = 3000,
  idleStallSec = 420,
  spinSameErrorLimit = 6,
  maxGraceGrants = 2,
  milestoneHeadroomSec = 480,
  completedSettleSec = 45,
  awaitingHumanSettleSec = 45,
  onEvent = null,
} = {}) {
  const tracker = createWatchdogTracker({
    startedAtMs: Date.now(),
    baseTimeoutSec,
    maxTimeoutSec,
    idleStallSec,
    spinSameErrorLimit,
    maxGraceGrants,
    milestoneHeadroomSec,
    completedSettleSec,
    awaitingHumanSettleSec,
  });

  let stopped = false;

  const tick = () => {
    if (stopped) return;
    try {
      const nowMs = Date.now();
      const snapshot = inspectWorkspaceWatchdogSnapshot(cwd, nowMs);
      const res = evaluateWatchdogTick(tracker, snapshot, nowMs);
      if (res.extended && typeof onEvent === 'function') {
        onEvent({ type: 'extended', reason: res.extensionReason, budgetSec: tracker.currentBudgetSec });
      }
      if (res.shouldStop) {
        stopped = true;
        clearInterval(intervalId);
        if (typeof onEvent === 'function') {
          onEvent({ type: 'stop', timedOut: res.timedOut, reason: res.reason, budgetSec: tracker.currentBudgetSec });
        }
        try {
          child?.kill?.('SIGKILL');
        } catch {
          // Child already exited
        }
      }
    } catch {
      // Watchdog tick must never crash parent runner
    }
  };

  const intervalId = setInterval(tick, Math.max(500, Number(pollIntervalMs || 3000)));
  if (typeof intervalId.unref === 'function') intervalId.unref();

  return {
    notifyStreamActivity() {
      const now = Date.now();
      tracker.lastStreamChunkMs = now;
      if (now > tracker.lastLivenessMs) tracker.lastLivenessMs = now;
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(intervalId);
    },
    getSummary() {
      const idleSecAtExit = Number(Math.max(0, (Date.now() - tracker.lastLivenessMs) / 1000).toFixed(1));
      return {
        dynamicEnabled: true,
        timedOut: Boolean(tracker.timedOut),
        terminationReason: tracker.terminationReason || 'NORMAL_EXIT',
        initialBudgetSec: tracker.initialBudgetSec,
        complexityBudgetSec: tracker.complexityBudgetSec,
        finalBudgetSec: tracker.currentBudgetSec,
        hardMaxSec: tracker.hardMaxSec,
        graceGrants: tracker.graceGrants,
        extensionsCount: tracker.extensionLog.length,
        extensionLog: tracker.extensionLog,
        milestonesUnlocked: [...tracker.unlockedMilestones],
        idleSecAtExit,
      };
    },
  };
}
