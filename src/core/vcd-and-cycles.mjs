/**
 * Pure-JS VCD Delta Inspector (IEEE 1364) + 4-State Cycle-Accurate Trace Comparator.
 *
 * Improvements over baseline dsh-spec2rtl-multiagent vcd-inspector:
 * 1. Sparse delta event storage (avoids cloning full signal map at every timestamp).
 * 2. Never falsely marks the tail cycle as `(FAIL)` when no failure signal asserted
 *    and no explicit failCycle/failTime was requested.
 * 3. Integrates 4-state (`0`, `1`, `X`, `Z`) bitstring comparison from apps/cli/local-rtl.
 */

const FAIL_SIGNAL_RE = /\b(err|error|fail|failed|mismatch|tb_fail|assertion|fatal)\b/i;
const CLOCK_SIGNAL_RE = /^(clk|clock|i_clk|clk_i|clk_sys|sys_clk|pclk|aclk)$/i;
const MAX_COMPARE_CYCLES = 16384;
const MAX_COMPARE_WIDTH = 2048;

function formatVal(v) {
  if (v === undefined || v === null || v === '') return 'x';
  if (/^[01xzXZ]+$/.test(v) && v.length > 4) {
    if (/[xzXZ]/.test(v)) return `b${v}`;
    try {
      const hexLen = Math.ceil(v.length / 4);
      return '0x' + BigInt('0b' + v).toString(16).padStart(hexLen, '0');
    } catch {
      return `b${v}`;
    }
  }
  return v;
}

/**
 * Parse IEEE 1364 VCD text into header signals and sparse timestamp delta records.
 */
export function parseVcdSparse(vcdText) {
  const lines = String(vcdText || '').split(/\r?\n/);
  const signals = new Map(); // id -> { id, name, scope, width, fullName }
  const scopeStack = [];
  let inDefs = true;

  const events = []; // [{ time, changes: Array<[id, val]> }]
  let currentEvent = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (inDefs) {
      if (line.startsWith('$scope')) {
        const parts = line.split(/\s+/);
        if (parts[2]) scopeStack.push(parts[2]);
      } else if (line.startsWith('$upscope')) {
        scopeStack.pop();
      } else if (line.startsWith('$var')) {
        const m = line.match(/^\$var\s+\S+\s+(\d+)\s+(\S+)\s+(.+?)(?:\s+\[\d+(?::\d+)?\])?\s+\$end$/);
        if (m) {
          const width = Number(m[1]);
          const id = m[2];
          const refName = m[3].trim();
          const scope = scopeStack.join('.');
          const fullName = scope ? `${scope}.${refName}` : refName;
          if (!signals.has(id)) {
            signals.set(id, { id, name: refName, scope, fullName, width });
          }
        }
      } else if (line.startsWith('$enddefinitions')) {
        inDefs = false;
      }
      continue;
    }

    if (line.startsWith('$dumpvars') || line.startsWith('$dumpon') || line.startsWith('$end') || line.startsWith('$comment')) {
      continue;
    }

    if (line.startsWith('#')) {
      const t = Number(line.slice(1).trim());
      if (Number.isFinite(t)) {
        currentEvent = { time: t, changes: [] };
        events.push(currentEvent);
      }
      continue;
    }

    if (!currentEvent) {
      currentEvent = { time: 0, changes: [] };
      events.push(currentEvent);
    }

    if (line.startsWith('b') || line.startsWith('B') || line.startsWith('r') || line.startsWith('R')) {
      const m = line.match(/^[bBrR](\S+)\s+(\S+)$/);
      if (m) currentEvent.changes.push([m[2], m[1].toLowerCase()]);
    } else if (/^[01xzXZ]/.test(line) && line.length >= 2) {
      currentEvent.changes.push([line.slice(1).trim(), line[0].toLowerCase()]);
    }
  }

  return { signals, events };
}

/**
 * Inspect a VCD dump and extract a compact Markdown table around either the explicit failure
 * cycle/time or the first detected assertion/error signal transition.
 * If no error signal was found and no explicit fail target was supplied, returns
 * `failureDetected: false` and marks the tail snapshot neutrally instead of "(FAIL)".
 */
