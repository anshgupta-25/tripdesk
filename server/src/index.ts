import { registerPrompts } from './prompts';
import { config } from './config';
import { countUsers, migrate } from './db';
import { seedDatabase } from './db/seed';
import { createApp } from './app';
import { releaseExpiredHolds } from './services/booking.service';

migrate();
registerPrompts();
if (countUsers() === 0) {
  seedDatabase();
  console.log('[db] empty database detected — seeded cities, routes, trips and demo users.');
}

// Free seats whose 5-minute hold ran out (also checked on every booking request).
setInterval(() => {
  const released = releaseExpiredHolds();
  if (released > 0) console.log(`[holds] released ${released} expired seat hold(s)`);
}, 30_000).unref();

createApp().listen(config.port, () => {
  console.log(`[server] TripDesk API listening on http://localhost:${config.port}`);
});
