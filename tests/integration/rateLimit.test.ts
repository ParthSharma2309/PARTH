import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import '../helpers/firebaseAdminMock.js';

const mockGenerateContent = vi.fn();

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(function (this: unknown) {
    return {
      models: {
        embedContent: vi.fn(),
        generateContent: mockGenerateContent,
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

const savedRateLimit = process.env.RATE_LIMIT_PER_MIN;
const savedGeminiKey = process.env.GEMINI_API_KEY;

describe('Global RATE_LIMIT_PER_MIN Cap Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    process.env.GEMINI_API_KEY = savedGeminiKey || 'test-key';
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        answerable: true,
        answer: 'Verified answer [1].',
        citations: [{ marker: 1, quote: 'Passage text' }],
      }),
    });
  });

  afterEach(() => {
    if (savedRateLimit === undefined) delete process.env.RATE_LIMIT_PER_MIN;
    else process.env.RATE_LIMIT_PER_MIN = savedRateLimit;

    if (savedGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedGeminiKey;
  });

  it('RATE_LIMIT_PER_MIN=1 causes second /api/generate-answer within window to return 429 for the same user', async () => {
    process.env.RATE_LIMIT_PER_MIN = '1';
    const { app } = await import('../../server/index.js');

    const payload = {
      query: 'What does the passage say?',
      passages: [{ index: 1, docName: 'doc.pdf', page: 1, text: 'Passage text' }],
    };

    // First request for user A succeeds with RateLimit headers
    const res1 = await request(app)
      .post('/api/generate-answer')
      .set('Authorization', 'Bearer valid-user-a')
      .send(payload);

    expect(res1.status).toBe(200);
    expect(res1.headers['ratelimit-limit']).toBe('1');
    expect(res1.headers['ratelimit-remaining']).toBe('0');
    expect(res1.headers['ratelimit-reset']).toBeDefined();

    // Second request for user A within the same window returns 429 even if X-Forwarded-For changes
    const res2 = await request(app)
      .post('/api/generate-answer')
      .set('Authorization', 'Bearer valid-user-a')
      .set('X-Forwarded-For', '198.51.100.99')
      .send(payload);

    expect(res2.status).toBe(429);
    expect(res2.body.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(res2.headers['ratelimit-limit']).toBe('1');
    expect(res2.headers['ratelimit-remaining']).toBe('0');
    expect(res2.headers['ratelimit-reset']).toBeDefined();
    expect(res2.headers['retry-after']).toBeDefined();

    // Separate user B has an independent uid:${uid} bucket
    const resUserB = await request(app)
      .post('/api/generate-answer')
      .set('Authorization', 'Bearer valid-user-b')
      .send(payload);
    expect(resUserB.status).toBe(200);

    // Guest sessions are still rejected before the limiter (403 GUEST_NOT_ALLOWED)
    const guestRes = await request(app)
      .post('/api/generate-answer')
      .set('Authorization', 'Bearer guest_123')
      .send(payload);
    expect(guestRes.status).toBe(403);
    expect(guestRes.body.code).toBe('GUEST_NOT_ALLOWED');
  });
});
