import type { NextFunction, Request, Response } from 'express';
import { hasPermission, type Permission, type UserRole } from '../config/permissions.js';
import { AppError } from '../utils/http.js';
import { verifyAccessToken, type AccessTokenPayload } from '../utils/tokens.js';

export interface AuthUser {
  id: string;
  role: UserRole;
  name: string;
  email: string;
  linkedPatientId?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (!token) {
    next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
    return;
  }
  try {
    const decoded: AccessTokenPayload = verifyAccessToken(token);
    req.user = {
      id: decoded.sub,
      role: decoded.role,
      name: decoded.name,
      email: decoded.email,
      linkedPatientId: decoded.linkedPatientId,
    };
    next();
  } catch {
    next(new AppError(401, 'TOKEN_EXPIRED', 'Session expired. Please refresh or sign in again.'));
  }
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (token) {
    try {
      const decoded = verifyAccessToken(token);
      req.user = {
        id: decoded.sub,
        role: decoded.role,
        name: decoded.name,
        email: decoded.email,
        linkedPatientId: decoded.linkedPatientId,
      };
    } catch {
      // ignore invalid optional token
    }
  }
  next();
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
      return;
    }
    if (!hasPermission(req.user.role, permission)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.'));
      return;
    }
    next();
  };
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Role not authorized for this endpoint.'));
      return;
    }
    next();
  };
}
