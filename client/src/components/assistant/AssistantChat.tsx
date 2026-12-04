import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, Brain, ChevronDown, Coins, Database, RotateCcw, Sparkles, Workflow } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { TripCard } from '@/components/trips/TripCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api, errorMessage } from '@/lib/api';
import { formatCost, STAGES, STATUS_META, type AssistantResult, type Overrides, type WorkflowStep } from '@/lib/assistant';
import { useAuth } from '@/lib/auth';
import { cn, firstName } from '@/lib/utils';
import { ModelComparison } from './ModelComparison';
import { ClarifyForm, ConflictPicker, ReviewPicker } from './ResolutionPanels';
import { StageStrip, WorkflowTimeline } from './WorkflowTimeline';

interface ChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  result?: AssistantResult;
  steps?: WorkflowStep[];
  error?: boolean;
}

const STORE_KEY = 'tripdesk.chat';
const OPEN_STATUSES = ['needs_clarification', 'conflict_detected', 'pending_review'];

const EXAMPLES = [
  'Delhi to Jaipur tomorrow evening for 2 people, AC bus under ₹900 each',
  'Book 2 seats for me, my wife and my mother from Delhi to Agra on Friday 15th',
  'I want to go to Goa by train',
  'Bangalore to Chennai this Sunday night, sleeper, just me (Priya, 28)',
];

const THINKING = ['Reading your message…', 'Choosing the right model…', 'Extracting trip details…', 'Cross-checking with a second model…', 'Matching routes in our database…', 'Applying booking rules…'];

const uid = () => Math.random().toString(36).slice(2);

