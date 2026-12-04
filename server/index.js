import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import dashboardRouter from './routes/dashboard.js';
import mealsRouter from './routes/meals.js';
import pantryRouter from './routes/pantry.js';
import shoppingRouter from './routes/shopping.js';
import financeRouter from './routes/finance.js';
import domoticsRouter from './routes/domotics.js';
import documentsRouter from './routes/documents.js';
import databaseRouter from './routes/database.js';
import aiRouter from './routes/ai.js';
import authRouter from './routes/auth.js';
import { db } from './db/database.js';
import {
  aiRateLimiter,
  apiRateLimiter,
  auditMutationMiddleware,
  initAuthStore,
  requireAuth,
  requireAuthOrWebhookToken,
  sanitizeRequestPayload,
  strictCorsAndCsrfGuard
} from './services/authService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 10000;
app.disable('x-powered-by');
app.set('trust proxy', 1);

const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'"
].join('; ');

// Cabeceras HTTP de endurecimiento globales
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(), microphone=(), publickey-credentials-get=(self), publickey-credentials-create=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Content-Security-Policy', CSP_POLICY);
  if (req.secure || String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// CORS estricto y guardia CSRF por origen
app.use(strictCorsAndCsrfGuard);

// Body parsers + Sanitización anti-Prototype Pollution
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use(sanitizeRequestPayload);

// Directorio de archivos subidos (protegido tras autenticación y CSP aislada)
const uploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', requireAuth, express.static(uploadsDir, {
  setHeaders: (res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
    res.setHeader('Cache-Control', 'private, max-age=3600');
  }
}));

// Sample static documents directory
const sampleDocsDir = path.join(__dirname, '../sample-docs');
if (!fs.existsSync(sampleDocsDir)) {
  fs.mkdirSync(sampleDocsDir, { recursive: true });
}
app.use('/sample-docs', requireAuth, express.static(sampleDocsDir));

// API Health Check mínimo (sin filtrar detalles internos a usuarios no autenticados)
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    app: 'Hogar OS API',
    timestamp: new Date().toISOString()
  });
});

// Middleware global para peticiones API: límite de tasa y auditoría de mutaciones
app.use('/api', apiRateLimiter, auditMutationMiddleware);

// Rutas públicas / de sesión
app.use('/api/auth', authRouter);

// Excepción controlada para webhooks externos autenticados con SHORTCUTS_WEBHOOK_TOKEN o sesión válida
const requireAuthIfNotAuthed = (req, res, next) => {
  if (req.authUser) return next();
  return requireAuth(req, res, next);
};
app.use('/api/finance/shortcuts/gasto', requireAuthOrWebhookToken);
app.use('/api/domotics/webhook', requireAuthOrWebhookToken);

// Rutas API protegidas tras sesión HttpOnly
app.use('/api/dashboard', requireAuth, dashboardRouter);
app.use('/api/meals', requireAuth, mealsRouter);
app.use('/api/pantry', requireAuth, pantryRouter);
app.use('/api/shopping', requireAuth, shoppingRouter);
app.use('/api/finance', requireAuthIfNotAuthed, financeRouter);
app.use('/api/domotics', requireAuthIfNotAuthed, domoticsRouter);
app.use('/api/documents', requireAuth, documentsRouter);
app.use('/api/database', requireAuth, databaseRouter);
app.use('/api/ai/chat', requireAuth, aiRateLimiter);
app.use('/api/ai', requireAuth, aiRouter);

// Serve Frontend in Production with optimal caching
const clientDistPath = path.join(__dirname, '../client/dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath, {
    setHeaders: (res, filePath) => {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  }));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads') || req.path.startsWith('/sample-docs') || req.path === '/health') {
      return res.status(404).json({ success: false, error: 'Endpoint no encontrado' });
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

// Global Error Handler (oculta trazas o mensajes internos 500 en producción)
app.use((err, req, res, next) => {
  const status = err.statusCode || 500;
  console.error('[Server Error]', err);
  const safeMessage = process.env.NODE_ENV === 'production' && status >= 500
    ? 'Error interno del servidor'
    : (err.message || 'Error interno del servidor');
  res.status(status).json({
    success: false,
    error: safeMessage
  });
});

let server;

async function startServer() {
  await db.ready(10000);
  await initAuthStore();
  server = app.listen(PORT, '0.0.0.0', () => {
    const dbMode = db.isPostgresConnected()
      ? 'Neon PostgreSQL + Réplica Local'
      : 'Almacenamiento Local JSON';
    console.log(`====================================================`);
    console.log(`  Hogar OS — Servidor Activo (Seguridad Endurecida)`);
    console.log(`  URL: http://localhost:${PORT}`);
    console.log(`  Modo: ${process.env.NODE_ENV || 'development'}`);
    console.log(`  Base de Datos: ${dbMode}`);
    console.log(`  Auth Cookie: HttpOnly + SameSite=Lax (Sergio / Irene)`);
    console.log(`====================================================`);
  });
}

async function shutdown(signal) {
  console.log(`\n[Server] Señal ${signal} recibida. Cerrando conexiones limpiamente...`);
  if (server) {
    server.close();
  }
  await db.flushAndClose();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

startServer();
