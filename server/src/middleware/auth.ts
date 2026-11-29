import { Request, Response, NextFunction } from 'express';
import { getAuth } from 'firebase-admin/auth';
import { initFirebaseAdmin } from '../auth/claims.js';

import { SubscriptionStatus, SubscriptionTier } from '../types.js';

// Ensure Firebase Admin is initialized
initFirebaseAdmin();

// Cache UIDs already bootstrapped as owner on this warm container instance
const bootstrappedOwnerUids = new Set<string>();

export interface AuthenticatedRequest extends Request {
  user?: {
    uid: string;
    email?: string;
    emailVerified?: boolean;
    role?: 'owner' | 'coach' | 'viewer';
    superAdmin?: boolean;
    subscriptionStatus?: SubscriptionStatus;
    subscriptionTier?: SubscriptionTier;
    name?: string;
    picture?: string;
  };
  rawBody?: Buffer;
}

/**
 * Evaluates whether the authenticated user matches the single firewalled Platform Super-Admin
 * configured via SUPER_ADMIN_UID or SUPER_ADMIN_EMAIL / INITIAL_ADMIN_EMAIL.
 * Regular team owners (`role === 'owner'`) are NOT granted super-admin access unless their
 * UID or email explicitly matches the platform owner configuration.
 */
export function isSuperAdminUser(user?: AuthenticatedRequest['user']): boolean {
  if (!user) return false;
  if (user.superAdmin === true) return true;

  const allowedUids = (process.env.SUPER_ADMIN_UID || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const allowedEmails = (process.env.SUPER_ADMIN_EMAIL || process.env.INITIAL_ADMIN_EMAIL || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (allowedUids.length > 0 && allowedUids.includes(user.uid)) {
    return true;
  }

  if (user.email && allowedEmails.length > 0 && allowedEmails.includes(user.email.toLowerCase())) {
    return true;
  }

  // In non-production dev/test environments when no env vars are explicitly set,
  // allow only the dedicated super-admin test identities.
  if (
    process.env.NODE_ENV !== 'production' &&
    allowedUids.length === 0 &&
    allowedEmails.length === 0
  ) {
    if (user.uid === 'super-admin-uid') return true;
    if (
      user.email &&
      ['admin@therovers.local', 'superadmin@subshuffle.local'].includes(user.email.toLowerCase())
    ) {
      return true;
    }
  }

  return false;
}

/**
 * 1. Authenticate JWT Bearer Token
 * Inspects Authorization: Bearer <token>, verifies via Firebase Admin SDK,
 * decodes token claims including custom claim `role`, and auto-bootstraps
 * the initial owner if email matches INITIAL_ADMIN_EMAIL.
 */
export const requireAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<any> => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or malformed authorisation header' });
  }

  const token = authHeader.split('Bearer ')[1]?.trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing or malformed authorisation header' });
  }

  try {
    let decoded: any;

    try {
      decoded = await getAuth().verifyIdToken(token);
    } catch (verifyErr) {
      // In development or test environments, allow simulated mock tokens or base64 JWT payloads
      if (process.env.NODE_ENV !== 'production') {
        if (
          token === 'mock-dev-token' ||
          token === 'mock-token' ||
          token.startsWith('mock-token') ||
          token === 'mock-owner-token' ||
          token === 'mock-coach-token' ||
          token === 'mock-viewer-token'
        ) {
          const roleFromToken = token.includes('owner')
            ? 'owner'
            : token.includes('coach')
            ? 'coach'
            : token.includes('viewer')
            ? 'viewer'
            : ((req.headers['x-user-role'] as any) || 'owner');

          decoded = {
            uid: (req.headers['x-user-id'] as string) || 'dev-user-123',
            email:
              (req.headers['x-user-email'] as string) ||
              (roleFromToken === 'owner'
                ? process.env.INITIAL_ADMIN_EMAIL || 'admin@therovers.local'
                : 'coach@therovers.local'),
            email_verified: req.headers['x-email-verified'] !== 'false',
            role: roleFromToken,
            subscriptionStatus: (req.headers['x-subscription-status'] as SubscriptionStatus) || undefined,
            subscriptionTier: (req.headers['x-subscription-tier'] as SubscriptionTier) || undefined,
            name: 'Development User',
          };
        } else {
          // If token has standard 3 parts (header.payload.signature)
          const parts = token.split('.');
          if (parts.length === 3) {
            try {
              const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
              decoded = {
                uid: payload.sub || payload.user_id || 'dev-user',
                email: payload.email,
                email_verified:
                  payload.email_verified !== undefined
                    ? Boolean(payload.email_verified)
                    : req.headers['x-email-verified'] !== 'false',
                role: payload.role || (req.headers['x-user-role'] as any) || 'viewer',
                subscriptionStatus: payload.subscriptionStatus || (req.headers['x-subscription-status'] as SubscriptionStatus) || undefined,
                subscriptionTier: payload.subscriptionTier || (req.headers['x-subscription-tier'] as SubscriptionTier) || undefined,
                name: payload.name,
                picture: payload.picture,
              };
            } catch {
              throw verifyErr;
            }
          } else {
            throw verifyErr;
          }
        }
      } else {
        throw verifyErr;
      }
    }

    const isProd = process.env.NODE_ENV === 'production';
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: isProd ? decoded.email_verified === true : decoded.email_verified !== false,
      role: (decoded.role as 'owner' | 'coach' | 'viewer') || 'viewer',
      superAdmin: decoded.superAdmin === true,
      subscriptionStatus: (decoded.subscriptionStatus as SubscriptionStatus) || undefined,
      subscriptionTier: (decoded.subscriptionTier as SubscriptionTier) || undefined,
      name: decoded.name,
      picture: decoded.picture,
    };

    // Auto-bootstrap initial admin owner claim if email matches SUPER_ADMIN_EMAIL or INITIAL_ADMIN_EMAIL
    if (isSuperAdminUser(req.user)) {
      req.user.superAdmin = true;
      req.user.role = 'owner';
      if (!bootstrappedOwnerUids.has(req.user.uid)) {
        try {
          await getAuth().setCustomUserClaims(req.user.uid, { role: 'owner', superAdmin: true });
          bootstrappedOwnerUids.add(req.user.uid);
          console.log(`👑 Auto-bootstrapped superAdmin claim for platform owner: ${req.user.email || req.user.uid}`);
        } catch (e: any) {
          console.warn(`Super admin claim set warning: ${e?.message}`);
        }
      }
    }

    next();
  } catch (error) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

