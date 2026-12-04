import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeftRight, BusFront, CalendarDays, MapPin, Minus, Navigation, Plus, Search, TrainFront, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form';
import { Segmented } from '@/components/ui/segmented';
import { api, errorMessage } from '@/lib/api';
import { BUS_CLASSES, TIME_BUCKETS, TRAIN_CLASSES, type City } from '@/lib/types';
import { addDays, CLASS_LABELS, cn, humanize, todayIst } from '@/lib/utils';

export interface SearchValues {
  from: string;
  to: string;
  date: string;
  passengers: number;
  mode: 'any' | 'bus' | 'train';
  travelClass: string; // 'any' or a TravelClass
  time: string; // 'any' or a TimeBucket
}

export const DEFAULT_SEARCH: SearchValues = {
  from: '',
  to: '',
  date: addDays(todayIst(), 1),
  passengers: 1,
  mode: 'any',
  travelClass: 'any',
  time: 'any',
};

export function searchToQuery(v: SearchValues): string {
  return new URLSearchParams({
    from: v.from,
    to: v.to,
    date: v.date,
    passengers: String(v.passengers),
    mode: v.mode,
    class: v.travelClass,
    time: v.time,
  }).toString();
}

let citiesCache: City[] | null = null;

/** Structured trip search — From ⇄ To, date, travellers, mode, class and time of day. */
export function SearchPanel({
  initial = DEFAULT_SEARCH,
  onSearch,
  compact = false,
}: {
  initial?: SearchValues;
  onSearch: (values: SearchValues) => void;
  compact?: boolean;
}) {
  const [v, setV] = useState<SearchValues>(initial);
  const [cities, setCities] = useState<City[]>(citiesCache ?? []);
  const set = <K extends keyof SearchValues>(key: K, value: SearchValues[K]) => setV((prev) => ({ ...prev, [key]: value }));

  useEffect(() => setV(initial), [initial]);
  useEffect(() => {
    if (citiesCache) return;
    api<{ cities: City[] }>('/trips/cities')
      .then(({ cities }) => {
        citiesCache = cities;
        setCities(cities);
      })
      .catch((err) => toast.error(errorMessage(err)));
  }, []);

  const classOptions = v.mode === 'bus' ? BUS_CLASSES : v.mode === 'train' ? TRAIN_CLASSES : [...BUS_CLASSES, ...TRAIN_CLASSES];

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!v.from.trim() || !v.to.trim()) return toast.error('Pick where you are leaving from and going to.');
    onSearch(v);
  }

  return (
    <form onSubmit={submit} className={cn('glass rounded-3xl p-4 sm:p-5', compact && 'rounded-2xl')}>
      <datalist id="city-list">
        {cities.map((c) => (
          <option key={c.id} value={c.name}>{c.state}</option>
        ))}
      </datalist>

      <div className="grid gap-3 lg:grid-cols-[1fr_auto_1fr_0.9fr_0.8fr]">
        <Field icon={<Navigation className="size-4" />} label="From">
          <input list="city-list" value={v.from} onChange={(e) => set('from', e.target.value)} placeholder="Delhi" className="field-input" />
        </Field>

        <div className="flex items-center justify-center lg:pt-5">
          <motion.button
            type="button"
            whileTap={{ rotate: 180 }}
            onClick={() => setV((p) => ({ ...p, from: p.to, to: p.from }))}
            className="grid size-9 cursor-pointer place-items-center rounded-full border border-line bg-surface text-ink-muted shadow-sm transition hover:border-accent/50 hover:text-accent"
            aria-label="Swap cities"
          >
            <ArrowLeftRight className="size-4" />
          </motion.button>
        </div>

        <Field icon={<MapPin className="size-4" />} label="To">
          <input list="city-list" value={v.to} onChange={(e) => set('to', e.target.value)} placeholder="Jaipur" className="field-input" />
        </Field>

        <Field icon={<CalendarDays className="size-4" />} label="Date">
          <input type="date" value={v.date} min={todayIst()} max={addDays(todayIst(), 60)} onChange={(e) => set('date', e.target.value)} className="field-input" />
        </Field>

        <Field icon={<Users className="size-4" />} label="Travellers">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => set('passengers', Math.max(1, v.passengers - 1))} className="stepper-btn" aria-label="Fewer travellers">
              <Minus className="size-3.5" />
            </button>
            <span className="font-display text-lg font-semibold tabular-nums">{v.passengers}</span>
            <button type="button" onClick={() => set('passengers', Math.min(6, v.passengers + 1))} className="stepper-btn" aria-label="More travellers">
              <Plus className="size-3.5" />
            </button>
          </div>
        </Field>
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Segmented
          value={v.mode}
          onChange={(mode) => setV((p) => ({ ...p, mode, travelClass: 'any' }))}
          options={[
            { value: 'any', label: 'Any' },
            { value: 'bus', label: 'Bus', icon: BusFront },
            { value: 'train', label: 'Train', icon: TrainFront },
          ]}
        />
        <div className="grid flex-1 grid-cols-2 gap-3 sm:flex sm:flex-none">
          <Select value={v.travelClass} onChange={(e) => set('travelClass', e.target.value)} containerClassName="sm:w-44" className="h-9 text-[13px]" aria-label="Class">
            <option value="any">Any class</option>
            {classOptions.map((c) => (
              <option key={c} value={c}>{CLASS_LABELS[c]}</option>
            ))}
          </Select>
          <Select value={v.time} onChange={(e) => set('time', e.target.value)} containerClassName="sm:w-36" className="h-9 text-[13px]" aria-label="Time of day">
            <option value="any">Any time</option>
            {TIME_BUCKETS.map((t) => (
              <option key={t} value={t}>{humanize(t)}</option>
            ))}
          </Select>
        </div>
        <Button type="submit" size="lg" className="sm:ml-auto sm:px-7">
          <Search className="size-4" /> Search trips
        </Button>
      </div>
    </form>
  );
}

function Field({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <label className="block rounded-2xl border border-line bg-surface px-4 py-2.5 transition focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-accent/10 hover:border-line-strong">
      <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
        <span className="text-accent">{icon}</span> {label}
      </span>
      <div className="mt-0.5">{children}</div>
    </label>
  );
}
