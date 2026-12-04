/**
 * Cross-platform EDA Execution Bridge (Windows native PATH -> transparent WSL Ubuntu-22.04 bridge).
 * Translates Windows drive paths (C:\...) to /mnt/c/... and parses Yosys 0.9+ synthesis statistics
 * (including zero-latch verification and flip-flop/cell counts).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const DEFAULT_WSL_DISTRO = process.env.SPEC2RTL_WSL_DISTRO || 'Ubuntu-22.04';

/** Cache resolved tool locations during process lifetime (cleared in tests via resetEdaToolCache()). */
const toolResolutionCache = new Map();
let cachedPythonTestRunner = null;
let cachedVerilatorMajor = null;

export function resetEdaToolCache() {
  toolResolutionCache.clear();
  cachedPythonTestRunner = null;
  cachedVerilatorMajor = null;
}

/**
 * Detect and cache Verilator major version (e.g. 4 on Ubuntu 22.04, 5 on Debian Bookworm+)
 * so version-specific warning flags like `-Wno-EOFNEWLINE` (added in Verilator 5) are only
 * appended where supported.
 */
export async function getVerilatorMajorVersion(options = {}) {
  if (!options.noCache && cachedVerilatorMajor !== null) {
    return cachedVerilatorMajor;
  }
  const res = await runEdaCommand('verilator', ['--version'], {
    cwd: options.cwd || process.cwd(),
    timeoutMs: 4000,
    signal: options.signal,
  });
  const text = [res.stdout, res.stderr].filter(Boolean).join('\n');
  const m = text.match(/Verilator\s+(\d+)/i);
  const major = m ? Number(m[1]) : 0;
  if (!options.noCache && res.available !== false) {
    cachedVerilatorMajor = major;
  }
  return major;
}

/**
 * Cache Python/pytest availability once per process to avoid repeated `--version` probes.
 */
export async function resolvePythonTestRunner(cwd = process.cwd(), options = {}) {
  if (!options.noCache && cachedPythonTestRunner) {
    return cachedPythonTestRunner;
  }

  let result = { pyCmd: 'python3', usePytest: false };
  const winPy = await resolveEdaTool('python', { preferWsl: false });
  if (winPy.found) {
    const checkWinPytest = await runEdaCommand('python', ['-m', 'pytest', '--version'], {
      cwd,
      timeoutMs: 4000,
      preferWsl: false,
      signal: options.signal,
    });
    if (checkWinPytest.ok) {
      result = { pyCmd: 'python', usePytest: true };
    }
  }
  if (!result.usePytest) {
    const wslPy = await resolveEdaTool('python3', { preferWsl: true });
    if (wslPy.found) {
      const checkWslPytest = await runEdaCommand('python3', ['-m', 'pytest', '--version'], {
        cwd,
        timeoutMs: 4000,
        preferWsl: true,
        signal: options.signal,
      });
      if (checkWslPytest.ok) {
        result = { pyCmd: 'python3', usePytest: true };
      }
    }
  }
  if (!result.usePytest && winPy.found) {
    const wslPy = await resolveEdaTool('python3');
    if (!wslPy.found) {
      result = { pyCmd: 'python', usePytest: false };
    }
  }

  if (!options.noCache) {
    cachedPythonTestRunner = result;
  }
  return result;
}

/**
 * Locate Altera/Intel Quartus II 13.0sp1 binary directory on Windows hosts.
 */
export function resolveQuartusBinDir() {
  const candidates = [
    process.env.SPEC2RTL_QUARTUS_BIN,
    process.env.QUARTUS_ROOTDIR ? path.join(process.env.QUARTUS_ROOTDIR, 'bin64') : null,
    process.env.QUARTUS_ROOTDIR ? path.join(process.env.QUARTUS_ROOTDIR, 'bin') : null,
    'C:\\altera\\13.0sp1\\quartus\\bin64',
    'C:\\altera\\13.0sp1\\quartus\\bin',
    'C:\\altera\\13.0\\quartus\\bin64',
    'D:\\altera\\13.0sp1\\quartus\\bin64',
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'quartus_map.exe'))) {
      return dir;
    }
  }
  return null;
}

