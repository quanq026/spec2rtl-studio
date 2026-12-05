/**
 * Global Docs (Knowledge Base) Store & Unified Document-to-Markdown Extractor (`spec2rtl-studio`).
 *
 * Persists user-uploaded reference documents under `~/.dsh/rtl-studio/global_docs/`
 * (override via `SPEC2RTL_GLOBAL_DOCS_DIR`, automatically persisted in Docker `/root/.dsh`),
 * auto-parses them into clean Markdown & searchable RAG chunks, and exposes
 * `extractDocumentToMarkdown()` for shared reuse by both Global Docs and `spec_ingest`.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { atomicWriteFileSync, readJsonSafe } from './engine.mjs';
import { runEdaCommand } from '../host/eda-runner.mjs';

export const GLOBAL_DOCS_INDEX_FILE = 'index.json';
export const MAX_GLOBAL_DOC_BYTES = 25 * 1024 * 1024; // 25 MB raw file limit

const PLAIN_TEXT_EXTS = new Set([
  '.md', '.markdown', '.txt', '.csv', '.json', '.yaml', '.yml', '.toml', '.xml',
  '.sv', '.svh', '.v', '.vh', '.vhd', '.vhdl', '.py', '.c', '.cc', '.cpp', '.h', '.hpp',
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.sdc', '.tcl', '.ini', '.cfg', '.log',
]);
const RTL_EXTS = new Set(['.sv', '.svh', '.v', '.vh', '.vhd', '.vhdl']);
const OFFICE_EXTS = new Set(['.docx', '.xlsx', '.xls', '.pptx', '.rtf', '.epub', '.msg']);
const HTML_EXTS = new Set(['.html', '.htm']);

export const SUPPORTED_GLOBAL_DOC_EXTS = new Set([
  '.pdf',
  ...PLAIN_TEXT_EXTS,
  ...OFFICE_EXTS,
  ...HTML_EXTS,
]);

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'are', 'was', 'were',
  'will', 'shall', 'must', 'can', 'not', 'but', 'all', 'any', 'use', 'using', 'used',
  'page', 'section', 'table', 'figure', 'doc', 'file', 'spec', 'data', 'value', 'mode',
]);

let markitdownProbeCache = null;

export function resolveGlobalDocsDir() {
  return process.env.SPEC2RTL_GLOBAL_DOCS_DIR || path.join(os.homedir(), '.dsh', 'rtl-studio', 'global_docs');
}

function ensureGlobalDocsDirs() {
  const dir = resolveGlobalDocsDir();
  const filesDir = path.join(dir, 'files');
  const parsedDir = path.join(dir, 'parsed');
  fs.mkdirSync(filesDir, { recursive: true });
  fs.mkdirSync(parsedDir, { recursive: true });
  return { dir, filesDir, parsedDir, indexPath: path.join(dir, GLOBAL_DOCS_INDEX_FILE) };
}

export function sanitizeDocFilename(rawFilename = '') {
  const base = path.basename(String(rawFilename || '').replace(/\\/g, '/').trim());
  const cleaned = base
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') return 'document.txt';
  return cleaned.length > 120 ? cleaned.slice(cleaned.length - 120) : cleaned;
}

function tokenizeText(str = '') {
  return String(str || '')
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function stripHtmlToMarkdown(html = '') {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>/gi, '\n')
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, inner) => `\n${'#'.repeat(Number(lvl))} ${inner.replace(/<[^>]+>/g, '').trim()}\n`)
    .replace(/<(?:p|div|li|tr|br)\b[^>]*>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function runMarkitdownConversion(absPath, opts = {}) {
  const cwd = opts.cwd || path.dirname(absPath);
  const timeoutMs = opts.timeoutMs || 35000;
  const pyCode = [
    'import sys',
    'try:',
    '    sys.stdout.reconfigure(encoding="utf-8", errors="replace")',
    'except Exception:',
    '    pass',
    'from markitdown import MarkItDown',
    'res = MarkItDown().convert(sys.argv[1])',
    'print(getattr(res, "text_content", "") or "")',
  ].join('\n');

  const attempts = [
    { cmd: 'python', args: ['-X', 'utf8', '-c', pyCode, absPath], preferWsl: false },
    { cmd: 'python3', args: ['-X', 'utf8', '-c', pyCode, absPath], preferWsl: false },
    { cmd: 'markitdown', args: [absPath], preferWsl: false },
    { cmd: 'python3', args: ['-X', 'utf8', '-c', pyCode, absPath], preferWsl: true },
  ];

  let lastErr = '';
  for (const attempt of attempts) {
    try {
      const res = await runEdaCommand(attempt.cmd, attempt.args, {
        cwd,
        timeoutMs,
        preferWsl: attempt.preferWsl,
        signal: opts.signal,
      });
      if (res.ok && String(res.stdout || '').trim().length > 0) {
        return { ok: true, markdown: String(res.stdout || '').trim(), engine: 'markitdown', command: attempt.cmd };
      }
      if (res.stderr) lastErr = String(res.stderr).trim();
    } catch (err) {
      lastErr = err?.message || String(err);
    }
  }
  return { ok: false, error: lastErr || 'markitdown not installed' };
}

/**
 * Probe whether `microsoft/markitdown` is available on host/container (cached 60s).
 */
