/**
 * Budget control. Every LLM call is estimated BEFORE it is made:
 *  - per-user daily budget (DAILY_BUDGET_INR) and whole-project budget (PROJECT_BUDGET_INR)
 *  - < 20% left  -> router downgrades to the cheapest model and skips verification
 *  - nothing left -> request is blocked with a clear message (no AI call is made)
 */
import { config } from '../config';
import { spentByUserSince, spentTotal } from '../db';
import { istDayRangeUtc, todayIst } from '../utils/time';
import type { Simulation } from './types';

export interface BudgetState {
  dailyLimitInr: number;
  spentTodayInr: number;
  remainingInr: number;
  projectLimitInr: number;
  projectSpentInr: number;
  level: 'normal' | 'low' | 'exhausted';
}

export const LOW_BUDGET_SHARE = 0.2;

export function budgetFor(userId: number, sim?: Simulation): BudgetState {
  const dailyLimitInr = sim?.budgetInr ?? config.dailyBudgetInr;
  const [startUtc] = istDayRangeUtc(todayIst());
  const spentTodayInr = sim?.spentInr ?? spentByUserSince(userId, startUtc);
  const projectSpentInr = spentTotal();
  const projectLimitInr = config.projectBudgetInr;

  const remainingInr = Math.max(0, Math.min(dailyLimitInr - spentTodayInr, projectLimitInr - projectSpentInr));
  const share = Math.min(remainingInr / dailyLimitInr, (projectLimitInr - projectSpentInr) / projectLimitInr);
  const level = remainingInr <= 0.0001 ? 'exhausted' : share < LOW_BUDGET_SHARE ? 'low' : 'normal';
  return { dailyLimitInr, spentTodayInr, remainingInr, projectLimitInr, projectSpentInr, level };
}
