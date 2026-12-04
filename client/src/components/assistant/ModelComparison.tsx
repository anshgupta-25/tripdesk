import { CheckCircle2, XCircle } from 'lucide-react';
import type { AssistantResult } from '@/lib/assistant';
import { cn } from '@/lib/utils';

const FIELD_LABEL: Record<string, string> = {
  from_city: 'From',
  to_city: 'To',
  travel_date: 'Date',
  passenger_count: 'Passengers',
  mode: 'Mode',
  class_preference: 'Class',
  time_preference: 'Time',
};

const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));

/** "How I understood you": Model A vs Model B, field by field, with the agreement score. */
export function ModelComparison({ result }: { result: AssistantResult }) {
  const c = result.comparison;
  const f = result.final;
  if (!f) return null;
  return (
    <div className="space-y-3">
      {c && c.fields.length > 0 ? (
        <div className="overflow-hidden rounded-xl ring-1 ring-line">
          <table className="w-full text-xs">
            <thead className="bg-surface-2 text-left text-[10px] uppercase tracking-wide text-ink-faint">
              <tr>
                <th className="px-3 py-2 font-semibold">Field</th>
                <th className="px-3 py-2 font-semibold">Model A · extractor</th>
                <th className="px-3 py-2 font-semibold">Model B · verifier</th>
                <th className="px-3 py-2 font-semibold">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {c.fields.map((row) => (
                <tr key={row.field} className={cn(!row.agree && row.critical && 'bg-rose-50/60 dark:bg-rose-500/5')}>
                  <td className="px-3 py-1.5 font-medium text-ink">
                    {FIELD_LABEL[row.field] ?? row.field}
                    {row.critical && <span className="ml-1 text-[9px] text-accent-ink">●</span>}
                  </td>
                  <td className="px-3 py-1.5 tabular-nums text-ink-muted">{show(row.model_a)}</td>
                  <td className="px-3 py-1.5 tabular-nums text-ink-muted">{show(row.model_b)}</td>
                  <td className="px-3 py-1.5">
                    <span className={cn('inline-flex items-center gap-1 font-medium', row.agree ? 'text-emerald-600 dark:text-emerald-400' : row.critical ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400')}>
                      {row.agree ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
                      {row.resolution}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between bg-surface-2/60 px-3 py-2 text-[11px] text-ink-muted">
            <span>● critical field — disagreement sends the request to review</span>
            <span className="font-semibold text-ink">Agreement {Math.round(c.agreement_score * 100)}%</span>
          </div>
        </div>
      ) : (
        <p className="rounded-xl bg-surface-2/70 px-3 py-2 text-xs text-ink-muted">{c?.skipped_reason ?? 'Single-model extraction.'}</p>
      )}
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {f.passengers.map((p, i) => (
          <span key={i} className="rounded-full bg-surface-2 px-2 py-0.5 text-ink-muted">
            👤 {p.name}
            {p.age ? `, ${p.age}` : ''}
            {p.gender ? ` · ${p.gender}` : ''}
          </span>
        ))}
        {f.max_fare_per_seat_inr && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-ink-muted">💰 ≤ ₹{f.max_fare_per_seat_inr}/seat</span>}
        {f.special_requests.map((s) => (
          <span key={s} className="rounded-full bg-surface-2 px-2 py-0.5 text-ink-muted">✨ {s}</span>
        ))}
        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-ink-muted">confidence {Math.round(f.confidence * 100)}%</span>
        {result.injection.detected && <span className="rounded-full bg-rose-500/10 px-2 py-0.5 font-medium text-rose-600 dark:text-rose-400">🛡 injection ignored</span>}
      </div>
    </div>
  );
}
