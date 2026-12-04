import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, CalendarClock, MapPinned, Search, Sparkles, Wallet } from 'lucide-react';
import { AssistantChat } from '@/components/assistant/AssistantChat';
import { Segmented } from '@/components/ui/segmented';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { BookingCard } from '@/components/bookings/BookingCard';
import { DEFAULT_SEARCH, SearchPanel, searchToQuery } from '@/components/trips/SearchPanel';
import { Card } from '@/components/ui/card';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Booking } from '@/lib/types';
import { addDays, firstName, formatDate, formatInr, greeting, todayIst } from '@/lib/utils';

const POPULAR = [
  { from: 'Delhi', to: 'Jaipur', emoji: '🏰' },
  { from: 'Mumbai', to: 'Pune', emoji: '🌧️' },
  { from: 'Bengaluru', to: 'Chennai', emoji: '🌴' },
  { from: 'Chandigarh', to: 'Manali', emoji: '🏔️' },
  { from: 'Mumbai', to: 'Goa', emoji: '🏖️' },
  { from: 'Delhi', to: 'Agra', emoji: '🕌' },
];

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [tab, setTab] = useState<'ask' | 'manual'>(() => (sessionStorage.getItem('tripdesk.tab') as 'ask' | 'manual') ?? 'ask');
  useEffect(() => sessionStorage.setItem('tripdesk.tab', tab), [tab]);

  useEffect(() => {
    api<{ bookings: Booking[] }>('/bookings/mine')
      .then(({ bookings }) => setBookings(bookings))
      .catch((err) => toast.error(errorMessage(err)));
  }, []);

  if (!user) return null;
  const upcoming = (bookings ?? [])
    .filter((b) => b.status === 'confirmed' && Date.parse(b.departure_at) > Date.now())
    .sort((a, b) => a.departure_at.localeCompare(b.departure_at));

  return (
    <div className="space-y-10">
      {/* Hero */}
      <section className="bg-dusk relative overflow-hidden rounded-[2rem] px-6 pb-24 pt-8 text-white sm:px-10">
        <div className="pointer-events-none absolute -right-20 -top-24 size-80 rounded-full bg-orange-400/25 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-24 bg-[radial-gradient(60%_100%_at_50%_100%,rgb(255_106_61/0.35),transparent)]" />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm font-medium text-white/70">
              {greeting()}, {firstName(user.name)} ✨
            </motion.p>
            <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="mt-2 max-w-2xl text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              Just tell me <span className="text-sunset">where you want to go.</span>
            </motion.h1>
            <p className="mt-2 max-w-xl text-sm text-white/65">Chat with TripDesk AI, or search the classic way — real routes, live seats, instant e‑tickets.</p>
          </div>
          <Segmented
            value={tab}
            onChange={setTab}
            className="bg-white/10 backdrop-blur [&_button[aria-checked=false]]:text-white/80"
            options={[
              { value: 'ask', label: 'Ask TripDesk', icon: Sparkles },
              { value: 'manual', label: 'Manual search', icon: Search },
            ]}
          />
        </div>
      </section>

      <div className="relative z-10 -mt-24 px-1 sm:px-4">
        {tab === 'ask' ? <AssistantChat /> : <SearchPanel initial={DEFAULT_SEARCH} onSearch={(v) => navigate(`/search?${searchToQuery(v)}`)} />}
      </div>

      {/* Quick stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat icon={Wallet} label="Wallet balance" value={formatInr(user.wallet_balance_inr)} />
        <Stat icon={CalendarClock} label="Next departure" value={upcoming[0] ? formatDate(upcoming[0].departure_at) : '—'} />
        <Stat icon={MapPinned} label="Trips booked" value={String((bookings ?? []).filter((b) => b.status === 'confirmed').length)} />
      </div>

      {/* Popular routes */}
      <section>
        <h2 className="text-xl font-semibold text-ink">Popular routes</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {POPULAR.map((r, i) => (
            <motion.button
              key={`${r.from}-${r.to}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              whileHover={{ y: -3 }}
              onClick={() => navigate(`/search?${searchToQuery({ ...DEFAULT_SEARCH, from: r.from, to: r.to, date: addDays(todayIst(), 1) })}`)}
              className="glass group cursor-pointer rounded-2xl p-4 text-left"
            >
              <span className="text-2xl">{r.emoji}</span>
              <p className="mt-2 text-sm font-semibold text-ink">{r.from}</p>
              <p className="flex items-center gap-1 text-sm text-ink-muted">
                <ArrowRight className="size-3.5 text-accent transition-transform group-hover:translate-x-0.5" /> {r.to}
              </p>
            </motion.button>
          ))}
        </div>
      </section>

      {/* Upcoming trips */}
      <section>
        <div className="flex items-end justify-between">
          <h2 className="text-xl font-semibold text-ink">Upcoming trips</h2>
          <button onClick={() => navigate('/my-trips')} className="cursor-pointer text-sm font-medium text-accent hover:underline">See all</button>
        </div>
        {upcoming.length === 0 ? (
          <Card className="mt-4 p-8 text-center text-sm text-ink-muted">No upcoming trips yet — your next adventure starts with a search above.</Card>
        ) : (
          <ul className="mt-4 space-y-3">
            {upcoming.slice(0, 2).map((b, i) => (
              <BookingCard key={b.id} booking={b} index={i} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string }) {
  return (
    <Card className="flex items-center gap-4 p-5">
      <div className="bg-sunset grid size-11 place-items-center rounded-2xl text-white shadow-[0_8px_20px_-8px_rgb(255_94_98/0.7)]">
        <Icon className="size-5" />
      </div>
      <div>
        <p className="text-xs font-medium text-ink-faint">{label}</p>
        <p className="font-display text-xl font-semibold text-ink">{value}</p>
      </div>
    </Card>
  );
}
