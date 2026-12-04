import { AnimatePresence, motion } from 'framer-motion';
import { BarChart3, BusFront, FlaskConical, LayoutDashboard, LogOut, Moon, Sparkles, Sun, Ticket, Wallet } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Logo } from '@/components/brand/Logo';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { cn, formatInr, initials } from '@/lib/utils';

/** Nav items per role. Later phases add AI pages (Audit & Usage, Evaluation Lab) here. */
const NAV = {
  traveller: [
    { to: '/', label: 'Ask TripDesk', icon: Sparkles, end: true },
    { to: '/my-trips', label: 'My Trips', icon: Ticket, end: false },
  ],
  admin: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/trips', label: 'Trips', icon: BusFront, end: false },
    { to: '/admin/usage', label: 'Audit & Usage', icon: BarChart3, end: false },
    { to: '/admin/eval', label: 'Eval Lab', icon: FlaskConical, end: false },
  ],
};

export function AppShell() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const location = useLocation();
  if (!user) return null;

  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-30 border-b border-line/70 bg-canvas/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:gap-8 sm:px-6">
          <NavLink to={user.role === 'admin' ? '/admin' : '/'} aria-label="Home">
            <Logo className="[&>span]:hidden sm:[&>span]:inline" />
          </NavLink>
          <nav className="flex items-center gap-1">
            {NAV[user.role].map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'relative inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                    isActive ? 'text-ink' : 'text-ink-muted hover:text-ink',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-xl bg-surface shadow-sm ring-1 ring-line" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />
                    )}
                    <Icon className={cn('relative size-4', isActive && 'text-accent')} />
                    <span className="relative hidden sm:inline">{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            {user.role === 'traveller' && (
              <div className="hidden items-center gap-2 rounded-xl bg-accent-soft px-3 py-1.5 text-sm font-semibold text-accent-ink sm:flex" title="Wallet balance (simulated payments)">
                <Wallet className="size-4" /> {formatInr(user.wallet_balance_inr)}
              </div>
            )}
            <Button variant="ghost" size="icon" onClick={toggle} aria-label="Toggle theme">
              {theme === 'light' ? <Moon className="size-4" /> : <Sun className="size-4" />}
            </Button>
            <div className="hidden items-center gap-2.5 rounded-xl border border-line bg-surface/80 py-1 pl-1 pr-3 md:flex">
              <div className="bg-dusk grid size-7 place-items-center rounded-lg text-xs font-semibold text-white">{initials(user.name)}</div>
              <div className="leading-tight">
                <p className="text-[13px] font-medium text-ink">{user.name}</p>
                <p className="text-[11px] capitalize text-ink-faint">{user.role}</p>
              </div>
            </div>
            <Button variant="ghost" size="icon" onClick={logout} aria-label="Log out" title="Log out">
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>
      </header>

      <AnimatePresence mode="wait">
        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10"
        >
          <Outlet />
        </motion.main>
      </AnimatePresence>
    </div>
  );
}