export function inspectVcdDelta(vcdText, options = {}) {
  const beforeCycles = Math.max(0, Number(options.beforeCycles ?? 5));
  const afterCycles = Math.max(0, Number(options.afterCycles ?? 2));
  const maxSignals = Math.max(1, Number(options.maxSignals ?? 16));
  const rawFailTime = options.failTime !== undefined && options.failTime !== null && options.failTime !== '' ? Number(options.failTime) : null;
  const explicitFailTime = rawFailTime !== null && Number.isFinite(rawFailTime) && rawFailTime >= 0 ? rawFailTime : null;
  const rawFailCycle = options.failCycle !== undefined && options.failCycle !== null && options.failCycle !== '' ? Number(options.failCycle) : null;
  const explicitFailCycle = rawFailCycle !== null && Number.isFinite(rawFailCycle) && rawFailCycle >= 0 ? rawFailCycle : null;

  const { signals, events } = parseVcdSparse(vcdText);
  if (signals.size === 0 || events.length === 0) {
    return {
      ok: false,
      failureDetected: false,
      reason: 'empty_or_invalid_vcd',
      markdown: 'VCD inspection failed: no signal definitions or timestamp samples found.',
      signals: [],
      frames: [],
    };
  }

  // Pick clock signal (prefer shallowest scope matching clk/clock)
  const sortedSignals = [...signals.values()].sort((a, b) => a.fullName.length - b.fullName.length);
  const clockSig = sortedSignals.find((s) => CLOCK_SIGNAL_RE.test(s.name)) || null;
  const failSigs = sortedSignals.filter((s) => FAIL_SIGNAL_RE.test(s.name));

  // First pass: walk sparse events tracking only clock edge indices and auto-fail trigger index
  const liveState = new Map();
  let prevClk = null;
  let cycle = 0;
  let autoFailEventIdx = -1;
  let autoFailReason = null;
  const cycleEventIndices = []; // maps sampled frame index -> { cycle, eventIdx, time }

  for (let ei = 0; ei < events.length; ei++) {
    const ev = events[ei];
    let clkRising = false;

    for (const [id, val] of ev.changes) {
      liveState.set(id, val);
      if (clockSig && id === clockSig.id) {
        if (prevClk === '0' && val === '1') {
          clkRising = true;
        }
        prevClk = val;
      }
      if (autoFailEventIdx < 0 && failSigs.some((fs) => fs.id === id)) {
        if (val !== '0' && !/^0+$/.test(val)) {
          autoFailEventIdx = ei;
          autoFailReason = `signal "${failSigs.find((fs) => fs.id === id).name}" asserted (${val})`;
        }
      }
    }

    if (clockSig) {
      if (clkRising || ei === 0) {
        cycleEventIndices.push({ cycle, eventIdx: ei, time: ev.time });
        if (clkRising) cycle += 1;
      }
    } else {
      cycleEventIndices.push({ cycle: ei, eventIdx: ei, time: ev.time });
    }
  }

  if (cycleEventIndices.length === 0) {
    cycleEventIndices.push({ cycle: 0, eventIdx: events.length - 1, time: events[events.length - 1].time });
  }

  // Choose target frame index cleanly
  let targetFrameIdx = -1;
  let failureDetected = false;
  let detectionReason = 'no_error_signal_asserted';

  if (explicitFailCycle !== null && Number.isFinite(explicitFailCycle)) {
    const idx = cycleEventIndices.findIndex((f) => f.cycle >= explicitFailCycle);
    targetFrameIdx = idx >= 0 ? idx : cycleEventIndices.length - 1;
    if (explicitFailCycle === 0 && failSigs.length > 0 && autoFailEventIdx < 0) {
      failureDetected = false;
      detectionReason = 'window_at_cycle_0_no_error_asserted';
    } else {
      failureDetected = true;
      detectionReason = `explicit_fail_cycle_${explicitFailCycle}`;
    }
  } else if (explicitFailTime !== null && Number.isFinite(explicitFailTime)) {
    const idx = cycleEventIndices.findIndex((f) => f.time >= explicitFailTime);
    targetFrameIdx = idx >= 0 ? idx : cycleEventIndices.length - 1;
    if (explicitFailTime === 0 && failSigs.length > 0 && autoFailEventIdx < 0) {
      failureDetected = false;
      detectionReason = 'window_at_cycle_0_no_error_asserted';
    } else {
      failureDetected = true;
      detectionReason = `explicit_fail_time_${explicitFailTime}`;
    }
  } else if (autoFailEventIdx >= 0) {
    const idx = cycleEventIndices.findIndex((f) => f.eventIdx >= autoFailEventIdx);
    targetFrameIdx = idx >= 0 ? idx : cycleEventIndices.length - 1;
    failureDetected = true;
    detectionReason = autoFailReason;
  } else {
    targetFrameIdx = cycleEventIndices.length - 1;
    failureDetected = false;
    detectionReason = 'no_error_signal_asserted';
  }

  const startIdx = Math.max(0, targetFrameIdx - beforeCycles);
  const endIdx = Math.min(cycleEventIndices.length - 1, targetFrameIdx + afterCycles);
  const targetFrameMeta = cycleEventIndices[targetFrameIdx];

  // Rank signals: clock + failSigs + signals active inside the target window
  const windowMinEi = cycleEventIndices[startIdx].eventIdx;
  const windowMaxEi = cycleEventIndices[endIdx].eventIdx;
  const activeInWindow = new Set();
  for (let ei = windowMinEi; ei <= windowMaxEi; ei++) {
    for (const [id] of events[ei].changes) activeInWindow.add(id);
  }

  const picked = [];
  const pickedIds = new Set();
  const pushSig = (sig) => {
    if (sig && !pickedIds.has(sig.id) && picked.length < maxSignals) {
      pickedIds.add(sig.id);
      picked.push(sig);
    }
  };
  pushSig(clockSig);
  for (const fs of failSigs) pushSig(fs);
  for (const s of sortedSignals) {
    if (activeInWindow.has(s.id)) pushSig(s);
  }
  for (const s of sortedSignals) pushSig(s);

  // Second pass: reconstruct values ONLY for the requested window frames (O(events) single scan, zero cloning!)
  const reconstructState = new Map();
  let framePtr = startIdx;
  const windowFrames = [];

  for (let ei = 0; ei <= windowMaxEi; ei++) {
    for (const [id, val] of events[ei].changes) {
      if (pickedIds.has(id)) reconstructState.set(id, val);
    }
    while (framePtr <= endIdx && cycleEventIndices[framePtr].eventIdx === ei) {
      const meta = cycleEventIndices[framePtr];
      const values = {};
      for (const s of picked) {
        values[s.id] = reconstructState.get(s.id) ?? 'x';
      }
      windowFrames.push({
        cycle: meta.cycle,
        time: meta.time,
        isTarget: framePtr === targetFrameIdx,
        isFailurePoint: failureDetected && framePtr === targetFrameIdx,
        values,
      });
      framePtr += 1;
    }
  }

  // Render clean Markdown table
  const colNames = picked.map((s) => (s.name.length > 16 ? s.name.slice(-16) : s.name));
  const header = `| Cycle | Time | ${colNames.join(' | ')} |`;
  const sep = `| --- | --- | ${colNames.map(() => '---').join(' | ')} |`;
  const rows = windowFrames.map((f) => {
    const tag = f.isFailurePoint
      ? `**${f.cycle} (FAIL)**`
      : f.isTarget
        ? f.cycle === 0 && windowFrames.length > 1
          ? '**0 (START)**'
          : `**${f.cycle} (END)**`
        : `${f.cycle}`;
    const vals = picked.map((s) => formatVal(f.values[s.id]));
    return `| ${tag} | ${f.time} | ${vals.join(' | ')} |`;
  });

  const banner = failureDetected
    ? `[VCD Delta Around Failure | target_cycle=${targetFrameMeta.cycle} | target_time=${targetFrameMeta.time} | reason=${detectionReason}]`
    : `[VCD Tail Snapshot (NO ERROR SIGNAL ASSERTED) | tail_cycle=${targetFrameMeta.cycle} | tail_time=${targetFrameMeta.time}]`;

  return {
    ok: true,
    failureDetected,
    reason: detectionReason,
    failCycle: failureDetected ? targetFrameMeta.cycle : null,
    failTime: failureDetected ? targetFrameMeta.time : null,
    totalEvents: events.length,
    totalCycles: cycleEventIndices.length,
    signals: picked.map((s) => ({ id: s.id, name: s.name, width: s.width })),
    frames: windowFrames,
    markdown: [banner, header, sep, ...rows].join('\n'),
  };
}

