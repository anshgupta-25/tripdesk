import { db } from '../connection';
import type { AuthUser, Role } from '../../domain';

export interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: Role;
  wallet_balance_inr: number;
}

export function findUserByEmail(email: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
}

export function findUserById(id: number): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
}

export function countUsers(): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
}

/**
 * Adds (refund) or subtracts (payment) money. The WHERE clause makes it impossible to go
 * below zero even under concurrent requests: returns false if the balance was insufficient.
 */
export function adjustWallet(userId: number, deltaInr: number): boolean {
  const result = db
    .prepare(
      `UPDATE users SET wallet_balance_inr = wallet_balance_inr + ?
       WHERE id = ? AND wallet_balance_inr + ? >= 0`,
    )
    .run(deltaInr, userId, deltaInr);
  return result.changes === 1;
}

/** Strips the password hash — only this shape ever leaves the server. */
export function toAuthUser(user: UserRow): AuthUser {
  const { id, name, email, role, wallet_balance_inr } = user;
  return { id, name, email, role, wallet_balance_inr };
}
