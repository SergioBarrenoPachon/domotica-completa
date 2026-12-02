import express from 'express';
import { db } from '../db/database.js';

const router = express.Router();

// GET /api/database/status - Información de salud, persistencia y copias de seguridad
router.get('/status', async (req, res) => {
  try {
    const status = await db.getDatabaseStatus();
    res.json({ success: true, data: status });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/database/backup - Generar copia de seguridad manual en el servidor
router.post('/backup', (req, res) => {
  try {
    const backup = db.createBackup('manual');
    if (!backup) {
      return res.status(500).json({ success: false, error: 'No se pudo generar la copia de seguridad' });
    }
    res.json({
      success: true,
      data: backup,
      message: 'Copia de seguridad del sistema generada exitosamente en el disco'
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/database/export - Descargar fichero JSON completo (sanitizado) de la base de datos
router.get('/export', async (req, res) => {
  try {
    const payload = db.getExportPayload();
    const now = new Date();
    const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="domotica-backup-${localDate}.json"`);
    res.send(JSON.stringify(payload, null, 2));
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
