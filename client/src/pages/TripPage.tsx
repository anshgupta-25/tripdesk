import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, CreditCard, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { HoldTimer } from '@/components/trips/HoldTimer';
import { ClassBadge, ModePill } from '@/components/trips/labels';
import { RouteLine } from '@/components/trips/RouteLine';
import { SeatMap } from '@/components/trips/SeatMap';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/form';
import { Segmented } from '@/components/ui/segmented';
import { Spinner } from '@/components/ui/spinner';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { AssistantResult } from '@/lib/assistant';
import type { Booking, Gender, Seat, TripOption } from '@/lib/types';
import { formatDate, formatInr, formatTime } from '@/lib/utils';

interface PassengerDraft {
  name: string;
  age: string;
  gender: Gender;
}

const MAX_SEATS = 6;

/** Seat map -> passenger details -> hold (5 min) -> confirm & pay -> e-ticket. */
export function TripPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, refresh } = useAuth();
  const wanted = Math.min(MAX_SEATS, Number(params.get('passengers') ?? 1));
  const runId = Number(params.get('run')) || null;
  const [aiPassengers, setAiPassengers] = useState<{ name: string; age: number | null; gender: Gender | null }[]>([]);

  // Came from the chat: pre-fill passenger names/ages the AI extracted.
  useEffect(() => {
    if (!runId) return;
    api<{ result: AssistantResult | null }>(`/assistant/runs/${runId}`)
      .then(({ result }) => setAiPassengers((result?.final?.passengers ?? []).filter((p) => !/^(me|self|myself)$/i.test(p.name))))
      .catch(() => {});
  }, [runId]);

  const [trip, setTrip] = useState<(TripOption & { duration_min: number }) | null>(null);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<PassengerDraft[]>([]);
  const [hold, setHold] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<{ trip: TripOption; seats: Seat[] }>(`/trips/${id}`)
      .then(({ trip, seats }) => {
        setTrip(trip);
        setSeats(seats);
      })
      .catch((err) => toast.error(errorMessage(err)));
  }, [id]);
  useEffect(load, [load]);

  // Keep one passenger form per selected seat; pre-fill the first with the user's name.
  useEffect(() => {
    setDrafts((prev) =>
      selected.map((_, i) => {
        if (prev[i]) return prev[i];
        const ai = aiPassengers[i];
        if (ai) return { name: ai.name, age: ai.age ? String(ai.age) : '', gender: ai.gender ?? 'M' };
        return { name: i === 0 && user ? user.name : '', age: '', gender: 'M' };
      }),
    );
  }, [selected, user, aiPassengers]);

  function toggleSeat(seatNo: string) {
    if (hold) return;
    setSelected((cur) => {
      if (cur.includes(seatNo)) return cur.filter((s) => s !== seatNo);
      if (cur.length >= MAX_SEATS) {
        toast.error(`You can select at most ${MAX_SEATS} seats per booking.`);
        return cur;
      }
      return [...cur, seatNo];
    });
  }

  async function holdSeats() {
    if (!trip) return;
    setBusy(true);
    try {
      const { booking, reused } = await api<{ booking: Booking; reused: boolean }>('/bookings/hold', {
        method: 'POST',
        body: {
          trip_id: trip.id,
          ...(runId ? { workflow_run_id: runId } : {}),
          passengers: selected.map((seat_no, i) => ({ name: drafts[i].name, age: Number(drafts[i].age), gender: drafts[i].gender, seat_no })),
        },
      });
      setHold(booking);
      toast.success(reused ? 'You already hold these seats.' : 'Seats held for 5 minutes');
    } catch (err) {
      toast.error(errorMessage(err));
      load(); // seat may have been taken — refresh the map
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!hold) return;
    setBusy(true);
    try {
      const { booking } = await api<{ booking: Booking }>(`/bookings/${hold.id}/confirm`, { method: 'POST' });
      await refresh();
      toast.success('Booking confirmed! 🎉');
      navigate(`/booking/${booking.id}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const onExpire = useCallback(() => {
    toast.error('Your seat hold expired. Please pick seats again.');
    setHold(null);
    setSelected([]);
    load();
  }, [load]);

  if (!trip) return <div className="grid place-items-center py-24"><Spinner className="size-7" /></div>;

  const formsValid = drafts.length > 0 && drafts.every((d) => d.name.trim().length >= 2 && d.age !== '' && Number(d.age) >= 0 && Number(d.age) <= 120);
  const estimate = trip.fare_inr * selected.length;

  return (
    <div className="space-y-6">
      <button onClick={() => (runId ? navigate('/') : navigate(-1))} className="no-print inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" /> {runId ? 'Back to chat' : 'Back to results'}
      </button>

      {/* Trip header */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <ModePill mode={trip.mode} />
          <span className="font-semibold text-ink">{trip.operator_name}</span>
          <ClassBadge travelClass={trip.class} />
          {runId && (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-ink">
              <Sparkles className="size-3" /> Found by TripDesk AI · run #{runId}
            </span>
          )}
          <span className="ml-auto text-sm text-ink-muted">{formatDate(trip.departure_at)}</span>
        </div>
        <div className="mt-4 flex items-center gap-4">
          <div>
            <p className="font-display text-3xl font-semibold text-ink">{formatTime(trip.departure_at)}</p>
            <p className="text-sm text-ink-muted">{trip.from_city}</p>
          </div>
          <RouteLine mode={trip.mode} durationMin={trip.duration_min} />
          <div className="text-right">
            <p className="font-display text-3xl font-semibold text-ink">{formatTime(trip.arrival_at)}</p>
            <p className="text-sm text-ink-muted">{trip.to_city}</p>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Choose your seats</CardTitle>
            <p className="text-sm text-ink-muted">
              {selected.length} of {wanted} selected · {trip.seats_left} available · {formatInr(trip.fare_inr)} each
            </p>
          </CardHeader>
          <CardContent>
            <SeatMap travelClass={trip.class} seats={seats} selected={selected} onToggle={toggleSeat} />
          </CardContent>
        </Card>

        <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardHeader>
              <CardTitle>Passengers</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {selected.length === 0 && <p className="text-sm text-ink-muted">Tap seats on the map to add passengers.</p>}
              <AnimatePresence initial={false}>
                {selected.map((seatNo, i) => (
                  <motion.div
                    key={seatNo}
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="rounded-2xl border border-line bg-surface p-3">
                      <div className="mb-2 flex items-center justify-between text-xs font-semibold text-ink-muted">
                        <span>Passenger {i + 1}</span>
                        <span className="bg-sunset rounded-md px-2 py-0.5 text-white">Seat {seatNo}</span>
                      </div>
                      <div className="grid grid-cols-[1fr_72px] gap-2">
                        <Input
                          placeholder="Full name"
                          value={drafts[i]?.name ?? ''}
                          disabled={!!hold}
                          onChange={(e) => setDrafts((d) => d.map((p, j) => (j === i ? { ...p, name: e.target.value } : p)))}
                        />
                        <Input
                          placeholder="Age"
                          type="number"
                          min={0}
                          max={120}
                          value={drafts[i]?.age ?? ''}
                          disabled={!!hold}
                          onChange={(e) => setDrafts((d) => d.map((p, j) => (j === i ? { ...p, age: e.target.value } : p)))}
                        />
                      </div>
                      <Segmented
                        className="mt-2 w-full"
                        size="sm"
                        value={drafts[i]?.gender ?? 'M'}
                        onChange={(g) => !hold && setDrafts((d) => d.map((p, j) => (j === i ? { ...p, gender: g } : p)))}
                        options={[
                          { value: 'M', label: 'Male' },
                          { value: 'F', label: 'Female' },
                          { value: 'O', label: 'Other' },
                        ]}
                      />
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-4 pt-6">
              {hold?.hold_expires_at && <HoldTimer expiresAt={hold.hold_expires_at} onExpire={onExpire} />}

              <div className="space-y-2 text-sm">
                <Row label={`Fare × ${hold ? hold.passenger_count : selected.length}`} value={formatInr(hold ? hold.fare_inr * hold.passenger_count : estimate)} />
                <Row label="Wallet balance" value={formatInr(user?.wallet_balance_inr ?? 0)} muted />
                <div className="flex items-center justify-between border-t border-dashed border-line pt-3">
                  <span className="font-semibold text-ink">{hold ? 'Total (set by server)' : 'Estimated total'}</span>
                  <span className="font-display text-2xl font-bold text-ink">{formatInr(hold ? hold.total_fare_inr : estimate)}</span>
                </div>
              </div>

              {!hold ? (
                <Button size="lg" className="w-full" disabled={!formsValid} loading={busy} onClick={holdSeats}>
                  <Lock className="size-4" /> Hold {selected.length || ''} seat{selected.length === 1 ? '' : 's'}
                </Button>
              ) : (
                <Button size="lg" className="w-full" loading={busy} onClick={confirm}>
                  <CreditCard className="size-4" /> Confirm & pay {formatInr(hold.total_fare_inr)}
                </Button>
              )}
              <p className="flex items-center justify-center gap-1.5 text-[11px] text-ink-faint">
                <ShieldCheck className="size-3.5" /> Price is calculated by the server · paid from your TripDesk wallet
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-ink-muted">{label}</span>
      <span className={muted ? 'text-ink-muted' : 'font-medium text-ink'}>{value}</span>
    </div>
  );
}
