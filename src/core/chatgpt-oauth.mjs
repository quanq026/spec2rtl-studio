/**
 * ChatGPT-Only OAuth Engine & Multi-Account Pool for Spec2RTL Studio (`spec2rtl-studio`).
 *
 * Implements OpenAI / ChatGPT Codex OAuth authentication (modeled after 9router & Cockpit Tools)
 * using zero external dependencies (Node built-ins only), wired natively into DSH's
 * `@deepseek-ai/dsh-llm-pi-ai` (`openai-codex` route -> `https://chatgpt.com/backend-api`):
 *   - Browser PKCE S256 sign-in with ephemeral loopback listener (`127.0.0.1:1455`, fallback `1457`)
 *   - Manual callback URL / code paste (Docker, SSH, remote VPS, or busy callback port)
 *   - Device Code sign-in (`https://auth.openai.com/codex/device`) with background polling
 *   - Codex CLI `~/.codex/auth.json` 1-click import or pasted JSON import
 *   - Multi-account pool (`0o600`), JWT claim extraction, live `wham/usage` 5h/7d quota,
 *     proactive refresh (5m skew), refresh-token sync, and automatic 429 pool failover.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { atomicWriteFileSync } from './engine.mjs';

export const CHATGPT_OAUTH_CLIENT_ID = 'app_EMoamEEZ73f0CkXaXp7hrann';
export const CHATGPT_AUTHORIZE_URL = 'https://auth.openai.com/oauth/authorize';
export const CHATGPT_TOKEN_URL = 'https://auth.openai.com/oauth/token';
export const CHATGPT_DEVICE_USERCODE_URL = 'https://auth.openai.com/api/accounts/deviceauth/usercode';
export const CHATGPT_DEVICE_TOKEN_URL = 'https://auth.openai.com/api/accounts/deviceauth/token';
export const CHATGPT_DEVICE_VERIFICATION_URL = 'https://auth.openai.com/codex/device';
export const CHATGPT_DEVICE_REDIRECT_URI = 'https://auth.openai.com/deviceauth/callback';
export const CHATGPT_WHAM_USAGE_URL = 'https://chatgpt.com/backend-api/wham/usage';
export const CHATGPT_OAUTH_SCOPE = 'openid profile email offline_access';
export const CHATGPT_CALLBACK_PORTS = Object.freeze([1455, 1457]);
export const CHATGPT_PROVIDER_ID = 'openai-codex';
export const CHATGPT_CREDENTIAL_KEY = 'llm-pi-ai/openai-codex';
export const CHATGPT_UNLOCKED_MODELS = Object.freeze([
  'gpt-6-luna',
  'gpt-6-sol',
  'gpt-6.1-sol',
  'gpt-6-astra',
  'gpt-5.6-terra',
  'gpt-5.6-sol',
]);

const REFRESH_SKEW_MS = 5 * 60 * 1000;
const FLOW_TTL_MS = 10 * 60 * 1000;
const DEVICE_FLOW_TTL_MS = 15 * 60 * 1000;
const PERMANENT_REFRESH_ERRORS = /invalid_grant|refresh_token_reused|refresh_token_expired|token_revoked|revoked/i;

function chmodOwnerOnly(filePath) {
  if (process.platform === 'win32' || !filePath) return;
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Non-fatal on filesystems without POSIX modes
  }
}

function mkdirOwnerOnly(dirPath) {
  if (!dirPath) return;
  fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
}

function makeAccountPoolId(accountId, email, refreshToken) {
  const seed = String(accountId || email || refreshToken || crypto.randomBytes(16).toString('hex')).trim().toLowerCase();
  return `acct_${crypto.createHash('sha256').update(seed).digest('hex').slice(0, 12)}`;
}

function maskAccountHint(accountId) {
  const raw = String(accountId || '').trim();
  if (!raw) return '';
  if (raw.length < 8) return 'acct ••••';
  return `acct ••••${raw.slice(-4)}`;
}

/**
 * Generate a PKCE S256 verifier/challenge pair and CSRF state token.
 */
export function generatePkcePair() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');
  return { verifier, challenge, state };
}

/**
 * Build the ChatGPT / Codex OAuth PKCE authorization URL.
 */
export function buildChatGptAuthorizeUrl({
  redirectUri = 'http://localhost:1455/auth/callback',
  challenge,
  state,
  originator = 'codex_cli_rs',
} = {}) {
  if (!challenge || !state) {
    throw new Error('PKCE challenge and state are required to build authorize URL.');
  }
  const url = new URL(CHATGPT_AUTHORIZE_URL);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', CHATGPT_OAUTH_CLIENT_ID);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', CHATGPT_OAUTH_SCOPE);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', state);
  url.searchParams.set('id_token_add_organizations', 'true');
  url.searchParams.set('codex_cli_simplified_flow', 'true');
  url.searchParams.set('originator', originator);
  return url.toString();
}

/**
 * Parse a pasted OAuth callback URL, query string, `code#state`, or bare authorization code.
 * Validates OAuth error parameters and enforces CSRF state matching when state is present.
 */
