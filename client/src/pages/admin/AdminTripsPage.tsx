import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Ban, Check, Plus, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { ClassBadge, ModeIcon } from '@/components/trips/labels';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/form';
import { Dialog } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { api, errorMessage } from '@/lib/api';
import { BUS_CLASSES, TRAIN_CLASSES, type RouteInfo, type Trip, type TravelClass } from '@/lib/types';
import { addDays, CLASS_LABELS, cn, formatDay, formatTime, todayIst } from '@/lib/utils';

/** Operator trip manager: browse a day's trips, edit fares, cancel/restore, add trips. */
export function AdminTripsPage() {
  const [date, setDate] = useState(addDays(todayIst(), 1));
  const [routeId, setRouteId] = useState('');
  const [routes, setRoutes] = useState<RouteInfo[]>([]);
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    api<{ routes: RouteInfo[] }>('/admin/routes').then(({ routes }) => setRoutes(routes)).catch((err) => toast.error(errorMessage(err)));
  }, []);

  const load = useCallback(() => {
    setTrips(null);
    const q = new URLSearchParams({ date, ...(routeId ? { route_id: routeId } : {}) });
    api<{ trips: Trip[] }>(`/admin/trips?${q}`).then(({ trips }) => setTrips(trips)).catch((err) => toast.error(errorMessage(err)));
  }, [date, routeId]);
  useEffect(load, [load]);

  async function patch(trip: Trip, body: { fare_inr?: number; status?: Trip['status'] }, message: string) {
    try {
      await api(`/admin/trips/${trip.id}`, { method: 'PATCH', body });
      toast.success(message);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink">Trips</h1>
          <p className="mt-1 text-ink-muted">Schedules, fares and seat availability for {formatDay(date)}.</p>
        </div>
        <Button onClick={() => setAdding(true)}><Plus className="size-4" /> Add trip</Button>
      </div>

      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle>Schedule</CardTitle>
            <CardDescription>{trips ? `${trips.length} trips` : 'Loading…'}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" />
            <Select value={routeId} onChange={(e) => setRouteId(e.target.value)} containerClassName="w-64">
              <option value="">All routes</option>
              {routes.map((r) => <option key={r.id} value={r.id}>{r.from_city} → {r.to_city} · {r.mode} · {r.operator_name}</option>)}
            </Select>
          </div>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          {trips === null ? (
            <div className="grid place-items-center py-16"><Spinner /></div>
          ) : trips.length === 0 ? (
            <p className="py-16 text-center text-sm text-ink-muted">No trips on this day.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-y border-line bg-surface-2/60 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                    <th className="px-6 py-3">Departs</th>
                    <th className="px-3 py-3">Route</th>
                    <th className="px-3 py-3">Class</th>
                    <th className="px-3 py-3">Occupancy</th>
                    <th className="px-3 py-3">Fare (₹)</th>
                    <th className="px-6 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {trips.map((t) => <TripRow key={t.id} trip={t} onPatch={patch} />)}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <AddTripDialog open={adding} onClose={() => setAdding(false)} routes={routes} defaultDate={date} onCreated={load} />
    </div>
  );
}

function TripRow({ trip, onPatch }: { trip: Trip; onPatch: (t: Trip, body: { fare_inr?: number; status?: Trip['status'] }, msg: string) => void }) {
  const [fare, setFare] = useState(String(trip.fare_inr));
  const sold = trip.total_seats - trip.seats_left;
  const pct = Math.round((sold / trip.total_seats) * 100);
  const cancelled = trip.status === 'cancelled';
  return (
    <tr className={cn('transition-colors hover:bg-surface-2/50', cancelled && 'opacity-60')}>
      <td className="px-6 py-3 font-display font-semibold text-ink">{formatTime(trip.departure_at)}</td>
      <td className="px-3 py-3">
        <div className="flex items-center gap-2 font-medium text-ink"><ModeIcon mode={trip.mode} className="size-4 text-accent" /> {trip.from_city} → {trip.to_city}</div>
        <p className="text-xs text-ink-faint">{trip.operator_name}</p>
      </td>
      <td className="px-3 py-3"><ClassBadge travelClass={trip.class} /></td>
      <td className="px-3 py-3">
        <div className="flex items-center gap-2">
          <div className="h-2 w-24 overflow-hidden rounded-full bg-surface-2">
            <div className={cn('h-full rounded-full', pct > 85 ? 'bg-rose-500' : 'bg-sunset')} style={{ width: `${pct}%` }} />
          </div>
          <span className="text-xs text-ink-muted">{sold}/{trip.total_seats}</span>
        </div>
      </td>
      <td className="px-3 py-3">
        <div className="flex items-center gap-1">
          <Input type="number" min={50} value={fare} onChange={(e) => setFare(e.target.value)} className="h-8 w-24 text-[13px]" />
          {Number(fare) !== trip.fare_inr && (
            <Button size="icon" variant="ghost" className="size-8 text-emerald-600" aria-label="Save fare" onClick={() => onPatch(trip, { fare_inr: Number(fare) }, `Fare updated to ₹${fare}`)}>
              <Check className="size-4" />
            </Button>
          )}
        </div>
      </td>
      <td className="px-6 py-3 text-right">
        {cancelled ? (
          <Button size="sm" variant="secondary" onClick={() => onPatch(trip, { status: 'scheduled' }, 'Trip restored')}><RotateCcw className="size-3.5" /> Restore</Button>
        ) : (
          <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => onPatch(trip, { status: 'cancelled' }, 'Trip cancelled')}><Ban className="size-3.5" /> Cancel</Button>
        )}
      </td>
    </tr>
  );
}

function AddTripDialog({ open, onClose, routes, defaultDate, onCreated }: { open: boolean; onClose: () => void; routes: RouteInfo[]; defaultDate: string; onCreated: () => void }) {
  const [routeId, setRouteId] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState('09:00');
  const [cls, setCls] = useState<TravelClass | ''>('');
  const [fare, setFare] = useState('500');
  const [busy, setBusy] = useState(false);
  const route = routes.find((r) => String(r.id) === routeId);
  const classes = route ? (route.mode === 'bus' ? BUS_CLASSES : TRAIN_CLASSES) : [];

  useEffect(() => setDate(defaultDate), [defaultDate]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/admin/trips', { method: 'POST', body: { route_id: Number(routeId), date, time, class: cls, fare_inr: Number(fare) } });
      toast.success('Trip added with a fresh seat map');
      onClose();
      onCreated();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Add a trip">
      <form onSubmit={submit} className="space-y-3">
        <div>
          <Label>Route</Label>
          <Select value={routeId} onChange={(e) => { setRouteId(e.target.value); setCls(''); }} required>
            <option value="" disabled>Choose a route</option>
            {routes.map((r) => <option key={r.id} value={r.id}>{r.from_city} → {r.to_city} · {r.mode} · {r.operator_name}</option>)}
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Date</Label><Input type="date" min={todayIst()} value={date} onChange={(e) => setDate(e.target.value)} required /></div>
          <div><Label>Departure (IST)</Label><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} required /></div>
          <div>
            <Label>Class</Label>
            <Select value={cls} onChange={(e) => setCls(e.target.value as TravelClass)} required disabled={!route}>
              <option value="" disabled>{route ? 'Choose class' : 'Pick a route first'}</option>
              {classes.map((c) => <option key={c} value={c}>{CLASS_LABELS[c]}</option>)}
            </Select>
          </div>
          <div><Label>Fare per seat (₹)</Label><Input type="number" min={50} max={20000} value={fare} onChange={(e) => setFare(e.target.value)} required /></div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Add trip</Button>
        </div>
      </form>
    </Dialog>
  );
}
