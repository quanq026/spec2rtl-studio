/**
 * Runtime Model Overlay Generator for System-1 Decision Control Plane (`spec2rtl-studio`).
 *
 * Reads `~/.dsh/profiles/desktop/cordis.patch.yml` (never mutating it) and emits a
 * temporary overlay patch that registers sibling effort variants (`(low)`, `(medium)`,
 * `(high)`, `(xhigh)`) for any suffixed gateway model (e.g. `cx/gpt-6-luna(xhigh)` on
 * 9router) plus `cx/gpt-5.6-terra` frontier models when `cx/gpt-` models are present.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh'];

/**
 * Expand `models:` entries inside an `llm-pi-ai` YAML block so sibling effort variants
 * and optional 9router Frontier models are registered in `@deepseek-ai/dsh-llm-pi-ai`.
 */
export function expandEffortModelsInYamlBlock(yamlBlock) {
  if (!yamlBlock || typeof yamlBlock !== 'string') return yamlBlock;
  const lines = yamlBlock.split(/\r?\n/);
  const existingIds = new Set();
  for (const line of lines) {
    const m = line.match(/^\s*-\s+id:\s*['"]?([^'"\s#]+)['"]?/);
    if (m) existingIds.add(m[1]);
  }
  if (existingIds.size === 0) return yamlBlock;

  const out = [];
  let hasCxGpt = false;
  let lastModelIndent = '';
  let lastModelCtx = '1000000';
  let lastModelHasImage = true;
  let insertedEndIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    out.push(line);
    const idMatch = line.match(/^(\s+)-\s+id:\s*['"]?([^'"\s#]+)['"]?\s*$/);
    if (!idMatch) continue;

    const indent = idMatch[1];
    const modelId = idMatch[2];
    lastModelIndent = indent;
    if (/^cx\/gpt-/i.test(modelId)) hasCxGpt = true;

    // Collect the body lines belonging to this model entry (more indented than `- id:`)
    const entryLines = [];
    let j = i + 1;
    while (j < lines.length) {
      const nextLine = lines[j];
      if (!nextLine.trim()) {
        entryLines.push(nextLine);
        j++;
        continue;
      }
      const nextIndent = (nextLine.match(/^(\s*)/) || ['', ''])[1];
      if (nextIndent.length <= indent.length) break;
      entryLines.push(nextLine);
      out.push(nextLine);
      const cw = nextLine.match(/contextWindow:\s*(\d+)/);
      if (cw) lastModelCtx = cw[1];
      j++;
    }
    lastModelHasImage = entryLines.some((l) => /-\s+image\b/.test(l));
    i = j - 1;
    insertedEndIdx = out.length;

    const suff = modelId.match(/^(.+)\((low|medium|high|xhigh)\)$/i);
    if (suff) {
      const prefix = suff[1];
      for (const eff of EFFORT_LEVELS) {
        const siblingId = `${prefix}(${eff})`;
        if (existingIds.has(siblingId)) continue;
        existingIds.add(siblingId);
        out.push(`${indent}- id: ${siblingId}`);
        out.push(`${indent}  name: "${prefix} (${eff})"`);
        out.push(`${indent}  input:`);
        out.push(`${indent}    - text`);
        if (lastModelHasImage) out.push(`${indent}    - image`);
        out.push(`${indent}  contextWindow: ${lastModelCtx}`);
        insertedEndIdx = out.length;
      }
    }
  }

  // Register 9router Frontier Terra models alongside cx/gpt-6-luna for multi-model cascading
  if (hasCxGpt && lastModelIndent && insertedEndIdx > 0) {
    const extras = [];
    for (const terraId of ['cx/gpt-5.6-terra(low)', 'cx/gpt-5.6-terra']) {
      if (existingIds.has(terraId)) continue;
      existingIds.add(terraId);
      extras.push(`${lastModelIndent}- id: ${terraId}`);
      extras.push(`${lastModelIndent}  name: "${terraId}"`);
      extras.push(`${lastModelIndent}  input:`);
      extras.push(`${lastModelIndent}    - text`);
      if (lastModelHasImage) extras.push(`${lastModelIndent}    - image`);
      extras.push(`${lastModelIndent}  contextWindow: ${lastModelCtx}`);
    }
    if (extras.length > 0) {
      out.splice(insertedEndIdx, 0, ...extras);
    }
  }

  return out.join('\n');
}

/**
 * Build a temporary runtime model patch file from the user's desktop patch.
 * Keeps ONLY model-routing provider blocks (`agent-default-model`, `llm-pi-ai`, `llm-deepseek`)
 * so user UI preferences (`ui-theme`, `ui-chat`, `ui-settings`, etc.) stay mutable in the
 * active profile (`~/.dsh/profiles/web/cordis.patch.yml`) and are never locked by `--patch`.
 */
export function writeExpandedRuntimeModelPatch({
  desktopPatchPath = path.join(os.homedir(), '.dsh', 'profiles', 'desktop', 'cordis.patch.yml'),
  outPath,
  mode = 'headless',
} = {}) {
  if (!desktopPatchPath || !fs.existsSync(desktopPatchPath) || !outPath) return null;
  const raw = fs.readFileSync(desktopPatchPath, 'utf8');
  const noComments = raw
    .split(/\r?\n/)
    .filter((line) => !/^\s*#/.test(line))
    .join('\n')
    .trim();
  if (!noComments) return null;

  const blocks = noComments.split(/(?=^- id:\s*)/m).filter((b) => b.trim().length > 0);
  const selected =
    mode === 'headless'
      ? blocks.filter((b) => /^- id:\s*(?:agent-default-model|llm-pi-ai)\b/.test(b))
      : blocks.filter((b) => /^- id:\s*(?:agent-default-model|llm-pi-ai|llm-deepseek)\b/.test(b));
  if (selected.length === 0) return null;

  const expanded = selected.map((block) =>
    /^- id:\s*llm-pi-ai\b/.test(block) ? expandEffortModelsInYamlBlock(block) : block
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${expanded.join('\n')}\n`, 'utf8');
  return outPath;
}