/**
 * Deterministically convert a Windows path (e.g. C:\foo\bar.sv) to a WSL mount path (/mnt/c/foo/bar.sv).
 */
export function winPathToWsl(inputPath) {
  const s = String(inputPath || '').trim();
  if (!s) return s;
  if (s.startsWith('/mnt/') || s.startsWith('/usr/') || s.startsWith('/tmp/')) {
    return s;
  }
  const abs = /^[A-Za-z]:[\\/]/.test(s) ? s : path.resolve(s);
  const m = abs.match(/^([A-Za-z]):[\\/](.*)$/);
  if (m) {
    const drive = m[1].toLowerCase();
    const rest = m[2].replace(/\\/g, '/');
    return `/mnt/${drive}/${rest}`;
  }
  return s.replace(/\\/g, '/');
}

/**
 * Normalize an arbitrary CLI argument for Linux/WSL consumption when needed.
 */
function normalizeArgForWsl(arg) {
  const s = String(arg ?? '');
  if (!s) return s;
  if (/^[A-Za-z]:[\\/]/.test(s)) {
    return winPathToWsl(s);
  }
  // Convert Windows relative path separators like rtl\fifo.sv -> rtl/fifo.sv
  if (!s.startsWith('-') && s.includes('\\')) {
    return s.replace(/\\/g, '/');
  }
  return s;
}

async function execRaw(command, args, options = {}) {
  const { cwd = process.cwd(), timeoutMs = 30000, signal, env } = options;
  const startedAt = Date.now();
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd,
      timeout: timeoutMs,
      signal,
      env: env ?? process.env,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 1024 * 1024 * 8,
    });
    return {
      ok: true,
      exitCode: 0,
      stdout: stdout || '',
      stderr: stderr || '',
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    const notFound = err?.code === 'ENOENT';
    const killed = Boolean(err?.killed);
    return {
      ok: false,
      notFound,
      killed,
      exitCode: typeof err?.code === 'number' ? err.code : 1,
      stdout: err?.stdout ? String(err.stdout) : '',
      stderr: err?.stderr ? String(err.stderr) : err?.message || String(err),
      durationMs: Date.now() - startedAt,
    };
  }
}

/**
 * Resolve an executable on Windows native PATH first, then inside WSL Ubuntu-22.04.
 * Returns { found, backend: 'win32' | 'wsl' | null, binary, distro? }.
 */
export async function resolveEdaTool(cmdName, options = {}) {
  const distro = options.wslDistro || DEFAULT_WSL_DISTRO;
  const preferWsl = options.preferWsl ?? process.env.SPEC2RTL_PREFER_WSL === '1';
  const cacheKey = `${cmdName}::${distro}::${preferWsl}`;
  if (!options.noCache && toolResolutionCache.has(cacheKey)) {
    return toolResolutionCache.get(cacheKey);
  }

  let resolved = { found: false, backend: null, binary: cmdName, distro };

  if (process.platform !== 'win32') {
    const which = await execRaw('which', [cmdName], { timeoutMs: 3000 });
    if (which.ok && which.stdout.trim()) {
      resolved = { found: true, backend: 'native', binary: which.stdout.trim().split(/\r?\n/)[0] };
    }
    if (!options.noCache) toolResolutionCache.set(cacheKey, resolved);
    return resolved;
  }

  if (!preferWsl) {
    if (process.platform === 'win32' && /^(quartus_|vsim$|vlog$)/i.test(cmdName)) {
      const qBin = resolveQuartusBinDir();
      if (cmdName.toLowerCase().startsWith('quartus_') && qBin) {
        const exe = path.join(qBin, `${cmdName}.exe`);
        if (fs.existsSync(exe)) {
          resolved = { found: true, backend: 'win32', binary: exe };
          if (!options.noCache) toolResolutionCache.set(cacheKey, resolved);
          return resolved;
        }
      }
      if (/^(vsim|vlog)$/i.test(cmdName)) {
        const msDirs = [
          'C:\\altera\\13.0sp1\\modelsim_ase\\win32aloem',
          'C:\\altera\\13.0sp1\\modelsim_ae\\win32aloem',
        ];
        for (const md of msDirs) {
          const exe = path.join(md, `${cmdName}.exe`);
          if (fs.existsSync(exe)) {
            resolved = { found: true, backend: 'win32', binary: exe };
            if (!options.noCache) toolResolutionCache.set(cacheKey, resolved);
            return resolved;
          }
        }
      }
    }

    const whereRes = await execRaw('where.exe', [cmdName], { timeoutMs: 3000 });
    if (whereRes.ok && whereRes.stdout.trim()) {
      const validPaths = whereRes.stdout
        .trim()
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((p) => p && !/[\\/]Microsoft[\\/]WindowsApps[\\/]/i.test(p));
      if (validPaths.length > 0) {
        resolved = { found: true, backend: 'win32', binary: validPaths[0] };
        if (!options.noCache) toolResolutionCache.set(cacheKey, resolved);
        return resolved;
      }
    }
  }

  // Fallback seamlessly to WSL distro (/usr/bin/<cmdName> or /bin/sh lookup, avoiding broken user profile PATH)
  const wslCheck = await execRaw(
    'wsl.exe',
    ['-d', distro, '--', '/usr/bin/which', cmdName],
    { timeoutMs: 5000 }
  );
  if (wslCheck.ok && wslCheck.stdout.trim()) {
    const wslBin = wslCheck.stdout.trim().split(/\r?\n/)[0].trim();
    resolved = { found: true, backend: 'wsl', binary: wslBin, distro };
  }

  if (!options.noCache) toolResolutionCache.set(cacheKey, resolved);
  return resolved;
}

