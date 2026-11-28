import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import '../helpers/firebaseAdminMock.js';

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(function (this: unknown) {
    return {
      models: {
        embedContent: vi.fn(),
        generateContent: vi.fn(),
        generateContentStream: vi.fn(),
        list: vi.fn(),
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

const savedEnv = {
  NODE_ENV: process.env.NODE_ENV,
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
  APP_URL: process.env.APP_URL,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
};

async function loadServerWithEnv(overrides: {
  NODE_ENV: string;
  ALLOWED_ORIGINS: string;
  APP_URL?: string;
}) {
  vi.resetModules();
  process.env.GEMINI_API_KEY = savedEnv.GEMINI_API_KEY || 'test-key';
  process.env.NODE_ENV = overrides.NODE_ENV;
  process.env.ALLOWED_ORIGINS = overrides.ALLOWED_ORIGINS;
  process.env.APP_URL = overrides.APP_URL ?? '';

  const loggerMod = await import('../../server/lib/logger.js');
  const fatalSpy = vi.spyOn(loggerMod.logger, 'fatal').mockImplementation(() => undefined as never);
  const serverMod = await import('../../server/index.js');

  return { app: serverMod.app, fatalSpy };
}

describe('CORS Policy Hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    if (savedEnv.NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = savedEnv.NODE_ENV;

    if (savedEnv.ALLOWED_ORIGINS === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = savedEnv.ALLOWED_ORIGINS;

    if (savedEnv.APP_URL === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = savedEnv.APP_URL;

    if (savedEnv.GEMINI_API_KEY === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedEnv.GEMINI_API_KEY;
  });

  describe('Production mode', () => {
    it('rejects evil .run.app, .google.com, and localhost origins while allowing exact ALLOWED_ORIGINS and APP_URL origin', async () => {
      const { app, fatalSpy } = await loadServerWithEnv({
        NODE_ENV: 'production',
        ALLOWED_ORIGINS: 'https://app.documind.ai, https://admin.documind.ai',
        APP_URL: 'https://preview.documind.ai/dashboard',
      });

      expect(fatalSpy).not.toHaveBeenCalled();

      // Rejects .run.app
      const evilRun = await request(app)
        .get('/health')
        .set('Origin', 'https://evil.run.app');
      expect(evilRun.status).toBe(403);
      expect(evilRun.body.code).toBe('CORS_ERROR');
      expect(evilRun.headers['access-control-allow-origin']).toBeUndefined();

      // Rejects .google.com
      const evilGoogle = await request(app)
        .get('/health')
        .set('Origin', 'https://evil.google.com');
      expect(evilGoogle.status).toBe(403);
      expect(evilGoogle.body.code).toBe('CORS_ERROR');

      // Rejects localhost in production
      const localhostRes = await request(app)
        .get('/health')
        .set('Origin', 'http://localhost:5173');
      expect(localhostRes.status).toBe(403);
      expect(localhostRes.body.code).toBe('CORS_ERROR');

      // Rejects scheme downgrade against APP_URL
      const downgradeRes = await request(app)
        .get('/health')
        .set('Origin', 'http://preview.documind.ai');
      expect(downgradeRes.status).toBe(403);
      expect(downgradeRes.body.code).toBe('CORS_ERROR');

      // Allows exact match in ALLOWED_ORIGINS
      const allowedRes = await request(app)
        .get('/health')
        .set('Origin', 'https://app.documind.ai');
      expect(allowedRes.status).toBe(200);
      expect(allowedRes.headers['access-control-allow-origin']).toBe('https://app.documind.ai');
      expect(allowedRes.headers['access-control-allow-credentials']).toBe('true');

      // Allows exact APP_URL origin
      const appUrlRes = await request(app)
        .get('/health')
        .set('Origin', 'https://preview.documind.ai');
      expect(appUrlRes.status).toBe(200);
      expect(appUrlRes.headers['access-control-allow-origin']).toBe('https://preview.documind.ai');
      expect(appUrlRes.headers['access-control-allow-credentials']).toBe('true');

      // Allows requests with no Origin header (health checks / server-to-server)
      const noOriginRes = await request(app).get('/health');
      expect(noOriginRes.status).toBe(200);
    });

    it('logs fatal and refuses browser Origins when ALLOWED_ORIGINS is empty in production', async () => {
      const { app, fatalSpy } = await loadServerWithEnv({
        NODE_ENV: 'production',
        ALLOWED_ORIGINS: '',
        APP_URL: 'https://preview.documind.ai',
      });

      expect(fatalSpy).toHaveBeenCalledTimes(1);

      const browserRes = await request(app)
        .get('/health')
        .set('Origin', 'https://preview.documind.ai');
      expect(browserRes.status).toBe(403);
      expect(browserRes.body.code).toBe('CORS_ERROR');
      expect(browserRes.headers['access-control-allow-origin']).toBeUndefined();

      // Non-browser health checks still allowed
      const noOriginRes = await request(app).get('/health');
      expect(noOriginRes.status).toBe(200);
    });

    it('logs fatal and refuses browser Origins when ALLOWED_ORIGINS includes "*" in production', async () => {
      const { app, fatalSpy } = await loadServerWithEnv({
        NODE_ENV: 'production',
        ALLOWED_ORIGINS: '*',
      });

      expect(fatalSpy).toHaveBeenCalledTimes(1);

      const browserRes = await request(app)
        .get('/health')
        .set('Origin', 'https://evil.run.app');
      expect(browserRes.status).toBe(403);
      expect(browserRes.body.code).toBe('CORS_ERROR');
      expect(browserRes.headers['access-control-allow-origin']).toBeUndefined();

      const noOriginRes = await request(app).get('/health');
      expect(noOriginRes.status).toBe(200);
    });
  });

  describe('Development and test mode', () => {
    it('allows http://localhost:* and http://127.0.0.1:* plus ALLOWED_ORIGINS and APP_URL, and rejects other origins', async () => {
      const { app } = await loadServerWithEnv({
        NODE_ENV: 'development',
        ALLOWED_ORIGINS: 'https://staging.documind.ai',
        APP_URL: 'https://dev-app.documind.ai/path',
      });

      const localhostRes = await request(app)
        .get('/health')
        .set('Origin', 'http://localhost:5173');
      expect(localhostRes.status).toBe(200);
      expect(localhostRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');
      expect(localhostRes.headers['access-control-allow-credentials']).toBe('true');

      const loopbackRes = await request(app)
        .get('/health')
        .set('Origin', 'http://127.0.0.1:3000');
      expect(loopbackRes.status).toBe(200);
      expect(loopbackRes.headers['access-control-allow-origin']).toBe('http://127.0.0.1:3000');

      const stagingRes = await request(app)
        .get('/health')
        .set('Origin', 'https://staging.documind.ai');
      expect(stagingRes.status).toBe(200);
      expect(stagingRes.headers['access-control-allow-origin']).toBe('https://staging.documind.ai');

      const appUrlRes = await request(app)
        .get('/health')
        .set('Origin', 'https://dev-app.documind.ai');
      expect(appUrlRes.status).toBe(200);
      expect(appUrlRes.headers['access-control-allow-origin']).toBe('https://dev-app.documind.ai');

      // Rejects https://localhost (not http://localhost:*)
      const httpsLocalhostRes = await request(app)
        .get('/health')
        .set('Origin', 'https://localhost:5173');
      expect(httpsLocalhostRes.status).toBe(403);
      expect(httpsLocalhostRes.body.code).toBe('CORS_ERROR');

      // Rejects lookalike hostname
      const lookalikeRes = await request(app)
        .get('/health')
        .set('Origin', 'http://localhost.evil.com');
      expect(lookalikeRes.status).toBe(403);
      expect(lookalikeRes.body.code).toBe('CORS_ERROR');

      // Rejects .run.app in development
      const evilRun = await request(app)
        .get('/health')
        .set('Origin', 'https://evil.run.app');
      expect(evilRun.status).toBe(403);
      expect(evilRun.body.code).toBe('CORS_ERROR');
    });

    it('never reflects arbitrary origins even if ALLOWED_ORIGINS contains "*" in development', async () => {
      const { app } = await loadServerWithEnv({
        NODE_ENV: 'development',
        ALLOWED_ORIGINS: '*',
      });

      const evilRes = await request(app)
        .get('/health')
        .set('Origin', 'https://evil.run.app');
      expect(evilRes.status).toBe(403);
      expect(evilRes.body.code).toBe('CORS_ERROR');
      expect(evilRes.headers['access-control-allow-origin']).toBeUndefined();
    });
  });
});
