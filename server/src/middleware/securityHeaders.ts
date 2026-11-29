import { Request, Response, NextFunction } from 'express';

const TRUSTED_CORS_ORIGINS = new Set([
  'https://subshuffle.com',
  'https://www.subshuffle.com',
  'https://beta.subshuffle.com',
  'https://subshuffle-beta.web.app',
  'https://subshuffle-beta.firebaseapp.com',
  'https://team-organiser-prod.web.app',
  'https://team-organiser-prod.firebaseapp.com',
  'https://subshuffle-admin.web.app',
  'https://subshuffle-admin.firebaseapp.com',
  'https://subshuffle-admin-beta.web.app',
  'https://subshuffle-admin-beta.firebaseapp.com',
]);

/**
 * Evaluates whether a request `Origin` header is an authorized SubShuffle web origin.
 */
export function isAllowedCorsOrigin(origin?: string): boolean {
  if (!origin) return false;
  const trimmed = origin.trim();
  if (!trimmed) return false;

  if (TRUSTED_CORS_ORIGINS.has(trimmed)) {
    return true;
  }

  const extraOrigins = (process.env.ALLOWED_CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (extraOrigins.includes(trimmed)) {
    return true;
  }

  if (process.env.NODE_ENV !== 'production') {
    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
      ) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Applies defensive HTTP security headers on Express API responses.
 */
export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  next();
}

/**
 * Formats error responses without leaking internal exception messages in production.
 */
export function buildErrorPayload(
  error: string,
  err?: unknown
): { error: string; details?: string } {
  if (process.env.NODE_ENV === 'production') {
    return { error };
  }
  const message =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : undefined;
  return message ? { error, details: message } : { error };
}

/**
 * Strips raw internal `details` properties from 4xx/5xx JSON responses in production.
 */
export function stripProdErrorDetailsMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  const origJson = res.json.bind(res);
  res.json = ((body: any) => {
    if (
      process.env.NODE_ENV === 'production' &&
      res.statusCode >= 400 &&
      body &&
      typeof body === 'object' &&
      !Array.isArray(body) &&
      'details' in body
    ) {
      const { details: _omitted, ...safeBody } = body;
      return origJson(safeBody);
    }
    return origJson(body);
  }) as any;
  next();
}
