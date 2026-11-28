import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import '../helpers/firebaseAdminMock.js';

const mockGenerateContent = vi.fn();
const mockGenerateContentStream = vi.fn();

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(function (this: unknown) {
    return {
      models: {
        embedContent: vi.fn(),
        generateContent: mockGenerateContent,
        generateContentStream: mockGenerateContentStream,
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

import { app } from '../../server/index.js';

describe('Security Headers (Helmet CSP + Frameguard) and Stream Error Sanitization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sets strict CSP without unsafe-eval and allows AI Studio iframe via frame-ancestors', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-frame-options']).toBeUndefined();

    const csp = res.headers['content-security-policy'];
    expect(csp).toBeDefined();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain('https://apis.google.com');
    expect(csp).toContain('https://www.gstatic.com');
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).toContain("frame-ancestors 'self' https://aistudio.google.com https://*.google.com");
    expect(csp).toContain('https://generativelanguage.googleapis.com');
    expect(csp).toContain('https://*.firebaseio.com');
    expect(csp).toContain('https://*.firebaseapp.com');
    expect(csp).toContain('https://*.supabase.co');
    expect(csp).toContain('wss://*.firebaseio.com');
    expect(csp).not.toContain('unsafe-eval');
  });

  it('sanitizes SSE event:error payloads in handleAnswerStream (no "at " stack frames, "GEMINI", or "API key")', async () => {
    const upstreamErr = Object.assign(
      new Error('GEMINI_API_KEY invalid at handleStream (/app/applet/server/routes/generate.ts:258:9)'),
      {
        status: 401,
        stack: 'Error: GEMINI_API_KEY invalid\n    at generateContentStream (/app/server/index.ts:99:3)',
      }
    );
    mockGenerateContentStream.mockRejectedValue(upstreamErr);

    const res = await request(app)
      .post('/api/generate-answer/stream')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        query: 'Summarize the findings.',
        passages: [{ index: 1, text: 'Finding 1.' }],
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.text).toContain('event: error');
    expect(res.text).not.toContain('at ');
    expect(res.text).not.toContain('GEMINI');
    expect(res.text).not.toMatch(/API key/i);
    expect(res.text).not.toMatch(/Secrets/i);
    expect(res.text).toContain('Upstream model request was rejected.');
  });

  it('sanitizes unexpected mid-stream failures in handleAnswerStream without leaking raw err.message or stack frames', async () => {
    async function* failingStream() {
      yield { text: 'Partial answer ' };
      const err = new Error('GEMINI upstream socket hangup at readChunk (/app/server/stream.ts:12:4)');
      err.stack = 'Error: GEMINI upstream socket hangup\n    at readChunk (/app/server/stream.ts:12:4)';
      throw err;
    }
    mockGenerateContentStream.mockResolvedValueOnce(failingStream());

    const res = await request(app)
      .post('/api/answer-stream')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        query: 'What happened?',
        passages: [{ index: 1, text: 'Some evidence.' }],
      });

    expect(res.status).toBe(200);
    expect(res.text).toContain('event: delta');
    expect(res.text).toContain('event: error');
    expect(res.text).not.toContain('at ');
    expect(res.text).not.toContain('GEMINI');
    expect(res.text).not.toContain('socket hangup');
  });

  it('keeps centralErrorHandler sanitized on non-SSE generate JSON paths', async () => {
    mockGenerateContent.mockRejectedValue({
      status: 401,
      message: 'API_KEY_INVALID GEMINI_API_KEY=secret',
    });

    const res = await request(app)
      .post('/api/generate-answer')
      .set('Authorization', 'Bearer valid-user-b')
      .send({
        query: 'Explain the finding.',
        passages: [{ index: 1, text: 'Evidence text.' }],
      });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
    expect(res.body.error).toBe('Upstream model request was rejected.');
    expect(res.body.stack).toBeUndefined();
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain('GEMINI');
    expect(raw).not.toMatch(/API key/i);
    expect(raw).not.toMatch(/Secrets/i);
  });
});
