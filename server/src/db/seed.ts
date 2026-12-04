/**
 * Seeds cities, routes, trips (2 days ago … 13 days ahead), seats, demo users and a few bookings.
 * Operator names are fictional. Fares are realistic but made up.
 * Run with:  npm run seed   (only seeds an EMPTY database; use npm run reset to start over)
 */
import bcrypt from 'bcryptjs';
import { db, migrate } from './connection';
import { SEATS_PER_CLASS, type Mode, type TravelClass } from '../domain';
import { addDays, istToUtcIso, todayIst, weekdayOf } from '../utils/time';

export const DEMO_PASSWORD = 'password123';

const CITIES: [name: string, state: string, aliases: string[]][] = [
  ['Delhi', 'Delhi', ['New Delhi', 'NDLS', 'Dilli']],
  ['Jaipur', 'Rajasthan', ['Pink City']],
  ['Agra', 'Uttar Pradesh', []],
  ['Mumbai', 'Maharashtra', ['Bombay', 'Bambai']],
  ['Pune', 'Maharashtra', ['Poona']],
  ['Bengaluru', 'Karnataka', ['Bangalore', 'Bengalooru', 'Blr']],
  ['Chennai', 'Tamil Nadu', ['Madras']],
  ['Chandigarh', 'Chandigarh', ['Chd']],
  ['Manali', 'Himachal Pradesh', []],
  ['Hyderabad', 'Telangana', ['Hyd', 'Secunderabad']],
  ['Goa', 'Goa', ['Panaji', 'Panjim', 'Madgaon']],
  ['Lucknow', 'Uttar Pradesh', ['Lko']],
];

const ROUTES: [from: string, to: string, mode: Mode, operator: string, km: number][] = [
  ['Delhi', 'Jaipur', 'bus', 'Rajputana Roadlines', 280],
  ['Jaipur', 'Delhi', 'bus', 'Rajputana Roadlines', 280],
  ['Delhi', 'Jaipur', 'train', 'Pink City Express', 308],
  ['Jaipur', 'Delhi', 'train', 'Pink City Express', 308],
  ['Delhi', 'Agra', 'bus', 'Yamuna Coachways', 233],
  ['Agra', 'Delhi', 'bus', 'Yamuna Coachways', 233],
  ['Delhi', 'Agra', 'train', 'Taj Intercity', 195],
  ['Mumbai', 'Pune', 'bus', 'Sahyadri Travels', 150],
  ['Pune', 'Mumbai', 'bus', 'Sahyadri Travels', 150],
  ['Mumbai', 'Pune', 'train', 'Deccan Link Express', 192],
  ['Bengaluru', 'Chennai', 'bus', 'Southern Star Travels', 346],
  ['Chennai', 'Bengaluru', 'bus', 'Southern Star Travels', 346],
  ['Bengaluru', 'Chennai', 'train', 'Silicon Coast Express', 362],
  ['Chandigarh', 'Manali', 'bus', 'Himalayan Trails', 310],
  ['Manali', 'Chandigarh', 'bus', 'Himalayan Trails', 310],
  ['Delhi', 'Manali', 'bus', 'Himalayan Trails', 540],
  ['Delhi', 'Chandigarh', 'train', 'Capital Link Express', 245],
  ['Mumbai', 'Goa', 'bus', 'Konkan Coast Travels', 590],
  ['Mumbai', 'Goa', 'train', 'Konkan Rail Express', 586],
  ['Hyderabad', 'Bengaluru', 'bus', 'Charminar Travels', 570],
  ['Delhi', 'Lucknow', 'train', 'Nawab Express', 510],
  ['Lucknow', 'Delhi', 'train', 'Nawab Express', 510],
];