/**
 * Compare two clock-aligned 4-state (`0`, `1`, `X`, `Z`) bitstring traces cycle-by-cycle
 * and return the first mismatch plus its surrounding cycle window.
 */
export function compareCycles4State(expected = [], actual = [], options = {}) {
  if (!Array.isArray(expected) || !Array.isArray(actual)) {
    throw new RangeError('Expected and actual traces must be string arrays.');
  }
  const cycles = expected.length;
  if (cycles < 1 || cycles > MAX_COMPARE_CYCLES || actual.length !== cycles) {
    throw new RangeError(`Both traces must contain the same number of samples (1-${MAX_COMPARE_CYCLES}).`);
  }

  const width = String(expected[0] ?? '').length;
  if (width < 1 || width > MAX_COMPARE_WIDTH) {
    throw new RangeError(`Samples must be 1-${MAX_COMPARE_WIDTH} bits wide.`);
  }

  let firstMismatch = null;
  for (let cycle = 0; cycle < cycles; cycle++) {
    const ref = String(expected[cycle] ?? '').toLowerCase();
    const obs = String(actual[cycle] ?? '').toLowerCase();
    if (ref.length !== width || obs.length !== width || /[^01xz]/.test(ref + obs)) {
      throw new RangeError(`Cycle ${cycle}: every sample must contain ${width} bits using only 0, 1, X, or Z.`);
    }
    if (firstMismatch === null && ref !== obs) {
      firstMismatch = cycle;
    }
  }

  if (firstMismatch === null) {
    return {
      ok: true,
      cycles,
      width,
      firstMismatch: null,
      window: [],
      markdown: `All ${cycles} cycles (${width}-bit) match 100% across 4-state comparison.`,
    };
  }

  const beforeCycles = Math.max(0, Number(options.beforeCycles ?? 5));
  const afterCycles = Math.max(1, Number(options.afterCycles ?? 3));
  const start = Math.max(0, firstMismatch - beforeCycles);
  const end = Math.min(cycles, firstMismatch + afterCycles);
  const window = [];
  for (let c = start; c < end; c++) {
    window.push({
      cycle: c,
      expected: String(expected[c]).toLowerCase(),
      actual: String(actual[c]).toLowerCase(),
      mismatch: String(expected[c]).toLowerCase() !== String(actual[c]).toLowerCase(),
    });
  }

  const rows = window.map(
    (row) => `| ${row.cycle === firstMismatch ? `**${row.cycle} (FIRST MISMATCH)**` : row.cycle} | \`${row.expected}\` | \`${row.actual}\` |`
  );
  const markdown = [
    `[4-State Cycle Diff: first mismatch at cycle ${firstMismatch} of ${cycles} (${width}-bit)]`,
    '| Cycle | Expected | Actual |',
    '| ---: | --- | --- |',
    ...rows,
  ].join('\n');

  return {
    ok: false,
    cycles,
    width,
    firstMismatch,
    window,
    markdown,
  };
}