export function parseChatGptCallbackInput(rawInput, expectedState = '') {
  const input = String(rawInput || '').trim();
  if (!input) {
    throw new Error('Callback URL or authorization code is required.');
  }

  let code = '';
  let state = '';
  let oauthError = '';
  let oauthErrorDesc = '';

  const inspectParams = (params) => {
    oauthError = String(params.get('error') || '').trim();
    oauthErrorDesc = String(params.get('error_description') || '').trim();
    code = String(params.get('code') || '').trim();
    state = String(params.get('state') || '').trim();
  };

  const embeddedUrlMatch = input.match(/https?:\/\/[^\s"'<>]+/i);
  const schemelessLocalMatch = !embeddedUrlMatch
    ? input.match(/(?:^|\s)((?:localhost|127\.0\.0\.1)(?::\d+)?\/[^\s"'<>]+)/i)
    : null;
  const candidateUrl = /^https?:\/\//i.test(input)
    ? input
    : embeddedUrlMatch
      ? embeddedUrlMatch[0]
      : schemelessLocalMatch
        ? `http://${schemelessLocalMatch[1]}`
        : '';

  if (candidateUrl) {
    let parsedUrl;
    try {
      parsedUrl = new URL(candidateUrl);
    } catch {
      throw new Error('Invalid callback URL format.');
    }
    inspectParams(parsedUrl.searchParams);
    if (!code && !oauthError && parsedUrl.hash) {
      inspectParams(new URLSearchParams(parsedUrl.hash.replace(/^#/, '')));
    }
  } else if (input.includes('=') && (input.includes('code=') || input.includes('error='))) {
    inspectParams(new URLSearchParams(input.replace(/^[?#]/, '')));
  } else if (input.includes('#')) {
    const idx = input.indexOf('#');
    code = input.slice(0, idx).trim();
    state = input.slice(idx + 1).trim();
  } else {
    code = input;
  }

  if (oauthError) {
    throw new Error(`OpenAI OAuth error (${oauthError})${oauthErrorDesc ? `: ${oauthErrorDesc}` : ''}`);
  }
  if (!code) {
    throw new Error('No authorization code found in callback input.');
  }
  if (expectedState && state && state !== expectedState) {
    throw new Error('OAuth state mismatch — please restart sign-in and paste the matching redirect URL.');
  }
  return { code, state };
}

/**
 * Safely decode the middle payload segment of a JWT using Node Base64URL decoding.
 */
export function decodeJwtPayloadSafe(jwtString) {
  const raw = String(jwtString || '').trim();
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const jsonText = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(jsonText);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Extract ChatGPT account metadata (`accountId`, `email`, `planType`, `expiresAtMs`) from JWTs.
 */
export function extractChatGptAccountClaims(accessToken, idToken = '') {
  const accessPayload = decodeJwtPayloadSafe(accessToken) || {};
  const idPayload = decodeJwtPayloadSafe(idToken) || {};

  const pickClaim = (...candidates) => {
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim()) return c.trim();
    }
    return '';
  };

  const idAuth = idPayload['https://api.openai.com/auth'] && typeof idPayload['https://api.openai.com/auth'] === 'object'
    ? idPayload['https://api.openai.com/auth']
    : {};
  const accessAuth = accessPayload['https://api.openai.com/auth'] && typeof accessPayload['https://api.openai.com/auth'] === 'object'
    ? accessPayload['https://api.openai.com/auth']
    : {};
  const idProfile = idPayload['https://api.openai.com/profile'] && typeof idPayload['https://api.openai.com/profile'] === 'object'
    ? idPayload['https://api.openai.com/profile']
    : {};
  const accessProfile = accessPayload['https://api.openai.com/profile'] && typeof accessPayload['https://api.openai.com/profile'] === 'object'
    ? accessPayload['https://api.openai.com/profile']
    : {};

  const accountId = pickClaim(
    idAuth.chatgpt_account_id,
    accessAuth.chatgpt_account_id,
    idAuth.account_id,
    accessAuth.account_id,
    idPayload.account_id,
    accessPayload.account_id
  );
  const email = pickClaim(
    idPayload.email,
    accessPayload.email,
    idProfile.email,
    accessProfile.email,
    idAuth.email,
    accessAuth.email
  );
  const rawPlan = pickClaim(
    idAuth.chatgpt_plan_type,
    accessAuth.chatgpt_plan_type,
    idAuth.plan_type,
    accessAuth.plan_type
  );
  const planType = rawPlan ? rawPlan.toLowerCase() : 'unknown';

  const expSec = typeof accessPayload.exp === 'number'
    ? accessPayload.exp
    : (typeof idPayload.exp === 'number' ? idPayload.exp : null);
  const expiresAtMs = expSec && Number.isFinite(expSec) ? Math.round(expSec * 1000) : null;

  return { accountId, email, planType, expiresAtMs };
}

function summarizeOAuthHttpError(status, bodyObj, rawText) {
  const code = String(
    bodyObj?.error?.code ||
    bodyObj?.error?.type ||
    (typeof bodyObj?.error === 'string' ? bodyObj.error : '') ||
    bodyObj?.code ||
    ''
  ).trim();
  const msg = String(
    bodyObj?.error_description ||
    bodyObj?.error?.message ||
    bodyObj?.message ||
    ''
  ).trim();
  if (code && msg) return `HTTP ${status} (${code}): ${msg.slice(0, 180)}`;
  if (code) return `HTTP ${status} (${code})`;
  if (msg) return `HTTP ${status}: ${msg.slice(0, 180)}`;
  const safeSnippet = String(rawText || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return safeSnippet ? `HTTP ${status}: ${safeSnippet}` : `HTTP ${status}`;
}

async function readResponseBodySafe(res) {
  try {
    const raw = await res.text();
    let json = null;
    try {
      json = raw ? JSON.parse(raw) : null;
    } catch {
      json = null;
    }
    return { raw, json };
  } catch {
    return { raw: '', json: null };
  }
}

function normalizeTokenResponse(data, fallback = {}) {
  const access = String(data?.access_token || data?.access || '').trim();
  const refresh = String(data?.refresh_token || data?.refresh || fallback.refresh || '').trim();
  const idToken = String(data?.id_token || data?.idToken || fallback.idToken || '').trim();
  if (!access) {
    throw new Error('OpenAI token response did not include an access_token.');
  }

  const claims = extractChatGptAccountClaims(access, idToken);
  const expiresInSec = Number(data?.expires_in);
  const expires = Number.isFinite(expiresInSec) && expiresInSec > 0
    ? Date.now() + Math.round(expiresInSec * 1000)
    : (claims.expiresAtMs || (Date.now() + 3600 * 1000));

  return {
    access,
    refresh,
    idToken,
    expires,
    accountId: claims.accountId || String(fallback.accountId || '').trim(),
    email: claims.email || String(fallback.email || '').trim(),
    planType: claims.planType && claims.planType !== 'unknown'
      ? claims.planType
      : (String(fallback.planType || 'unknown').trim().toLowerCase() || 'unknown'),
  };
}

/**
 * Exchange an OAuth authorization code + PKCE verifier for ChatGPT tokens.
 */
export async function exchangeChatGptCode({
  code,
  redirectUri = 'http://localhost:1455/auth/callback',
  verifier,
  fetchImpl = fetch,
} = {}) {
  if (!code || !verifier) {
    throw new Error('Authorization code and PKCE verifier are required.');
  }
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: CHATGPT_OAUTH_CLIENT_ID,
    code: String(code).trim(),
    redirect_uri: redirectUri,
    code_verifier: verifier,
  });
  const res = await fetchImpl(CHATGPT_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
  });
  const { raw, json } = await readResponseBodySafe(res);
  if (!res.ok) {
    throw new Error(`ChatGPT token exchange failed: ${summarizeOAuthHttpError(res.status, json, raw)}`);
  }
  return normalizeTokenResponse(json || {});
}

/**
 * Refresh a ChatGPT OAuth access token using a refresh_token.
 * Marks permanent revocation failures with `err.permanent = true`.
 */
export async function refreshChatGptToken({
  refreshToken,
  fallback = {},
  fetchImpl = fetch,
} = {}) {
  const token = String(refreshToken || '').trim();
  if (!token) {
    const err = new Error('No refresh token available for this ChatGPT account.');
    err.permanent = true;
    throw err;
  }
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: token,
    client_id: CHATGPT_OAUTH_CLIENT_ID,
  });
  const res = await fetchImpl(CHATGPT_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
  });
  const { raw, json } = await readResponseBodySafe(res);
  if (!res.ok) {
    const summary = summarizeOAuthHttpError(res.status, json, raw);
    const err = new Error(`ChatGPT token refresh failed: ${summary}`);
    err.status = res.status;
    if (res.status === 400 || res.status === 401 || PERMANENT_REFRESH_ERRORS.test(summary)) {
      err.permanent = PERMANENT_REFRESH_ERRORS.test(summary) || res.status === 401;
    }
    throw err;
  }
  return normalizeTokenResponse(json || {}, { ...fallback, refresh: token });
}

/**
 * Initiate OpenAI Device Code sign-in flow (`https://auth.openai.com/codex/device`).
 */
export async function requestChatGptDeviceCode({ fetchImpl = fetch } = {}) {
  const res = await fetchImpl(CHATGPT_DEVICE_USERCODE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ client_id: CHATGPT_OAUTH_CLIENT_ID }),
  });
  const { raw, json } = await readResponseBodySafe(res);
  if (!res.ok) {
    throw new Error(`Device code request failed: ${summarizeOAuthHttpError(res.status, json, raw)}`);
  }
  const deviceAuthId = String(json?.device_auth_id || '').trim();
  const userCode = String(json?.user_code || json?.usercode || '').trim();
  const intervalRaw = Number(json?.interval);
  const intervalSeconds = Number.isFinite(intervalRaw) && intervalRaw > 0 ? Math.max(3, Math.round(intervalRaw)) : 5;
  if (!deviceAuthId || !userCode) {
    throw new Error('OpenAI device code response was missing device_auth_id or user_code.');
  }
  return {
    deviceAuthId,
    userCode,
    intervalSeconds,
    verificationUrl: CHATGPT_DEVICE_VERIFICATION_URL,
  };
}

/**
 * Execute one poll step for an active Device Code flow and exchange tokens on approval.
 */
export async function pollChatGptDeviceCodeOnce({
  deviceAuthId,
  userCode,
  fetchImpl = fetch,
} = {}) {
  if (!deviceAuthId || !userCode) {
    throw new Error('deviceAuthId and userCode are required to poll device sign-in.');
  }
  const res = await fetchImpl(CHATGPT_DEVICE_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      device_auth_id: deviceAuthId,
      user_code: userCode,
    }),
  });
  const { raw, json } = await readResponseBodySafe(res);
  if (res.status === 403 || res.status === 404) {
    return { status: 'pending' };
  }
  if (res.status === 429) {
    return { status: 'slow_down' };
  }
  if (!res.ok) {
    const summary = summarizeOAuthHttpError(res.status, json, raw);
    if (/authorization_pending|pending/i.test(summary)) return { status: 'pending' };
    if (/slow_down/i.test(summary)) return { status: 'slow_down' };
    throw new Error(`Device sign-in polling failed: ${summary}`);
  }

  const authCode = String(json?.authorization_code || '').trim();
  const codeVerifier = String(json?.code_verifier || '').trim();
  if (!authCode || !codeVerifier) {
    return { status: 'pending' };
  }
  const tokenData = await exchangeChatGptCode({
    code: authCode,
    redirectUri: CHATGPT_DEVICE_REDIRECT_URI,
    verifier: codeVerifier,
    fetchImpl,
  });
  return { status: 'complete', tokenData };
}

