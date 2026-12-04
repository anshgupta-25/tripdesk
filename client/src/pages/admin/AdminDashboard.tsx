import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Armchair, Bot, ClipboardCheck, IndianRupee, Search, TicketCheck, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { BookingStatusBadge, ModeIcon } from '@/components/trips/labels';
import { ReviewQueue } from '@/components/admin/ReviewQueue';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/form';
import { Spinner } from '@/components/ui/spinner';
import { api, errorMessage } from '@/lib/api';
import { BOOKING_STATUSES, type AdminStats, type Booking } from '@/lib/types';
import { CLASS_LABELS, cn, formatDate, formatInr, formatTime, humanize, pnr } from '@/lib/utils';

export function AdminDashboard() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [status, setStatus] = useState('');
  const [mode, setMode] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    Promise.all([api<{ stats: AdminStats }>('/admin/stats'), api<{ bookings: Booking[] }>('/admin/bookings')])
      .then(([s, b]) => {
        setStats(s.stats);
        setBookings(b.bookings);
      })
      .catch((err) => toast.error(errorMessage(err)));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (bookings ?? []).filter(
      (b) =>
        (!status || b.status === status) &&
        (!mode || b.mode === mode) &&
        (!q || `${pnr(b.id)} ${b.user_name} ${b.from_city} ${b.to_city} ${b.operator_name}`.toLowerCase().includes(q)),
    );
  }, [bookings, status, mode, search]);


  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-ink">Operator dashboard</h1>
        <p className="mt-1 text-ink-muted">Today's bookings, seats and AI spend at a glance.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard i={0} icon={TicketCheck} label="Bookings today" value={stats?.bookings_today} />
        <StatCard i={1} icon={Armchair} label="Seats sold today" value={stats?.seats_sold_today} />
        <StatCard i={2} icon={IndianRupee} label="Revenue today" value={stats ? formatInr(stats.revenue_today_inr) : undefined} />
        <StatCard i={3} icon={ClipboardCheck} label="Pending review" value={stats?.pending_review} tone="violet" />
        <StatCard i={4} icon={Bot} label="AI cost today" value={stats ? formatInr(stats.ai_cost_today_inr) : undefined} tone="navy" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Review queue</CardTitle>
          <CardDescription>Requests where the two AI models disagreed on city, date or passenger count wait here for a human decision.</CardDescription>
        </CardHeader>
        <CardContent>
          <ReviewQueue onChange={() => api<{ stats: AdminStats }>('/admin/stats').then((x) => setStats(x.stats))} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <CardTitle>All bookings</CardTitle>
            <CardDescription>{bookings ? `${filtered.length} of ${bookings.length} shown` : 'Loading…'}</CardDescription>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <div className="relative col-span-2 sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
              <Input placeholder="PNR, traveller, city…" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} containerClassName="sm:w-40">
              <option value="">All statuses</option>
              {BOOKING_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
            </Select>
            <Select value={mode} onChange={(e) => setMode(e.target.value)} containerClassName="sm:w-32">
              <option value="">Bus & train</option>
              <option value="bus">Bus</option>
              <option value="train">Train</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          {bookings === null ? (
            <div className="grid place-items-center py-16"><Spinner /></div>
          ) : filtered.length === 0 ? (
            <p className="py-16 text-center text-sm text-ink-muted">No bookings match these filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead>
                  <tr className="border-y border-line bg-surface-2/60 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                    <th className="px-6 py-3">PNR</th>
                    <th className="px-3 py-3">Route</th>
                    <th className="px-3 py-3">Departure</th>
                    <th className="px-3 py-3">Traveller</th>
                    <th className="px-3 py-3">Seats</th>
                    <th className="px-3 py-3 text-right">Amount</th>
                    <th className="px-6 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filtered.map((b) => (
                    <tr key={b.id} className="transition-colors hover:bg-surface-2/50">
                      <td className="px-6 py-3.5 font-mono text-xs text-ink-muted">{pnr(b.id)}</td>
                      <td className="px-3 py-3.5">
                        <div className="flex items-center gap-2 font-medium text-ink">
                          <ModeIcon mode={b.mode} className="size-4 text-accent" /> {b.from_city} → {b.to_city}
                        </div>
                        <p className="text-xs text-ink-faint">{b.operator_name} · {CLASS_LABELS[b.class]}</p>
                      </td>
                      <td className="px-3 py-3.5 text-ink-muted">{formatDate(b.departure_at)} · {formatTime(b.departure_at)}</td>
                      <td className="px-3 py-3.5 text-ink">{b.user_name}</td>
                      <td className="px-3 py-3.5 text-ink-muted">{b.passengers.map((p) => p.seat_no).join(', ')}</td>
                      <td className="px-3 py-3.5 text-right font-medium text-ink">{formatInr(b.total_fare_inr)}</td>
                      <td className="px-6 py-3.5"><BookingStatusBadge status={b.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ i, icon: Icon, label, value, tone = 'sunset' }: { i: number; icon: LucideIcon; label: string; value: string | number | undefined; tone?: 'sunset' | 'violet' | 'navy' }) {
  const toneCls = { sunset: 'bg-sunset', violet: 'bg-gradient-to-br from-violet-500 to-fuchsia-500', navy: 'bg-dusk' }[tone];
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
      <Card className="p-5">
        <div className={cn('grid size-10 place-items-center rounded-xl text-white shadow-md', toneCls)}>
          <Icon className="size-5" />
        </div>
        <p className="mt-4 text-xs font-medium text-ink-faint">{label}</p>
        <p className="font-display text-2xl font-semibold text-ink">{value ?? '—'}</p>
      </Card>
    </motion.div>
  );
}
