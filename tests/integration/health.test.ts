import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import '../helpers/firebaseAdminMock.js';

const mockListModels = vi.fn();

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(function (this: unknown) {
    return {
      models: {
        embedContent: vi.fn(),
        generateContent: vi.fn(),
        generateContentStream: vi.fn(),
        list: mockListModels,
      },
    };
  }),
  Type: {
    OBJECT: 'OBJECT',
    STRING: 'STRING',
    ARRAY: 'ARRAY',
    BOOLEAN: 'BOOLEAN',
    INTEGER: 'INTEGER',
  },
}));

describe('Health, Readiness, and Models Endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it('keeps GET /health and GET /healthz public returning 200 OK', async () => {
    const { app } = await import('../../server/index.js');

    const healthRes = await request(app).get('/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.text).toBe('OK');

    const healthzRes = await request(app).get('/healthz');
    expect(healthzRes.status).toBe(200);
    expect(healthzRes.text).toBe('OK');
  });

  it('keeps GET /api/health public returning only { status: "ok", uptime }', async () => {
    const { app } = await import('../../server/index.js');

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.uptime).toBe('number');
    expect(Object.keys(res.body).sort()).toEqual(['status', 'uptime']);
  });

  it('requires authenticated registered user for GET /api/models (rejects unauth with 401 and guest with 403)', async () => {
    const { app } = await import('../../server/index.js');

    const unauthRes = await request(app).get('/api/models');
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.body.code).toBe('UNAUTHORIZED');

    const guestRes = await request(app)
      .get('/api/models')
      .set('Authorization', 'Bearer guest_session_123');
    expect(guestRes.status).toBe(403);
    expect(guestRes.body.code).toBe('GUEST_NOT_ALLOWED');

    const userRes = await request(app)
      .get('/api/models')
      .set('Authorization', 'Bearer valid-user-a');
    expect(userRes.status).toBe(200);
    expect(userRes.body).toHaveProperty('defaultGenerationModel');
    expect(userRes.body).toHaveProperty('defaultEmbeddingModel');
    expect(Array.isArray(userRes.body.generationModels)).toBe(true);
    expect(Array.isArray(userRes.body.embeddingModels)).toBe(true);
  });

  it('does not expose /api/ready publicly (unauthenticated request gets 401)', async () => {
    const { app } = await import('../../server/index.js');

    const res = await request(app).get('/api/ready');
    expect(res.status).toBe(401);
  });

  it('exposes GET /readyz publicly returning 200 { status, uptime, ready: true } when Gemini ping succeeds', async () => {
    mockListModels.mockResolvedValueOnce({ page: [] });
    const { app } = await import('../../server/index.js');

    const res = await request(app).get('/readyz');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
    expect(res.body.ready).toBe(true);
    expect(typeof res.body.uptime).toBe('number');
  });

  it('returns 503 { status: "not_ready", ready: false } only on GET /readyz failure without leaking API_KEY, error message, or stack', async () => {
    const secretError = new Error('API_KEY invalid: AIzaSySecretKeyLeakTest');
    secretError.stack = 'Error: API_KEY invalid\n    at pingGemini (/app/applet/server/routes/health.ts:55:11)';
    mockListModels.mockRejectedValueOnce(secretError);

    const { app } = await import('../../server/index.js');

    const res = await request(app).get('/readyz');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      status: 'not_ready',
      ready: false,
    });
    const rawBody = JSON.stringify(res.body);
    expect(rawBody).not.toContain('API_KEY');
    expect(rawBody).not.toContain('AIzaSy');
    expect(rawBody).not.toContain('stack');
    expect(res.body.error).toBeUndefined();

    // Cached failure response must also stay sanitized
    const cachedRes = await request(app).get('/readyz');
    expect(cachedRes.status).toBe(503);
    expect(cachedRes.body).toEqual({
      status: 'not_ready',
      ready: false,
    });
    expect(JSON.stringify(cachedRes.body)).not.toContain('API_KEY');
  });
});