export async function probeMarkitdownAvailability(force = false) {
  const now = Date.now();
  if (!force && markitdownProbeCache && now - markitdownProbeCache.ts < 60000) {
    return markitdownProbeCache.value;
  }
  const checks = [
    { cmd: 'python', args: ['-c', 'import markitdown; print("ok")'], preferWsl: false },
    { cmd: 'python3', args: ['-c', 'import markitdown; print("ok")'], preferWsl: false },
    { cmd: 'markitdown', args: ['--version'], preferWsl: false },
    { cmd: 'python3', args: ['-c', 'import markitdown; print("ok")'], preferWsl: true },
  ];
  let result = { available: false, command: '' };
  for (const c of checks) {
    try {
      const res = await runEdaCommand(c.cmd, c.args, {
        cwd: process.cwd(),
        timeoutMs: 3500,
        preferWsl: c.preferWsl,
      });
      if (res.ok) {
        result = { available: true, command: c.preferWsl ? `wsl:${c.cmd}` : c.cmd };
        break;
      }
    } catch {
      // continue probing
    }
  }
  markitdownProbeCache = { ts: now, value: result };
  return result;
}

/**
 * Unified Document-to-Markdown converter shared by Global Docs upload and `spec_ingest`.
 * Supports: .md/.txt/.sv/.v/.json/.csv (direct), .pdf (unpdf -> markitdown -> pypdf),
 * .docx/.xlsx/.xls/.pptx/.rtf/.epub/.msg (markitdown), .html/.htm (markitdown -> html-strip).
 */
