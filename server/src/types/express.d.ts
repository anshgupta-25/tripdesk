import type { AuthUser } from '../domain';

// Lets routes read req.user (set by requireAuth) with full type safety.
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export {};