/**
 * 2. Role Verification Guard (0 database lookups)
 * Inspects `req.user.role` extracted directly from the verified JWT custom claims
 */
export const requireRole = (allowedRoles: ('owner' | 'coach' | 'viewer')[]) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): any => {
    if (!req.user || !req.user.role || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
};

/**
 * 3. Single-Owner Platform Super-Admin Firewall Guard
 * Strictly restricts `/api/admin/*` endpoints to the single configured platform owner
 * (`SUPER_ADMIN_UID` / `SUPER_ADMIN_EMAIL` / `INITIAL_ADMIN_EMAIL`), rejecting regular
 * team owners (`role === 'owner'`), coaches, and viewers with HTTP 403.
 */
export const requireSuperAdmin = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): any => {
  if (!req.user || !isSuperAdminUser(req.user)) {
    return res.status(403).json({
      error: 'Forbidden: Restricted to Platform Super-Administrator',
    });
  }
  next();
};

/**
 * Optional Auth Middleware
 * Attaches decoded user and role if a valid token is provided,
 * allowing unauthenticated requests to continue only in explicit demo/public paths.
 * In production, spoofing headers, mock tokens, and unverified JWT payloads are strictly rejected.
 */
export const optionalAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<any> => {
  const authHeader = req.headers.authorization;

  if (process.env.NODE_ENV === 'production') {
    if (!authHeader?.startsWith('Bearer ')) {
      return next();
    }

    const token = authHeader.split('Bearer ')[1]?.trim();
    if (!token) {
      return next();
    }

    try {
      const decoded = await getAuth().verifyIdToken(token);
      req.user = {
        uid: decoded.uid,
        email: decoded.email,
        emailVerified: decoded.email_verified === true,
        role: (decoded.role as 'owner' | 'coach' | 'viewer') || 'viewer',
        superAdmin: decoded.superAdmin === true,
        subscriptionStatus: (decoded.subscriptionStatus as SubscriptionStatus) || undefined,
        subscriptionTier: (decoded.subscriptionTier as SubscriptionTier) || undefined,
        name: decoded.name,
        picture: decoded.picture,
      };
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  }

  // Non-production dev / test mode only
  const customUid = req.headers['x-user-id'] as string;
  const customEmail = req.headers['x-user-email'] as string;
  const customRole = req.headers['x-user-role'] as 'owner' | 'coach' | 'viewer';
  const customEmailVerified = req.headers['x-email-verified'] !== 'false';

  const customStatus = req.headers['x-subscription-status'] as SubscriptionStatus;
  const customTier = req.headers['x-subscription-tier'] as SubscriptionTier;

  if (customUid) {
    req.user = {
      uid: customUid,
      email: customEmail || 'coach@therovers.local',
      emailVerified: customEmailVerified,
      role: customRole || 'coach',
      subscriptionStatus: customStatus || undefined,
      subscriptionTier: customTier || undefined,
    };
    return next();
  }

  if (!authHeader?.startsWith('Bearer ')) {
    return next();
  }

  const token = authHeader.split('Bearer ')[1]?.trim();
  if (!token) return next();

  if (
    token === 'mock-dev-token' ||
    token === 'mock-token' ||
    token.startsWith('mock-token') ||
    token === 'mock-owner-token' ||
    token === 'mock-coach-token' ||
    token === 'mock-viewer-token'
  ) {
    const roleFromToken = token.includes('owner')
      ? 'owner'
      : token.includes('coach')
      ? 'coach'
      : token.includes('viewer')
      ? 'viewer'
      : (customRole || 'coach');

    req.user = {
      uid: customUid || (token.startsWith('mock-token-') ? token.replace('mock-token-', '') : (roleFromToken === 'owner' ? 'admin-user-1' : 'dev-user-123')),
      email: customEmail || (roleFromToken === 'owner' ? (process.env.INITIAL_ADMIN_EMAIL || 'admin@therovers.local') : 'coach@therovers.local'),
      emailVerified: customEmailVerified,
      role: roleFromToken,
      subscriptionStatus: customStatus || undefined,
      subscriptionTier: customTier || undefined,
    };
    return next();
  }

  const parts = token.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
      req.user = {
        uid: payload.sub || payload.user_id || 'user',
        email: payload.email,
        emailVerified:
          payload.email_verified !== undefined ? Boolean(payload.email_verified) : customEmailVerified,
        role: (payload.role as 'owner' | 'coach' | 'viewer') || 'viewer',
        subscriptionStatus: payload.subscriptionStatus || customStatus || undefined,
        subscriptionTier: payload.subscriptionTier || customTier || undefined,
        name: payload.name,
      };
    } catch {
      // Ignore parse failure in optional auth
    }
  }

  next();
};
