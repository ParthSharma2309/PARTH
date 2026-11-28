import { describe, it, expect, vi } from 'vitest';
import { rateLimit } from '../../server/lib/rateLimit.ts';
import type { Request, Response, NextFunction } from 'express';

describe('rateLimit middleware', () => {
  it('allows requests within the configured max limit', () => {
    const limiter = rateLimit({ windowMs: 60000, max: 2, key: () => 'test-ip-1' });

    const headers: Record<string, string | number> = {};
    const req = {} as Request;
    const res = {
      setHeader: vi.fn((k: string, v: string | number) => {
        headers[k] = v;
      }),
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
      getHeader: vi.fn(),
    } as unknown as Response;

    const next1 = vi.fn() as unknown as NextFunction;
    limiter(req, res, next1);
    expect(next1).toHaveBeenCalledTimes(1);
    expect(headers['RateLimit-Limit']).toBe(2);
    expect(headers['RateLimit-Remaining']).toBe(1);

    const next2 = vi.fn() as unknown as NextFunction;
    limiter(req, res, next2);
    expect(next2).toHaveBeenCalledTimes(1);
    expect(headers['RateLimit-Remaining']).toBe(0);
  });

  it('blocks requests exceeding the max limit with 429 and Retry-After', () => {
    const limiter = rateLimit({ windowMs: 60000, max: 1, key: () => 'test-ip-blocked' });

    const req = {} as Request;
    const headers: Record<string, string | number> = {};
    let statusCode: number | null = null;
    let jsonBody: any = null;

    const createRes = () =>
      ({
        setHeader: vi.fn((k: string, v: string | number) => {
          headers[k] = v;
        }),
        status: vi.fn((code: number) => {
          statusCode = code;
          return {
            json: vi.fn((body: any) => {
              jsonBody = body;
            }),
          };
        }),
        getHeader: vi.fn(),
      } as unknown as Response);

    const next1 = vi.fn() as unknown as NextFunction;
    limiter(req, createRes(), next1);
    expect(next1).toHaveBeenCalledTimes(1);

    const next2 = vi.fn() as unknown as NextFunction;
    limiter(req, createRes(), next2);

    expect(next2).not.toHaveBeenCalled();
    expect(statusCode).toBe(429);
    expect(headers['Retry-After']).toBeDefined();
    expect(Number(headers['Retry-After'])).toBeGreaterThanOrEqual(1);
    expect(jsonBody?.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('keys authenticated users by uid:${uid} regardless of IP or X-Forwarded-For', () => {
    const limiter = rateLimit({ windowMs: 60000, max: 1 });

    const createRes = () => {
      const headers: Record<string, string | number> = {};
      let statusCode: number | null = null;
      return {
        headers,
        getStatus: () => statusCode,
        res: {
          setHeader: vi.fn((k: string, v: string | number) => {
            headers[k] = v;
          }),
          status: vi.fn((code: number) => {
            statusCode = code;
            return { json: vi.fn() };
          }),
          getHeader: vi.fn(),
        } as unknown as Response,
      };
    };

    const req1 = {
      user: { kind: 'user', uid: 'user-123', isGuest: false },
      ip: '10.0.0.1',
      headers: { 'x-forwarded-for': '1.1.1.1' },
    } as unknown as Request;
    const req2 = {
      user: { kind: 'user', uid: 'user-123', isGuest: false },
      ip: '10.0.0.2',
      headers: { 'x-forwarded-for': '2.2.2.2' },
    } as unknown as Request;
    const otherUserReq = {
      user: { kind: 'user', uid: 'user-456', isGuest: false },
      ip: '10.0.0.1',
      headers: { 'x-forwarded-for': '1.1.1.1' },
    } as unknown as Request;

    const r1 = createRes();
    const next1 = vi.fn() as unknown as NextFunction;
    limiter(req1, r1.res, next1);
    expect(next1).toHaveBeenCalledTimes(1);

    // Same uid from a different IP/XFF hits 429
    const r2 = createRes();
    const next2 = vi.fn() as unknown as NextFunction;
    limiter(req2, r2.res, next2);
    expect(next2).not.toHaveBeenCalled();
    expect(r2.getStatus()).toBe(429);

    // Different uid on the same IP is allowed
    const r3 = createRes();
    const next3 = vi.fn() as unknown as NextFunction;
    limiter(otherUserReq, r3.res, next3);
    expect(next3).toHaveBeenCalledTimes(1);
  });

  it('never trusts X-Forwarded-For when req.ip is set', () => {
    const limiter = rateLimit({ windowMs: 60000, max: 1 });
    const createRes = () => {
      let statusCode: number | null = null;
      return {
        getStatus: () => statusCode,
        res: {
          setHeader: vi.fn(),
          status: vi.fn((code: number) => {
            statusCode = code;
            return { json: vi.fn() };
          }),
          getHeader: vi.fn(),
        } as unknown as Response,
      };
    };

    const reqA = {
      ip: '203.0.113.10',
      headers: { 'x-forwarded-for': '198.51.100.1' },
    } as unknown as Request;
    const reqB = {
      ip: '203.0.113.10',
      headers: { 'x-forwarded-for': '198.51.100.2' },
    } as unknown as Request;

    const next1 = vi.fn() as unknown as NextFunction;
    limiter(reqA, createRes().res, next1);
    expect(next1).toHaveBeenCalledTimes(1);

    const r2 = createRes();
    const next2 = vi.fn() as unknown as NextFunction;
    limiter(reqB, r2.res, next2);
    expect(next2).not.toHaveBeenCalled();
    expect(r2.getStatus()).toBe(429);
  });
});
