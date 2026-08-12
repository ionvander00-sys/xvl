import type { Trade } from './types';
import { toCents, fromCents } from './money';

export interface DayAgg {
  date: string;
  pnl: number;
  count: number;
  wins: number;
  losses: number;
  commission: number;
  volume: number;
}

/** All money accumulation happens in integer cents; dollars only at the end. */
export function aggregateByDay(trades: Trade[]): Map<string, DayAgg> {
  interface CentsAgg { date: string; pnlC: number; count: number; wins: number; losses: number; commC: number; volume: number }
  const tmp = new Map<string, CentsAgg>();
  for (const t of trades) {
    let agg = tmp.get(t.trade_date);
    if (!agg) {
      agg = { date: t.trade_date, pnlC: 0, count: 0, wins: 0, losses: 0, commC: 0, volume: 0 };
      tmp.set(t.trade_date, agg);
    }
    const pnlC = toCents(t.pnl);
    agg.pnlC += pnlC;
    agg.count += 1;
    if (pnlC > 0) agg.wins += 1;
    else if (pnlC < 0) agg.losses += 1;
    agg.commC += toCents(t.commission);
    agg.volume += t.quantity;
  }
  const map = new Map<string, DayAgg>();
  for (const [k, a] of tmp) {
    map.set(k, { date: a.date, pnl: fromCents(a.pnlC), count: a.count, wins: a.wins, losses: a.losses, commission: fromCents(a.commC), volume: a.volume });
  }
  return map;
}

export function sortedDays(map: Map<string, DayAgg>): DayAgg[] {
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export interface DayStats {
  netPnl: number;
  tradingDays: number;
  winningDays: number;
  losingDays: number;
  breakevenDays: number;
  dayWinRate: number;
  bestDay: DayAgg | null;
  worstDay: DayAgg | null;
  avgDayPnl: number;
  currentStreak: number; // >0 winning-day streak, <0 losing-day streak
  maxWinStreak: number;
  maxLossStreak: number;
  totalCommission: number;
  totalTrades: number;
}

export function computeDayStats(days: DayAgg[]): DayStats {
  let netC = 0, winningDays = 0, losingDays = 0, breakevenDays = 0;
  let bestDay: DayAgg | null = null, worstDay: DayAgg | null = null;
  let cur = 0, maxWinStreak = 0, maxLossStreak = 0;
  let commC = 0, totalTrades = 0;

  for (const d of days) {
    const pnlC = toCents(d.pnl);
    netC += pnlC;
    commC += toCents(d.commission);
    totalTrades += d.count;
    if (pnlC > 0) {
      winningDays++;
      cur = cur > 0 ? cur + 1 : 1;
      maxWinStreak = Math.max(maxWinStreak, cur);
    } else if (pnlC < 0) {
      losingDays++;
      cur = cur < 0 ? cur - 1 : -1;
      maxLossStreak = Math.max(maxLossStreak, -cur);
    } else {
      breakevenDays++;
      cur = 0;
    }
    if (!bestDay || d.pnl > bestDay.pnl) bestDay = d;
    if (!worstDay || d.pnl < worstDay.pnl) worstDay = d;
  }

  const tradingDays = days.length;
  const decided = winningDays + losingDays;
  return {
    netPnl: fromCents(netC),
    tradingDays,
    winningDays,
    losingDays,
    breakevenDays,
    dayWinRate: decided > 0 ? (winningDays / decided) * 100 : 0,
    bestDay,
    worstDay,
    avgDayPnl: tradingDays > 0 ? fromCents(Math.round(netC / tradingDays)) : 0,
    currentStreak: cur,
    maxWinStreak,
    maxLossStreak,
    totalCommission: fromCents(commC),
    totalTrades,
  };
}

export interface TradeStats {
  total: number;
  winners: number;
  losers: number;
  breakeven: number;
  winRate: number;
  netPnl: number;
  grossProfit: number;
  grossLoss: number; // positive magnitude
  profitFactor: number | null; // null => infinite (no losses)
  avgWin: number;
  avgLoss: number; // positive magnitude
  largestWin: number;
  largestLoss: number; // negative or 0
  expectancy: number;
  totalCommission: number;
  totalVolume: number;
  maxConsecWins: number;
  maxConsecLosses: number;
}

export function computeTradeStats(trades: Trade[]): TradeStats {
  let winners = 0, losers = 0, breakeven = 0;
  let grossProfitC = 0, grossLossC = 0, netC = 0;
  let largestWinC = 0, largestLossC = 0;
  let commC = 0, totalVolume = 0;
  let cur = 0, maxConsecWins = 0, maxConsecLosses = 0;

  for (const t of trades) {
    const pnlC = toCents(t.pnl);
    netC += pnlC;
    commC += toCents(t.commission);
    totalVolume += t.quantity;
    if (pnlC > 0) {
      winners++;
      grossProfitC += pnlC;
      largestWinC = Math.max(largestWinC, pnlC);
      cur = cur > 0 ? cur + 1 : 1;
      maxConsecWins = Math.max(maxConsecWins, cur);
    } else if (pnlC < 0) {
      losers++;
      grossLossC += -pnlC;
      largestLossC = Math.min(largestLossC, pnlC);
      cur = cur < 0 ? cur - 1 : -1;
      maxConsecLosses = Math.max(maxConsecLosses, -cur);
    } else {
      breakeven++;
      cur = 0;
    }
  }

  const total = trades.length;
  const decided = winners + losers;
  return {
    total,
    winners,
    losers,
    breakeven,
    winRate: decided > 0 ? (winners / decided) * 100 : 0,
    netPnl: fromCents(netC),
    grossProfit: fromCents(grossProfitC),
    grossLoss: fromCents(grossLossC),
    profitFactor: grossLossC > 0 ? grossProfitC / grossLossC : grossProfitC > 0 ? null : 0,
    avgWin: winners > 0 ? fromCents(Math.round(grossProfitC / winners)) : 0,
    avgLoss: losers > 0 ? fromCents(Math.round(grossLossC / losers)) : 0,
    largestWin: fromCents(largestWinC),
    largestLoss: fromCents(largestLossC),
    expectancy: total > 0 ? fromCents(Math.round(netC / total)) : 0,
    totalCommission: fromCents(commC),
    totalVolume,
    maxConsecWins,
    maxConsecLosses,
  };
}

export function profitFactorLabel(pf: number | null): string {
  if (pf === null) return '∞';
  return pf.toFixed(2);
}
