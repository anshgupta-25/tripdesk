import { Router } from 'express';
import { getTripView, listCities, listSeats } from '../db';
import { requireAuth } from '../auth/middleware';
import { seatPosition } from '../domain';
import { idParamSchema, tripSearchSchema } from '../schemas/api.schemas';
import { releaseExpiredHolds } from '../services/booking.service';
import { searchTrips } from '../services/tripSearch.service';
import { HttpError } from '../utils/http';
import { minutesBetween, timeBucketOf } from '../utils/time';

export const tripsRouter = Router();
tripsRouter.use(requireAuth);

tripsRouter.get('/cities', (_req, res) => {
  res.json({ cities: listCities() });
});

/** Structured search (the AI pipeline calls the same searchTrips() later). */
tripsRouter.get('/search', (req, res) => {
  const q = tripSearchSchema.parse(req.query);
  releaseExpiredHolds();
  const result = searchTrips({
    from: q.from,
    to: q.to,
    date: q.date,
    passengers: q.passengers,
    mode: q.mode === 'any' ? undefined : q.mode,
    travelClass: q.class === 'any' ? undefined : q.class,
    time: q.time === 'any' ? undefined : q.time,
    maxFarePerSeat: q.max_fare ?? null,
  });
  res.json(result);
});

/** One trip with its seat map. */
tripsRouter.get('/:id', (req, res) => {
  const id = idParamSchema.parse(req.params.id);
  releaseExpiredHolds();
  const trip = getTripView(id);
  if (!trip) throw new HttpError(404, `Trip #${id} does not exist.`);
  const seats = listSeats(id).map((s) => ({
    seat_no: s.seat_no,
    is_booked: s.is_booked === 1,
    position: seatPosition(trip.class, Number(s.seat_no)),
  }));
  res.json({
    trip: { ...trip, duration_min: minutesBetween(trip.departure_at, trip.arrival_at), time_bucket: timeBucketOf(trip.departure_at) },
    seats,
  });
});
