/**
 * The ONLY place a database connection is opened.
 * All SQL lives in server/src/db/ — the rest of the app calls repository functions,
 * so switching to Postgres later means rewriting just this folder.
 */
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { config } from '../config';
import { SCHEMA_SQL } from './schema';

fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });

export const db = new Database(config.databasePath);
db.pragma('journal_mode = WAL'); // better concurrent reads
db.pragma('foreign_keys = ON'); // SQLite has FKs off by default

/** Creates any missing tables. Safe to run on every start. */
export function migrate(): void {
  db.exec(SCHEMA_SQL);
}

/** Runs fn inside a single transaction: all writes commit together or none do. */
export function inTransaction<T>(fn: () => T): T {
  return db.transaction(fn)();
}

export function pingDatabase(): boolean {
  return db.prepare('SELECT 1 AS ok').get() !== undefined;
}
