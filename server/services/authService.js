import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getClientIp, logSecurityEvent } from './securityLogger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '../../data');
const AUTH_USERS_FILE = path.join(DATA_DIR, 'auth_users.json');

export const SESSION_COOKIE_NAME = 'hogar_session';
const SHORT_SESSION_SECONDS = 12 * 60 * 60; // 12 horas
const REMEMBER_SESSION_SECONDS = 7 * 24 * 60 * 60; // 7 días

const BRUTE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_PAIR = 5;
const MAX_FAILS_PER_IP = 10;

let fallbackSecret = null;
const revokedJtis = new Map(); // jti -> expMs
const failedByPair = new Map(); // `${ip}:${userLower}` -> { count, resetAt }
const failedByIp = new Map(); // ip -> { count, resetAt }

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function getAuthSecret() {
  const configured = (process.env.AUTH_SECRET || '').trim();
  if (configured) return configured;
  if (!fallbackSecret) {
    fallbackSecret = crypto.randomBytes(64).toString('hex');
    console.warn('[Auth] AUTH_SECRET no definido en .env; usando secreto efímero en memoria.');
  }
  return fallbackSecret;
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPasswordConstantTime(password, userRecord) {
  if (!userRecord || !userRecord.salt || !userRecord.hash) {
    // Ejecución dummy para mitigar enumeración de usuarios por tiempo de respuesta
    crypto.scryptSync(String(password || ''), 'hogar_os_timing_guard_salt', 64);
    return false;
  }
  const expectedBuf = Buffer.from(userRecord.hash, 'hex');
  const candidateBuf = crypto.scryptSync(String(password || ''), userRecord.salt, 64);
  if (expectedBuf.length !== candidateBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, candidateBuf);
}

function constantTimeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function loadUsersStore() {
  try {
    if (fs.existsSync(AUTH_USERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AUTH_USERS_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('[Auth] Error leyendo auth_users.json:', err.message);
  }

  // Fallback solo si el archivo aún no existe en disco
  const envInitial = (process.env.INITIAL_PASSWORD || '').trim();
  if (envInitial) {
    const now = new Date().toISOString();
    const initialStore = {
      users: ['Sergio', 'Irene'].map((name) => {
        const { salt, hash } = hashPassword(envInitial);
        return {
          username: name,
          displayName: name,
          role: 'admin',
          salt,
          hash,
          createdAt: now,
          updatedAt: now,
          passwordChangedAt: 0
        };
      })
    };
    saveUsersStore(initialStore);
    return initialStore;
  }

  return { users: [] };
}

function saveUsersStore(store) {
  fs.writeFileSync(AUTH_USERS_FILE, JSON.stringify(store, null, 2), 'utf8');
}

function sanitizeUser(u) {
  if (!u) return null;
  return {
    username: u.username,
    displayName: u.displayName || u.username,
    role: u.role || 'admin',
    updatedAt: u.updatedAt || null
  };
}

export function findUser(username) {
  const clean = String(username || '').trim().toLowerCase();
  if (!clean) return null;
  const store = loadUsersStore();
  return store.users.find((u) => String(u.username || '').toLowerCase() === clean) || null;
}

export function authenticateCredentials(username, password) {
  const user = findUser(username);
  const ok = verifyPasswordConstantTime(password, user);
  if (!ok) return null;
  return user;
}

export function changeUserPassword(username, currentPassword, newPassword) {
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    throw new Error('La nueva contraseña debe tener al menos 8 caracteres.');
  }
  const store = loadUsersStore();
  const clean = String(username || '').trim().toLowerCase();
  const idx = store.users.findIndex((u) => String(u.username || '').toLowerCase() === clean);
  if (idx === -1) throw new Error('Usuario no encontrado.');

  const user = store.users[idx];
  if (!verifyPasswordConstantTime(currentPassword, user)) {
    throw new Error('La contraseña actual es incorrecta.');
  }

  const { salt, hash } = hashPassword(newPassword);
  const nowMs = Date.now();
  store.users[idx] = {
    ...user,
    salt,
    hash,
    updatedAt: new Date(nowMs).toISOString(),
    passwordChangedAt: nowMs
  };
  saveUsersStore(store);
  return sanitizeUser(store.users[idx]);
}

export function parseCookies(req) {
  const header = req?.headers?.cookie;
  const out = {};
  if (!header || typeof header !== 'string') return out;
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch (_) {
      out[key] = val;
    }
  }
  return out;
}

export function createSessionToken(user, rememberMe = true) {
  const ttlSeconds = rememberMe === false ? SHORT_SESSION_SECONDS : REMEMBER_SESSION_SECONDS;
  const now = Date.now();
  const payload = {
    sub: user.username,
    name: user.displayName || user.username,
    role: user.role || 'admin',
    iat: now,
    exp: now + ttlSeconds * 1000,
    jti: crypto.randomUUID()
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getAuthSecret()).update(encoded).digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    maxAgeSeconds: ttlSeconds,
    payload
  };
}