/**
 * Run an EDA / Python / C++ command using native binary if available, else WSL bridge.
 */
export async function runEdaCommand(cmdName, args = [], options = {}) {
  const cwd = options.cwd ? path.resolve(options.cwd) : process.cwd();
  const timeoutMs = options.timeoutMs ?? 30000;
  const signal = options.signal;

  const target = await resolveEdaTool(cmdName, options);
  if (!target.found) {
    return {
      ok: false,
      available: false,
      backend: null,
      exitCode: 127,
      stdout: '',
      stderr: `Executable "${cmdName}" was not found on Windows PATH or inside WSL (${options.wslDistro || DEFAULT_WSL_DISTRO}).`,
      durationMs: 0,
    };
  }

  if (target.backend === 'wsl') {
    const translatedArgs = args.map((a) => normalizeArgForWsl(a));
    // Passing cwd on Windows causes wsl.exe to start in the matching /mnt/<drive>/... directory automatically
    const res = await execRaw('wsl.exe', ['-d', target.distro, '--', target.binary, ...translatedArgs], {
      cwd,
      timeoutMs,
      signal,
    });
    return {
      ...res,
      available: true,
      backend: 'wsl',
      binary: target.binary,
    };
  }

  const res = await execRaw(target.binary, args, {
    cwd,
    timeoutMs,
    signal,
  });
  return {
    ...res,
    available: true,
    backend: target.backend,
    binary: target.binary,
  };
}

/**
 * Parse Yosys synthesis statistics from either `stat -json` OR Yosys 0.9 text `stat`.
 */
