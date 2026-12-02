import express from 'express';
import { getAiConfigStatus, runFinanceAssistant } from '../services/geminiAgent.js';
import { getClientIp } from '../services/securityLogger.js';

const router = express.Router();

// GET /api/ai/status - Estado de conexión, modelo activo y capacidades disponibles (sin exponer API key)
router.get('/status', (req, res) => {
  try {
    const status = getAiConfigStatus();
    res.json({ success: true, data: status });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/ai/chat - Conversación con Gemini 3.5 Flash Lite + Function Calling sobre Economía
router.post('/chat', async (req, res) => {
  try {
    const { messages, currentMonth } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Debes enviar al menos un mensaje en el historial (messages).'
      });
    }

    const result = await runFinanceAssistant({
      messages,
      currentMonth,
      actorUser: req.authUser?.displayName || 'Desconocido',
      ip: getClientIp(req)
    });
    res.json({ success: true, data: result });
  } catch (error) {
    console.error('[AI Route Error]', error);
    res.status(500).json({
      success: false,
      error: error.message || 'No se pudo completar la petición con Gemini'
    });
  }
});

export default router;