function pruneRevokedJtis() {
  const now = Date.now();
  for (const [jti, exp] of revokedJtis.entries()) {
    if (exp <= now) revokedJtis.delete(jti);
  }
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getAuthSecret()).update(encoded).digest('base64url');
  if (!constantTimeStringEqual(sig, expectedSig)) return null;

  let payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch (_) {
    return null;
  }

  if (!payload || !payload.sub || !payload.exp || Date.now() >= payload.exp) {
    return null;
  }
  if (payload.jti && revokedJtis.has(payload.jti)) {
    return null;
  }

  const user = findUser(payload.sub);
  if (!user) return null;
  if (user.passwordChangedAt && payload.iat < user.passwordChangedAt) {
    return null;
  }

  return {
    ...sanitizeUser(user),
    jti: payload.jti,
    iat: payload.iat,
    exp: payload.exp
  };
}

export function revokeSessionToken(token) {
  const session = verifySessionToken(token);
  if (session?.jti) {
    pruneRevokedJtis();
    revokedJtis.set(session.jti, session.exp);
  }
  return session;
}

function isRequestSecure(req) {
  return Boolean(req?.secure || String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase() === 'https');
}

export function setSessionCookie(res, req, token, maxAgeSeconds) {
  const securePart = isRequestSecure(req) ? '; Secure' : '';
  const cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}${securePart}`;
  res.setHeader('Set-Cookie', cookie);
}

export function clearSessionCookie(res, req) {
  const securePart = isRequestSecure(req) ? '; Secure' : '';
  const cookie = `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${securePart}`;
  res.setHeader('Set-Cookie', cookie);
}

export function getSessionUserFromRequest(req) {
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;
  return verifySessionToken(rawToken);
}

// --- ANTI-FUERZA BRUTA Y RATE LIMITING ---

function getCounter(map, key, now) {
  const entry = map.get(key);
  if (!entry || entry.resetAt <= now) {
    return { count: 0, resetAt: now + BRUTE_WINDOW_MS };
  }
  return entry;
}

export function checkLoginRateLimit(ip, username) {
  const now = Date.now();
  const pairKey = `${ip}:${String(username || '').trim().toLowerCase()}`;
  const pairEntry = getCounter(failedByPair, pairKey, now);
  const ipEntry = getCounter(failedByIp, ip, now);

  if (pairEntry.count >= MAX_FAILS_PER_PAIR) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((pairEntry.resetAt - now) / 1000))
    };
  }
  if (ipEntry.count >= MAX_FAILS_PER_IP) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((ipEntry.resetAt - now) / 1000))
    };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordFailedLogin(ip, username) {
  const now = Date.now();
  const pairKey = `${ip}:${String(username || '').trim().toLowerCase()}`;

  const pairEntry = getCounter(failedByPair, pairKey, now);
  pairEntry.count += 1;
  failedByPair.set(pairKey, pairEntry);

  const ipEntry = getCounter(failedByIp, ip, now);
  ipEntry.count += 1;
  failedByIp.set(ip, ipEntry);

  const lockedNow = pairEntry.count >= MAX_FAILS_PER_PAIR || ipEntry.count >= MAX_FAILS_PER_IP;
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((Math.max(pairEntry.resetAt, ipEntry.resetAt) - now) / 1000)
  );
  return {
    count: Math.max(pairEntry.count, ipEntry.count),
    lockedNow,
    retryAfterSeconds
  };
}

export function clearLoginFailures(ip, username) {
  const pairKey = `${ip}:${String(username || '').trim().toLowerCase()}`;
  failedByPair.delete(pairKey);
}

export function createRateLimiter({ windowMs = 60_000, max = 240, keyPrefix = 'api', message = 'Demasiadas peticiones.' } = {}) {
  const buckets = new Map();
  let lastPrune = Date.now();

  return function rateLimiterMiddleware(req, res, next) {
    const now = Date.now();
    if (now - lastPrune > windowMs * 2) {
      for (const [k, b] of buckets.entries()) {
        if (b.resetAt <= now) buckets.delete(k);
      }
      lastPrune = now;
    }

    const identity = req.authUser?.username || getClientIp(req);
    const key = `${keyPrefix}:${identity}`;
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    if (bucket.count > max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      logSecurityEvent({
        level: 'warn',
        event: 'RATE_LIMIT',
        user: req.authUser?.displayName || 'anon',
        ip: getClientIp(req),
        method: req.method,
        path: req.originalUrl,
        status: 429,
        userAgent: req.headers['user-agent'],
        meta: { keyPrefix, limit: max, retryAfter }
      });
      return res.status(429).json({
        success: false,
        error: `${message} Reintenta en ${retryAfter}s.`
      });
    }

    return next();
  };
}

export const apiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 240,
  keyPrefix: 'api',
  message: 'Límite general de peticiones alcanzado.'
});

export const aiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  keyPrefix: 'ai',
  message: 'Has alcanzado el límite de 20 consultas por minuto al asistente IA.'
});

// --- SANITIZACIÓN ANTI-PROTOTYPE POLLUTION ---

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function stripDangerousKeys(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 12) return obj;
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      stripDangerousKeys(obj[i], depth + 1);
    }
    return obj;
  }
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(key)) {
      delete obj[key];
    } else {
      stripDangerousKeys(obj[key], depth + 1);
    }
  }
  return obj;
}

export function sanitizeRequestPayload(req, res, next) {
  if (req.body && typeof req.body === 'object') stripDangerousKeys(req.body);
  if (req.query && typeof req.query === 'object') stripDangerousKeys(req.query);
  if (req.params && typeof req.params === 'object') stripDangerousKeys(req.params);
  next();
}

// --- CORS ESTRICTO Y PROTECCIÓN CSRF ---

function isAllowedOrigin(origin, req) {
  if (!origin) return true;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch (_) {
    return false;
  }

  const reqHost = String(req.headers?.host || '').toLowerCase();
  if (reqHost && parsed.host.toLowerCase() === reqHost) {
    return true;
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
    return true;
  }
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) {
    return true;
  }

  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return extra.includes(origin.toLowerCase());
}

export function strictCorsAndCsrfGuard(req, res, next) {
  const origin = req.headers?.origin;
  const allowed = isAllowedOrigin(origin, req);

  if (origin && allowed) {
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Shortcut-Token');
  }

  if (origin && !allowed) {
    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(req.method);
    if (isMutating || req.path.startsWith('/api')) {
      logSecurityEvent({
        level: 'warn',
        event: 'CSRF_BLOCKED',
        user: 'anon',
        ip: getClientIp(req),
        method: req.method,
        path: req.originalUrl,
        status: 403,
        userAgent: req.headers['user-agent'],
        meta: { origin }
      });
      return res.status(403).json({
        success: false,
        error: 'Origen no autorizado por política CORS/CSRF.'
      });
    }
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  return next();
}

// --- CONTROL DE ACCESO ---

export function requireAuth(req, res, next) {
  const sessionUser = getSessionUserFromRequest(req);
  if (sessionUser) {
    req.authUser = sessionUser;
    return next();
  }

  logSecurityEvent({
    level: 'warn',
    event: 'AUTH_DENIED',
    user: 'anon',
    ip: getClientIp(req),
    method: req.method,
    path: req.originalUrl,
    status: 401,
    userAgent: req.headers['user-agent']
  });

  if (req.originalUrl.startsWith('/api')) {
    return res.status(401).json({
      success: false,
      error: 'Autenticación requerida. Inicia sesión para acceder.'
    });
  }
  return res.status(401).send('Autenticación requerida.');
}

export function requireAuthOrWebhookToken(req, res, next) {
  const sessionUser = getSessionUserFromRequest(req);
  if (sessionUser) {
    req.authUser = sessionUser;
    return next();
  }

  const configuredToken = (process.env.SHORTCUTS_WEBHOOK_TOKEN || '').trim();
  const headerToken = req.headers['x-shortcut-token'];
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const queryToken = req.query?.token;

  const candidate = [headerToken, bearerToken, queryToken].find((t) => typeof t === 'string' && t.trim().length > 0);
  if (configuredToken && candidate && constantTimeStringEqual(candidate.trim(), configuredToken)) {
    req.authUser = { username: 'webhook', displayName: 'Atajo / Webhook', role: 'webhook' };
    logSecurityEvent({
      level: 'info',
      event: 'WEBHOOK_ACCESS',
      user: 'Atajo / Webhook',
      ip: getClientIp(req),
      method: req.method,
      path: req.originalUrl,
      status: 200,
      userAgent: req.headers['user-agent']
    });
    return next();
  }

  logSecurityEvent({
    level: 'warn',
    event: 'AUTH_DENIED',
    user: 'webhook_unauth',
    ip: getClientIp(req),
    method: req.method,
    path: req.originalUrl,
    status: 401,
    userAgent: req.headers['user-agent']
  });

  return res.status(401).json({
    success: false,
    error: 'Se requiere sesión válida o token autorizado (X-Shortcut-Token / Bearer).'
  });
}

// --- AUDITORÍA AUTOMÁTICA DE MUTACIONES ---

export function auditMutationMiddleware(req, res, next) {
  const fullPath = req.originalUrl.split('?')[0];
  const isExport = req.method === 'GET' && fullPath === '/api/database/export';
  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);

  if (!isMutating && !isExport) {
    return next();
  }
  if (
    fullPath.startsWith('/api/auth/') ||
    fullPath === '/api/ai/chat'
  ) {
    return next();
  }

  res.on('finish', () => {
    let event = 'AUDIT';
    if (fullPath.startsWith('/api/finance')) event = 'FINANCE_MUTATION';
    else if (fullPath === '/api/database/export') event = 'DB_EXPORT';
    else if (fullPath === '/api/database/backup') event = 'DB_BACKUP';
    else if (fullPath.startsWith('/api/documents') && req.method === 'POST') event = 'DOCUMENT_UPLOAD';
    else if (fullPath.startsWith('/api/documents') && req.method === 'DELETE') event = 'DOCUMENT_DELETE';
    else if (fullPath.startsWith('/api/domotics')) event = 'DOMOTICS_MUTATION';

    logSecurityEvent({
      level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      event,
      user: req.authUser?.displayName || 'anon',
      ip: getClientIp(req),
      method: req.method,
      path: fullPath,
      status: res.statusCode,
      userAgent: req.headers['user-agent']
    });
  });

  next();
}
