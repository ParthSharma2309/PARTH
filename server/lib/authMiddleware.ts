import type { Request, Response, NextFunction } from 'express';
import {
  verifyAuthToken,
  AuthPrincipal,
  AuthNotConfiguredError,
} from './firebaseAdmin.js';
import { logger } from './logger.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthPrincipal;
    }
  }
}

/**
 * Returns true when the request was authenticated with a guest Bearer token (guest_*).
 */
export function isGuestRequest(req: Request): boolean {
  return Boolean(req.user && req.user.kind === 'guest');
}

/**
 * Middleware requiring authentication on /api routes.
 * Public (no auth): GET /health, GET /healthz (and /api/health probe).
 * Validates real Firebase tokens via verifyIdToken.
 * Recognizes Bearer guest_* tokens as guest principals, which are denied by requireUser on all cloud/AI routes.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const url = req.originalUrl || req.url || '';

  // Explicit bypass for container probes and health checks
  if (
    req.method === 'GET' &&
    (url === '/health' ||
      url === '/healthz' ||
      url === '/api/health' ||
      req.path === '/health' ||
      req.path === '/healthz' ||
      req.path === '/api/health')
  ) {
    return next();
  }

  const requestId =
    (res.getHeader('X-Request-Id') as string) || (req.id ? String(req.id) : '');

  const authHeader = req.headers.authorization;
  let bearerToken: string | undefined = undefined;

  if (typeof authHeader === 'string') {
    const match = authHeader.match(/^Bearer\s+(\S+)$/i);
    if (!match) {
      return res.status(401).json({
        error: 'Invalid Authorization header format. Expected "Bearer <token>".',
        code: 'UNAUTHORIZED',
        requestId,
      });
    }
    bearerToken = match[1];
    if (bearerToken.length > 4096) {
      return res.status(401).json({
        error: 'Authentication token exceeds maximum length of 4096 characters.',
        code: 'UNAUTHORIZED',
        requestId,
      });
    }
  }

  if (bearerToken) {
    if (bearerToken.startsWith('guest_')) {
      req.user = { kind: 'guest', isGuest: true };
    } else {
      try {
        const principal = await verifyAuthToken(bearerToken);
        req.user = principal;
      } catch (err: unknown) {
        if (
          err instanceof AuthNotConfiguredError ||
          (err as any)?.name === 'AuthNotConfiguredError'
        ) {
          return res.status(503).json({
            error: 'Firebase Auth is not configured on this server.',
            code: 'AUTH_NOT_CONFIGURED',
            requestId,
          });
        }
        logger.warn({ err: (err as Error)?.message, requestId }, 'ID token verification failed');
        return res.status(401).json({
          error: 'Invalid or expired authentication token. Please sign in again.',
          code: 'UNAUTHORIZED',
          requestId,
        });
      }
    }
  } else {
    return res.status(401).json({
      error: 'Authentication required. Missing Bearer token in Authorization header.',
      code: 'UNAUTHORIZED',
      requestId,
    });
  }

  // Attach userId (only for kind:'user') and isGuest to request logger
  if ((req as any).log && typeof (req as any).log.child === 'function') {
    (req as any).log = (req as any).log.child({
      ...(req.user.kind === 'user' ? { userId: req.user.uid } : {}),
      isGuest: req.user.isGuest,
    });
  }

  // Redundant defense-in-depth check: Vision OCR page image analysis is restricted to registered users
  if (url.includes('/analyze-page-image') && isGuestRequest(req)) {
    return res.status(403).json({
      error:
        'Vision OCR and cloud AI features are only available to registered users. Please sign in to use cloud AI.',
      code: 'GUEST_NOT_ALLOWED',
      requestId,
    });
  }

  return next();
}

/**
 * Route guard requiring a registered user account (rejects guest sessions with 403 GUEST_NOT_ALLOWED).
 */
export function requireUser(req: Request, res: Response, next: NextFunction) {
  const requestId =
    (res.getHeader('X-Request-Id') as string) || (req.id ? String(req.id) : '');
  if (!req.user || isGuestRequest(req) || req.user.kind !== 'user') {
    return res.status(403).json({
      error: 'You must sign in with a registered account to use cloud AI and account features.',
      code: 'GUEST_NOT_ALLOWED',
      requestId,
    });
  }
  next();
}
