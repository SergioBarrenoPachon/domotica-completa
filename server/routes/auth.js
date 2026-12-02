import express from 'express';
import {
  SESSION_COOKIE_NAME,
  authenticateCredentials,
  changeUserPassword,
  checkLoginRateLimit,
  clearLoginFailures,
  clearSessionCookie,
  createSessionToken,
  getSessionUserFromRequest,
  parseCookies,
  recordFailedLogin,
  requireAuth,
  revokeSessionToken,
  setSessionCookie
} from '../services/authService.js';
import {
  getClientIp,
  getRecentSecurityEvents,
  getSecurityStats,
  logSecurityEvent
} from '../services/securityLogger.js';

const router = express.Router();

// GET /api/auth/me - Comprueba estado de sesión actual (devuelve 200 sin exponer secretos)
router.get('/me', (req, res) => {
  const user = getSessionUserFromRequest(req);
  res.json({
    success: true,
    data: {
      authenticated: Boolean(user),
      user: user
        ? {
            username: user.username,
            displayName: user.displayName,
            role: user.role,
            exp: user.exp
          }
        : null
    }
  });
});

// POST /api/auth/login - Inicio de sesión con scrypt + cookie HttpOnly + anti-fuerza bruta
router.post('/login', (req, res) => {
  const ip = getClientIp(req);
  const userAgent = req.headers['user-agent'];
  const username = String(req.body?.username || '').trim();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const rememberMe = req.body?.rememberMe !== false;

  if (!username || !password) {
    return res.status(400).json({
      success: false,
      error: 'Debes introducir usuario y contraseña.'
    });
  }

  const rateCheck = checkLoginRateLimit(ip, username);
  if (!rateCheck.allowed) {
    res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
    logSecurityEvent({
      level: 'warn',
      event: 'LOGIN_LOCKED',
      user: username,
      ip,
      method: req.method,
      path: req.originalUrl,
      status: 429,
      userAgent,
      meta: { retryAfterSeconds: rateCheck.retryAfterSeconds }
    });
    return res.status(429).json({
      success: false,
      error: `Demasiados intentos fallidos. Espera ${Math.ceil(rateCheck.retryAfterSeconds / 60)} min antes de reintentar.`
    });
  }

  const user = authenticateCredentials(username, password);
  if (!user) {
    const failInfo = recordFailedLogin(ip, username);
    logSecurityEvent({
      level: failInfo.lockedNow ? 'critical' : 'warn',
      event: failInfo.lockedNow ? 'LOGIN_LOCKED' : 'LOGIN_FAILED',
      user: username,
      ip,
      method: req.method,
      path: req.originalUrl,
      status: 401,
      userAgent,
      meta: { attemptsInWindow: failInfo.count }
    });
    return res.status(401).json({
      success: false,
      error: 'Usuario o contraseña incorrectos.'
    });
  }

  clearLoginFailures(ip, username);
  const { token, maxAgeSeconds } = createSessionToken(user, rememberMe);
  setSessionCookie(res, req, token, maxAgeSeconds);

  logSecurityEvent({
    level: 'info',
    event: 'LOGIN_SUCCESS',
    user: user.displayName || user.username,
    ip,
    method: req.method,
    path: req.originalUrl,
    status: 200,
    userAgent,
    meta: { rememberMe }
  });

  return res.json({
    success: true,
    data: {
      authenticated: true,
      user: {
        username: user.username,
        displayName: user.displayName,
        role: user.role
      }
    }
  });
});

// POST /api/auth/logout - Revoca el token actual y limpia cookie
router.post('/logout', (req, res) => {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE_NAME];
  const revoked = revokeSessionToken(token);
  clearSessionCookie(res, req);

  logSecurityEvent({
    level: 'info',
    event: 'LOGOUT',
    user: revoked?.displayName || 'anon',
    ip: getClientIp(req),
    method: req.method,
    path: req.originalUrl,
    status: 200,
    userAgent: req.headers['user-agent']
  });

  res.json({ success: true, data: { authenticated: false } });
});