/**
 * Fetch live ChatGPT 5h Session & 7d Weekly usage quota via `wham/usage`.
 * Never throws — degrades cleanly to `{ ok: false, status, error }`.
 */
export async function fetchChatGptWhamUsage({
  accessToken,
  accountId = '',
  fetchImpl = fetch,
  timeoutMs = 8000,
} = {}) {
  const token = String(accessToken || '').trim();
  if (!token) {
    return { ok: false, status: 0, error: 'Missing access token' };
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer = null;
  if (controller && timeoutMs > 0) {
    timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();
  }
  try {
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'User-Agent': 'codex_cli_rs/0.1.0',
    };
    if (accountId) headers['ChatGPT-Account-Id'] = String(accountId).trim();
    const res = await fetchImpl(CHATGPT_WHAM_USAGE_URL, {
      method: 'GET',
      headers,
      ...(controller ? { signal: controller.signal } : {}),
    });
    const { raw, json } = await readResponseBodySafe(res);
    if (!res.ok || !json || typeof json !== 'object') {
      return {
        ok: false,
        status: res.status,
        error: summarizeOAuthHttpError(res.status, json, raw),
      };
    }

    const rateLimit = json.rate_limit && typeof json.rate_limit === 'object' ? json.rate_limit : {};
    const primary = rateLimit.primary_window && typeof rateLimit.primary_window === 'object' ? rateLimit.primary_window : null;
    const secondary = rateLimit.secondary_window && typeof rateLimit.secondary_window === 'object' ? rateLimit.secondary_window : null;

    const toPct = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
    };
    const toEpochMs = (v) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n <= 0) return null;
      return n > 1e12 ? Math.round(n) : Math.round(n * 1000);
    };

    return {
      ok: true,
      planType: typeof json.plan_type === 'string' && json.plan_type.trim() ? json.plan_type.trim().toLowerCase() : '',
      limitReached: Boolean(rateLimit.limit_reached),
      sessionUsedPercent: toPct(primary?.used_percent),
      sessionWindowSeconds: Number.isFinite(Number(primary?.limit_window_seconds)) ? Number(primary.limit_window_seconds) : null,
      sessionResetAt: toEpochMs(primary?.reset_at),
      weeklyUsedPercent: toPct(secondary?.used_percent),
      weeklyWindowSeconds: Number.isFinite(Number(secondary?.limit_window_seconds)) ? Number(secondary.limit_window_seconds) : null,
      weeklyResetAt: toEpochMs(secondary?.reset_at),
      fetchedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err?.name === 'AbortError' ? 'Usage quota request timed out' : (err?.message || 'Usage request failed'),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Parse Codex CLI / Cockpit Tools `~/.codex/auth.json` or raw OAuth JSON into normalized tokens.
 */
export function parseCodexAuthJson(rawText) {
  let parsed;
  if (typeof rawText === 'string') {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new Error('Invalid JSON in auth.json input.');
    }
  } else if (rawText && typeof rawText === 'object') {
    parsed = rawText;
  } else {
    throw new Error('auth.json content is empty.');
  }

  const tok = parsed.tokens && typeof parsed.tokens === 'object' ? parsed.tokens : parsed;
  const access = String(tok.access_token || tok.access || '').trim();
  const refresh = String(tok.refresh_token || tok.refresh || '').trim();
  const idToken = String(tok.id_token || tok.idToken || '').trim();
  const explicitAccountId = String(tok.account_id || tok.accountId || parsed.account_id || parsed.accountId || '').trim();
  const explicitExpires = Number(tok.expires || tok.expires_at || parsed.expires || parsed.expires_at || 0);

  if (!access && !refresh) {
    throw new Error('auth.json must contain access_token or refresh_token (under root or "tokens").');
  }

  const claims = extractChatGptAccountClaims(access, idToken);
  const expires = explicitExpires > 0
    ? (explicitExpires > 1e12 ? Math.round(explicitExpires) : Math.round(explicitExpires * 1000))
    : (claims.expiresAtMs || (access ? Date.now() + 3600 * 1000 : 0));

  return {
    access,
    refresh,
    idToken,
    expires,
    accountId: explicitAccountId || claims.accountId,
    email: claims.email || String(parsed.email || '').trim(),
    planType: claims.planType || 'unknown',
  };
}

