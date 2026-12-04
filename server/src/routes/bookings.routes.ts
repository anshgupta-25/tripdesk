import { Router } from 'express';
import { currentUser, requireAuth, requireRole } from '../auth/middleware';
import { holdSchema, idParamSchema } from '../schemas/api.schemas';
import { cancelBooking, confirmBooking, getBookingFor, holdSeats, listMyBookings } from '../services/booking.service';

export const bookingsRouter = Router();
bookingsRouter.use(requireAuth);

/** Step 1: hold seats for 5 minutes. Fare is computed by the server. */
bookingsRouter.post('/hold', requireRole('traveller'), (req, res) => {
  const body = holdSchema.parse(req.body);
  const { booking, reused } = holdSeats(currentUser(req), body);
  res.status(reused ? 200 : 201).json({ booking, reused });
});

/** Step 2: pay from wallet and confirm (safe to call twice). */
bookingsRouter.post('/:id/confirm', requireRole('traveller'), (req, res) => {
  res.json({ booking: confirmBooking(currentUser(req), idParamSchema.parse(req.params.id)) });
});

bookingsRouter.post('/:id/cancel', (req, res) => {
  res.json({ booking: cancelBooking(currentUser(req), idParamSchema.parse(req.params.id)) });
});

bookingsRouter.get('/mine', (req, res) => {
  res.json({ bookings: listMyBookings(currentUser(req)) });
});

bookingsRouter.get('/:id', (req, res) => {
  res.json({ booking: getBookingFor(currentUser(req), idParamSchema.parse(req.params.id)) });
});
