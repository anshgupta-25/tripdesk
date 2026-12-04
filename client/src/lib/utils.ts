import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { TravelClass } from './types';

/** Merge Tailwind classes, letting later ones win (shadcn/ui convention). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** "pending_review" -> "Pending review" */
export function humanize(value: string): string {
  const text = value.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const CLASS_LABELS: Record<TravelClass, string> = {
  seater: 'Seater',
  ac_seater: 'AC Seater',
  sleeper: 'Sleeper',
  ac_sleeper: 'AC Sleeper',
  sleeper_train: 'Sleeper (SL)',
  '3ac': 'AC 3-Tier (3A)',
  '2ac': 'AC 2-Tier (2A)',
  chair_car: 'Chair Car (CC)',
};

export const formatInr = (amount: number) =>
  `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: amount < 10 ? 2 : 0 })}`;

// All times are shown in India time, whatever the viewer's computer is set to.
const IST = 'Asia/Kolkata';

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false });

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { timeZone: IST, weekday: 'short', day: 'numeric', month: 'short' });

export const formatLongDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { timeZone: IST, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** "YYYY-MM-DD" (a calendar date) -> "Fri, 5 Dec" */
export const formatDay = (date: string) => formatDate(`${date}T12:00:00+05:30`);

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Today's date in India, as YYYY-MM-DD. */
export function todayIst(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Three-letter code for big route displays: "Bengaluru" -> "BEN". */
export const cityCode = (name: string) => name.slice(0, 3).toUpperCase();

export const pnr = (bookingId: number) => `TD${String(bookingId).padStart(6, '0')}`;

export function greeting(): string {
  const hour = Number(new Date().toLocaleString('en-IN', { timeZone: IST, hour: 'numeric', hour12: false }));
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function firstName(name: string): string {
  return name.split(/\s+/)[0] ?? name;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}
