import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, MapPinOff, SearchX, SlidersHorizontal } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { TripCard } from '@/components/trips/TripCard';
import { SearchPanel, searchToQuery, type SearchValues } from '@/components/trips/SearchPanel';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { api, errorMessage } from '@/lib/api';
import type { SearchResult } from '@/lib/types';
import { addDays, cn, formatDay, todayIst } from '@/lib/utils';

export function SearchPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [result, setResult] = useState<SearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const values: SearchValues = useMemo(
    () => ({
      from: params.get('from') ?? '',
      to: params.get('to') ?? '',
      date: params.get('date') ?? addDays(todayIst(), 1),
      passengers: Number(params.get('passengers') ?? 1),
      mode: (params.get('mode') as SearchValues['mode']) ?? 'any',
      travelClass: params.get('class') ?? 'any',
      time: params.get('time') ?? 'any',
    }),
    [params],
  );

  useEffect(() => {
    setResult(null);
    setError(null);
    api<SearchResult>(`/trips/search?${params.toString()}`).then(setResult).catch((err) => setError(errorMessage(err)));
  }, [params]);

  const go = (v: SearchValues) => {
    setEditing(false);
    navigate(`/search?${searchToQuery(v)}`);
  };
  const dates = [-2, -1, 0, 1, 2].map((d) => addDays(values.date, d)).filter((d) => d >= todayIst());

  return (
    <div className="space-y-6">
      {/* Summary bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {result?.ok ? result.from.name : values.from} <ArrowRight className="size-6 text-accent" /> {result?.ok ? result.to.name : values.to}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {formatDay(values.date)} · {values.passengers} traveller{values.passengers > 1 ? 's' : ''}
          </p>
        </div>
        <Button variant="secondary" onClick={() => setEditing((e) => !e)}>
          <SlidersHorizontal className="size-4" /> Modify search
        </Button>
      </div>

      <AnimatePresence initial={false}>
        {editing && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <SearchPanel initial={values} onSearch={go} compact />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Date strip */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {dates.map((d) => (
          <button
            key={d}
            onClick={() => go({ ...values, date: d })}
            className={cn(
              'shrink-0 cursor-pointer rounded-xl px-4 py-2 text-sm font-medium transition',
              d === values.date ? 'bg-sunset text-white shadow-md' : 'glass text-ink-muted hover:text-ink',
            )}
          >
            {formatDay(d)}
          </button>
        ))}
      </div>

      {error ? (
        <Empty icon={SearchX} title="Search failed" text={error} />
      ) : !result ? (
        <div className="grid place-items-center py-20"><Spinner className="size-7" /></div>
      ) : !result.ok ? (
        <Empty icon={MapPinOff} title="No such route available" text={result.message} />
      ) : result.options.length === 0 ? (
        <Empty icon={SearchX} title="No trips match" text="Try another date, a different class, or fewer filters." />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-ink-muted">{result.options.length} trip{result.options.length > 1 ? 's' : ''} found · sorted by best match</p>
          {result.options.map((trip, i) => (
            <TripCard key={trip.id} trip={trip} index={i} onSelect={() => navigate(`/trip/${trip.id}?passengers=${values.passengers}`)} />
          ))}
        </div>
      )}
    </div>
  );
}

function Empty({ icon: Icon, title, text }: { icon: React.ComponentType<{ className?: string }>; title: string; text: string }) {
  return (
    <Card className="flex flex-col items-center px-6 py-16 text-center">
      <div className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent-ink">
        <Icon className="size-7" />
      </div>
      <h2 className="mt-4 text-lg font-semibold text-ink">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-ink-muted">{text}</p>
    </Card>
  );
}