/**
 * Fallback YAML synchronizer for `$DSH_HOME/.credentials.yaml` when DSH's `ctx.credentials`
 * service is not mounted (e.g. standalone tests or CLI helpers).
 * Preserves `version: 1`, `refs:`, and unrelated `records:` entries with `0o600` permissions.
 */
export function syncGrantToCredentialsYamlFile(credFilePath, grantOrNull) {
  if (!credFilePath) return;
  const key = CHATGPT_CREDENTIAL_KEY;

  let refs = {};
  let records = {};
  if (fs.existsSync(credFilePath)) {
    const raw = fs.readFileSync(credFilePath, 'utf8');
    const lines = raw.split(/\r?\n/);
    const hasVersion = /^\s*version\s*:\s*1\b/m.test(raw);
    if (!hasVersion) {
      // Legacy flat KEY: VALUE layout -> migrate cleanly into refs
      for (const line of lines) {
        const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/);
        if (m && m[1] !== 'version' && m[1] !== 'refs' && m[1] !== 'records') {
          const val = m[2].trim().replace(/^['"]|['"]$/g, '');
          if (val) refs[m[1]] = val;
        }
      }
    } else {
      // Parse top-level refs & records sections cleanly without external deps
      let section = '';
      let currentRecordKey = '';
      let inPayload = false;
      for (const line of lines) {
        if (!line.trim() || /^\s*#/.test(line)) continue;
        if (/^refs\s*:\s*$/.test(line)) { section = 'refs'; currentRecordKey = ''; inPayload = false; continue; }
        if (/^records\s*:\s*$/.test(line)) { section = 'records'; currentRecordKey = ''; inPayload = false; continue; }
        if (/^[A-Za-z_][A-Za-z0-9_-]*\s*:/.test(line)) { section = ''; currentRecordKey = ''; inPayload = false; continue; }

        if (section === 'refs') {
          const rm = line.match(/^  ([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/);
          if (rm) {
            const val = rm[2].trim();
            try {
              refs[rm[1]] = val.startsWith('"') ? JSON.parse(val) : val.replace(/^'|'$/g, '');
            } catch {
              refs[rm[1]] = val.replace(/^['"]|['"]$/g, '');
            }
          }
        } else if (section === 'records') {
          const recHead = line.match(/^  ['"]?([a-z][a-z0-9-]*\/[a-z][a-z0-9-]*)['"]?\s*:\s*$/);
          if (recHead) {
            currentRecordKey = recHead[1];
            records[currentRecordKey] = { kind: 'grant', payload: {} };
            inPayload = false;
            continue;
          }
          if (!currentRecordKey) continue;
          const kindMatch = line.match(/^    kind\s*:\s*(.+)$/);
          if (kindMatch) {
            records[currentRecordKey].kind = kindMatch[1].trim().replace(/^['"]|['"]$/g, '');
            inPayload = false;
            continue;
          }
          if (/^    payload\s*:\s*$/.test(line)) {
            inPayload = true;
            records[currentRecordKey].payload = records[currentRecordKey].payload || {};
            continue;
          }
          if (inPayload) {
            const pm = line.match(/^      ([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/);
            if (pm) {
              const rawVal = pm[2].trim();
              let parsedVal = rawVal;
              if (/^-?\d+(?:\.\d+)?$/.test(rawVal)) parsedVal = Number(rawVal);
              else if (rawVal === 'true') parsedVal = true;
              else if (rawVal === 'false') parsedVal = false;
              else {
                try { parsedVal = rawVal.startsWith('"') ? JSON.parse(rawVal) : rawVal.replace(/^'|'$/g, ''); }
                catch { parsedVal = rawVal.replace(/^['"]|['"]$/g, ''); }
              }
              records[currentRecordKey].payload[pm[1]] = parsedVal;
            }
          }
        }
      }
    }
  }

  if (grantOrNull) {
    const cleanPayload = {
      type: 'oauth',
      access: String(grantOrNull.access || ''),
      refresh: String(grantOrNull.refresh || ''),
      expires: Number(grantOrNull.expires || 0),
      ...(grantOrNull.accountId ? { accountId: String(grantOrNull.accountId) } : {}),
    };
    records[key] = { kind: 'grant', payload: cleanPayload };
  } else {
    delete records[key];
  }

  const outLines = ['version: 1'];
  const refEntries = Object.entries(refs).filter(([, v]) => typeof v === 'string' && v.length > 0);
  if (refEntries.length > 0) {
    outLines.push('refs:');
    for (const [k, v] of refEntries) {
      outLines.push(`  ${k}: ${JSON.stringify(v)}`);
    }
  }
  const recEntries = Object.entries(records);
  if (recEntries.length > 0) {
    outLines.push('records:');
    for (const [rk, rv] of recEntries) {
      outLines.push(`  ${JSON.stringify(rk)}:`);
      outLines.push(`    kind: ${rv.kind || 'grant'}`);
      if (rv.payload && typeof rv.payload === 'object') {
        outLines.push('    payload:');
        for (const [pk, pv] of Object.entries(rv.payload)) {
          if (pv !== undefined) {
            outLines.push(`      ${pk}: ${typeof pv === 'string' ? JSON.stringify(pv) : String(pv)}`);
          }
        }
      }
    }
  }

  mkdirOwnerOnly(path.dirname(credFilePath));
  atomicWriteFileSync(credFilePath, `${outLines.join('\n')}\n`);
  chmodOwnerOnly(credFilePath);
}

function buildCallbackSuccessHtml(email, planType) {
  const safeEmail = String(email || 'ChatGPT account').replace(/[<>&"']/g, '');
  const safePlan = planType && planType !== 'unknown' ? ` (${String(planType).toUpperCase().replace(/[<>&"']/g, '')})` : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Spec2RTL Studio — ChatGPT Connected</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; display: grid; place-items: center; min-height: 100vh; margin: 0; background: #141413; color: #f5f5f4; }
  .card { max-width: 420px; padding: 28px 32px; border-radius: 14px; border: 1px solid rgba(255,255,255,0.14); background: #202022; text-align: center; }
  h1 { margin: 0 0 10px; font-size: 18px; font-weight: 600; color: #12b76a; }
  p { margin: 0; font-size: 14px; line-height: 1.5; color: #d1d1ce; }
</style>
</head>
<body>
  <div class="card">
    <h1>ChatGPT Connected</h1>
    <p>Signed in as <strong>${safeEmail}</strong>${safePlan} in Spec2RTL Studio.<br>You can close this browser tab now.</p>
  </div>
</body>
</html>`;
}

function buildCallbackErrorHtml(message) {
  const safeMsg = String(message || 'Sign-in failed').replace(/[<>&"']/g, '').slice(0, 200);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Spec2RTL Studio — Sign-in Failed</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; display: grid; place-items: center; min-height: 100vh; margin: 0; background: #141413; color: #f5f5f4; }
  .card { max-width: 440px; padding: 28px 32px; border-radius: 14px; border: 1px solid rgba(240,68,56,0.4); background: #202022; text-align: center; }
  h1 { margin: 0 0 10px; font-size: 18px; font-weight: 600; color: #f04438; }
  p { margin: 0; font-size: 14px; line-height: 1.5; color: #d1d1ce; }
</style>
</head>
<body>
  <div class="card">
    <h1>ChatGPT Sign-in Failed</h1>
    <p>${safeMsg}</p>
  </div>
</body>
</html>`;
}

/**
 * Create the ChatGPT OAuth & multi-account pool manager.
 */
export function createChatGptOAuthManager(options = {}) {
  const persist = options.persist !== false;
  const accountsFilePath = options.accountsFilePath || (persist ? path.join(os.homedir(), '.dsh', 'spec2rtl-chatgpt-accounts.json') : '');
  const codexAuthFilePath = options.codexAuthFilePath || path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'auth.json');
  const fetchImpl = options.fetchImpl || fetch;
  const callbackPorts = Array.isArray(options.callbackPorts) && options.callbackPorts.length > 0
    ? options.callbackPorts
    : CHATGPT_CALLBACK_PORTS;
  const isContainer = typeof options.isContainer === 'boolean'
    ? options.isContainer
    : (process.env.SPEC2RTL_CONTAINER === '1' || fs.existsSync('/.dockerenv'));
  const explicitBindHost = String(options.callbackBindHost || process.env.SPEC2RTL_OAUTH_BIND_HOST || '').trim();
  const callbackBindHost = explicitBindHost || '127.0.0.1';
  const bindCallbackServer = options.bindCallbackServer !== undefined
    ? Boolean(options.bindCallbackServer)
    : (!isContainer || Boolean(explicitBindHost));
  const devicePollDelayMs = Number.isFinite(Number(options.devicePollDelayMs)) ? Number(options.devicePollDelayMs) : null;
  const onChange = typeof options.onChange === 'function' ? options.onChange : null;

  let store = { version: 1, activeAccountId: null, accounts: [] };
  let pendingFlow = null;
  let activeCallbackServer = null;
  let activeFlowTimer = null;
  let activeDeviceAbort = null;
  let disposed = false;

  const loadFromDisk = () => {
    if (!accountsFilePath || !fs.existsSync(accountsFilePath)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(accountsFilePath, 'utf8'));
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.accounts)) {
        const cleaned = parsed.accounts
          .filter((a) => a && typeof a === 'object' && (a.access || a.refresh))
          .map((a) => ({
            id: String(a.id || makeAccountPoolId(a.accountId, a.email, a.refresh)),
            accountId: String(a.accountId || ''),
            email: String(a.email || ''),
            planType: String(a.planType || 'unknown').toLowerCase(),
            access: String(a.access || ''),
            refresh: String(a.refresh || ''),
            expires: Number(a.expires || 0),
            cooldownUntil: a.cooldownUntil && Number(a.cooldownUntil) > 0 ? Number(a.cooldownUntil) : null,
            lastError: a.lastError ? String(a.lastError) : null,
            quota: a.quota && typeof a.quota === 'object' ? a.quota : null,
            updatedAt: a.updatedAt || new Date().toISOString(),
          }));
        const activeValid = cleaned.some((a) => a.id === parsed.activeAccountId);
        store = {
          version: 1,
          activeAccountId: activeValid ? parsed.activeAccountId : (cleaned[0]?.id || null),
          accounts: cleaned,
        };
      }
    } catch {
      // Never crash startup on corrupt pool JSON
    }
  };

  const saveToDisk = () => {
    if (!persist || !accountsFilePath) return;
    try {
      mkdirOwnerOnly(path.dirname(accountsFilePath));
      atomicWriteFileSync(accountsFilePath, `${JSON.stringify(store, null, 2)}\n`);
      chmodOwnerOnly(accountsFilePath);
    } catch {
      // Non-fatal
    }
  };

  const emitChange = async () => {
    if (disposed || !onChange) return;
    try {
      await onChange();
    } catch {
      // Keep pool operations resilient to observer warnings
    }
  };

  const closeCallbackServer = () => {
    if (activeCallbackServer) {
      const srv = activeCallbackServer;
      activeCallbackServer = null;
      try { srv.closeAllConnections?.(); } catch {}
      try { srv.close(); } catch {}
    }
  };

  const clearPendingResources = () => {
    closeCallbackServer();
    if (activeFlowTimer) {
      clearTimeout(activeFlowTimer);
      activeFlowTimer = null;
    }
    if (activeDeviceAbort) {
      try { activeDeviceAbort.abort(); } catch {}
      activeDeviceAbort = null;
    }
  };

  const cancelPendingFlow = async () => {
    clearPendingResources();
    const hadFlow = Boolean(pendingFlow);
    pendingFlow = null;
    if (hadFlow) await emitChange();
    return getPublicStatus();
  };

  const findAccount = (id) => store.accounts.find((a) => a.id === id) || null;

  const getActiveAccount = () => {
    if (!store.accounts.length) return null;
    return findAccount(store.activeAccountId) || store.accounts[0] || null;
  };

  const getActiveGrant = () => {
    const acc = getActiveAccount();
    if (!acc || !acc.access) return null;
    return {
      type: 'oauth',
      access: acc.access,
      refresh: acc.refresh || '',
      expires: Number(acc.expires || (Date.now() + 3600 * 1000)),
      ...(acc.accountId ? { accountId: acc.accountId } : {}),
    };
  };

  const redactAccount = (acc) => {
    const now = Date.now();
    const inCooldown = Boolean(acc.cooldownUntil && acc.cooldownUntil > now);
    const expired = Boolean(acc.expires && acc.expires <= now && !acc.refresh);
    const status = acc.lastError
      ? 'error'
      : (inCooldown ? 'cooldown' : (expired ? 'expired' : 'healthy'));
    return {
      id: acc.id,
      email: acc.email || '',
      accountHint: maskAccountHint(acc.accountId),
      planType: acc.planType || 'unknown',
      isActive: acc.id === store.activeAccountId,
      status,
      expiresAt: acc.expires || null,
      cooldownUntil: inCooldown ? acc.cooldownUntil : null,
      lastError: acc.lastError || null,
      quota: acc.quota || null,
      updatedAt: acc.updatedAt || null,
    };
  };

  const getPublicStatus = () => {
    const active = getActiveAccount();
    let codexCliDetected = false;
    try {
      codexCliDetected = Boolean(codexAuthFilePath && fs.existsSync(codexAuthFilePath));
    } catch {
      codexCliDetected = false;
    }
    return {
      providerId: CHATGPT_PROVIDER_ID,
      connected: Boolean(active),
      accountCount: store.accounts.length,
      activeAccountId: active?.id || null,
      codexCliDetected,
      unlockedModels: [...CHATGPT_UNLOCKED_MODELS],
      accounts: store.accounts.map(redactAccount),
      pendingFlow: pendingFlow
        ? {
            mode: pendingFlow.mode,
            authUrl: pendingFlow.authUrl || null,
            redirectUri: pendingFlow.redirectUri || null,
            portBound: Boolean(pendingFlow.portBound),
            manualPasteRequired: Boolean(pendingFlow.manualPasteRequired),
            userCode: pendingFlow.userCode || null,
            verificationUrl: pendingFlow.verificationUrl || null,
            startedAt: pendingFlow.startedAt,
            expiresAt: pendingFlow.expiresAt,
            status: pendingFlow.status || 'waiting',
            error: pendingFlow.error || null,
          }
        : null,
    };
  };

  const upsertTokenData = async (tokenData, { activate = true, fetchQuotaNow = false } = {}) => {
    const id = makeAccountPoolId(tokenData.accountId, tokenData.email, tokenData.refresh || tokenData.access);
    const existingIdx = store.accounts.findIndex(
      (a) => a.id === id || (tokenData.accountId && a.accountId === tokenData.accountId) || (tokenData.email && a.email && a.email.toLowerCase() === tokenData.email.toLowerCase())
    );
    const prev = existingIdx >= 0 ? store.accounts[existingIdx] : null;
    const entry = {
      id: prev?.id || id,
      accountId: tokenData.accountId || prev?.accountId || '',
      email: tokenData.email || prev?.email || '',
      planType: tokenData.planType && tokenData.planType !== 'unknown'
        ? tokenData.planType
        : (prev?.planType || 'unknown'),
      access: tokenData.access,
      refresh: tokenData.refresh || prev?.refresh || '',
      expires: Number(tokenData.expires || (Date.now() + 3600 * 1000)),
      cooldownUntil: null,
      lastError: null,
      quota: prev?.quota || null,
      updatedAt: new Date().toISOString(),
    };
    if (existingIdx >= 0) store.accounts[existingIdx] = entry;
    else store.accounts.push(entry);

    if (activate || !store.activeAccountId) {
      store.activeAccountId = entry.id;
    }
    saveToDisk();

    if (fetchQuotaNow) {
      await refreshAccountQuota(entry.id, { skipRefreshCheck: true, silent: true });
    } else {
      await emitChange();
      // Best-effort background quota fetch without blocking sign-in response
      void refreshAccountQuota(entry.id, { skipRefreshCheck: true, silent: true });
    }
    return redactAccount(findAccount(entry.id) || entry);
  };

  const refreshAccountToken = async (id, { force = false } = {}) => {
    const acc = findAccount(id);
    if (!acc) throw new Error('ChatGPT account not found.');
    const needsRefresh = force || !acc.access || !acc.expires || acc.expires <= Date.now() + REFRESH_SKEW_MS;
    if (!needsRefresh) return redactAccount(acc);
    if (!acc.refresh) {
      if (!acc.access) throw new Error('Account has no refresh token — please sign in again.');
      return redactAccount(acc);
    }
    try {
      const next = await refreshChatGptToken({
        refreshToken: acc.refresh,
        fallback: { accountId: acc.accountId, email: acc.email, planType: acc.planType },
        fetchImpl,
      });
      acc.access = next.access;
      acc.refresh = next.refresh || acc.refresh;
      acc.expires = next.expires;
      if (next.accountId) acc.accountId = next.accountId;
      if (next.email) acc.email = next.email;
      if (next.planType && next.planType !== 'unknown') acc.planType = next.planType;
      acc.cooldownUntil = null;
      acc.lastError = null;
      acc.updatedAt = new Date().toISOString();
      saveToDisk();
      await emitChange();
      return redactAccount(acc);
    } catch (err) {
      acc.lastError = err?.permanent ? 'Session expired — please sign in again.' : (err?.message || 'Token refresh failed');
      acc.updatedAt = new Date().toISOString();
      saveToDisk();
      await emitChange();
      throw err;
    }
  };

  const refreshAccountQuota = async (id, { skipRefreshCheck = false, silent = false } = {}) => {
    const acc = findAccount(id);
    if (!acc) {
      if (silent) return null;
      throw new Error('ChatGPT account not found.');
    }
    if (!skipRefreshCheck && acc.refresh && (!acc.access || !acc.expires || acc.expires <= Date.now() + REFRESH_SKEW_MS)) {
      try {
        await refreshAccountToken(acc.id, { force: true });
      } catch (err) {
        if (!silent) throw err;
        return null;
      }
    }
    const usage = await fetchChatGptWhamUsage({
      accessToken: acc.access,
      accountId: acc.accountId,
      fetchImpl,
    });
    if (usage.ok) {
      if (usage.planType) acc.planType = usage.planType;
      acc.quota = {
        limitReached: usage.limitReached,
        sessionUsedPercent: usage.sessionUsedPercent,
        sessionWindowSeconds: usage.sessionWindowSeconds,
        sessionResetAt: usage.sessionResetAt,
        weeklyUsedPercent: usage.weeklyUsedPercent,
        weeklyWindowSeconds: usage.weeklyWindowSeconds,
        weeklyResetAt: usage.weeklyResetAt,
        fetchedAt: usage.fetchedAt,
      };
      acc.lastError = null;
      acc.updatedAt = new Date().toISOString();
      saveToDisk();
      await emitChange();
      return redactAccount(acc);
    }
    if (!silent) {
      throw new Error(`Quota refresh failed: ${usage.error || 'Unavailable'}`);
    }
    return redactAccount(acc);
  };

  const tryBindLoopbackServer = async (stateToken, verifier, onComplete) => {
    for (const candidatePort of callbackPorts) {
      const bound = await new Promise((resolve) => {
        let callbackHandled = false;
        const srv = http.createServer(async (req, res) => {
          try {
            const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
            if (urlObj.pathname !== '/auth/callback') {
              res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' });
              res.end('Not found');
              return;
            }
            const oauthErr = urlObj.searchParams.get('error');
            const oauthDesc = urlObj.searchParams.get('error_description');
            if (oauthErr) {
              const msg = `OpenAI OAuth error (${oauthErr})${oauthDesc ? `: ${oauthDesc}` : ''}`;
              res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
              res.end(buildCallbackErrorHtml(msg));
              if (pendingFlow) pendingFlow.error = msg;
              await emitChange();
              return;
            }
            const gotState = String(urlObj.searchParams.get('state') || '');
            const gotCode = String(urlObj.searchParams.get('code') || '');
            if (!gotCode || gotState !== stateToken) {
              res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
              res.end(buildCallbackErrorHtml('Invalid or mismatched OAuth state/code.'));
              return;
            }
            if (callbackHandled) {
              res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
              res.end(buildCallbackSuccessHtml('ChatGPT account', ''));
              return;
            }
            callbackHandled = true;
            const addr = srv.address();
            const actualPort = typeof addr === 'object' && addr ? addr.port : candidatePort;
            const redirectUri = `http://localhost:${actualPort}/auth/callback`;
            try {
              const tokenData = await exchangeChatGptCode({ code: gotCode, redirectUri, verifier, fetchImpl });
              const account = await onComplete(tokenData);
              res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
              res.end(buildCallbackSuccessHtml(account.email || account.accountHint, account.planType), () => {
                closeCallbackServer();
              });
            } catch (err) {
              callbackHandled = false;
              res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
              res.end(buildCallbackErrorHtml(err?.message || 'Token exchange failed'));
              if (pendingFlow) pendingFlow.error = err?.message || 'Token exchange failed';
              await emitChange();
            }
          } catch {
            try {
              res.writeHead(500, { 'Content-Type': 'text/plain', Connection: 'close' });
              res.end('Internal error');
            } catch {}
          }
        });
        srv.once('error', () => resolve(null));
        srv.listen(candidatePort, callbackBindHost, () => {
          srv.unref?.();
          const addr = srv.address();
          const actualPort = typeof addr === 'object' && addr ? addr.port : candidatePort;
          resolve({ server: srv, port: actualPort });
        });
      });
      if (bound) return bound;
    }
    return null;
  };

  const startBrowserFlow = async () => {
    clearPendingResources();
    const { verifier, challenge, state } = generatePkcePair();
    let portBound = false;
    let redirectUri = 'http://localhost:1455/auth/callback';

    if (bindCallbackServer) {
      const bound = await tryBindLoopbackServer(state, verifier, async (tokenData) => {
        if (activeFlowTimer) {
          clearTimeout(activeFlowTimer);
          activeFlowTimer = null;
        }
        pendingFlow = null;
        return upsertTokenData(tokenData, { activate: true, fetchQuotaNow: false });
      });
      if (bound) {
        activeCallbackServer = bound.server;
        portBound = true;
        redirectUri = `http://localhost:${bound.port}/auth/callback`;
      }
    }

    const authUrl = buildChatGptAuthorizeUrl({ redirectUri, challenge, state });
    const now = Date.now();
    pendingFlow = {
      mode: 'browser',
      verifier,
      state,
      redirectUri,
      authUrl,
      portBound,
      manualPasteRequired: !portBound,
      startedAt: now,
      expiresAt: now + FLOW_TTL_MS,
      status: 'waiting',
      error: null,
    };

    activeFlowTimer = setTimeout(() => {
      if (pendingFlow?.state === state) {
        void cancelPendingFlow();
      }
    }, FLOW_TTL_MS);
    activeFlowTimer.unref?.();

    await emitChange();
    return getPublicStatus().pendingFlow;
  };

  const completeManualCallback = async (callbackInput) => {
    const flow = pendingFlow?.mode === 'browser' ? pendingFlow : null;
    if (!flow) {
      throw new Error('No active ChatGPT browser sign-in flow. Click "Sign in with Browser" first.');
    }
    const { code } = parseChatGptCallbackInput(callbackInput, flow.state);
    const tokenData = await exchangeChatGptCode({
      code,
      redirectUri: flow.redirectUri,
      verifier: flow.verifier,
      fetchImpl,
    });
    clearPendingResources();
    pendingFlow = null;
    return upsertTokenData(tokenData, { activate: true, fetchQuotaNow: false });
  };

  const startDeviceFlow = async () => {
    clearPendingResources();
    const dc = await requestChatGptDeviceCode({ fetchImpl });
    const now = Date.now();
    const abortCtrl = new AbortController();
    activeDeviceAbort = abortCtrl;

    pendingFlow = {
      mode: 'device',
      deviceAuthId: dc.deviceAuthId,
      userCode: dc.userCode,
      verificationUrl: dc.verificationUrl,
      intervalSeconds: dc.intervalSeconds,
      portBound: false,
      manualPasteRequired: false,
      startedAt: now,
      expiresAt: now + DEVICE_FLOW_TTL_MS,
      status: 'waiting',
      error: null,
    };

    await emitChange();

    // Background poller (unref'd delays so process exit is never blocked)
    void (async () => {
      let delayMs = devicePollDelayMs !== null ? Math.max(5, devicePollDelayMs) : (dc.intervalSeconds * 1000 + 300);
      while (!disposed && !abortCtrl.signal.aborted && pendingFlow?.deviceAuthId === dc.deviceAuthId) {
        if (Date.now() >= pendingFlow.expiresAt) {
          clearPendingResources();
          pendingFlow = null;
          await emitChange();
          return;
        }
        await new Promise((resolve) => {
          const t = setTimeout(resolve, delayMs);
          t.unref?.();
          abortCtrl.signal.addEventListener('abort', () => {
            clearTimeout(t);
            resolve();
          }, { once: true });
        });
        if (disposed || abortCtrl.signal.aborted || pendingFlow?.deviceAuthId !== dc.deviceAuthId) return;
        try {
          const step = await pollChatGptDeviceCodeOnce({
            deviceAuthId: dc.deviceAuthId,
            userCode: dc.userCode,
            fetchImpl,
          });
          if (step.status === 'slow_down') {
            delayMs = Math.min(30_000, delayMs + 2000);
            continue;
          }
          if (step.status === 'complete' && step.tokenData) {
            clearPendingResources();
            pendingFlow = null;
            await upsertTokenData(step.tokenData, { activate: true, fetchQuotaNow: false });
            return;
          }
        } catch (err) {
          if (pendingFlow?.deviceAuthId === dc.deviceAuthId) {
            pendingFlow.status = 'error';
            pendingFlow.error = err?.message || 'Device sign-in failed.';
            clearPendingResources();
            await emitChange();
          }
          return;
        }
      }
    })();

    return getPublicStatus().pendingFlow;
  };

  const importAuth = async ({ source = 'codex-cli', rawJson = '' } = {}) => {
    let payloadText = '';
    if (source === 'codex-cli') {
      if (!codexAuthFilePath || !fs.existsSync(codexAuthFilePath)) {
        throw new Error(`No Codex CLI auth.json found at ${codexAuthFilePath || '~/.codex/auth.json'}.`);
      }
      payloadText = fs.readFileSync(codexAuthFilePath, 'utf8');
    } else if (source === 'json') {
      payloadText = String(rawJson || '').trim();
    } else {
      throw new Error(`Unsupported import source "${source}".`);
    }

    let parsed = parseCodexAuthJson(payloadText);
    if ((!parsed.access || (parsed.expires && parsed.expires <= Date.now() + REFRESH_SKEW_MS)) && parsed.refresh) {
      try {
        const refreshed = await refreshChatGptToken({
          refreshToken: parsed.refresh,
          fallback: { accountId: parsed.accountId, email: parsed.email, planType: parsed.planType },
          fetchImpl,
        });
        parsed = refreshed;
      } catch {
        if (!parsed.access) throw new Error('Imported refresh_token could not be refreshed and no access_token was present.');
      }
    }
    return upsertTokenData(parsed, { activate: true, fetchQuotaNow: false });
  };

  const activateAccount = async (id) => {
    const acc = findAccount(id);
    if (!acc) throw new Error('ChatGPT account not found.');
    store.activeAccountId = acc.id;
    if (acc.cooldownUntil && acc.cooldownUntil <= Date.now()) {
      acc.cooldownUntil = null;
    }
    saveToDisk();
    if (acc.refresh && (!acc.access || !acc.expires || acc.expires <= Date.now() + REFRESH_SKEW_MS)) {
      try {
        await refreshAccountToken(acc.id, { force: true });
        return getPublicStatus();
      } catch {
        // Keep activation even if transient refresh fails
      }
    }
    await emitChange();
    return getPublicStatus();
  };

  const removeAccount = async (id) => {
    const idx = store.accounts.findIndex((a) => a.id === id);
    if (idx < 0) throw new Error('ChatGPT account not found.');
    store.accounts.splice(idx, 1);
    if (store.activeAccountId === id) {
      const now = Date.now();
      const nextHealthy = store.accounts.find((a) => !a.cooldownUntil || a.cooldownUntil <= now) || store.accounts[0] || null;
      store.activeAccountId = nextHealthy?.id || null;
    }
    saveToDisk();
    await emitChange();
    return getPublicStatus();
  };

  const failoverFromActiveAccount = async (reason = 'rate_limit', cooldownMs = 5 * 60 * 1000) => {
    if (store.accounts.length < 2) return null;
    const current = getActiveAccount();
    if (!current) return null;
    const now = Date.now();
    current.cooldownUntil = now + Math.max(1000, Number(cooldownMs) || 300_000);
    current.lastError = reason === 'rate_limit' ? 'Rate limit reached (cooldown active)' : String(reason);
    current.updatedAt = new Date().toISOString();

    const currentIdx = store.accounts.findIndex((a) => a.id === current.id);
    let candidate = null;
    for (let step = 1; step < store.accounts.length; step++) {
      const nextAcc = store.accounts[(currentIdx + step) % store.accounts.length];
      if (!nextAcc) continue;
      if (nextAcc.cooldownUntil && nextAcc.cooldownUntil > now) continue;
      candidate = nextAcc;
      break;
    }
    if (!candidate) {
      saveToDisk();
      await emitChange();
      return null;
    }

    store.activeAccountId = candidate.id;
    saveToDisk();
    if (candidate.refresh && (!candidate.access || !candidate.expires || candidate.expires <= Date.now() + REFRESH_SKEW_MS)) {
      try {
        await refreshAccountToken(candidate.id, { force: true });
      } catch {
        // Proceed with existing token if refresh failed transiently
      }
    }
    await emitChange();
    return redactAccount(candidate);
  };

  const ingestExternalGrantRotate = (grantPayload) => {
    if (!grantPayload || typeof grantPayload !== 'object' || grantPayload.type !== 'oauth' || !grantPayload.access) {
      return false;
    }
    const target = (grantPayload.accountId && store.accounts.find((a) => a.accountId === grantPayload.accountId))
      || getActiveAccount();
    if (!target) return false;
    const incomingExpires = Number(grantPayload.expires || 0);
    const tokenChanged = grantPayload.access !== target.access || (grantPayload.refresh && grantPayload.refresh !== target.refresh);
    if (!tokenChanged) return false;
    if (target.expires && incomingExpires && incomingExpires < target.expires) return false;

    target.access = String(grantPayload.access);
    if (grantPayload.refresh) target.refresh = String(grantPayload.refresh);
    if (incomingExpires > 0) target.expires = incomingExpires;
    target.lastError = null;
    target.updatedAt = new Date().toISOString();
    saveToDisk();
    return true;
  };

  const dispose = () => {
    disposed = true;
    clearPendingResources();
    pendingFlow = null;
  };

  loadFromDisk();

  return {
    getPublicStatus,
    getActiveAccount,
    getActiveGrant,
    startBrowserFlow,
    completeManualCallback,
    startDeviceFlow,
    cancelPendingFlow,
    importAuth,
    activateAccount,
    refreshAccountToken,
    refreshAccountQuota,
    removeAccount,
    failoverFromActiveAccount,
    ingestExternalGrantRotate,
    dispose,
  };
}
