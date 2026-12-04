import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { CalendarDays, Check, MapPin, Scale, ShieldQuestion, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';
import { api } from '@/lib/api';
import type { AssistantResult, Overrides } from '@/lib/assistant';
import { addDays, cn, todayIst } from '@/lib/utils';

type Resolve = (overrides: Overrides, label: string) => void;

let cityNames: string[] | null = null;
function useCityNames() {
  const [names, setNames] = useState<string[]>(cityNames ?? []);
  useEffect(() => {
    if (cityNames) return;
    api<{ cities: { name: string }[] }>('/trips/cities').then(({ cities }) => {
      cityNames = cities.map((c) => c.name);
      setNames(cityNames);
    });
  }, []);
  return names;
}

/** Clarification form: asks ONLY for the missing fields. */
export function ClarifyForm({ result, onResolve, disabled }: { result: AssistantResult; onResolve: Resolve; disabled?: boolean }) {
  const cities = useCityNames();
  const f = result.final;
  const missing = result.missing_fields;
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [date, setDate] = useState(addDays(todayIst(), 1));
  const [count, setCount] = useState(1);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const o: Overrides = {};
    const parts: string[] = [];
    if (missing.includes('from_city')) (o.from_city = from), parts.push(`from ${from}`);
    if (missing.includes('to_city')) (o.to_city = to), parts.push(`to ${to}`);
    if (missing.includes('travel_date')) (o.travel_date = date), parts.push(`on ${date}`);
    if (missing.includes('passenger_count')) (o.passenger_count = count), parts.push(`${count} traveller${count > 1 ? 's' : ''}`);
    onResolve(o, parts.join(', '));
  }

  const ready = (!missing.includes('from_city') || from) && (!missing.includes('to_city') || to);
  return (
    <form onSubmit={submit} className="grid gap-3 rounded-2xl bg-surface-2/60 p-4 sm:grid-cols-2">
      {missing.includes('from_city') && (
        <Field icon={MapPin} label="Leaving from">
          <Select value={from} onChange={(e) => setFrom(e.target.value)} required>
            <option value="">Choose city</option>
            {cities.filter((c) => c.toLowerCase() !== f?.to_city?.toLowerCase()).map((c) => <option key={c}>{c}</option>)}
          </Select>
        </Field>
      )}
      {missing.includes('to_city') && (
        <Field icon={MapPin} label="Going to">
          <Select value={to} onChange={(e) => setTo(e.target.value)} required>
            <option value="">Choose city</option>
            {cities.filter((c) => c.toLowerCase() !== f?.from_city?.toLowerCase()).map((c) => <option key={c}>{c}</option>)}
          </Select>
        </Field>
      )}
      {missing.includes('travel_date') && (
        <Field icon={CalendarDays} label="Travel date">
          <Input type="date" value={date} min={todayIst()} max={addDays(todayIst(), 60)} onChange={(e) => setDate(e.target.value)} required />
        </Field>
      )}
      {missing.includes('passenger_count') && (
        <Field icon={Users} label="Travellers">
          <Select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} traveller{n > 1 ? 's' : ''}</option>)}
          </Select>
        </Field>
      )}
      <div className="flex items-end sm:col-span-2">
        <Button type="submit" size="sm" disabled={disabled || !ready}>
          <Check className="size-3.5" /> Continue
        </Button>
      </div>
    </form>
  );
}

function Field({ icon: Icon, label, children }: { icon: React.ComponentType<{ className?: string }>; label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center gap-1.5 text-[12px] font-medium text-ink-muted">
        <Icon className="size-3.5 text-accent" /> {label}
      </span>
      {children}
    </label>
  );
}

/** Conflict picker: one choice per conflict; sends all choices together. */
export function ConflictPicker({ result, onResolve, disabled }: { result: AssistantResult; onResolve: Resolve; disabled?: boolean }) {
  const pickable = result.conflicts.filter((c) => c.choices.length);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const done = pickable.length > 0 && pickable.every((_, i) => picked[i] !== undefined);

  function submit() {
    const overrides = Object.assign({}, ...pickable.map((c, i) => c.choices[picked[i]].overrides));
    onResolve(overrides, pickable.map((c, i) => c.choices[picked[i]].label).join(' · '));
  }

  if (!pickable.length) return null;
  return (
    <div className="space-y-3 rounded-2xl bg-amber-50/70 p-4 ring-1 ring-amber-500/20 dark:bg-amber-400/5">
      {pickable.map((c, i) => (
        <div key={i}>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <Scale className="size-3.5" /> {c.field === 'travel_date' ? 'Which date?' : c.field === 'passenger_count' ? 'How many seats?' : 'Choose'}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {c.choices.map((ch, j) => (
              <motion.button
                key={j}
                whileTap={{ scale: 0.96 }}
                type="button"
                disabled={disabled}
                onClick={() => setPicked((p) => ({ ...p, [i]: j }))}
                className={cn(
                  'cursor-pointer rounded-xl border px-3 py-1.5 text-sm font-medium transition',
                  picked[i] === j ? 'border-accent bg-accent text-white shadow-sm' : 'border-line bg-surface text-ink hover:border-accent/50',
                )}
              >
                {ch.label}
              </motion.button>
            ))}
          </div>
        </div>
      ))}
      <Button size="sm" onClick={submit} disabled={!done || disabled}>
        <Check className="size-3.5" /> Use these
      </Button>
    </div>
  );
}

/** Pending review: the traveller can settle the disagreement themselves (or wait for an admin). */
export function ReviewPicker({ result, onResolve, disabled }: { result: AssistantResult; onResolve: Resolve; disabled?: boolean }) {
  return (
    <div className="space-y-2 rounded-2xl bg-violet-50/70 p-4 ring-1 ring-violet-500/20 dark:bg-violet-400/5">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-violet-800 dark:text-violet-300">
        <ShieldQuestion className="size-3.5" /> Which one did you mean?
      </p>
      <div className="flex flex-wrap gap-2">
        {result.review_choices.map((c, i) => (
          <Button key={i} size="sm" variant="secondary" disabled={disabled} onClick={() => onResolve(c.overrides, c.label)}>
            <span className="text-[10px] font-bold text-violet-600 dark:text-violet-300">{i === 0 ? 'A' : 'B'}</span> {c.label}
          </Button>
        ))}
      </div>
      <p className="text-[11px] text-ink-faint">Run #{result.run_id} is also in the admin review queue.</p>
    </div>
  );
}
