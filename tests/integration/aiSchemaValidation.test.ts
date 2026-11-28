import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import '../helpers/firebaseAdminMock.js';

const mockGenerateContent = vi.fn();
const mockGenerateContentStream = vi.fn();
const mockEmbedContent = vi.fn();

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(function () {
    return {
      models: {
        generateContent: mockGenerateContent,
        generateContentStream: mockGenerateContentStream,
        embedContent: mockEmbedContent,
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
import { VisionRequestSchema } from '../../server/lib/types.js';

describe('AI routes centralized schema & model allowlist validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unknown model with 400 INVALID_MODEL across generate, stream, rewrite, and embed', async () => {
    const genRes = await request(app)
      .post('/api/generate-answer')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        query: 'Summarize findings',
        passages: [{ index: 1, text: 'Short passage text.' }],
        model: 'gpt-4o-unauthorized',
      });
    expect(genRes.status).toBe(400);
    expect(genRes.body.code).toBe('INVALID_MODEL');

    const streamRes = await request(app)
      .post('/api/answer-stream')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        query: 'Summarize findings',
        passages: [{ index: 1, text: 'Short passage text.' }],
        model: 'claude-3-opus',
      });
    expect(streamRes.status).toBe(400);
    expect(streamRes.body.code).toBe('INVALID_MODEL');

    const rewriteRes = await request(app)
      .post('/api/rewrite-query')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        question: 'What did it say?',
        history: [{ role: 'user', text: 'Explain attention.' }],
        model: 'unknown-rewrite-model',
      });
    expect(rewriteRes.status).toBe(400);
    expect(rewriteRes.body.code).toBe('INVALID_MODEL');

    const embedRes = await request(app)
      .post('/api/embed')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        texts: ['Sample text'],
        model: 'text-embedding-3-large',
      });
    expect(embedRes.status).toBe(400);
    expect(embedRes.body.code).toBe('INVALID_MODEL');

    expect(mockGenerateContent).not.toHaveBeenCalled();
    expect(mockGenerateContentStream).not.toHaveBeenCalled();
    expect(mockEmbedContent).not.toHaveBeenCalled();
  });

  it('rejects 26 passages with 400 VALIDATION_ERROR on generate and stream routes', async () => {
    const passages26 = Array.from({ length: 26 }, (_, i) => ({
      index: i + 1,
      text: `Passage content ${i + 1}`,
    }));

    const genRes = await request(app)
      .post('/api/generate-answer')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        query: 'Synthesize all passages',
        passages: passages26,
      });
    expect(genRes.status).toBe(400);
    expect(genRes.body.code).toBe('VALIDATION_ERROR');

    const streamRes = await request(app)
      .post('/api/answer-stream')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        query: 'Synthesize all passages',
        passages: passages26,
      });
    expect(streamRes.status).toBe(400);
    expect(streamRes.body.code).toBe('VALIDATION_ERROR');

    expect(mockGenerateContent).not.toHaveBeenCalled();
    expect(mockGenerateContentStream).not.toHaveBeenCalled();
  });

  it('rejects passage text exceeding 8000 characters with 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/generate-answer')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        query: 'Summarize passage',
        passages: [{ index: 1, text: 'x'.repeat(8001) }],
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('rejects non-png/jpeg/webp mimeType on /api/analyze-page-image and aligns VisionRequestSchema', async () => {
    // Direct schema check on single source of truth
    const badSchema = VisionRequestSchema.safeParse({
      imageBase64: 'ZmFrZQ==',
      mimeType: 'image/svg+xml',
      pageNumber: 1,
    });
    expect(badSchema.success).toBe(false);

    const goodSchema = VisionRequestSchema.safeParse({
      imageBase64: 'ZmFrZQ==',
      mimeType: 'image/webp',
      pageNumber: 2,
    });
    expect(goodSchema.success).toBe(true);

    for (const mimeType of ['image/svg+xml', 'image/gif', 'application/pdf']) {
      const res = await request(app)
        .post('/api/analyze-page-image')
        .set('Authorization', 'Bearer valid-user-a')
        .send({
          imageBase64:
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
          mimeType,
          pageNumber: 1,
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }

    expect(mockGenerateContent).not.toHaveBeenCalled();
  });
});
