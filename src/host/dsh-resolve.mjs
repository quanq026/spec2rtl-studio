/**
 * Shared Cordis / DSH Runtime Dependency Resolver (`spec2rtl-studio`).
 *
 * Resolves the underlying agent runtime root (`SPEC2RTL_RUNTIME_DIR`, active CLI entry,
 * `.runtime/dsh`, or sibling `../deepseek-harness`) and loads runtime host packages
 * (`@deepseek-ai/schemastery`, `@deepseek-ai/dsh-tools`, `@deepseek-ai/dsh-tool-registry-ptc`).
 *
 * Aligns Windows drive-letter casing with the running host entry (`process.argv[1]`) so
 * ESM/CJS singletons such as `PtcInspectableValue` share exact class identity across
 * `dsh-tool-registry-ptc` and `dsh-ptc-runtime-node`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __selfFile = fileURLToPath(import.meta.url);
const PKG_ROOT = path.resolve(path.dirname(__selfFile), '..', '..');

function preferredWindowsDriveCase() {
  const argv1 = process.argv[1] || '';
  const m = argv1.match(/^([A-Za-z]):[\\/]/);
  if (m) return m[1] === m[1].toLowerCase() ? 'lower' : 'upper';
  return 'upper';
}

export function canonicalizeWindowsPath(filePath) {
  if (process.platform !== 'win32' || typeof filePath !== 'string') return filePath;
  const m = filePath.match(/^([A-Za-z]):(.*)$/);
  if (!m) return filePath;
  const drive = preferredWindowsDriveCase() === 'lower' ? m[1].toLowerCase() : m[1].toUpperCase();
  return `${drive}:${m[2]}`;
}

function isRuntimeRoot(dir) {
  if (!dir || typeof dir !== 'string') return false;
  return fs.existsSync(path.join(dir, 'apps', 'cli', 'lib', 'bin.js'));
}

function detectRuntimeFromArgv() {
  const argv1 = process.argv[1];
  if (!argv1 || !fs.existsSync(argv1)) return '';
  let cur = path.dirname(path.resolve(argv1));
  for (let i = 0; i < 6; i++) {
    if (isRuntimeRoot(cur)) return canonicalizeWindowsPath(cur);
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return '';
}

/**
 * Resolves the local Cordis / DSH runtime root directory.
 * Search order:
 *   1. `SPEC2RTL_RUNTIME_DIR` environment variable
 *   2. Active CLI entrypoint (`process.argv[1]`) if launched from a runtime checkout
 *   3. Project-local `.runtime/dsh` (created by `npm run setup:bootstrap`)
 *   4. Sibling `../deepseek-harness` checkout
 *   5. Ancestor monorepo checkout (`../../..`) if embedded
 */
export function resolveDshRuntimeRoot({ required = false } = {}) {
  const candidates = [
    process.env.SPEC2RTL_RUNTIME_DIR ? path.resolve(process.env.SPEC2RTL_RUNTIME_DIR) : '',
    detectRuntimeFromArgv(),
    path.resolve(PKG_ROOT, '.runtime', 'dsh'),
    path.resolve(PKG_ROOT, '..', 'deepseek-harness'),
    path.resolve(PKG_ROOT, '..', '..', '..'),
  ].filter(Boolean);

  for (const dir of [...new Set(candidates)]) {
    if (isRuntimeRoot(dir)) return canonicalizeWindowsPath(dir);
  }

  if (required) {
    throw new Error(
      `Cordis / DSH runtime not found (expected apps/cli/lib/bin.js). ` +
      `Run "npm run setup" or set SPEC2RTL_RUNTIME_DIR to your built runtime directory.`
    );
  }
  return '';
}

export function resolveDshBinPath({ required = true } = {}) {
  const root = resolveDshRuntimeRoot({ required });
  return root ? canonicalizeWindowsPath(path.join(root, 'apps', 'cli', 'lib', 'bin.js')) : '';
}

function toCanonicalUrl(candidate) {
  if (typeof candidate === 'string') {
    if (candidate.startsWith('file://')) {
      try {
        return pathToFileURL(canonicalizeWindowsPath(fileURLToPath(candidate))).href;
      } catch {
        return candidate;
      }
    }
    return pathToFileURL(canonicalizeWindowsPath(path.resolve(candidate))).href;
  }
  if (candidate instanceof URL) {
    try {
      return pathToFileURL(canonicalizeWindowsPath(fileURLToPath(candidate))).href;
    } catch {
      return candidate.href;
    }
  }
  return '';
}

function buildCandidates() {
  const list = [];
  const argv1 = process.argv[1];
  if (argv1 && fs.existsSync(argv1)) {
    const canonArgv = canonicalizeWindowsPath(path.resolve(argv1));
    list.push(canonArgv);
    const dshBundleBase = path.resolve(path.dirname(canonArgv), '..', '..', '..', 'packages', 'bundle', 'base', 'package.json');
    if (fs.existsSync(dshBundleBase)) list.push(canonicalizeWindowsPath(dshBundleBase));
  }

  const runtimeRoot = resolveDshRuntimeRoot({ required: false });
  if (runtimeRoot) {
    list.push(
      canonicalizeWindowsPath(path.join(runtimeRoot, 'apps', 'cli', 'package.json')),
      canonicalizeWindowsPath(path.join(runtimeRoot, 'packages', 'core', 'tools', 'package.json')),
      canonicalizeWindowsPath(path.join(runtimeRoot, 'node_modules', '@deepseek-ai', 'dsh-base', 'package.json')),
      canonicalizeWindowsPath(path.join(runtimeRoot, 'packages', 'bundle', 'base', 'package.json'))
    );
  }

  const selfPath = canonicalizeWindowsPath(__selfFile);
  list.push(selfPath, canonicalizeWindowsPath(path.join(PKG_ROOT, 'package.json')));
  return [...new Set(list)];
}

export function resolveDshDepPath(pkgName) {
  for (const base of buildCandidates()) {
    try {
      if (!fs.existsSync(base)) continue;
      const req = createRequire(toCanonicalUrl(base));
      return canonicalizeWindowsPath(req.resolve(pkgName));
    } catch {
      // Try next candidate root
    }
  }
  throw new Error(
    `Cannot resolve runtime dependency "${pkgName}" from ${import.meta.url}. ` +
    `Run "npm run setup" or set SPEC2RTL_RUNTIME_DIR.`
  );
}

export function resolveDshDep(pkgName) {
  const resolved = resolveDshDepPath(pkgName);
  const req = createRequire(toCanonicalUrl(resolved));
  return req(resolved);
}

export async function importDshDep(pkgName) {
  const resolved = resolveDshDepPath(pkgName);
  return import(pathToFileURL(resolved).href);
}