export async function extractDocumentToMarkdown(absPath, opts = {}) {
  if (!absPath || !fs.existsSync(absPath)) {
    return { ok: false, error: `File not found: ${absPath}` };
  }
  const ext = path.extname(absPath).toLowerCase();

  if (PLAIN_TEXT_EXTS.has(ext) || !ext) {
    try {
      const raw = fs.readFileSync(absPath, 'utf8');
      return {
        ok: true,
        markdown: raw,
        engine: RTL_EXTS.has(ext) ? 'rtl' : 'text',
        isBinaryConverted: false,
      };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to read text file' };
    }
  }

  if (ext === '.pdf') {
    let unpdfError = null;
    try {
      const { extractText } = await import('unpdf');
      const pdfBytes = new Uint8Array(fs.readFileSync(absPath));
      const extracted = await extractText(pdfBytes, { mergePages: false });
      const pages = Array.isArray(extracted?.text)
        ? extracted.text
        : [String(extracted?.text ?? '')];
      const rawText = pages
        .map((txt, idx) => `\n--- [PAGE ${idx + 1}] ---\n${String(txt || '')}`)
        .join('\n')
        .trim();
      if (rawText.length > 0) {
        return { ok: true, markdown: rawText, engine: 'unpdf', isBinaryConverted: true };
      }
    } catch (err) {
      unpdfError = err;
    }

    const mdRes = await runMarkitdownConversion(absPath, opts);
    if (mdRes.ok) {
      return { ok: true, markdown: mdRes.markdown, engine: 'markitdown', isBinaryConverted: true };
    }

    const pyCode = [
      'import sys, pypdf',
      'try:',
      '    sys.stdout.reconfigure(encoding="utf-8", errors="replace")',
      'except Exception:',
      '    pass',
      'r = pypdf.PdfReader(sys.argv[1])',
      'parts = []',
      'for i, p in enumerate(r.pages):',
      '    try: txt = p.extract_text(extraction_mode="layout") or ""',
      '    except Exception: txt = p.extract_text() or ""',
      '    parts.append(f"\\n--- [PAGE {i + 1}] ---\\n{txt}")',
      'print("\\n".join(parts))',
    ].join('\n');
    const cwd = opts.cwd || path.dirname(absPath);
    let pyRes = await runEdaCommand('python', ['-X', 'utf8', '-c', pyCode, absPath], {
      cwd,
      timeoutMs: 25000,
      preferWsl: false,
      signal: opts.signal,
    });
    if (!pyRes.ok) {
      pyRes = await runEdaCommand('python3', ['-X', 'utf8', '-c', pyCode, absPath], {
        cwd,
        timeoutMs: 25000,
        signal: opts.signal,
      });
    }
    if (pyRes.ok && String(pyRes.stdout || '').trim().length > 0) {
      return { ok: true, markdown: String(pyRes.stdout || '').trim(), engine: 'pypdf', isBinaryConverted: true };
    }
    return {
      ok: false,
      error: `Error extracting PDF via unpdf (${unpdfError?.message || 'empty'}), markitdown (${mdRes.error}), and pypdf (${pyRes.stderr || 'install pypdf or markitdown'}).`,
    };
  }

  if (HTML_EXTS.has(ext)) {
    const mdRes = await runMarkitdownConversion(absPath, opts);
    if (mdRes.ok) {
      return { ok: true, markdown: mdRes.markdown, engine: 'markitdown', isBinaryConverted: true };
    }
    try {
      const html = fs.readFileSync(absPath, 'utf8');
      return { ok: true, markdown: stripHtmlToMarkdown(html), engine: 'html-strip', isBinaryConverted: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to parse HTML' };
    }
  }

  if (OFFICE_EXTS.has(ext)) {
    const mdRes = await runMarkitdownConversion(absPath, opts);
    if (mdRes.ok) {
      return { ok: true, markdown: mdRes.markdown, engine: 'markitdown', isBinaryConverted: true };
    }
    return {
      ok: false,
      error: `Office document parsing (${ext}) requires markitdown (pip install "markitdown[docx,xlsx,pptx]") or the Spec2RTL Docker image.`,
    };
  }

  // Generic UTF-8 fallback for unknown text-like files
  try {
    const buf = fs.readFileSync(absPath);
    const hasNull = buf.subarray(0, Math.min(buf.length, 4096)).includes(0);
    if (hasNull) {
      return { ok: false, error: `Unsupported binary format (${ext || 'unknown'}). Upload .pdf, .docx, .xlsx, .pptx, .md, .txt, or RTL files.` };
    }
    return { ok: true, markdown: buf.toString('utf8'), engine: 'text', isBinaryConverted: false };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to read file' };
  }
}

/**
 * Split parsed Markdown/text into structured searchable chunks + extract section/table metadata.
 */
export function chunkMarkdownDocument(docId, filename, markdown = '') {
  const text = String(markdown || '').replace(/\r\n/g, '\n').trim();
  const lines = text.split('\n');
  const fileBase = path.basename(filename, path.extname(filename));
  const fileTokens = tokenizeText(fileBase);

  const headings = [];
  let tableCount = 0;
  let inTable = false;
  const rawSections = [];
  let current = { heading: fileBase || filename, lines: [] };

  for (const line of lines) {
    const trimmed = line.trim();
    const isPipeRow = trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.split('|').length >= 3;
    if (isPipeRow) {
      if (!inTable) {
        tableCount += 1;
        inTable = true;
      }
    } else if (trimmed.length > 0) {
      inTable = false;
    }

    const mdHead = trimmed.match(/^#{1,4}\s+(.+)$/);
    const pageHead = trimmed.match(/^---\s*\[PAGE\s+(\d+)\]\s*---$/i);
    if (mdHead || pageHead) {
      if (current.lines.some((l) => l.trim())) {
        rawSections.push({ heading: current.heading, body: current.lines.join('\n').trim() });
      }
      const nextHead = mdHead ? mdHead[1].trim() : `Page ${pageHead[1]}`;
      if (mdHead && headings.length < 24) headings.push(nextHead);
      current = { heading: nextHead, lines: [line] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.lines.some((l) => l.trim())) {
    rawSections.push({ heading: current.heading, body: current.lines.join('\n').trim() });
  }
  if (rawSections.length === 0 && text.length > 0) {
    rawSections.push({ heading: fileBase || filename, body: text });
  }

  const MAX_CHUNK_CHARS = 1800;
  const MAX_CHUNKS = 24;
  const chunks = [];
  for (const sec of rawSections) {
    if (chunks.length >= MAX_CHUNKS) break;
    const body = sec.body;
    if (body.length <= MAX_CHUNK_CHARS) {
      const idx = chunks.length + 1;
      const tags = [...new Set([...fileTokens, ...tokenizeText(sec.heading), ...tokenizeText(body.slice(0, 600))])].slice(0, 32);
      chunks.push({ id: `${docId}#c${idx}`, heading: sec.heading, text: body, tags });
    } else {
      for (let off = 0; off < body.length && chunks.length < MAX_CHUNKS; off += MAX_CHUNK_CHARS) {
        const slice = body.slice(off, off + MAX_CHUNK_CHARS).trim();
        if (!slice) continue;
        const idx = chunks.length + 1;
        const partLabel = off === 0 ? sec.heading : `${sec.heading} (part ${Math.floor(off / MAX_CHUNK_CHARS) + 1})`;
        const tags = [...new Set([...fileTokens, ...tokenizeText(sec.heading), ...tokenizeText(slice.slice(0, 600))])].slice(0, 32);
        chunks.push({ id: `${docId}#c${idx}`, heading: partLabel, text: slice, tags });
      }
    }
  }

  const firstProse = lines.map((l) => l.trim()).find((l) => l && !l.startsWith('---') && !/^\|[-:\s|]+\|$/.test(l)) || '';
  const summary = firstProse.length > 180 ? `${firstProse.slice(0, 177)}...` : firstProse;

  return {
    headings: headings.slice(0, 16),
    sectionCount: Math.max(headings.length, rawSections.length),
    tableCount,
    charCount: text.length,
    chunkCount: chunks.length,
    summary,
    chunks,
  };
}

function loadRawIndex() {
  const dir = resolveGlobalDocsDir();
  const indexPath = path.join(dir, GLOBAL_DOCS_INDEX_FILE);
  const parsed = readJsonSafe(indexPath, null);
  const docs = Array.isArray(parsed?.docs) ? parsed.docs : [];
  return { dir, indexPath, docs };
}

function saveRawIndex(indexPath, docs) {
  atomicWriteFileSync(indexPath, JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), docs }, null, 2) + '\n');
}

function toPublicDocSummary(doc) {
  if (!doc) return null;
  const { chunks, ...rest } = doc;
  return {
    ...rest,
    enabled: doc.enabled !== false,
    chunkCount: Number(doc.chunkCount ?? (Array.isArray(chunks) ? chunks.length : 0)),
  };
}

export function listGlobalDocs() {
  const { dir, docs } = loadRawIndex();
  const sorted = [...docs]
    .sort((a, b) => Date.parse(b.uploadedAt || 0) - Date.parse(a.uploadedAt || 0))
    .map(toPublicDocSummary);
  return { dir, docs: sorted };
}

export async function uploadAndParseGlobalDoc({ filename, contentBase64 = '', buffer = null } = {}) {
  const safeName = sanitizeDocFilename(filename);
  const ext = path.extname(safeName).toLowerCase();
  if (ext && !SUPPORTED_GLOBAL_DOC_EXTS.has(ext)) {
    return {
      ok: false,
      error: `Unsupported file type "${ext}". Supported: .pdf, .docx, .xlsx, .pptx, .html, .md, .txt, .csv, .json, .sv, .v, .py, .cpp.`,
    };
  }
  const bytes = Buffer.isBuffer(buffer)
    ? buffer
    : Buffer.from(String(contentBase64 || '').replace(/^data:[^;]+;base64,/, ''), 'base64');
  if (!bytes || bytes.length === 0) {
    return { ok: false, error: 'Uploaded file is empty.' };
  }
  if (bytes.length > MAX_GLOBAL_DOC_BYTES) {
    return { ok: false, error: `File exceeds ${Math.round(MAX_GLOBAL_DOC_BYTES / (1024 * 1024))} MB limit.` };
  }

  const { filesDir, parsedDir, indexPath } = ensureGlobalDocsDirs();
  const id = `gdoc-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
  const sourcePath = path.join(filesDir, `${id}_${safeName}`);
  const parsedPath = path.join(parsedDir, `${id}.md`);
  fs.writeFileSync(sourcePath, bytes);

  const nowIso = new Date().toISOString();
  const extracted = await extractDocumentToMarkdown(sourcePath, { cwd: filesDir });

  let record;
  if (extracted.ok) {
    atomicWriteFileSync(parsedPath, extracted.markdown);
    const meta = chunkMarkdownDocument(id, safeName, extracted.markdown);
    record = {
      id,
      filename: safeName,
      ext,
      sizeBytes: bytes.length,
      sourcePath,
      parsedPath,
      engine: extracted.engine,
      status: 'indexed',
      enabled: true,
      error: '',
      charCount: meta.charCount,
      sectionCount: meta.sectionCount,
      tableCount: meta.tableCount,
      chunkCount: meta.chunkCount,
      headings: meta.headings,
      summary: meta.summary,
      uploadedAt: nowIso,
      parsedAt: nowIso,
      chunks: meta.chunks,
    };
  } else {
    record = {
      id,
      filename: safeName,
      ext,
      sizeBytes: bytes.length,
      sourcePath,
      parsedPath: '',
      engine: 'error',
      status: 'error',
      enabled: false,
      error: extracted.error || 'Failed to parse document.',
      charCount: 0,
      sectionCount: 0,
      tableCount: 0,
      chunkCount: 0,
      headings: [],
      summary: '',
      uploadedAt: nowIso,
      parsedAt: nowIso,
      chunks: [],
    };
  }

  const { docs } = loadRawIndex();
  const nextDocs = [record, ...docs.filter((d) => d && d.id !== id)];
  saveRawIndex(indexPath, nextDocs);

  return { ok: true, doc: toPublicDocSummary(record) };
}

export async function reparseGlobalDoc(id) {
  const targetId = String(id || '').trim();
  if (!targetId) return { ok: false, error: 'Missing document id.' };
  const { parsedDir, indexPath } = ensureGlobalDocsDirs();
  const { docs } = loadRawIndex();
  const idx = docs.findIndex((d) => d && d.id === targetId);
  if (idx < 0) return { ok: false, error: 'Document not found.' };

  const existing = docs[idx];
  if (!existing.sourcePath || !fs.existsSync(existing.sourcePath)) {
    return { ok: false, error: 'Original source file is missing on disk.' };
  }

  const parsedPath = path.join(parsedDir, `${targetId}.md`);
  const nowIso = new Date().toISOString();
  const extracted = await extractDocumentToMarkdown(existing.sourcePath, { cwd: path.dirname(existing.sourcePath) });

  let updated;
  if (extracted.ok) {
    atomicWriteFileSync(parsedPath, extracted.markdown);
    const meta = chunkMarkdownDocument(targetId, existing.filename, extracted.markdown);
    updated = {
      ...existing,
      parsedPath,
      engine: extracted.engine,
      status: 'indexed',
      enabled: true,
      error: '',
      charCount: meta.charCount,
      sectionCount: meta.sectionCount,
      tableCount: meta.tableCount,
      chunkCount: meta.chunkCount,
      headings: meta.headings,
      summary: meta.summary,
      parsedAt: nowIso,
      chunks: meta.chunks,
    };
  } else {
    updated = {
      ...existing,
      engine: 'error',
      status: 'error',
      error: extracted.error || 'Re-parse failed.',
      parsedAt: nowIso,
    };
  }

  const nextDocs = [...docs];
  nextDocs[idx] = updated;
  saveRawIndex(indexPath, nextDocs);
  return { ok: true, doc: toPublicDocSummary(updated) };
}

export function readGlobalDocPreview(id, maxChars = 12000) {
  const targetId = String(id || '').trim();
  if (!targetId) return { ok: false, error: 'Missing document id.' };
  const { docs } = loadRawIndex();
  const doc = docs.find((d) => d && d.id === targetId);
  if (!doc) return { ok: false, error: 'Document not found.' };

  let markdown = '';
  if (doc.parsedPath && fs.existsSync(doc.parsedPath)) {
    try {
      markdown = fs.readFileSync(doc.parsedPath, 'utf8');
    } catch {
      markdown = '';
    }
  }
  const truncated = markdown.length > maxChars;
  return {
    ok: true,
    id: doc.id,
    filename: doc.filename,
    sourcePath: doc.sourcePath,
    engine: doc.engine,
    status: doc.status,
    error: doc.error || '',
    charCount: markdown.length,
    truncated,
    markdown: truncated ? `${markdown.slice(0, maxChars)}\n\n... [truncated]` : markdown,
  };
}

export function deleteGlobalDoc(id) {
  const targetId = String(id || '').trim();
  if (!targetId) return { ok: false, error: 'Missing document id.' };
  const { indexPath, docs } = loadRawIndex();
  const doc = docs.find((d) => d && d.id === targetId);
  if (!doc) return { ok: false, error: 'Document not found.' };

  for (const p of [doc.sourcePath, doc.parsedPath]) {
    if (p && fs.existsSync(p)) {
      try {
        fs.unlinkSync(p);
      } catch {
        // best-effort cleanup
      }
    }
  }
  const nextDocs = docs.filter((d) => d && d.id !== targetId);
  saveRawIndex(indexPath, nextDocs);
  return { ok: true, id: targetId };
}

export function toggleGlobalDoc(id, enabled) {
  const targetId = String(id || '').trim();
  if (!targetId) return { ok: false, error: 'Missing document id.' };
  const { indexPath, docs } = loadRawIndex();
  const idx = docs.findIndex((d) => d && d.id === targetId);
  if (idx < 0) return { ok: false, error: 'Document not found.' };
  const nextVal = Boolean(enabled);
  const updated = { ...docs[idx], enabled: nextVal };
  const nextDocs = [...docs];
  nextDocs[idx] = updated;
  saveRawIndex(indexPath, nextDocs);
  return { ok: true, doc: toPublicDocSummary(updated) };
}

export function toggleAllGlobalDocs(enabled) {
  const { indexPath, docs } = loadRawIndex();
  const nextVal = Boolean(enabled);
  const nextDocs = docs.map((d) => (d ? { ...d, enabled: nextVal } : d));
  saveRawIndex(indexPath, nextDocs);
  return { ok: true, enabled: nextVal, count: nextDocs.length };
}

/**
 * Expose all active (`enabled !== false`) & indexed Global Docs chunks as flow-agnostic RAG patterns.
 */
export function loadGlobalDocsAsRagPatterns() {
  const { docs } = loadRawIndex();
  if (!docs || docs.length === 0) return [];
  const patterns = [];
  for (const doc of docs) {
    if (!doc || doc.status !== 'indexed' || doc.enabled === false || !Array.isArray(doc.chunks)) continue;
    for (const chunk of doc.chunks) {
      if (!chunk || typeof chunk.text !== 'string' || !chunk.text.trim()) continue;
      patterns.push({
        id: chunk.id || `${doc.id}#c`,
        flow: 'any',
        isGlobalDoc: true,
        filename: doc.filename,
        sourcePath: doc.sourcePath,
        tags: Array.isArray(chunk.tags) ? chunk.tags : tokenizeText(`${doc.filename} ${chunk.heading || ''}`),
        title: `Global Doc: ${doc.filename}${chunk.heading ? ` — ${chunk.heading}` : ''}`,
        notes: `User-uploaded Global Doc (${doc.filename}, parsed via ${doc.engine || 'text'}).`,
        code: chunk.text.slice(0, 2400),
      });
    }
  }
  return patterns;
}