/** Daily departures per mode (IST). Night trains rotate class by day for variety. */
const BUS_SLOTS: { time: string; cls: TravelClass }[] = [
  { time: '07:00', cls: 'ac_seater' },
  { time: '18:30', cls: 'seater' },
  { time: '22:30', cls: 'ac_sleeper' },
];
const TRAIN_SLOTS: { time: string; cls: TravelClass | 'rotate' }[] = [
  { time: '06:15', cls: 'chair_car' },
  { time: '15:30', cls: '3ac' },
  { time: '21:45', cls: 'rotate' },
];
const NIGHT_TRAIN_ROTATION: TravelClass[] = ['sleeper_train', '2ac', '3ac'];

/** Rupees per km, by class. */
const RATE_PER_KM: Record<TravelClass, number> = {
  seater: 1.2,
  sleeper: 1.6,
  ac_seater: 1.8,
  ac_sleeper: 2.4,
  chair_car: 1.5,
  sleeper_train: 0.7,
  '3ac': 1.8,
  '2ac': 2.6,
};
const SPEED_KMPH: Record<Mode, number> = { bus: 48, train: 62 };

const round10 = (n: number) => Math.round(n / 10) * 10;

/** Deterministic pseudo-random 0..1 (same seed -> same data every reset). */
function rand(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

const USERS = [
  { name: 'Ananya Iyer', email: 'ananya@tripdesk.app', role: 'traveller', wallet: 6000 },
  { name: 'Rohan Mehta', email: 'rohan@tripdesk.app', role: 'traveller', wallet: 900 },
  { name: 'Kavya Nair', email: 'admin@tripdesk.app', role: 'admin', wallet: 0 },
  // Used only by the Evaluation Lab so tests never touch the demo travellers' data.
  { name: 'Eval Runner', email: 'eval@tripdesk.app', role: 'traveller', wallet: 50000 },
] as const;

export function seedDatabase(): void {
  const passwordHash = bcrypt.hashSync(DEMO_PASSWORD, 10);
  const today = todayIst();

  db.transaction(() => {
    // --- users ---
    const insertUser = db.prepare(
      'INSERT INTO users (name, email, password_hash, role, wallet_balance_inr) VALUES (?, ?, ?, ?, ?)',
    );
    for (const u of USERS) insertUser.run(u.name, u.email, passwordHash, u.role, u.wallet);

    // --- cities & routes ---
    const cityId = new Map<string, number>();
    const insertCity = db.prepare('INSERT INTO cities (name, state, aliases_json) VALUES (?, ?, ?)');
    for (const [name, state, aliases] of CITIES) {
      cityId.set(name, Number(insertCity.run(name, state, JSON.stringify(aliases)).lastInsertRowid));
    }
    const insertRoute = db.prepare(
      'INSERT INTO routes (from_city_id, to_city_id, mode, operator_name, distance_km) VALUES (?, ?, ?, ?, ?)',
    );

    // --- trips & seats ---
    const insertTrip = db.prepare(
      `INSERT INTO trips (route_id, departure_at, arrival_at, class, fare_inr, total_seats, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertSeat = db.prepare('INSERT INTO seats (trip_id, seat_no, is_booked) VALUES (?, ?, ?)');
    let tripCounter = 0;

    for (const [from, to, mode, operator, km] of ROUTES) {
      const routeId = Number(insertRoute.run(cityId.get(from), cityId.get(to), mode, operator, km).lastInsertRowid);
      const durationMin = Math.round(((km / SPEED_KMPH[mode]) * 60) / 15) * 15;

      for (let day = -2; day <= 13; day++) {
        const date = addDays(today, day);
        const weekend = [0, 5, 6].includes(weekdayOf(date)); // Fri–Sun cost 10% more
        const slots = mode === 'bus' ? BUS_SLOTS : TRAIN_SLOTS;

        for (const slot of slots) {
          tripCounter++;
          const cls: TravelClass =
            slot.cls === 'rotate' ? NIGHT_TRAIN_ROTATION[(day + 2) % NIGHT_TRAIN_ROTATION.length] : slot.cls;
          const departure = istToUtcIso(date, slot.time);
          const arrival = new Date(Date.parse(departure) + durationMin * 60000).toISOString();
          const fare = Math.max(100, round10(km * RATE_PER_KM[cls] * (weekend ? 1.1 : 1)));
          const totalSeats = SEATS_PER_CLASS[cls];
          const status = tripCounter % 97 === 0 ? 'cancelled' : 'scheduled';
          const tripId = Number(insertTrip.run(routeId, departure, arrival, cls, fare, totalSeats, status).lastInsertRowid);

          // Seats already sold through other channels: 10–55%, and every 19th trip is almost full.
          const soldShare = tripCounter % 19 === 0 ? 0.92 : 0.1 + rand(tripCounter) * 0.45;
          for (let n = 1; n <= totalSeats; n++) {
            insertSeat.run(tripId, String(n), rand(tripCounter * 100 + n) < soldShare ? 1 : 0);
          }
        }
      }
    }

    seedSampleBookings();
  })();
}

/** A few bookings so "My Trips" and the admin dashboard are not empty on first launch. */
function seedSampleBookings(): void {
  const userId = (email: string) => (db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: number }).id;
  const findTrip = (from: string, to: string, cls: TravelClass, dayOffset: number) => {
    const date = addDays(todayIst(), dayOffset);
    return db
      .prepare(
        `SELECT t.id, t.fare_inr FROM trips t JOIN routes r ON r.id = t.route_id
         JOIN cities fc ON fc.id = r.from_city_id JOIN cities tc ON tc.id = r.to_city_id
         WHERE fc.name = ? AND tc.name = ? AND t.class = ? AND t.departure_at >= ? AND t.departure_at < ?
           AND t.status = 'scheduled' LIMIT 1`,
      )
      .get(from, to, cls, istToUtcIso(date, '00:00'), istToUtcIso(addDays(date, 1), '00:00')) as
      | { id: number; fare_inr: number }
      | undefined;
  };

  const book = (email: string, trip: { id: number; fare_inr: number } | undefined, people: [string, number, string][], key: string) => {
    if (!trip) return;
    const free = (
      db.prepare('SELECT seat_no FROM seats WHERE trip_id = ? AND is_booked = 0 ORDER BY CAST(seat_no AS INTEGER) LIMIT ?').all(trip.id, people.length) as { seat_no: string }[]
    ).map((s) => s.seat_no);
    if (free.length < people.length) return;
    const bookingId = Number(
      db
        .prepare(
          `INSERT INTO bookings (user_id, trip_id, passenger_count, total_fare_inr, status, idempotency_key)
           VALUES (?, ?, ?, ?, 'confirmed', ?)`,
        )
        .run(userId(email), trip.id, people.length, trip.fare_inr * people.length, key).lastInsertRowid,
    );
    people.forEach(([name, age, gender], i) => {
      db.prepare('INSERT INTO booking_passengers (booking_id, name, age, gender, seat_no) VALUES (?, ?, ?, ?, ?)').run(
        bookingId, name, age, gender, free[i]);
      db.prepare('UPDATE seats SET is_booked = 1, booking_id = ? WHERE trip_id = ? AND seat_no = ?').run(bookingId, trip.id, free[i]);
    });
  };

  book('ananya@tripdesk.app', findTrip('Delhi', 'Jaipur', 'ac_sleeper', 3), [['Ananya Iyer', 27, 'F'], ['Arjun Iyer', 30, 'M']], 'seed-1');
  book('ananya@tripdesk.app', findTrip('Mumbai', 'Pune', 'chair_car', -2), [['Ananya Iyer', 27, 'F']], 'seed-2');
  book('rohan@tripdesk.app', findTrip('Bengaluru', 'Chennai', 'chair_car', 5), [['Rohan Mehta', 24, 'M']], 'seed-3');
}

// Allow `tsx src/db/seed.ts` to run the seed directly.
if (require.main === module) {
  migrate();
  const users = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
  if (users > 0) {
    console.log('Database already has data — run `npm run reset` to wipe and reseed.');
  } else {
    seedDatabase();
    console.log(`Seed complete. Demo password for all accounts: ${DEMO_PASSWORD}`);
  }
}
