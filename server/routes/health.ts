import { Router } from 'express';
import { env } from '../lib/env.js';
import { getAI, getVerifiedModelData } from '../lib/gemini.js';
import { logger } from '../lib/logger.js';
import { requireUser } from '../lib/authMiddleware.js';

export const healthRouter = Router();
export const modelsRouter = Router();

// Container probes (Kubernetes / Cloud Run)
healthRouter.get('/health', (_req, res) => {
  res.status(200).send('OK');
});

healthRouter.get('/healthz', (_req, res) => {
  res.status(200).send('OK');
});

// Liveness probe: public minimal status only (no env, models, or error strings)
healthRouter.get('/api/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
  });
});

// Readiness probe for orchestrators with cached 60s model ping (never exposes Gemini error messages)
let lastPingTime = 0;
let lastPingResult = false;

healthRouter.get('/readyz', async (_req, res) => {
  if (!env.GEMINI_API_KEY) {
    return res.status(503).json({
      status: 'not_ready',
      ready: false,
    });
  }

  const now = Date.now();
  // Check if cached ping is fresh (< 60s)
  if (lastPingTime > 0 && now - lastPingTime < 60000) {
    if (lastPingResult) {
      return res.status(200).json({
        status: 'ready',
        uptime: process.uptime(),
        ready: true,
      });
    }
    return res.status(503).json({
      status: 'not_ready',
      ready: false,
    });
  }

  // Perform ping with 5s timeout
  try {
    const ai = getAI(5000);
    await ai.models.list({ config: { pageSize: 1 } });
    lastPingTime = now;
    lastPingResult = true;

    return res.status(200).json({
      status: 'ready',
      uptime: process.uptime(),
      ready: true,
    });
  } catch (err: unknown) {
    lastPingTime = now;
    lastPingResult = false;
    const errRecord = err as { status?: number; code?: string | number } | undefined;
    logger.warn(
      { status: errRecord?.status, code: errRecord?.code },
      'Readiness probe failed Gemini API ping'
    );

    return res.status(503).json({
      status: 'not_ready',
      ready: false,
    });
  }
});

// Expose the verified model list at GET /api/models for signed-in users only
modelsRouter.get('/api/models', requireUser, (_req, res) => {
  res.status(200).json(getVerifiedModelData());
});
