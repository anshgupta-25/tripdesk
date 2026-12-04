import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Backpack, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Logo } from '@/components/brand/Logo';
import { TravelScene } from '@/components/brand/TravelScene';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/form';
import { errorMessage } from '@/lib/api';
import { homePathFor, useAuth } from '@/lib/auth';
import { firstName } from '@/lib/utils';

/** Seeded demo accounts (see server/src/db/seed.ts). */
const DEMO_ACCOUNTS = [
  { label: 'Ananya', hint: 'Traveller · ₹6,000', email: 'ananya@tripdesk.app', icon: Backpack },
  { label: 'Rohan', hint: 'Traveller · ₹900', email: 'rohan@tripdesk.app', icon: Wallet },
  { label: 'Kavya', hint: 'Admin', email: 'admin@tripdesk.app', icon: ShieldCheck },
];
const DEMO_PASSWORD = 'password123';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={homePathFor(user)} replace />;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const loggedIn = await login(email, password);
      toast.success(`Welcome back, ${firstName(loggedIn.name)} 👋`);
      navigate(homePathFor(loggedIn), { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.15fr_1fr]">
      {/* Left: dusk hero */}
      <aside className="bg-dusk relative m-3 hidden flex-col overflow-hidden rounded-[2rem] p-10 text-white lg:flex">
        <Logo light />
        <div className="flex flex-1 items-center justify-center py-6">
          <TravelScene className="w-full max-w-xl" />
        </div>
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6, duration: 0.6 }} className="max-w-xl">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/80 ring-1 ring-white/15">
            <Sparkles className="size-3.5 text-orange-300" /> Bus & train booking, in plain English
          </p>
          <h2 className="mt-4 font-display text-[2.4rem] font-semibold leading-tight tracking-tight">
            Just say where you want to go.
            <span className="block text-sunset">We'll find the seat.</span>
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-white/65">
            "2 seats Delhi to Jaipur on Friday night, AC sleeper, under ₹1500" — TripDesk understands it, checks real routes and books it.
          </p>
        </motion.div>
      </aside>

      {/* Right: login form */}
      <main className="flex items-center justify-center px-6 py-12">
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} className="w-full max-w-sm">
          <Logo className="mb-10 lg:hidden" />
          <h1 className="text-4xl font-semibold tracking-tight text-ink">Welcome aboard</h1>
          <p className="mt-2 text-[15px] text-ink-muted">Sign in to plan your next trip.</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" placeholder="you@tripdesk.app" value={email} onChange={(e) => setEmail(e.target.value)} required className="h-11" />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required className="h-11" />
            </div>
            <Button type="submit" size="lg" className="h-12 w-full text-base" loading={submitting}>
              Sign in {!submitting && <ArrowRight className="size-4" />}
            </Button>
          </form>

          <div className="mt-10">
            <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              <span className="h-px flex-1 bg-line" /> Demo accounts <span className="h-px flex-1 bg-line" />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map(({ label, hint, email: demoEmail, icon: Icon }) => (
                <button
                  key={demoEmail}
                  type="button"
                  onClick={() => {
                    setEmail(demoEmail);
                    setPassword(DEMO_PASSWORD);
                  }}
                  className="glass group cursor-pointer rounded-2xl p-3 text-left transition hover:-translate-y-0.5 hover:ring-2 hover:ring-accent/40"
                >
                  <span className="grid size-8 place-items-center rounded-xl bg-accent-soft text-accent-ink transition group-hover:bg-sunset group-hover:text-white">
                    <Icon className="size-4" />
                  </span>
                  <p className="mt-2 text-sm font-semibold text-ink">{label}</p>
                  <p className="text-[11px] text-ink-faint">{hint}</p>
                </button>
              ))}
            </div>
            <p className="mt-3 text-center text-xs text-ink-faint">
              Click an account to fill it in · password <span className="font-mono">{DEMO_PASSWORD}</span>
            </p>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
