#!/usr/bin/env node
/**
 * Spec2RTL Studio — Cross-Platform CLI Launcher (`bin/spec2rtl-studio.mjs`).
 *
 * Usage:
 *   spec2rtl-studio web [--port 3080] [--workspace <dir>] [--no-open] [--no-workspace]
 *                       [--code-mode on|off] [--decision-model on|off]
 *                       [--decision-driver hybrid|openrouter|calibrated-local]
 *                       [--strict-lockin] [--interactive-approval]
 *   spec2rtl-studio headless [flags...] [-- extra-runtime-args...]
 *   spec2rtl-studio dump [flags...]
 *   spec2rtl-studio test
 *   spec2rtl-studio setup [--bootstrap]
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveDshBinPath } from '../src/host/dsh-resolve.mjs';
import { writeExpandedRuntimeModelPatch } from '../src/host/model-patch.mjs';
import { setupRuntime } from '../scripts/setup-runtime.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PKG_ROOT = path.resolve(__dirname, '..');

function parseTrustedHostsList(raw) {
  return String(raw || '')
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function resolveWebBindHost(rawHost, options = {}) {
  const input = String(rawHost ?? '').trim();
  if (!input) return '';
  const isContainer =
    typeof options.isContainer === 'boolean'
      ? options.isContainer
      : process.env.SPEC2RTL_CONTAINER === '1' || fs.existsSync('/.dockerenv');
  const lower = input.toLowerCase();
  if (lower === 'container' || lower === 'auto' || (isContainer && (lower === '0.0.0.0' || lower === '::'))) {
    const ifaces = options.interfaces || os.networkInterfaces();
    for (const entries of Object.values(ifaces || {})) {
      for (const entry of entries || []) {
        const fam = entry?.family === 4 || entry?.family === 'IPv4';
        if (fam && !entry.internal && entry.address && entry.address !== '0.0.0.0') {
          return entry.address;
        }
      }
    }
    return '127.0.0.1';
  }
  return input;
}

export function parseArgs(argv, env = process.env) {
  const modes = new Set(['web', 'headless', 'test', 'dump', 'setup']);
  let mode = 'web';
  let idx = 0;
  if (argv[0] && modes.has(argv[0])) {
    mode = argv[0];
    idx = 1;
  }

  const opts = {
    mode,
    host: String(env?.SPEC2RTL_HOST || '').trim(),
    port: Number(env?.SPEC2RTL_PORT) || 3080,
    publicUrl: String(env?.SPEC2RTL_PUBLIC_URL || '').trim(),
    trustedHosts: parseTrustedHostsList(env?.SPEC2RTL_TRUSTED_HOSTS),
    workspace: process.cwd(),
    noOpen: false,
    noWorkspace: false,
    strictLockin: false,
    interactiveApproval: false,
    bootstrap: false,
    codeMode: '',
    decisionModel: '',
    decisionDriver: '',
    extraArgs: [],
  };

  for (; idx < argv.length; idx++) {
    const a = argv[idx];
    if (a === '--') {
      opts.extraArgs.push(...argv.slice(idx + 1));
      break;
    } else if (a === '--host' && argv[idx + 1]) {
      opts.host = argv[++idx];
    } else if (a === '--port' && argv[idx + 1]) {
      opts.port = Number(argv[++idx]) || 3080;
    } else if (a === '--public-url' && argv[idx + 1]) {
      opts.publicUrl = argv[++idx];
    } else if (a === '--trusted-host' && argv[idx + 1]) {
      opts.trustedHosts.push(...parseTrustedHostsList(argv[++idx]));
    } else if (a === '--workspace' && argv[idx + 1]) {
      opts.workspace = path.resolve(argv[++idx]);
    } else if (a === '--no-open') {
      opts.noOpen = true;
    } else if (a === '--no-workspace') {
      opts.noWorkspace = true;
    } else if (a === '--strict-lockin' || a === '--strict-deepseek') {
      opts.strictLockin = true;
    } else if (a === '--interactive-approval') {
      opts.interactiveApproval = true;
    } else if (a === '--bootstrap') {
      opts.bootstrap = true;
    } else if (a === '--code-mode' && argv[idx + 1]) {
      opts.codeMode = argv[++idx];
    } else if (a === '--decision-model' && argv[idx + 1]) {
      opts.decisionModel = argv[++idx];
    } else if (a === '--decision-driver' && argv[idx + 1]) {
      opts.decisionDriver = argv[++idx];
    } else if (a === '-h' || a === '--help') {
      printHelp();
      process.exit(0);
    } else {
      opts.extraArgs.push(a);
    }
  }
  opts.trustedHosts = [...new Set(opts.trustedHosts)];
  return opts;
}

function printHelp() {
  console.log(`Spec2RTL Studio CLI

Usage:
  spec2rtl-studio [web|headless|dump|test|setup] [options]

Options:
  --host <ip|container>      Web bind IP literal (or "container" for eth0 IPv4)
  --port <n>                 Web Cockpit port (default: 3080)
  --public-url <url>         Advertised HTTP(S) root URL (for Docker/proxy)
  --trusted-host <host>      Extra Host authority admitted by /api fence
  --workspace <dir>          Hardware workspace directory (default: cwd)
  --no-open                  Do not auto-open browser tab
  --no-workspace             Start in chat-only no-workspace directory
  --code-mode <on|off>       Toggle Code Mode (PTC batching)
  --decision-model <on|off>  Toggle System-1 Decision Control Plane
  --decision-driver <name>   hybrid | openrouter | calibrated-local
  --strict-lockin            Enforce strict single-provider lock-in overlay
  --interactive-approval     Prompt before shell/EDA commands
  --bootstrap                (with setup) Clone & build .runtime/dsh
`);
}

function loadStoredOpenRouterKey() {
  if (!process.env.OPENROUTER_API_KEY) {
    const credFile = path.join(os.homedir(), '.dsh', '.credentials.yaml');
    if (fs.existsSync(credFile)) {
      const raw = fs.readFileSync(credFile, 'utf8');
      const m = raw.match(/^\s*OPENROUTER_API_KEY\s*:\s*(.+)$/m);
      if (m) {
        const val = m[1].trim().replace(/^['"]|['"]$/g, '');
        if (val) process.env.OPENROUTER_API_KEY = val;
      }
    }
  }
  const settingsFile = path.join(os.homedir(), '.dsh', 'spec2rtl-studio.json');
  if (fs.existsSync(settingsFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        if (!process.env.OPENROUTER_DECISION_MODEL && typeof parsed.decisionModelId === 'string' && parsed.decisionModelId.trim()) {
          process.env.OPENROUTER_DECISION_MODEL = parsed.decisionModelId.trim();
        }
        if (!process.env.OPENROUTER_DECISION_URL && typeof parsed.decisionApiUrl === 'string' && parsed.decisionApiUrl.trim()) {
          process.env.OPENROUTER_DECISION_URL = parsed.decisionApiUrl.trim();
        }
      }
    } catch {
      // Ignore malformed settings file
    }
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.mode === 'setup') {
    setupRuntime({ bootstrap: opts.bootstrap });
    return;
  }

  if (opts.codeMode) process.env.SPEC2RTL_CODE_MODE = opts.codeMode;
  if (opts.decisionModel) process.env.SPEC2RTL_DECISION_MODEL = opts.decisionModel;
  if (opts.decisionDriver) process.env.SPEC2RTL_DECISION_DRIVER = opts.decisionDriver;

  if (opts.mode === 'test') {
    const testDir = path.join(PKG_ROOT, 'tests');
    const testFiles = fs.readdirSync(testDir)
      .filter((f) => f.endsWith('.test.mjs'))
      .map((f) => path.join(testDir, f));
    const res = spawnSync(process.execPath, ['--use-system-ca', '--test', ...testFiles], {
      cwd: PKG_ROOT,
      stdio: 'inherit',
    });
    process.exit(res.status ?? 1);
  }

  setupRuntime({ quiet: true });
  loadStoredOpenRouterKey();

  const dshBin = resolveDshBinPath({ required: true });

  if (!opts.interactiveApproval) {
    process.env.DSH_PERMISSION_MODE = 'danger-full-access';
  } else {
    delete process.env.DSH_PERMISSION_MODE;
  }

  let workspace = opts.workspace;
  if (opts.noWorkspace) {
    workspace = path.join(os.homedir(), '.dsh', 'no-workspace', 'default');
    fs.mkdirSync(workspace, { recursive: true });
  }
  process.env.SPEC2RTL_WATCH_CWD = workspace;

  const patchArgs = [];
  const desktopModelPatch = path.join(os.homedir(), '.dsh', 'profiles', 'desktop', 'cordis.patch.yml');
  if (!opts.strictLockin && fs.existsSync(desktopModelPatch)) {
    const runtimePatchMode = opts.mode === 'headless' ? 'headless' : 'web';
    const expandedModelPatch = path.join(os.tmpdir(), `spec2rtl-${runtimePatchMode}-model.patch.yml`);
    const written = writeExpandedRuntimeModelPatch({
      desktopPatchPath: desktopModelPatch,
      outPath: expandedModelPatch,
      mode: runtimePatchMode,
    });
    patchArgs.push('--patch', written || desktopModelPatch);
  }

  if (opts.mode === 'headless') {
    patchArgs.push('--patch', path.join(PKG_ROOT, 'config', 'headless.patch.yml'));
  } else {
    patchArgs.push('--patch', path.join(PKG_ROOT, 'config', 'studio.patch.yml'));
  }

  if (opts.strictLockin) {
    process.env.SPEC2RTL_STRICT_DEEPSEEK = '1';
    patchArgs.push('--patch', path.join(PKG_ROOT, 'config', 'strict-lockin.patch.yml'));
  } else {
    delete process.env.SPEC2RTL_STRICT_DEEPSEEK;
  }

  let nodeArgs;
  if (opts.mode === 'dump') {
    nodeArgs = ['--use-system-ca', dshBin, '--profile', 'web', ...patchArgs, '--dump-config', ...opts.extraArgs];
  } else if (opts.mode === 'headless') {
    nodeArgs = ['--use-system-ca', dshBin, 'headless', ...patchArgs, ...opts.extraArgs];
  } else {
    const bindHost = resolveWebBindHost(opts.host);
    const displayTarget = opts.publicUrl || `http://${bindHost || '127.0.0.1'}:${opts.port}`;
    console.log(`=== Starting Spec2RTL Studio Web UI at ${displayTarget} ===`);
    const webFlags = ['--port', String(opts.port)];
    if (bindHost) webFlags.push('--host', bindHost);
    if (opts.publicUrl) webFlags.push('--public-url', opts.publicUrl);
    for (const th of opts.trustedHosts) {
      webFlags.push('--trusted-host', th);
    }
    if (opts.noOpen) webFlags.push('--no-open');
    nodeArgs = ['--use-system-ca', dshBin, 'web', ...patchArgs, ...webFlags, ...opts.extraArgs];
  }

  const res = spawnSync(process.execPath, nodeArgs, {
    cwd: workspace,
    stdio: 'inherit',
  });
  process.exit(res.status ?? 0);
}

function isDirectCliInvocation() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(__filename);
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(__filename);
  }
}

if (isDirectCliInvocation()) {
  main();
}
