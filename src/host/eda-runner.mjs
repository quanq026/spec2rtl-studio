/**
 * Cross-platform 3-Tier EDA Execution Bridge:
 *   Tier 1: Native OS PATH / YosysHQ OSS CAD Suite (Windows/Linux/macOS)
 *   Tier 2: Transparent WSL bridge (Ubuntu-22.04 or default WSL distro) on Windows
 *   Tier 3: Embedded `@yowasp/yosys` WebAssembly (WASI) fallback — zero external EDA installs required
 * Translates Windows drive paths (C:\...) to /mnt/c/... and parses Yosys 0.9–0.71+ synthesis statistics
 * (including zero-latch verification, critical-path logic depth, combinational SCC loops, and cell counts).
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
let yosysWasmLoaderPromise = null;

export function resetEdaToolCache() {
  toolResolutionCache.clear();
  cachedPythonTestRunner = null;
  cachedVerilatorMajor = null;
}

async function loadYosysWasm() {
  if (!yosysWasmLoaderPromise) {
    yosysWasmLoaderPromise = import('@yowasp/yosys')
      .then((mod) => (mod && typeof mod.runYosys === 'function' ? mod : null))
      .catch(() => null);
  }
  return yosysWasmLoaderPromise;
}

export async function isYosysWasmAvailable() {
  const mod = await loadYosysWasm();
  return Boolean(mod && typeof mod.runYosys === 'function');
}

/**
 * Locate YosysHQ OSS CAD Suite binary directory on Windows hosts when installed.
 */
export function resolveOssCadSuiteBinDir() {
  const candidates = [
    process.env.SPEC2RTL_OSS_CAD_BIN,
    process.env.OSS_CAD_SUITE_ROOT ? path.join(process.env.OSS_CAD_SUITE_ROOT, 'bin') : null,
    'C:\\oss-cad-suite\\bin',
    path.join(os.homedir(), 'oss-cad-suite', 'bin'),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'oss-cad-suite', 'bin') : null,
    'D:\\oss-cad-suite\\bin',
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'yosys.exe')) || fs.existsSync(path.join(dir, 'iverilog.exe'))) {
      return dir;
    }
  }
  return null;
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
 * Resolve an executable across 3 tiers:
 *   Tier 1: Native OS PATH / Quartus / YosysHQ OSS CAD Suite
 *   Tier 2: WSL distro (Ubuntu-22.04 or default installed WSL distro on Windows)
 *   Tier 3: Embedded `@yowasp/yosys` WASM runtime for `yosys`
 * Returns { found, backend: 'native' | 'win32' | 'wsl' | 'wasm-yosys' | null, binary, distro?, ossCadBin? }.
 */
