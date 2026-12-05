#!/usr/bin/env node
/**
 * Spec2RTL Studio — Standalone Runtime Setup & Plugin Linker (`npm run setup`).
 *
 * 1. Detects an existing built Cordis / DSH runtime (`SPEC2RTL_RUNTIME_DIR`,
 *    `.runtime/dsh`, or sibling `../deepseek-harness`) in <1s.
 * 2. When `--bootstrap` is passed (or no local runtime exists), clones the pinned
 *    upstream MIT runtime into `.runtime/dsh`, applies `patches/runtime-ui-no-workspace.patch`,
 *    and builds it with `pnpm install && pnpm build`.
 * 3. Links `spec2rtl-studio` into the runtime and profile `node_modules` using
 *    canonical uppercase drive-letter junctions on Windows (or symlinks on POSIX),
 *    cleaning up any stale legacy `@deepseek-ai/dsh-rtl-studio` links.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveDshRuntimeRoot } from '../src/host/dsh-resolve.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PKG_ROOT = path.resolve(__dirname, '..');

const UPSTREAM_REPO = process.env.SPEC2RTL_UPSTREAM_REPO || 'https://github.com/deepseek-ai/deepseek-harness.git';
const UPSTREAM_COMMIT = process.env.SPEC2RTL_UPSTREAM_COMMIT || '841f76d3c51966375ebed9b25512ebce4ac02079';
const PATCH_FILE = path.join(PKG_ROOT, 'patches', 'runtime-ui-no-workspace.patch');

function toUpperDrive(p) {
  if (process.platform !== 'win32') return path.resolve(p);
  const abs = path.resolve(p);
  return abs.replace(/^([a-z]):/, (_, d) => `${d.toUpperCase()}:`);
}

function removeLinkIfExists(linkPath) {
  try {
    const stat = fs.lstatSync(linkPath);
    if (stat.isSymbolicLink() || stat.isDirectory()) {
      if (process.platform === 'win32') {
        spawnSync('cmd', ['/c', 'rmdir', linkPath], { stdio: 'ignore' });
      } else {
        fs.unlinkSync(linkPath);
      }
    }
  } catch {
    // Not present
  }
}

function ensurePluginLink(linkPath, targetDir) {
  const canonicalTarget = toUpperDrive(targetDir);
  const parent = path.dirname(linkPath);
  fs.mkdirSync(parent, { recursive: true });

  let needsCreate = true;
  if (fs.existsSync(linkPath)) {
    try {
      const current = toUpperDrive(fs.realpathSync(linkPath));
      if (current === canonicalTarget) {
        needsCreate = false;
      } else {
        removeLinkIfExists(linkPath);
      }
    } catch {
      removeLinkIfExists(linkPath);
    }
  }

  if (needsCreate) {
    if (process.platform === 'win32') {
      const res = spawnSync('cmd', ['/c', 'mklink', '/J', linkPath, canonicalTarget], { encoding: 'utf8' });
      if (res.status !== 0) {
        throw new Error(`Failed to create junction ${linkPath} -> ${canonicalTarget}: ${res.stderr || res.stdout}`);
      }
    } else {
      fs.symlinkSync(canonicalTarget, linkPath, 'dir');
    }
  }
}

function runStep(cmd, args, cwd) {
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(' ')}`);
  }
}

function bootstrapRuntime() {
  const runtimeDir = path.join(PKG_ROOT, '.runtime', 'dsh');
  if (!fs.existsSync(path.join(runtimeDir, '.git'))) {
    fs.mkdirSync(path.dirname(runtimeDir), { recursive: true });
    console.log(`[setup] Cloning Cordis / DSH runtime into ${runtimeDir}...`);
    runStep('git', ['clone', '--depth', '1', UPSTREAM_REPO, runtimeDir], PKG_ROOT);
    try {
      execFileSync('git', ['-C', runtimeDir, 'fetch', '--depth', '1', 'origin', UPSTREAM_COMMIT], { stdio: 'inherit' });
      execFileSync('git', ['-C', runtimeDir, 'checkout', UPSTREAM_COMMIT], { stdio: 'inherit' });
    } catch {
      console.warn('[setup] Note: pinned commit fetch skipped; continuing with default branch HEAD.');
    }
  }

  if (fs.existsSync(PATCH_FILE)) {
    const check = spawnSync('git', ['-C', runtimeDir, 'apply', '--check', PATCH_FILE], { stdio: 'ignore' });
    if (check.status === 0) {
      console.log('[setup] Applying patches/runtime-ui-no-workspace.patch...');
      runStep('git', ['-C', runtimeDir, 'apply', PATCH_FILE], PKG_ROOT);
    } else {
      console.log('[setup] Runtime UI patch already applied or not needed.');
    }
  }

  console.log('[setup] Installing and building runtime (pnpm install && pnpm build)...');
  runStep('pnpm', ['install'], runtimeDir);
  runStep('pnpm', ['build'], runtimeDir);
  return toUpperDrive(runtimeDir);
}

export function setupRuntime({ bootstrap = false, quiet = false } = {}) {
  let runtimeRoot = bootstrap ? '' : resolveDshRuntimeRoot({ required: false });
  if (!runtimeRoot) {
    if (!bootstrap) {
      console.log('[setup] No prebuilt local runtime found in SPEC2RTL_RUNTIME_DIR, .runtime/dsh, or ../deepseek-harness.');
    }
    runtimeRoot = bootstrapRuntime();
  }
  runtimeRoot = toUpperDrive(runtimeRoot);
  const canonicalPkg = toUpperDrive(PKG_ROOT);

  // Ensure embedded npm dependencies (`@yowasp/yosys`, `unpdf`) are installed locally
  const yosysWasmDir = path.join(PKG_ROOT, 'node_modules', '@yowasp', 'yosys');
  const unpdfDir = path.join(PKG_ROOT, 'node_modules', 'unpdf');
  if (!fs.existsSync(yosysWasmDir) || !fs.existsSync(unpdfDir)) {
    if (!quiet) {
      console.log('[setup] Installing embedded Studio dependencies (@yowasp/yosys, unpdf)...');
    }
    runStep('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], PKG_ROOT);
  }

  // Clean up legacy @deepseek-ai/dsh-rtl-studio junctions so Cordis never double-loads plugins
  const legacyLinks = [
    path.join(runtimeRoot, 'node_modules', '@deepseek-ai', 'dsh-rtl-studio'),
    path.join(runtimeRoot, 'apps', 'cli', 'node_modules', '@deepseek-ai', 'dsh-rtl-studio'),
    path.join(os.homedir(), '.dsh', 'profiles', 'web', 'node_modules', '@deepseek-ai', 'dsh-rtl-studio'),
    path.join(os.homedir(), '.dsh', 'profiles', 'headless', 'node_modules', '@deepseek-ai', 'dsh-rtl-studio'),
  ];
  for (const oldLink of legacyLinks) {
    removeLinkIfExists(oldLink);
  }

  // Link standalone `spec2rtl-studio` package into runtime & user profiles
  const targets = [
    path.join(runtimeRoot, 'node_modules', 'spec2rtl-studio'),
    path.join(runtimeRoot, 'apps', 'cli', 'node_modules', 'spec2rtl-studio'),
    path.join(os.homedir(), '.dsh', 'profiles', 'web', 'node_modules', 'spec2rtl-studio'),
    path.join(os.homedir(), '.dsh', 'profiles', 'headless', 'node_modules', 'spec2rtl-studio'),
  ];
  for (const target of targets) {
    ensurePluginLink(target, canonicalPkg);
  }

  if (!quiet) {
    console.log(`[setup] Spec2RTL Studio linked successfully.`);
    console.log(`  Package : ${canonicalPkg}`);
    console.log(`  Runtime : ${runtimeRoot}`);
    console.log(`  Links   : ${targets.length} active (legacy links cleaned)`);
  }
  return { runtimeRoot, packageRoot: canonicalPkg, targets };
}

if (path.resolve(process.argv[1] || '') === path.resolve(__filename)) {
  const args = new Set(process.argv.slice(2));
  const bootstrap = args.has('--bootstrap');
  const quiet = args.has('--quiet');
  setupRuntime({ bootstrap, quiet });
}