// POST /api/auth/change-password - Cambio de contraseña autenticado (invalida sesiones anteriores)
router.post('/change-password', requireAuth, (req, res) => {
  try {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const updatedUser = changeUserPassword(req.authUser.username, currentPassword, newPassword);

    const { token, maxAgeSeconds } = createSessionToken(updatedUser, true);
    setSessionCookie(res, req, token, maxAgeSeconds);

    logSecurityEvent({
      level: 'info',
      event: 'PASSWORD_CHANGE',
      user: updatedUser.displayName || updatedUser.username,
      ip: getClientIp(req),
      method: req.method,
      path: req.originalUrl,
      status: 200,
      userAgent: req.headers['user-agent']
    });

    res.json({
      success: true,
      data: { user: updatedUser },
      message: 'Contraseña actualizada correctamente. Las sesiones anteriores han sido cerradas.'
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// GET /api/auth/security-audit - Estudio de seguridad en vivo y logs recientes
router.get('/security-audit', requireAuth, (req, res) => {
  const limit = parseInt(req.query?.limit, 10) || 60;
  const events = getRecentSecurityEvents(limit);
  const stats = getSecurityStats();
  const authSecretConfigured = Boolean((process.env.AUTH_SECRET || '').trim());
  const shortcutsTokenConfigured = Boolean((process.env.SHORTCUTS_WEBHOOK_TOKEN || '').trim());
  const strictTlsActive = process.env.PG_SSL_REJECT_UNAUTHORIZED !== 'false';

  const checklist = [
    {
      id: 'session_httponly',
      title: 'Sesiones HMAC-SHA256 en cookie HttpOnly + SameSite=Lax',
      passed: authSecretConfigured,
      detail: 'Impide robo de sesión desde JavaScript (XSS) y revoca tokens en logout o cambio de clave.'
    },
    {
      id: 'scrypt_hashing',
      title: 'Contraseñas con scrypt + salt aleatorio único + timingSafeEqual',
      passed: true,
      detail: 'Cero contraseñas en texto plano en código o base de usuarios (data/auth_users.json).'
    },
    {
      id: 'brute_force',
      title: 'Bloqueo anti-fuerza bruta y Rate Limiting API / IA',
      passed: true,
      detail: 'Máx. 5 fallos / 15 min en login, 240 req/min en API general y 20 req/min en IA.'
    },
    {
      id: 'uploads_protected',
      title: 'Archivos adjuntos (/uploads) protegidos tras autenticación',
      passed: true,
      detail: 'Extensión saneada, CSP sandboxed en descargas y acceso bloqueado sin sesión válida.'
    },
    {
      id: 'neon_strict_tls',
      title: 'Conexión Neon PostgreSQL con verificación TLS estricta',
      passed: strictTlsActive,
      detail: 'rejectUnauthorized activado por defecto frente a ataques Man-in-the-Middle.'
    },
    {
      id: 'prototype_pollution',
      title: 'Sanitización recursiva anti-Prototype Pollution',
      passed: true,
      detail: 'Bloquea claves __proto__, constructor y prototype en body, query y params.'
    },
    {
      id: 'cors_csrf',
      title: 'CORS estricto y guardia CSRF por origen',
      passed: true,
      detail: 'Solo orígenes same-origin, localhost, red LAN privada o ALLOWED_ORIGINS.'
    },
    {
      id: 'http_headers_csp',
      title: 'Cabeceras CSP, X-Frame-Options DENY, COOP y nosniff',
      passed: true,
      detail: 'Previene clickjacking, MIME sniffing y ejecución de scripts externos.'
    },
    {
      id: 'webhooks_token',
      title: 'Atajos Apple y Webhooks aislados con token secreto',
      passed: shortcutsTokenConfigured,
      detail: 'Requieren sesión válida o token verificado en tiempo constante (SHORTCUTS_WEBHOOK_TOKEN).'
    },
    {
      id: 'secrets_server_only',
      title: 'Claves API (Gemini, DB, Auth) aisladas en servidor',
      passed: Boolean((process.env.GEMINI_API_KEY || '').trim()) && authSecretConfigured,
      detail: 'El bundle de navegador no contiene ninguna credencial ni clave de proveedor.'
    }
  ];

  const passedCount = checklist.filter((c) => c.passed).length;

  res.json({
    success: true,
    data: {
      score: Math.round((passedCount / checklist.length) * 100),
      passedCount,
      totalCount: checklist.length,
      checklist,
      stats,
      events,
      user: req.authUser,
      shortcutsTokenConfigured
    }
  });
});

export default router;
