import { describe, it, expect } from 'vitest';
import { formatGeminiError } from '../../server/lib/errors.js';

describe('formatGeminiError sanitization', () => {
  it('returns generic message without "API key" or "Secrets" for 401 auth errors', () => {
    const res = formatGeminiError({
      status: 401,
      message: 'API_KEY_INVALID: GEMINI_API_KEY AIzaSy123 is invalid',
    });

    expect(res.status).toBe(401);
    expect(res.code).toBe('UNAUTHORIZED');
    expect(res.message).toBe('Upstream model request was rejected.');
    expect(res.message).not.toMatch(/API key/i);
    expect(res.message).not.toMatch(/Secrets/i);
    expect(res.message).not.toContain('GEMINI');
  });

  it('returns generic message without "API key" or "Secrets" for 403 forbidden errors', () => {
    const res = formatGeminiError({
      status: 403,
      message: 'PERMISSION_DENIED for GEMINI_API_KEY',
    });

    expect(res.status).toBe(403);
    expect(res.code).toBe('FORBIDDEN');
    expect(res.message).toBe('Upstream model request was rejected.');
    expect(res.message).not.toMatch(/API key/i);
    expect(res.message).not.toMatch(/Secrets/i);
    expect(res.message).not.toContain('GEMINI');
  });

  it('returns sanitized unavailable message for 503 and 404 model errors', () => {
    const unavailable = formatGeminiError({
      status: 503,
      message: 'Model overloaded at googleapis.com',
    });
    expect(unavailable.status).toBe(503);
    expect(unavailable.code).toBe('SERVICE_UNAVAILABLE');
    expect(unavailable.message).toBe('Upstream model is unavailable.');

    const notFound = formatGeminiError({
      status: 404,
      message: 'models/secret-model not found',
    });
    expect(notFound.status).toBe(500);
    expect(notFound.code).toBe('MODEL_NOT_FOUND');
    expect(notFound.message).toBe('Upstream model is unavailable.');
  });

  it('never reflects raw error messages, GEMINI secrets, or stack frames on 400/500 errors', () => {
    const badReq = formatGeminiError({
      status: 400,
      message: 'Invalid GEMINI_API_KEY=secret\n    at foo (/app/server/lib/gemini.ts:10:5)',
    });
    expect(badReq.status).toBe(400);
    expect(badReq.message).not.toContain('GEMINI');
    expect(badReq.message).not.toContain('at ');

    const serverErr = formatGeminiError(
      new Error('Unexpected GEMINI crash\n    at bar (/app/server.ts:1:1)')
    );
    expect(serverErr.status).toBe(500);
    expect(serverErr.message).not.toContain('GEMINI');
    expect(serverErr.message).not.toContain('at ');
  });
});
