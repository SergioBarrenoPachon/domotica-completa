import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import cors from 'cors';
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
import { db } from './db/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 10000;
app.disable('x-powered-by');

// Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(), microphone=()');
  next();
});

// Middlewares
app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Static uploads directory (isolated headers against active content execution)
const uploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir, {
  setHeaders: (res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
    res.setHeader('Cache-Control', 'private, max-age=86400');
  }
}));

// Sample static documents directory for demo previews
const sampleDocsDir = path.join(__dirname, '../sample-docs');
if (!fs.existsSync(sampleDocsDir)) {
  fs.mkdirSync(sampleDocsDir, { recursive: true });
}
app.use('/sample-docs', express.static(sampleDocsDir));

// API Health Check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    app: 'Hogar OS API',
    postgresConnected: db.isPostgresConnected(),
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

// API Routes
app.use('/api/dashboard', dashboardRouter);
app.use('/api/meals', mealsRouter);
app.use('/api/pantry', pantryRouter);
app.use('/api/shopping', shoppingRouter);
app.use('/api/finance', financeRouter);
app.use('/api/domotics', domoticsRouter);
app.use('/api/documents', documentsRouter);
app.use('/api/database', databaseRouter);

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

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[Server Error]', err);
  res.status(err.statusCode || 500).json({
    success: false,
    error: err.message || 'Error interno del servidor'
  });
});

let server;

async function startServer() {
  await db.ready(4500);
  server = app.listen(PORT, '0.0.0.0', () => {
    const dbMode = db.isPostgresConnected()
      ? 'Neon PostgreSQL + Réplica Local'
      : 'Almacenamiento Local JSON';
    console.log(`====================================================`);
    console.log(`  Hogar OS — Servidor Activo`);
    console.log(`  URL: http://localhost:${PORT}`);
    console.log(`  Modo: ${process.env.NODE_ENV || 'development'}`);
    console.log(`  Base de Datos: ${dbMode}`);
    console.log(`  Atajos iOS: http://localhost:${PORT}/api/finance/shortcuts/gasto`);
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