export function parseYosysStatOutput(rawText = '') {
  const text = String(rawText || '').trim();
  const result = {
    wires: 0,
    wire_bits: 0,
    memories: 0,
    memory_bits: 0,
    cells_total: 0,
    dff_count: 0,
    latch_count: 0,
    cell_breakdown: {},
    latch_warnings: [],
  };

  if (!text) return result;

  // Detect inferred-latch warnings/errors printed by Yosys `proc_dlatch` (Yosys 0.9 emits Warning, Yosys 0.23+ emits ERROR for always_comb)
  for (const line of text.split(/\r?\n/)) {
    if (/\bno\s+latch\s+inferred/i.test(line)) continue;
    if (/latch/i.test(line) && (/(?:warning|error)/i.test(line) || /\$dlatch/i.test(line))) {
      result.latch_warnings.push(line.trim());
    }
  }

  // 1. Try JSON payload if caller ran `stat -json` on newer Yosys
  const jsonStart = text.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(text.slice(jsonStart));
      const design = parsed?.design || Object.values(parsed?.modules || {})[0];
      if (design && typeof design === 'object') {
        result.wires = Number(design.num_wires || 0);
        result.wire_bits = Number(design.num_wire_bits || 0);
        result.memories = Number(design.num_memories || 0);
        result.memory_bits = Number(design.num_memory_bits || 0);
        result.cells_total = Number(design.num_cells || 0);
        const cells = design.num_cells_by_type || {};
        for (const [cellType, countRaw] of Object.entries(cells)) {
          const count = Number(countRaw || 0);
          result.cell_breakdown[cellType] = count;
          if (/latch/i.test(cellType)) result.latch_count += count;
          if (/dff/i.test(cellType)) result.dff_count += count;
        }
        return result;
      }
    } catch {
      // Fall through to Yosys 0.9 text stat parser
    }
  }

  // 2. Parse Yosys 0.9 text `stat` report (use final hierarchy totals when present to avoid double-counting submodules)
  const hierIdx = text.lastIndexOf('=== design hierarchy ===');
  const statSection = hierIdx >= 0 ? text.slice(hierIdx) : text;
  const lines = statSection.split(/\r?\n/);
  let inCells = false;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    let m;
    if ((m = trimmed.match(/^Number of wires:\s+(\d+)/))) {
      result.wires = Number(m[1]);
      inCells = false;
      continue;
    }
    if ((m = trimmed.match(/^Number of wire bits:\s+(\d+)/))) {
      result.wire_bits = Number(m[1]);
      continue;
    }
    if ((m = trimmed.match(/^Number of memories:\s+(\d+)/))) {
      result.memories = Number(m[1]);
      continue;
    }
    if ((m = trimmed.match(/^Number of memory bits:\s+(\d+)/))) {
      result.memory_bits = Number(m[1]);
      continue;
    }
    if ((m = trimmed.match(/^Number of cells:\s+(\d+)/))) {
      result.cells_total = Number(m[1]);
      inCells = true;
      continue;
    }
    if (inCells) {
      const cellMatch = rawLine.match(/^\s{4,}(\$?\S+)\s+(\d+)\s*$/);
      if (cellMatch) {
        const cellType = cellMatch[1];
        const count = Number(cellMatch[2]);
        result.cell_breakdown[cellType] = (result.cell_breakdown[cellType] || 0) + count;
        if (/latch/i.test(cellType)) {
          result.latch_count += count;
        } else if (/dff/i.test(cellType)) {
          result.dff_count += count;
        }
      } else if (!rawLine.startsWith('  ')) {
        inCells = false;
      }
    }
  }

  if (result.latch_count === 0 && result.latch_warnings.length > 0) {
    const inferredHits = result.latch_warnings.filter((l) => !/\bno\s+latch\s+inferred/i.test(l) && /(?:error|warning)[^\n]*latch\s+inferred|\$dlatch/i.test(l)).length;
    if (inferredHits > 0) result.latch_count = inferredHits;
  }

  return result;
}

/**
 * Inspect installed EDA tool availability (used by cockpit snapshot and tests).
 */
export async function probeAllEdaTools(options = {}) {
  const names = ['python3', 'pytest', 'g++', 'verilator', 'iverilog', 'vvp', 'yosys', 'quartus_map', 'quartus_sim'];
  const entries = await Promise.all(
    names.map(async (name) => {
      if (name === 'pytest') {
        const py = await resolveEdaTool(process.platform === 'win32' ? 'python' : 'python3', options);
        const wslPy = await resolveEdaTool('python3', options);
        const runner = wslPy.found ? wslPy : py;
        if (!runner.found) return [name, { available: false, backend: null }];
        const check = runner.backend === 'wsl'
          ? await execRaw('wsl.exe', ['-d', runner.distro, '--', runner.binary, '-m', 'pytest', '--version'], { timeoutMs: 4000 })
          : await execRaw(runner.binary, ['-m', 'pytest', '--version'], { timeoutMs: 4000 });
        return [name, { available: check.ok, backend: runner.backend, version: (check.stdout || check.stderr).trim().split(/\r?\n/)[0] }];
      }
      const res = await resolveEdaTool(name, options);
      return [name, { available: res.found, backend: res.backend, binary: res.binary }];
    })
  );
  return Object.fromEntries(entries);
}