/**
 * Parse JSON while preserving arbitrary-precision integer literals (>= 16 digits, > 53-bit IEEE-754)
 * as exact decimal strings so wide hardware vectors (64/128/256/512+ bit) never suffer float64 truncation.
 */
export function parseJsonPreservingLargeInts(rawText) {
  const s = String(rawText ?? '');
  let out = '';
  let i = 0;
  const n = s.length;
  let inStr = false;
  let esc = false;

  while (i < n) {
    const ch = s[i];
    if (inStr) {
      out += ch;
      if (esc) {
        esc = false;
      } else if (ch === '\\') {
        esc = true;
      } else if (ch === '"') {
        inStr = false;
      }
      i += 1;
      continue;
    }

    if (ch === '"') {
      inStr = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      const start = i;
      if (ch === '-') i += 1;
      const digStart = i;
      while (i < n && s[i] >= '0' && s[i] <= '9') i += 1;
      const digCount = i - digStart;
      const nextCh = i < n ? s[i] : '';
      const isFloat = nextCh === '.' || nextCh === 'e' || nextCh === 'E';
      if (isFloat) {
        while (i < n && /[0-9eE+\-.]/.test(s[i])) i += 1;
        out += s.slice(start, i);
      } else if (digCount >= 16) {
        out += `"${s.slice(start, i)}"`;
      } else {
        out += s.slice(start, i);
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  return JSON.parse(out);
}

export function parseGoldenVectorBits(raw, width, { allowUnknown = true } = {}) {
  const w = Math.max(1, Number(width || 1));
  const fallback = allowUnknown ? '0'.repeat(w) : null;
  if (raw === undefined || raw === null) return fallback;
  if (typeof raw === 'boolean') return (raw ? '1' : '0').padStart(w, '0');
  if (typeof raw === 'bigint' || (typeof raw === 'number' && Number.isFinite(raw))) {
    const big = typeof raw === 'bigint' ? raw : BigInt(Math.trunc(raw));
    const mask = (1n << BigInt(w)) - 1n;
    return (big & mask).toString(2).padStart(w, '0');
  }
  if (typeof raw === 'number') return fallback;
  const s = String(raw).trim().toLowerCase().replace(/_/g, '');
  if (!s) return fallback;
  const toBits = (str) => {
    const bits = str.replace(/\?/g, 'x');
    if (!allowUnknown && /[xz]/.test(bits)) return null;
    const pad = bits[0] === 'x' || bits[0] === 'z' ? bits[0] : '0';
    return bits.length >= w ? bits.slice(-w) : bits.padStart(w, pad);
  };
  if (/^[0-9]*'b[01xz?]+$/.test(s)) return toBits(s.replace(/^[0-9]*'b/, ''));
  if (/^[01xz?]+$/.test(s) && s.length === w) return toBits(s);
  if (/^0x[0-9a-f]+$/.test(s) || /^[0-9]+'h[0-9a-f]+$/.test(s)) {
    const hex = s.startsWith('0x') ? s : `0x${s.replace(/^[0-9]+'h/, '')}`;
    const mask = (1n << BigInt(w)) - 1n;
    return (BigInt(hex) & mask).toString(2).padStart(w, '0');
  }
  if (
    /^[0-9a-f]+$/.test(s) &&
    (/[a-f]/.test(s) || (w >= 12 && s.length === Math.ceil(w / 4)) || (w === 8 && s.length === 2 && s[0] === '0' && s !== '00'))
  ) {
    const mask = (1n << BigInt(w)) - 1n;
    return (BigInt(`0x${s}`) & mask).toString(2).padStart(w, '0');
  }
  if (/^-?\d+$/.test(s)) {
    const mask = (1n << BigInt(w)) - 1n;
    return (BigInt(s) & mask).toString(2).padStart(w, '0');
  }
  if (/^[01xz?]+$/.test(s)) return toBits(s);
  return fallback;
}

function formatGoldenVectorLiteralBits(raw, width) {
  return parseGoldenVectorBits(raw, width, { allowUnknown: true });
}

function formatGoldenVerilogLiteral(bits, width) {
  const w = Math.max(1, Number(width || 1));
  if (w >= 8 && w % 4 === 0 && !/[xz]/i.test(bits)) {
    return `${w}'h${BigInt(`0b${bits}`).toString(16).padStart(w / 4, '0')}`;
  }
  return `${w}'b${bits}`;
}

/**
 * Generate a deterministic, X-safe self-checking Icarus (`-g2012`) SystemVerilog testbench
 * directly from `.spec2rtl/info_dictionary.json` ports and `.spec2rtl/golden/<mod>_vectors.json`.
 */
export function generateGoldenVerilogTestbench(options = {}) {
  const top = String(options.top || 'top').trim();
  const tbModuleName = String(options.tbModuleName || `tb_${top}`).trim();
  const vcdPath = String(options.vcdPath || `.spec2rtl/sim_${top}.vcd`).replace(/\\/g, '/');
  const ports = Array.isArray(options.ports) ? options.ports : [];
  const vectors = Array.isArray(options.vectors) ? options.vectors : [];
  const resetPolarity = String(options.resetPolarity || 'none').toLowerCase();
  const latencyCycles = Number.isInteger(options.latencyCycles) ? options.latencyCycles : 1;
  const rawClockDomain = String(options.clockDomain || '').trim();
  const inputPorts = [];
  const outputPorts = [];
  for (const p of ports) {
    if (!p?.name) continue;
    const width = Math.max(1, Number(p.width || 1));
    const dir = String(p.dir || p.direction || 'INPUT').toUpperCase();
    if (dir === 'OUTPUT') outputPorts.push({ name: String(p.name), width });
    else inputPorts.push({ name: String(p.name), width });
  }
  const clockName =
    rawClockDomain && !/^(?:combinational|comb|none|async)$/i.test(rawClockDomain)
      ? (inputPorts.find((p) => p.name === rawClockDomain)?.name || rawClockDomain)
      : null;
  if (clockName && !inputPorts.some((p) => p.name === clockName)) {
    inputPorts.unshift({ name: clockName, width: 1 });
  }
  const nonClockInputs = inputPorts.filter((p) => p.name !== clockName);

  const explicitClock = Boolean(clockName && vectors.length >= 2) && (() => {
    let has0 = false;
    let has1 = false;
    for (const v of vectors) {
      const raw = v?.[clockName] ?? v?.inputs?.[clockName] ?? v?.in?.[clockName];
      if (raw === undefined || raw === null) return false;
      const b = formatGoldenVectorLiteralBits(raw, 1);
      if (b === '0') has0 = true;
      if (b === '1') has1 = true;
    }
    return has0 && has1;
  })();

  let firstActiveClockCycle = 0;
  if (clockName && explicitClock && !resetPolarity.startsWith('async_')) {
    const getClk = (v) => formatGoldenVectorLiteralBits(v?.[clockName] ?? v?.inputs?.[clockName] ?? v?.in?.[clockName], 1);
    if (getClk(vectors[0]) === '0') {
      firstActiveClockCycle = vectors.length;
      for (let ci = 1; ci < vectors.length; ci++) {
        if (getClk(vectors[ci - 1]) === '0' && getClk(vectors[ci]) === '1') {
          firstActiveClockCycle = ci;
          break;
        }
      }
    }
  }

  const readInputVal = (v, portName) => v?.[portName] ?? v?.inputs?.[portName] ?? v?.in?.[portName];
  const readExpectedObj = (v) => v?.expected_outputs || v?.outputs || v?.expected || v?.out || null;

  const isMealyClocked = Boolean(clockName && !explicitClock && latencyCycles === 0);
  const syncResetActiveBit = resetPolarity === 'sync_active_low' ? '0' : resetPolarity === 'sync_active_high' ? '1' : null;
  const anyResetActiveBit = resetPolarity.endsWith('active_low') ? '0' : resetPolarity.endsWith('active_high') ? '1' : null;
  const findResetPort = (activeBit) =>
    activeBit
      ? nonClockInputs.find((p) =>
          activeBit === '0'
            ? /^(?:rst_n|reset_n|aresetn|preset_n|s_rst_n)$/i.test(p.name)
            : /^(?:rst|reset|s_rst)$/i.test(p.name)
        ) || nonClockInputs.find((p) => /rst|reset/i.test(p.name)) || null
      : null;
  const syncResetPort = findResetPort(syncResetActiveBit);
  const anyResetPort = findResetPort(anyResetActiveBit);
  const isSyncResetAsserted = (vec) => {
    if (!syncResetPort || !syncResetActiveBit) return false;
    const raw = readInputVal(vec, syncResetPort.name);
    if (raw === undefined || raw === null) return false;
    return formatGoldenVectorLiteralBits(raw, syncResetPort.width) === syncResetActiveBit;
  };
  const isAnyResetAsserted = (vec) => {
    if (!anyResetPort || !anyResetActiveBit) return false;
    const raw = readInputVal(vec, anyResetPort.name);
    if (raw === undefined || raw === null) return false;
    return formatGoldenVectorLiteralBits(raw, anyResetPort.width) === anyResetActiveBit;
  };

  // Detect request-completion `start`/`busy`/`done` sequential FSMs so Auto-TB synchronizes on `done === 1'b1`
  // rather than locking RTL microarchitecture to Python's synthetic cycle count.
  const canTryStartBusyDone = Boolean(
    clockName &&
      !explicitClock &&
      latencyCycles >= 1 &&
      nonClockInputs.some((p) => p.name === 'start' && p.width === 1) &&
      outputPorts.some((p) => p.name === 'done' && p.width === 1) &&
      outputPorts.some((p) => p.name === 'busy' && p.width === 1)
  );
  let useStartBusyDoneHandshake = false;
  const txEvents = [];
  if (canTryStartBusyDone && vectors.length > 0) {
    let validSchedule = true;
    const bit1 = (raw) => (raw === undefined || raw === null ? null : formatGoldenVectorLiteralBits(raw, 1));
    let i = 0;
    while (i < vectors.length) {
      const vec = vectors[i] || {};
      if (isAnyResetAsserted(vec)) {
        txEvents.push({ kind: 'cycle', vec, ci: i });
        i += 1;
        continue;
      }
      if (bit1(readInputVal(vec, 'start')) === '1') {
        let doneIdx = -1;
        for (let j = i; j < vectors.length; j++) {
          const cand = vectors[j] || {};
          if (j > i && (isAnyResetAsserted(cand) || bit1(readInputVal(cand, 'start')) === '1')) {
            break;
          }
          if (bit1(readExpectedObj(cand)?.done) === '1') {
            doneIdx = j;
            break;
          }
        }
        if (doneIdx < 0) {
          validSchedule = false;
          break;
        }
        txEvents.push({
          kind: 'tx',
          startVec: vec,
          idleVec: doneIdx > i ? (vectors[i + 1] || null) : null,
          doneVec: vectors[doneIdx] || {},
          startCi: i,
          doneCi: doneIdx,
        });
        i = doneIdx + 1;
        // Verify 1 post-done idle cycle when present, then skip redundant trailing idle waits before next start/reset
        if (i < vectors.length) {
          const post = vectors[i] || {};
          if (
            !isAnyResetAsserted(post) &&
            bit1(readInputVal(post, 'start')) !== '1' &&
            bit1(readExpectedObj(post)?.done) === '0'
          ) {
            txEvents.push({ kind: 'cycle', vec: post, ci: i });
            i += 1;
            while (i < vectors.length) {
              const tail = vectors[i] || {};
              if (isAnyResetAsserted(tail) || bit1(readInputVal(tail, 'start')) === '1' || bit1(readExpectedObj(tail)?.done) === '1') {
                break;
              }
              i += 1;
            }
          }
        }
        continue;
      }
      txEvents.push({ kind: 'cycle', vec, ci: i });
      i += 1;
    }
    if (validSchedule && txEvents.some((e) => e.kind === 'tx')) {
      useStartBusyDoneHandshake = true;
    }
  }

  const lines = [
    `// AUTO-GENERATED SPEC2RTL GOLDEN TESTBENCH for ${top}`,
    '`timescale 1ns/1ps',
    `module ${tbModuleName};`,
    "  logic tb_fail = 1'b0;",
    ...(useStartBusyDoneHandshake ? ['  integer wait_cyc;'] : []),
  ];
  for (const p of inputPorts) {
    lines.push(p.width > 1 ? `  logic [${p.width - 1}:0] ${p.name};` : `  logic ${p.name};`);
  }
  for (const p of outputPorts) {
    lines.push(p.width > 1 ? `  wire [${p.width - 1}:0] ${p.name};` : `  wire ${p.name};`);
  }

  const portConns = [...inputPorts, ...outputPorts].map((p) => `.${p.name}(${p.name})`).join(', ');
  lines.push(`  ${top} dut (${portConns});`, '', '  initial begin');
  lines.push(`    $dumpfile("${vcdPath}");`);
  lines.push(`    $dumpvars(0, ${tbModuleName});`);

  if (clockName) {
    const initClk = explicitClock ? formatGoldenVectorLiteralBits(readInputVal(vectors[0], clockName), 1) : '0';
    lines.push(`    ${clockName} = 1'b${initClk};`);
    for (const p of nonClockInputs) {
      const bits = vectors.length > 0 ? formatGoldenVectorLiteralBits(readInputVal(vectors[0], p.name), p.width) : '0'.repeat(p.width);
      lines.push(`    ${p.name} = ${formatGoldenVerilogLiteral(bits, p.width)};`);
    }
    lines.push('    #2;');
    if (isMealyClocked && syncResetPort && vectors.length > 0 && !isSyncResetAsserted(vectors[0])) {
      // Defensive init pulse so synchronous FFs leave X before first pre-edge Mealy sample
      lines.push(`    ${syncResetPort.name} = 1'b${syncResetActiveBit}; #4; ${clockName} = 1'b1; #4; ${clockName} = 1'b0; #2;`);
    }
  } else {
    for (const p of nonClockInputs) {
      lines.push(`    ${p.name} = ${formatGoldenVerilogLiteral('0'.repeat(p.width), p.width)};`);
    }
  }

  const emitChecks = (ci, vec, allowUnknown) => {
    const expObj = readExpectedObj(vec);
    if (!expObj || typeof expObj !== 'object') return;
    for (const p of outputPorts) {
      const expRaw = expObj[p.name];
      if (expRaw === undefined || expRaw === null) continue;
      const expBits = formatGoldenVectorLiteralBits(expRaw, p.width);
      if (/^[xz]+$/.test(expBits)) continue;
      if (!/[xz]/.test(expBits)) {
        const expLit = formatGoldenVerilogLiteral(expBits, p.width);
        const cond = allowUnknown
          ? `((^${p.name} !== 1'bx) && (${p.name} !== ${expLit}))`
          : `(${p.name} !== ${expLit})`;
        lines.push(
          `    if ${cond} begin tb_fail = 1'b1; #2 $fatal(1, "GOLDEN_ORACLE_MISMATCH cycle=%0d port=${p.name} got=%h exp=%s", ${ci}, ${p.name}, "${expLit}"); end`
        );
      } else {
        for (let b = 0; b < p.width; b++) {
          const eb = expBits[p.width - 1 - b];
          if (eb === 'x' || eb === 'z') continue;
          const sigBit = p.width === 1 ? p.name : `${p.name}[${b}]`;
          const cond = allowUnknown
            ? `((${sigBit} !== 1'bx) && (${sigBit} !== 1'b${eb}))`
            : `(${sigBit} !== 1'b${eb})`;
          lines.push(
            `    if ${cond} begin tb_fail = 1'b1; #2 $fatal(1, "GOLDEN_ORACLE_MISMATCH cycle=%0d port=${p.name}[%0d] got=%b exp=${eb}", ${ci}, ${b}, ${sigBit}); end`
          );
        }
      }
    }
  };

  if (useStartBusyDoneHandshake) {
    for (const ev of txEvents) {
      if (ev.kind === 'cycle') {
        const vec = ev.vec || {};
        for (const p of nonClockInputs) {
          const bits = formatGoldenVectorLiteralBits(readInputVal(vec, p.name), p.width);
          lines.push(`    ${p.name} = ${formatGoldenVerilogLiteral(bits, p.width)};`);
        }
        lines.push(`    #8; ${clockName} = 1'b1; #2;`);
        emitChecks(ev.ci, vec, false);
        lines.push(`    #8; ${clockName} = 1'b0; #2;`);
      } else {
        for (const p of nonClockInputs) {
          const bits = formatGoldenVectorLiteralBits(readInputVal(ev.startVec, p.name), p.width);
          lines.push(`    ${p.name} = ${formatGoldenVerilogLiteral(bits, p.width)};`);
        }
        lines.push(`    #8; ${clockName} = 1'b1; #2;`);
        lines.push('    wait_cyc = 0;');
        lines.push("    while ((done !== 1'b1) && (wait_cyc < 16384)) begin");
        lines.push(`      #8; ${clockName} = 1'b0; #2;`);
        if (ev.idleVec) {
          for (const p of nonClockInputs) {
            const bits = p.name === 'start' ? '0' : formatGoldenVectorLiteralBits(readInputVal(ev.idleVec, p.name), p.width);
            lines.push(`      ${p.name} = ${formatGoldenVerilogLiteral(bits, p.width)};`);
          }
        } else {
          lines.push("      start = 1'b0;");
        }
        lines.push(`      #8; ${clockName} = 1'b1; #2;`);
        lines.push('      wait_cyc = wait_cyc + 1;');
        lines.push('    end');
        lines.push(
          `    if (done !== 1'b1) begin tb_fail = 1'b1; #2 $fatal(1, "GOLDEN_ORACLE_TIMEOUT tx_start_cycle=%0d (done did not assert within 16384 cycles)", ${ev.startCi}); end`
        );
        emitChecks(ev.doneCi, ev.doneVec, false);
        lines.push(`    #8; ${clockName} = 1'b0; #2;`);
      }
    }
  } else {
    for (let ci = 0; ci < vectors.length; ci++) {
      const vec = vectors[ci] || {};
      for (const p of nonClockInputs) {
        const bits = formatGoldenVectorLiteralBits(readInputVal(vec, p.name), p.width);
        lines.push(`    ${p.name} = ${formatGoldenVerilogLiteral(bits, p.width)};`);
      }
      if (clockName) {
        if (explicitClock) {
          const cBit = formatGoldenVectorLiteralBits(readInputVal(vec, clockName), 1);
          lines.push(`    #5; ${clockName} = 1'b${cBit}; #5;`);
          emitChecks(ci, vec, ci < firstActiveClockCycle);
        } else if (isMealyClocked && !(ci === 0 && isSyncResetAsserted(vec)) && vec?.sample_phase !== 'post_edge') {
          // Mealy / latency_cycles=0 clocked module: sample y[t]=g(s[t],x[t]) pre-posedge (including mid-run sync reset!), then commit s[t+1]=f(s[t],x[t])
          lines.push('    #8;');
          emitChecks(ci, vec, false);
          lines.push(`    ${clockName} = 1'b1; #8; ${clockName} = 1'b0; #2;`);
        } else {
          lines.push(`    #8; ${clockName} = 1'b1; #2;`);
          emitChecks(ci, vec, false);
          lines.push(`    #8; ${clockName} = 1'b0; #2;`);
        }
      } else {
        lines.push('    #10;');
        emitChecks(ci, vec, false);
      }
    }
  }

  lines.push(
    `    $display("GOLDEN_ORACLE_PASS: %0d vectors verified on ${top}", ${vectors.length});`,
    '    $finish;',
    '  end',
    '  initial begin #20000000; $fatal(1, "GOLDEN_ORACLE_TIMEOUT"); end',
    'endmodule',
    ''
  );

  return lines.join('\n');
}
