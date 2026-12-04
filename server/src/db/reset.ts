/**
 * Drops EVERY table, recreates the schema and reseeds. Development only.
 * Run with:  npm run reset
 */
import { db, migrate } from './connection';
import { DEMO_PASSWORD, seedDatabase } from './seed';

const tables = db
  .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
  .all() as { name: string }[];

db.pragma('foreign_keys = OFF'); // so tables can be dropped in any order
db.transaction(() => {
  for (const { name } of tables) db.exec(`DROP TABLE IF EXISTS "${name}"`);
})();
db.pragma('foreign_keys = ON');

migrate();
seedDatabase();
console.log(`Database reset: dropped ${tables.length} tables and reseeded. Demo password: ${DEMO_PASSWORD}`);
