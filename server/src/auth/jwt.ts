import jwt from 'jsonwebtoken';
import { config } from '../config';
import type { Role } from '../domain';

/** Token carries only the user id (sub) and role; everything else is re-read from the DB. */
export function signToken(user: { id: number; role: Role }): string {
  return jwt.sign({ role: user.role }, config.jwtSecret, {
    subject: String(user.id),
    expiresIn: config.jwtExpiresIn,
  });
}

/** Throws if the token is invalid, tampered with or expired. */
export function verifyToken(token: string): { userId: number } {
  const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
  return { userId: Number(payload.sub) };
}
