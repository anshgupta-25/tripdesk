import type { Request, RequestHandler } from 'express';
import { findUserById, toAuthUser } from '../db';
import type { AuthUser, Role } from '../domain';
import { HttpError } from '../utils/http';
import { verifyToken } from './jwt';

/** Requires "Authorization: Bearer <jwt>". Loads the user fresh from the DB on every request,
 *  so a deleted user or changed role takes effect immediately. */
export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw new HttpError(401, 'Please log in to continue.');

  let userId: number;
  try {
    userId = verifyToken(header.slice('Bearer '.length)).userId;
  } catch {
    throw new HttpError(401, 'Your session has expired. Please log in again.');
  }

  const user = findUserById(userId);
  if (!user) throw new HttpError(401, 'This account no longer exists.');
  req.user = toAuthUser(user);
  next();
};

export function requireRole(role: Role): RequestHandler {
  return (req, _res, next) => {
    if (req.user?.role !== role) throw new HttpError(403, 'You do not have permission to do this.');
    next();
  };
}

/** Typed accessor for routes that sit behind requireAuth. */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw new HttpError(401, 'Please log in to continue.');
  return req.user;
}