export async function resolveEdaTool(cmdName, options = {}) {
  const distro = options.wslDistro || process.env.SPEC2RTL_WSL_DISTRO || DEFAULT_WSL_DISTRO;
  const preferWsl = options.preferWsl ?? process.env.SPEC2RTL_PREFER_WSL === '1';
  const forceWasm = Boolean(options.forceWasm || process.env.SPEC2RTL_FORCE_WASM_EDA === '1');
  const cacheKey = `${cmdName}::${distro}::${preferWsl}::${forceWasm}`;
  if (!options.noCache && toolResolutionCache.has(cacheKey)) {
    return toolResolutionCache.get(cacheKey);
  }

  let resolved = { found: false, backend: null, binary: cmdName, distro };

  if (forceWasm) {
    if (cmdName === 'yosys' && (await isYosysWasmAvailable())) {
      resolved = { found: true, backend: 'wasm-yosys', binary: '@yowasp/yosys' };
    } else if (cmdName === 'verilator' || cmdName === 'iverilog' || cmdName === 'vvp') {
      resolved = { found: false, backend: null, binary: cmdName };
    }
    if (cmdName === 'yosys' || cmdName === 'verilator' || cmdName === 'iverilog' || cmdName === 'vvp') {
      if (!options.noCache) toolResolutionCache.set(cacheKey, resolved);
      return resolved;
    }
  }

  if (process.platform !== 'win32') {
    const which = await execRaw('which', [cmdName], { timeoutMs: 3000 });
    if (which.ok && which.stdout.trim()) {
      resolved = { found: true, backend: 'native', binary: which.stdout.trim().split(/\r?\n/)[0] };
    } else if (cmdName === 'yosys' && (await isYosysWasmAvailable())) {
      resolved = { found: true, backend: 'wasm-yosys', binary: '@yowasp/yosys' };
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

    // Check YosysHQ OSS CAD Suite on Windows before general PATH lookup
    const ossBin = resolveOssCadSuiteBinDir();
    if (ossBin) {
      const candidates = cmdName === 'verilator' ? ['verilator.exe', 'verilator_bin.exe'] : [`${cmdName}.exe`];
      for (const exeName of candidates) {
        const exePath = path.join(ossBin, exeName);
        if (fs.existsSync(exePath)) {
          resolved = { found: true, backend: 'win32', binary: exePath, ossCadBin: ossBin };
          if (!options.noCache) toolResolutionCache.set(cacheKey, resolved);
          return resolved;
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

  // Tier 2: Fallback seamlessly to WSL distro (configured distro, then default installed WSL distro)
  const wslCheck = await execRaw(
    'wsl.exe',
    ['-d', distro, '--', '/usr/bin/which', cmdName],
    { timeoutMs: 5000 }
  );
  if (wslCheck.ok && wslCheck.stdout.trim()) {
    const wslBin = wslCheck.stdout.trim().split(/\r?\n/)[0].trim();
    resolved = { found: true, backend: 'wsl', binary: wslBin, distro };
  } else if (!options.wslDistro && !process.env.SPEC2RTL_WSL_DISTRO) {
    const defaultWslCheck = await execRaw(
      'wsl.exe',
      ['--', '/usr/bin/which', cmdName],
      { timeoutMs: 5000 }
    );
    if (defaultWslCheck.ok && defaultWslCheck.stdout.trim()) {
      const wslBin = defaultWslCheck.stdout.trim().split(/\r?\n/)[0].trim();
      resolved = { found: true, backend: 'wsl', binary: wslBin, distro: '' };
    }
  }

  // Tier 3: Embedded YoWASP WebAssembly Yosys fallback when neither native nor WSL has yosys
  if (!resolved.found && cmdName === 'yosys' && (await isYosysWasmAvailable())) {
    resolved = { found: true, backend: 'wasm-yosys', binary: '@yowasp/yosys' };
  }

  if (!options.noCache) toolResolutionCache.set(cacheKey, resolved);
  return resolved;
}

function resolveHostPathForWasm(rawPath, cwd) {
  let s = String(rawPath || '').trim();
  if (!s) return s;
  if (process.platform === 'win32') {
    const mntMatch = s.match(/^\/mnt\/([a-z])\/(.*)$/i);
    if (mntMatch) {
      s = `${mntMatch[1].toUpperCase()}:\\${mntMatch[2].replace(/\//g, '\\')}`;
    }
  }
  return path.isAbsolute(s) ? path.resolve(s) : path.resolve(cwd, s);
}

/**
 * Execute Yosys inside the embedded `@yowasp/yosys` WASI virtual filesystem, transparently
 * mounting host `read_verilog` inputs (and local `` `include `` headers) and writing `-dump_vcd`
 * outputs back to host disk (including on non-zero `Exit` such as SAT counterexamples).
 */
export async function runYosysWasm(args = [], options = {}) {
  const cwd = options.cwd ? path.resolve(options.cwd) : process.cwd();
  const startedAt = Date.now();
  const mod = await loadYosysWasm();
  if (!mod || typeof mod.runYosys !== 'function') {
    return {
      ok: false,
      available: false,
      backend: null,
      exitCode: 127,
      stdout: '',
      stderr: 'Embedded @yowasp/yosys module is not installed.',
      durationMs: 0,
    };
  }

  const filesIn = Object.create(null);
  const mountedInputs = new Map();
  const outputMappings = [];
  let inIdx = 0;
  let outIdx = 0;

  const mountInputFile = (rawToken) => {
    const absPath = resolveHostPathForWasm(rawToken, cwd);
    if (!absPath || !fs.existsSync(absPath)) return null;
    if (mountedInputs.has(absPath)) return mountedInputs.get(absPath);
    const safeBase = path.basename(absPath).replace(/[^A-Za-z0-9._-]/g, '_') || `in_${inIdx}.sv`;
    const vfsName = `__vfs_${inIdx++}_${safeBase}`;
    const rawBuf = fs.readFileSync(absPath);
    filesIn[vfsName] = new Uint8Array(rawBuf.buffer, rawBuf.byteOffset, rawBuf.byteLength);
    mountedInputs.set(absPath, vfsName);

    // Mount any local `include "..." headers alongside the RTL file if present on disk
    try {
      const txt = rawBuf.toString('utf8');
      const dir = path.dirname(absPath);
      for (const inc of txt.matchAll(/`include\s+"([^"]+)"/g)) {
        const relInc = inc[1].trim();
        if (!relInc || relInc.startsWith('/') || relInc.includes('..')) continue;
        const incAbs = path.resolve(dir, relInc);
        if (fs.existsSync(incAbs) && !filesIn[relInc]) {
          const incBuf = fs.readFileSync(incAbs);
          filesIn[relInc] = new Uint8Array(incBuf.buffer, incBuf.byteOffset, incBuf.byteLength);
        }
      }
    } catch {
      // Non-fatal include scan
    }
    return vfsName;
  };

  const rewriteYosysScript = (scriptText) => {
    let rewritten = String(scriptText || '');
    rewritten = rewritten.replace(
      /\bread_verilog\b((?:\s+-[A-Za-z0-9_-]+)*)\s+(?:"([^"]+)"|'([^']+)'|([^\s;]+))/g,
      (full, flags, dq, sq, bare) => {
        const rawTok = dq ?? sq ?? bare ?? '';
        const vfsName = mountInputFile(rawTok);
        if (!vfsName) return full;
        return `read_verilog${flags} "${vfsName}"`;
      }
    );
    rewritten = rewritten.replace(
      /-dump_vcd\s+(?:"([^"]+)"|'([^']+)'|([^\s;]+))/g,
      (_full, dq, sq, bare) => {
        const rawTok = dq ?? sq ?? bare ?? '';
        const absOutPath = resolveHostPathForWasm(rawTok, cwd);
        const vfsOutName = `__vfs_out_${outIdx++}.vcd`;
        outputMappings.push({ vfsOutName, absOutPath });
        return `-dump_vcd "${vfsOutName}"`;
      }
    );
    return rewritten;
  };

  const wasmArgs = [...args];
  for (let i = 0; i < wasmArgs.length; i++) {
    if (wasmArgs[i] === '-p' && i + 1 < wasmArgs.length) {
      wasmArgs[i + 1] = rewriteYosysScript(wasmArgs[i + 1]);
      i += 1;
    }
  }

  const decOut = new TextDecoder('utf-8');
  const decErr = new TextDecoder('utf-8');
  let stdout = '';
  let stderr = '';
  let exitCode = 0;
  let filesOut = null;

  try {
    filesOut = await mod.runYosys(wasmArgs, filesIn, {
      stdout: (bytes) => {
        if (bytes) stdout += decOut.decode(bytes, { stream: true });
      },
      stderr: (bytes) => {
        if (bytes) stderr += decErr.decode(bytes, { stream: true });
      },
      fetchProgress: () => {},
    });
  } catch (err) {
    if (err && typeof err.code === 'number') {
      exitCode = err.code;
      filesOut = err.files || null;
    } else {
      exitCode = 1;
      stderr += `${stderr ? '\n' : ''}${err?.message || String(err)}`;
    }
  }
  stdout += decOut.decode();
  stderr += decErr.decode();

  if (filesOut && typeof filesOut === 'object') {
    for (const { vfsOutName, absOutPath } of outputMappings) {
      const data = filesOut[vfsOutName];
      if (data !== undefined && data !== null) {
        try {
          fs.mkdirSync(path.dirname(absOutPath), { recursive: true });
          fs.writeFileSync(absOutPath, typeof data === 'string' ? data : Buffer.from(data));
        } catch {
          // Non-fatal VCD copy
        }
      }
    }
  }

  return {
    ok: exitCode === 0,
    available: true,
    backend: 'wasm-yosys',
    binary: '@yowasp/yosys',
    exitCode,
    stdout,
    stderr,
    durationMs: Date.now() - startedAt,
  };
}

/**
 * Run an EDA / Python / C++ command using native binary if available, else WSL bridge, else embedded WASM Yosys.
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
      stderr: `Executable "${cmdName}" was not found on Windows PATH, OSS CAD Suite, or inside WSL (${options.wslDistro || DEFAULT_WSL_DISTRO}).`,
      durationMs: 0,
    };
  }

  if (target.backend === 'wasm-yosys') {
    return runYosysWasm(args, { cwd, timeoutMs, signal });
  }

  if (target.backend === 'wsl') {
    const translatedArgs = args.map((a) => normalizeArgForWsl(a));
    const wslPrefix = target.distro ? ['-d', target.distro, '--'] : ['--'];
    // Passing cwd on Windows causes wsl.exe to start in the matching /mnt/<drive>/... directory automatically
    const res = await execRaw('wsl.exe', [...wslPrefix, target.binary, ...translatedArgs], {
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

  let envOverride;
  if (target.backend === 'win32' && target.ossCadBin) {
    const ossLib = path.resolve(target.ossCadBin, '..', 'lib');
    const curPath = process.env.PATH || process.env.Path || '';
    envOverride = {
      ...process.env,
      PATH: `${target.ossCadBin};${ossLib};${curPath}`,
    };
  }

  const res = await execRaw(target.binary, args, {
    cwd,
    timeoutMs,
    signal,
    ...(envOverride ? { env: envOverride } : {}),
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
    logic_depth: null,
    comb_loops: 0,
    cell_breakdown: {},
    latch_warnings: [],
  };

  if (!text) return result;

  // Parse critical-path logic depth (`ltp -noff`) and combinational SCC loops (`scc -expect 0`)
  const ltpMatches = [...text.matchAll(/Longest topological path in [^\r\n]*?\(length=(\d+)\)/gi)];
  if (ltpMatches.length > 0) {
    result.logic_depth = Math.max(...ltpMatches.map((m) => Number(m[1])));
  }
  const sccMatches = [...text.matchAll(/Found\s+(\d+)\s+SCCs?\b/gi)];
  if (sccMatches.length > 0) {
    result.comb_loops = Math.max(...sccMatches.map((m) => Number(m[1])));
  }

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

  // 2. Parse Yosys 0.9 AND Yosys 0.40+/0.71 text `stat` report (use final hierarchy totals when present)
  const hierIdx = text.lastIndexOf('=== design hierarchy ===');
  const statSection = hierIdx >= 0 ? text.slice(hierIdx) : text;
  const lines = statSection.split(/\r?\n/);
  let inCells = false;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    let m;
    if ((m = trimmed.match(/^(?:Number of wires:\s+(\d+)|(\d+)\s+wires\b)/))) {
      result.wires = Number(m[1] || m[2]);
      inCells = false;
      continue;
    }
    if ((m = trimmed.match(/^(?:Number of wire bits:\s+(\d+)|(\d+)\s+wire bits\b)/))) {
      result.wire_bits = Number(m[1] || m[2]);
      continue;
    }
    if ((m = trimmed.match(/^(?:Number of memories:\s+(\d+)|(\d+)\s+memories\b)/))) {
      result.memories = Number(m[1] || m[2]);
      continue;
    }
    if ((m = trimmed.match(/^(?:Number of memory bits:\s+(\d+)|(\d+)\s+memory bits\b)/))) {
      result.memory_bits = Number(m[1] || m[2]);
      continue;
    }
    if ((m = trimmed.match(/^(?:Number of cells:\s+(\d+)|(\d+)\s+cells\b)/))) {
      result.cells_total = Number(m[1] || m[2]);
      inCells = true;
      continue;
    }
    if (inCells) {
      let cellType = null;
      let count = 0;
      const v09Match = rawLine.match(/^\s{2,}(\$?\S+)\s+(\d+)\s*$/);
      const v40Match = rawLine.match(/^\s{2,}(\d+)\s+(\$?\S+)\s*$/);
      if (v09Match && !/^\d+$/.test(v09Match[1])) {
        cellType = v09Match[1];
        count = Number(v09Match[2]);
      } else if (v40Match && !/^(?:wires?|wire|memories|memory|processes|cells|submodules|public|bits)\b/i.test(v40Match[2])) {
        count = Number(v40Match[1]);
        cellType = v40Match[2];
      }
      if (cellType) {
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
 * Extract Yosys Cone-of-Influence (COI) upstream signals driving a failing output/wire (ChipCraftBrain fault localization).
 * Uses Yosys 0.9+ postfix selection syntax: `select -list w:<signalName> %ci*`.
 */
export async function extractYosysCoiSlice(cwd, files, top, signalName, options = {}) {
  const mod = String(top || '').trim();
  const sig = String(signalName || '').trim();
  if (!/^[A-Za-z_]\w*$/.test(mod) || !/^[A-Za-z_]\w*$/.test(sig) || !Array.isArray(files) || files.length === 0) {
    return { ok: false, available: false, signal: sig, coneSignals: [], summary: '' };
  }
  const target = await resolveEdaTool('yosys', options);
  if (!target.found) {
    return { ok: false, available: false, signal: sig, coneSignals: [], summary: '' };
  }
  const isWsl = target.backend === 'wsl';
  const readCmds = files
    .filter((f) => /\.(v|sv|vh|svh)$/i.test(String(f)))
    .map((f) => {
      const p = isWsl && /^[A-Za-z]:[\\/]/.test(String(f)) ? winPathToWsl(String(f)) : String(f).replace(/\\/g, '/');
      return `read_verilog -sv "${p.replace(/"/g, '\\"')}"`;
    })
    .join('; ');
  if (!readCmds) {
    return { ok: false, available: true, signal: sig, coneSignals: [], summary: '' };
  }

  const script = `${readCmds}; hierarchy -top ${mod}; proc; opt_clean; select -list w:${sig} %ci*`;
  const res = await runEdaCommand('yosys', ['-p', script], {
    cwd,
    timeoutMs: options.timeoutMs ?? 12000,
    signal: options.signal,
  });
  const raw = String(res.stdout || '');
  const prefix = `${mod}/`;
  const seen = new Set();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith(prefix)) continue;
    let item = trimmed.slice(prefix.length).trim();
    if (item.startsWith('\\')) item = item.slice(1);
    // Filter out Yosys internal generated wires/cells (`$...`, `_0_`, etc.)
    if (!item || item.startsWith('$') || /^_\d+_$/.test(item)) continue;
    if (/^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/.test(item)) {
      seen.add(item);
      if (seen.size >= 24) break;
    }
  }
  const coneSignals = [...seen];
  const summary =
    coneSignals.length > 0
      ? `[COI Fault Cone -> "${sig}"]: Upstream driving wires/registers = [${coneSignals.join(', ')}] (focus debug/repair inside this logic cone).`
      : '';
  return {
    ok: coneSignals.length > 0,
    available: true,
    backend: res.backend,
    signal: sig,
    coneSignals,
    summary,
  };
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
        const wslPrefix = runner.distro ? ['-d', runner.distro, '--'] : ['--'];
        const check = runner.backend === 'wsl'
          ? await execRaw('wsl.exe', [...wslPrefix, runner.binary, '-m', 'pytest', '--version'], { timeoutMs: 4000 })
          : await execRaw(runner.binary, ['-m', 'pytest', '--version'], { timeoutMs: 4000 });
        return [name, { available: check.ok, backend: runner.backend, version: (check.stdout || check.stderr).trim().split(/\r?\n/)[0] }];
      }
      const res = await resolveEdaTool(name, options);
      return [name, { available: res.found, backend: res.backend, binary: res.binary }];
    })
  );
  return Object.fromEntries(entries);
}
