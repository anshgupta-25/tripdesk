/** Public face of the data layer — import from "db", never from better-sqlite3 directly. */
export { db, migrate, inTransaction, pingDatabase } from './connection';
export * from './repositories/users.repo';
export * from './repositories/cities.repo';
export * from './repositories/trips.repo';
export * from './repositories/seats.repo';
export * from './repositories/bookings.repo';
export * from './repositories/audit.repo';
export * from './repositories/ai.repo';
