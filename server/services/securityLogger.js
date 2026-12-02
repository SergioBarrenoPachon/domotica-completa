import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '../../data');
const LOGS_DIR = path.join(DATA_DIR, 'logs');
const SECURITY_LOG_FILE = path.join(LOGS_DIR, 'security.jsonl');

const MAX_LOG_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_ROTATED_FILES = 5;
const MEMORY_BUFFER_LIMIT = 200;

const SENSITIVE_KEY_PATTERN = /^(password|currentPassword|newPassword|pass|pwd|token|secret|apiKey|api_key|appSecret|authorization|cookie|set-cookie)$/i;

if (!fs.existsSync(LOGS_DIR)) {
  fs.mkdirSync(LOGS_DIR, { recursive: true });
}

const recentBuffer = [];

function redactValue(value, depth = 0) {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => redactValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = redactValue(v, depth + 1);
      }
    }
    return clean;
  }
  if (typeof value === 'string' && value.length > 300) {
    return `${value.slice(0, 300)}…`;
  }
  return value;
}

function hydrateInitialBuffer() {
  try {
    if (!fs.existsSync(SECURITY_LOG_FILE)) return;
    const raw = fs.readFileSync(SECURITY_LOG_FILE, 'utf8');
    const lines = raw.trim().split(/\r?\n/).filter(Boolean);
    const tail = lines.slice(-MEMORY_BUFFER_LIMIT);
    for (const line of tail) {
      try {
        recentBuffer.push(JSON.parse(line));
      } catch (_) {}
    }
  } catch (err) {
    console.error('[SecurityLogger Hydrate Error]', err.message);
  }
}

hydrateInitialBuffer();

function rotateLogIfNeeded() {
  try {
    if (!fs.existsSync(SECURITY_LOG_FILE)) return;
    const stats = fs.statSync(SECURITY_LOG_FILE);
    if (stats.size < MAX_LOG_SIZE_BYTES) return;

    for (let i = MAX_ROTATED_FILES - 1; i >= 1; i--) {
      const src = path.join(LOGS_DIR, `security.${i}.jsonl`);
      const dst = path.join(LOGS_DIR, `security.${i + 1}.jsonl`);
      if (fs.existsSync(src)) {
        if (i + 1 > MAX_ROTATED_FILES) {
          fs.unlinkSync(src);
        } else {
          fs.renameSync(src, dst);
        }
      }
    }
    fs.renameSync(SECURITY_LOG_FILE, path.join(LOGS_DIR, 'security.1.jsonl'));
  } catch (err) {
    console.error('[SecurityLogger Rotate Error]', err.message);
  }
}

/**
 * Extrae la IP real del cliente respetando proxy de confianza.
 */
export function getClientIp(req) {
  if (!req) return 'unknown';
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

/**
 * Registra un evento de seguridad o auditoría en memoria y en data/logs/security.jsonl.
 */
export function logSecurityEvent({
  level = 'info',
  event = 'AUDIT',
  user = null,
  ip = null,
  method = null,
  path: reqPath = null,
  status = null,
  userAgent = null,
  meta = null
} = {}) {
  const entry = {
    id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    level,
    event,
    user: user || 'anon',
    ip: ip || 'unknown',
    ...(method ? { method } : {}),
    ...(reqPath ? { path: reqPath } : {}),
    ...(status !== null && status !== undefined ? { status } : {}),
    ...(userAgent ? { userAgent: String(userAgent).slice(0, 180) } : {}),
    ...(meta ? { meta: redactValue(meta) } : {})
  };

  recentBuffer.push(entry);
  if (recentBuffer.length > MEMORY_BUFFER_LIMIT) {
    recentBuffer.splice(0, recentBuffer.length - MEMORY_BUFFER_LIMIT);
  }

  try {
    rotateLogIfNeeded();
    fs.appendFileSync(SECURITY_LOG_FILE, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch (err) {
    console.error('[SecurityLogger Write Error]', err.message);
  }

  if (level === 'warn' || level === 'critical') {
    console.warn(`[SECURITY:${level.toUpperCase()}] ${event} user=${entry.user} ip=${entry.ip} ${reqPath || ''}`);
  }

  return entry;
}

export function getRecentSecurityEvents(limit = 60) {
  const safeLimit = Math.min(MEMORY_BUFFER_LIMIT, Math.max(1, parseInt(limit, 10) || 60));
  return recentBuffer.slice(-safeLimit).reverse();
}

export function getSecurityStats() {
  const now = Date.now();
  const last24hCutoff = now - 24 * 60 * 60 * 1000;
  const counts24h = {
    total: 0,
    loginSuccess: 0,
    loginFailed: 0,
    loginLocked: 0,
    authDenied: 0,
    rateLimit: 0,
    csrfBlocked: 0,
    mutations: 0,
    aiMutations: 0,
    warnOrCritical: 0
  };

  for (const ev of recentBuffer) {
    const ts = Date.parse(ev.timestamp || '');
    if (Number.isNaN(ts) || ts < last24hCutoff) continue;
    counts24h.total += 1;
    if (ev.level === 'warn' || ev.level === 'critical') counts24h.warnOrCritical += 1;
    if (ev.event === 'LOGIN_SUCCESS' || ev.event === 'LOGIN_PASSKEY_SUCCESS') counts24h.loginSuccess += 1;
    else if (ev.event === 'LOGIN_FAILED' || ev.event === 'LOGIN_PASSKEY_FAILED') counts24h.loginFailed += 1;
    else if (ev.event === 'LOGIN_LOCKED') counts24h.loginLocked += 1;
    else if (ev.event === 'AUTH_DENIED') counts24h.authDenied += 1;
    else if (ev.event === 'RATE_LIMIT') counts24h.rateLimit += 1;
    else if (ev.event === 'CSRF_BLOCKED') counts24h.csrfBlocked += 1;
    else if (ev.event === 'AI_TOOL_MUTATION') counts24h.aiMutations += 1;
    else if (
      ev.event === 'FINANCE_MUTATION' ||
      ev.event === 'DOCUMENT_UPLOAD' ||
      ev.event === 'DOCUMENT_DELETE' ||
      ev.event === 'DB_BACKUP' ||
      ev.event === 'DB_EXPORT'
    ) {
      counts24h.mutations += 1;
    }
  }

  return {
    bufferedCount: recentBuffer.length,
    logFilePath: 'data/logs/security.jsonl',
    last24h: counts24h
  };
}