export function AssistantChat() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(STORE_KEY) ?? '[]');
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-30)));
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  useEffect(() => {
    if (!busy) return setTick(0);
    const t = setInterval(() => setTick((n) => n + 1), 450);
    return () => clearInterval(t);
  }, [busy]);

  const lastResult = [...messages].reverse().find((m) => m.result)?.result;
  const followUp = lastResult && OPEN_STATUSES.includes(lastResult.status) ? lastResult : undefined;

  async function send(text: string, extra?: { overrides: Overrides; label: string }) {
    if (busy) return;
    const shown = extra ? extra.label : text.trim();
    if (!shown) return;
    setMessages((m) => [...m, { id: uid(), role: 'user', text: shown }]);
    setInput('');
    setBusy(true);
    try {
      const body = {
        message: extra ? '' : text.trim(),
        ...(followUp ? { previous_run_id: followUp.run_id } : {}),
        ...(followUp || extra ? { overrides: { ...(followUp?.overrides ?? {}), ...(extra?.overrides ?? {}) } } : {}),
      };
      const { result, steps } = await api<{ result: AssistantResult; steps: WorkflowStep[] }>('/assistant/ask', { method: 'POST', body });
      setMessages((m) => [...m, { id: uid(), role: 'bot', text: result.reply, result, steps }]);
    } catch (err) {
      setMessages((m) => [...m, { id: uid(), role: 'bot', text: errorMessage(err), error: true }]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function reset() {
    setMessages([]);
    sessionStorage.removeItem(STORE_KEY);
    toast.success('Started a new conversation');
  }

  return (
    <div className="glass flex min-h-[560px] flex-col overflow-hidden rounded-[1.75rem]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="bg-sunset relative grid size-9 place-items-center rounded-2xl text-white shadow-[0_8px_20px_-8px_rgb(255_94_98/0.7)]">
            <Sparkles className="size-4" />
            <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full bg-emerald-500 ring-2 ring-surface" />
          </div>
          <div>
            <p className="font-display text-sm font-semibold text-ink">TripDesk AI</p>
            <p className="text-[11px] text-ink-faint">Gemini extracts · a second model verifies · the database decides</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {lastResult && (
            <span className="hidden items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] text-ink-muted sm:inline-flex">
              <Coins className="size-3" /> ₹{lastResult.budget.remainingInr.toFixed(2)} AI budget left today
            </span>
          )}
          {messages.length > 0 && (
            <Button variant="ghost" size="sm" onClick={reset} title="New conversation">
              <RotateCcw className="size-3.5" /> New
            </Button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6" style={{ maxHeight: '68vh' }}>
        {messages.length === 0 && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="py-6 text-center">
            <p className="font-display text-2xl font-semibold text-ink">
              Hi {user ? firstName(user.name) : 'there'}, where are we going? <span className="inline-block animate-[wave_2s_ease-in-out_infinite]">🚌</span>
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">Tell me your trip in plain words — cities, date, who's travelling, budget. I'll find real trips and seats.</p>
            <div className="mx-auto mt-6 grid max-w-2xl gap-2 sm:grid-cols-2">
              {EXAMPLES.map((e, i) => (
                <motion.button
                  key={e}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 + i * 0.05 }}
                  whileHover={{ y: -2 }}
                  onClick={() => send(e)}
                  className="cursor-pointer rounded-2xl border border-line bg-surface px-4 py-3 text-left text-[13px] text-ink-muted transition hover:border-accent/40 hover:text-ink"
                >
                  {e}
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}

        {messages.map((m) => (m.role === 'user' ? <UserBubble key={m.id} text={m.text} /> : <BotBubble key={m.id} msg={m} disabled={busy || m.result?.run_id !== lastResult?.run_id} onResolve={(o, label) => send('', { overrides: o, label })} onPick={(tripId, n, runId) => navigate(`/trip/${tripId}?passengers=${n}&run=${runId}`)} />))}

        <AnimatePresence>
          {busy && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex gap-3">
              <BotAvatar thinking />
              <div className="rounded-2xl rounded-tl-md bg-surface-2/70 px-4 py-3">
                <p className="text-sm text-ink-muted">{THINKING[Math.min(Math.floor(tick / 2), THINKING.length - 1)]}</p>
                <div className="mt-2">
                  <StageStrip steps={[]} running={Math.min(tick, 10)} />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="border-t border-line bg-surface/60 p-3 sm:p-4"
      >
        {followUp && (
          <p className="mb-2 px-1 text-[11px] text-ink-faint">
            Replying to run #{followUp.run_id} — you can type the missing details or use the buttons above.
          </p>
        )}
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 shadow-xs focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-accent/10">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={1}
            maxLength={60000}
            placeholder={followUp ? 'e.g. from Delhi, this Saturday, 2 of us' : 'e.g. Mumbai to Pune tomorrow morning for 2, train please'}
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-sm text-ink placeholder:text-ink-faint focus:outline-none"
          />
          <Button type="submit" size="icon" disabled={busy || !input.trim()} aria-label="Send" className="rounded-xl">
            <ArrowUp className="size-4" />
          </Button>
        </div>
        <p className="mt-2 px-1 text-[10px] text-ink-faint">AI only reads your request. Routes, fares and seats always come from the TripDesk database. Nothing is booked until you confirm.</p>
      </form>
    </div>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end">
      <div className="bg-navy max-w-[85%] whitespace-pre-line break-words rounded-2xl rounded-tr-md px-4 py-2.5 text-sm text-white shadow-sm dark:bg-white dark:text-navy">
        {text.length > 600 ? `${text.slice(0, 600)}… (${text.length.toLocaleString()} characters)` : text}
      </div>
    </motion.div>
  );
}

function BotAvatar({ thinking }: { thinking?: boolean }) {
  return (
    <div className={cn('bg-sunset grid size-8 shrink-0 place-items-center rounded-xl text-white', thinking && 'animate-pulse')}>
      <Sparkles className="size-4" />
    </div>
  );
}

function BotBubble({
  msg,
  disabled,
  onResolve,
  onPick,
}: {
  msg: ChatMessage;
  disabled: boolean;
  onResolve: (o: Overrides, label: string) => void;
  onPick: (tripId: number, passengers: number, runId: number) => void;
}) {
  const r = msg.result;
  const [showAll, setShowAll] = useState(false);
  const [panel, setPanel] = useState<'none' | 'understood' | 'pipeline'>('none');
  const meta = r ? STATUS_META[r.status] : undefined;
  const options = r?.options ?? [];

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3">
      <BotAvatar />
      <div className="min-w-0 flex-1 space-y-3">
        <div className={cn('inline-block max-w-full whitespace-pre-line rounded-2xl rounded-tl-md px-4 py-2.5 text-sm leading-relaxed', msg.error ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300' : 'bg-surface-2/70 text-ink')}>
          {msg.text}
        </div>

        {r && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {meta && <Badge className={meta.tone}>{meta.label}</Badge>}
            {r.cached && (
              <Badge className="bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-400/10 dark:text-violet-300 dark:ring-violet-400/30">
                <Database className="size-3" /> cached
              </Badge>
            )}
            <span className="text-ink-faint">
              run #{r.run_id} · {r.totals.tokens.toLocaleString()} tokens · {formatCost(r.totals.cost_inr)}
            </span>
          </div>
        )}

        {r?.status === 'needs_clarification' && <ClarifyForm result={r} onResolve={onResolve} disabled={disabled} />}
        {r?.status === 'conflict_detected' && <ConflictPicker result={r} onResolve={onResolve} disabled={disabled} />}
        {r?.status === 'pending_review' && <ReviewPicker result={r} onResolve={onResolve} disabled={disabled} />}

        {options.length > 0 && r?.search && (
          <div className="space-y-3">
            {(showAll ? options : options.slice(0, 3)).map((t, i) => (
              <TripCard key={t.id} trip={t} index={i} onSelect={() => onPick(t.id, r.search!.passengers, r.run_id)} />
            ))}
            {options.length > 3 && (
              <button onClick={() => setShowAll((s) => !s)} className="cursor-pointer text-xs font-medium text-accent hover:underline">
                {showAll ? 'Show fewer' : `Show ${options.length - 3} more options`}
              </button>
            )}
          </div>
        )}

        {r && (r.final || (msg.steps?.length ?? 0) > 0) && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {r.final && (
                <PanelToggle active={panel === 'understood'} onClick={() => setPanel((p) => (p === 'understood' ? 'none' : 'understood'))} icon={Brain}>
                  How I understood this {r.comparison?.fields.length ? `· ${Math.round(r.comparison.agreement_score * 100)}% agree` : ''}
                </PanelToggle>
              )}
              {msg.steps && (
                <PanelToggle active={panel === 'pipeline'} onClick={() => setPanel((p) => (p === 'pipeline' ? 'none' : 'pipeline'))} icon={Workflow}>
                  Pipeline · {new Set(msg.steps.filter((s) => s.stage !== 'response').map((s) => s.stage)).size}/{STAGES.length} stages
                </PanelToggle>
              )}
            </div>
            <AnimatePresence initial={false}>
              {panel !== 'none' && (
                <motion.div key={panel} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                  <div className="rounded-2xl border border-line bg-surface p-4">
                    {panel === 'understood' ? (
                      <ModelComparison result={r} />
                    ) : (
                      <div className="space-y-4">
                        <StageStrip steps={msg.steps ?? []} />
                        <WorkflowTimeline steps={msg.steps ?? []} />
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </motion.div>
  );
}

function PanelToggle({ active, onClick, icon: Icon, children }: { active: boolean; onClick: () => void; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition',
        active ? 'border-accent/50 bg-accent-soft text-accent-ink' : 'border-line bg-surface text-ink-muted hover:text-ink',
      )}
    >
      <Icon className="size-3.5" /> {children}
      <ChevronDown className={cn('size-3 transition-transform', active && 'rotate-180')} />
    </button>
  );
}
