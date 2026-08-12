import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ChartPie, TrendingUp, TrendingDown, ShieldCheck, ShieldX } from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import { fetchTrades } from '../lib/api';
import type { Trade } from '../lib/types';
import { aggregateByDay, sortedDays, computeDayStats, computeTradeStats, profitFactorLabel } from '../lib/stats';
import { todayISO, shiftDay, pad2, fmtDateShort } from '../lib/dates';
import { fmtMoney, fmtCompactMoney, fmtPnl, fmtPct, pnlTone } from '../lib/format';
import { useSettings } from '../contexts/SettingsContext';
import { useAccounts } from '../contexts/AccountContext';
import ModeToggle from '../components/ModeToggle';
import Donut from '../components/Donut';
import EquityCurveCard from '../components/EquityCurveCard';
import PatternsSection from '../components/PatternsSection';
import ChartTip from '../components/ChartTip';
import CountUp from '../components/CountUp';
import { Card, EmptyState, ErrorBanner, SkeletonBlock, StatTile } from '../components/ui';

type Preset = '30d' | '90d' | 'month' | 'ytd' | 'all' | 'custom';

const PRESETS: { id: Preset; label: string }[] = [
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: 'month', label: 'This month' },
  { id: 'ytd', label: 'YTD' },
  { id: 'all', label: 'All time' },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function AnalyticsPage() {
  const { mode, balance } = useSettings();
  const { currentAccount } = useAccounts();
  const [preset, setPreset] = useState<Preset>('90d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const range = useMemo(() => {
    const today = todayISO();
    const y = today.slice(0, 4);
    switch (preset) {
      case '30d': return { from: shiftDay(today, -29), to: today };
      case '90d': return { from: shiftDay(today, -89), to: today };
      case 'month': return { from: `${y}-${pad2(new Date().getMonth() + 1)}-01`, to: today };
      case 'ytd': return { from: `${y}-01-01`, to: today };
      case 'all': return { from: '2000-01-01', to: today };
      case 'custom': return { from: customFrom || '2000-01-01', to: customTo || today };
    }
  }, [preset, customFrom, customTo]);

  const accountId = currentAccount?.id;

  const load = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTrades({ from: range.from, to: range.to, account_id: accountId, limit: 10000, sort: 'trade_date', dir: 'asc' });
      setTrades(data.trades);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to, accountId]);

  useEffect(() => { load(); }, [load]);

  const tStats = useMemo(() => computeTradeStats(trades), [trades]);
  const days = useMemo(() => sortedDays(aggregateByDay(trades)), [trades]);
  const dStats = useMemo(() => computeDayStats(days), [days]);

  const equityData = useMemo(() => {
    let runC = 0; // integer cents — exact cumulative walk
    return days.map((d) => ({ date: d.date, cum: (runC += Math.round(d.pnl * 100)) / 100 }));
  }, [days]);

  const dailyData = useMemo(() => days.map((d) => ({ date: d.date, pnl: Math.round(d.pnl * 100) / 100 })), [days]);

  const winningTrades = useMemo(() => trades.filter((t) => t.pnl > 0).map((t, i) => ({ i: i + 1, pnl: t.pnl, label: `${t.symbol} · ${fmtDateShort(t.trade_date)}` })), [trades]);
  const losingTrades = useMemo(() => trades.filter((t) => t.pnl < 0).map((t, i) => ({ i: i + 1, pnl: t.pnl, label: `${t.symbol} · ${fmtDateShort(t.trade_date)}` })), [trades]);

  const bySymbol = useMemo(() => {
    const map = new Map<string, { symbol: string; pnl: number; count: number }>();
    for (const t of trades) {
      const e = map.get(t.symbol) ?? { symbol: t.symbol, pnl: 0, count: 0 };
      e.pnl += t.pnl;
      e.count += 1;
      map.set(t.symbol, e);
    }
    return [...map.values()].sort((a, b) => b.pnl - a.pnl).slice(0, 8).map((e) => ({ ...e, pnl: Math.round(e.pnl * 100) / 100 }));
  }, [trades]);

  const byWeekday = useMemo(() => {
    const agg = WEEKDAYS.map((w) => ({ day: w, pnl: 0, count: 0 }));
    for (const d of days) {
      const [y, m, dd] = d.date.split('-').map(Number);
      const idx = new Date(y, m - 1, dd).getDay();
      agg[idx].pnl += d.pnl;
      agg[idx].count += d.count;
    }
    return agg.filter((a, i) => a.count > 0 || (i >= 1 && i <= 5)).map((a) => ({ ...a, pnl: Math.round(a.pnl * 100) / 100 }));
  }, [days]);

  const donutSlices = [
    { name: 'Winners', value: tStats.winners, color: '#2EBD85' },
    { name: 'Losers', value: tStats.losers, color: '#E11D48' },
    { name: 'Breakeven', value: tStats.breakeven, color: '#3D4A7A' },
  ];

  // Discipline: rule-following vs rule-breaking trades (null = untracked, excluded).
  const discipline = useMemo(() => {
    const grp = (arr: Trade[]) => {
      const s = computeTradeStats(arr);
      return {
        count: arr.length,
        winRate: s.winRate,
        avg: arr.length ? s.netPnl / arr.length : 0,
        total: s.netPnl,
      };
    };
    const followedTrades = trades.filter((t) => t.rules_followed === true);
    const brokenTrades = trades.filter((t) => t.rules_followed === false);
    return {
      followed: grp(followedTrades),
      broken: grp(brokenTrades),
      untracked: trades.length - followedTrades.length - brokenTrades.length,
      tracked: followedTrades.length + brokenTrades.length,
    };
  }, [trades]);

  const disciplineAvgData = [
    { name: 'Followed', value: Math.round(discipline.followed.avg * 100) / 100, fill: '#2EBD85' },
    { name: 'Broken', value: Math.round(discipline.broken.avg * 100) / 100, fill: '#E11D48' },
  ];
  const disciplineWinData = [
    { name: 'Followed', value: Math.round(discipline.followed.winRate * 10) / 10, fill: '#2EBD85' },
    { name: 'Broken', value: Math.round(discipline.broken.winRate * 10) / 10, fill: '#E11D48' },
  ];

  const axisTick = { fill: '#5A6591', fontSize: 10 };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="grad-text font-display text-xl font-bold sm:text-2xl">Analytics</h1>
          <p className="text-xs text-dim">{currentAccount?.name ?? ''} {'·'} {loading ? '…' : `${tStats.total.toLocaleString('en-US')} trades · ${dStats.tradingDays} trading days`}</p>
        </div>
        <div className="ml-auto"><ModeToggle /></div>
      </div>

      {/* Range picker */}
      <Card className="mt-4 flex flex-wrap items-center gap-2 p-3">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            onClick={() => setPreset(p.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              preset === p.id ? 'bg-profit/15 text-profit' : 'text-dim hover:bg-white/[0.04] hover:text-ink'
            }`}
          >
            {p.label}
          </button>
        ))}
        <span className="mx-1 hidden h-5 w-px bg-edge/50 sm:block" />
        <input
          type="date"
          value={customFrom}
          onChange={(e) => { setCustomFrom(e.target.value); setPreset('custom'); }}
          className="rounded-lg border border-edge/50 bg-canvas/70 px-2.5 py-1.5 text-xs text-ink focus:border-profit/50 focus:outline-none"
          aria-label="Custom from date"
        />
        <span className="text-xs text-faint">to</span>
        <input
          type="date"
          value={customTo}
          onChange={(e) => { setCustomTo(e.target.value); setPreset('custom'); }}
          className="rounded-lg border border-edge/50 bg-canvas/70 px-2.5 py-1.5 text-xs text-ink focus:border-profit/50 focus:outline-none"
          aria-label="Custom to date"
        />
      </Card>

      {error && <div className="mt-4"><ErrorBanner message={error} onRetry={load} /></div>}

      {loading ? (
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[...Array(4)].map((_, i) => <SkeletonBlock key={i} className="h-20" />)}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <SkeletonBlock className="h-72" />
            <SkeletonBlock className="h-72" />
          </div>
          <SkeletonBlock className="h-72" />
        </div>
      ) : trades.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={<ChartPie className="h-5 w-5" />}
            title="No trades in this range"
            message="Log trades or widen the date range to unlock win/loss breakdowns, equity curve and per-symbol analytics."
          />
        </div>
      ) : (
        <>
          {/* Headline stats */}
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Net P&L" value={<CountUp value={tStats.netPnl} format={(v) => fmtPnl(v, mode, balance)} />} tone={pnlTone(tStats.netPnl)} sub={`${fmtMoney(tStats.totalCommission, 0)} in fees`} />
            <StatTile label="Trade win rate" value={<CountUp value={tStats.winRate} format={(v) => fmtPct(v, 1)} />} tone={tStats.winRate >= 50 ? 'text-profit' : 'text-loss'} sub={`${tStats.winners}W / ${tStats.losers}L${tStats.breakeven ? ` / ${tStats.breakeven}BE` : ''}`} />
            <StatTile label="Profit factor" value={profitFactorLabel(tStats.profitFactor)} sub="gross profit ÷ gross loss" />
            <StatTile label="Expectancy" value={<CountUp value={tStats.expectancy} format={(v) => fmtMoney(v)} />} tone={pnlTone(tStats.expectancy)} sub="avg P&L per trade" />
          </div>

          {/* Winning / Losing trade panels */}
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card className="border-profit/20 p-4">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-2 text-sm font-semibold text-profit"><TrendingUp className="h-4 w-4" /> Winning trades</p>
                <span className="rounded-md bg-profit/15 px-2 py-0.5 font-mono text-xs font-bold text-profit">{tStats.winners}</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-profit">{fmtPnl(tStats.grossProfit, mode, balance)}</p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-canvas/50 px-2 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-faint">Avg win</p>
                  <p className="font-mono text-sm font-semibold text-profit">{tStats.winners ? fmtMoney(tStats.avgWin, 0) : '—'}</p>
                </div>
                <div className="rounded-lg bg-canvas/50 px-2 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-faint">Largest</p>
                  <p className="font-mono text-sm font-semibold text-profit">{tStats.winners ? fmtMoney(tStats.largestWin, 0) : '—'}</p>
                </div>
                <div className="rounded-lg bg-canvas/50 px-2 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-faint">Max streak</p>
                  <p className="font-mono text-sm font-semibold text-profit">{tStats.maxConsecWins}</p>
                </div>
              </div>
              <div className="mt-3 h-[120px]">
                {winningTrades.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={winningTrades} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                      <XAxis dataKey="i" hide />
                      <YAxis hide domain={[0, 'dataMax']} />
                      <Tooltip content={<ChartTip formatter={(v: number) => fmtMoney(v)} labelFormatter={(_: unknown, payload: { payload?: { label?: string } }[]) => payload?.[0]?.payload?.label ?? ''} />} cursor={{ fill: 'rgba(46,189,133,0.06)' }} />
                      <Bar dataKey="pnl" fill="#2EBD85" radius={[3, 3, 0, 0]} maxBarSize={14} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-faint">No winning trades in range</div>
                )}
              </div>
            </Card>

            <Card className="border-loss/20 p-4">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-2 text-sm font-semibold text-loss"><TrendingDown className="h-4 w-4" /> Losing trades</p>
                <span className="rounded-md bg-loss/15 px-2 py-0.5 font-mono text-xs font-bold text-loss">{tStats.losers}</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-loss">{fmtPnl(-tStats.grossLoss, mode, balance)}</p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-canvas/50 px-2 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-faint">Avg loss</p>
                  <p className="font-mono text-sm font-semibold text-loss">{tStats.losers ? fmtMoney(-tStats.avgLoss, 0) : '—'}</p>
                </div>
                <div className="rounded-lg bg-canvas/50 px-2 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-faint">Largest</p>
                  <p className="font-mono text-sm font-semibold text-loss">{tStats.losers ? fmtMoney(tStats.largestLoss, 0) : '—'}</p>
                </div>
                <div className="rounded-lg bg-canvas/50 px-2 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-faint">Max streak</p>
                  <p className="font-mono text-sm font-semibold text-loss">{tStats.maxConsecLosses}</p>
                </div>
              </div>
              <div className="mt-3 h-[120px]">
                {losingTrades.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={losingTrades} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                      <XAxis dataKey="i" hide />
                      <YAxis hide domain={['dataMin', 0]} />
                      <Tooltip content={<ChartTip formatter={(v: number) => fmtMoney(v)} labelFormatter={(_: unknown, payload: { payload?: { label?: string } }[]) => payload?.[0]?.payload?.label ?? ''} />} cursor={{ fill: 'rgba(225,29,72,0.06)' }} />
                      <Bar dataKey="pnl" fill="#E11D48" radius={[0, 0, 3, 3]} maxBarSize={14} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-faint">No losing trades in range</div>
                )}
              </div>
            </Card>
          </div>

          {/* Account equity curve (full history, per-trade granularity) */}
          <div className="mt-4">
            <EquityCurveCard />
          </div>

          {/* Discipline: rule-following vs rule-breaking */}
          <div className="mt-4">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-dim">Discipline</h2>
              {discipline.untracked > 0 && (
                <span className="text-[11px] text-faint">{discipline.untracked} trade{discipline.untracked === 1 ? '' : 's'} without rule tracking excluded</span>
              )}
            </div>
            {discipline.tracked === 0 ? (
              <Card className="mt-2 p-5 text-center">
                <p className="text-sm font-semibold text-ink">No rule-tracked trades in this range</p>
                <p className="mx-auto mt-1 max-w-md text-xs text-dim">
                  Add rules on the Rules page and tick the checklist when logging trades — XVL will compare your performance when you follow your rules vs when you break them.
                </p>
              </Card>
            ) : (
              <>
                <div className="mt-2 grid gap-4 lg:grid-cols-2">
                  <Card className="border-profit/20 p-4">
                    <div className="flex items-center justify-between">
                      <p className="flex items-center gap-2 text-sm font-semibold text-profit"><ShieldCheck className="h-4 w-4" /> Rule-following trades</p>
                      <span className="rounded bg-profit/15 px-2 py-0.5 font-mono text-xs font-bold text-profit">{discipline.followed.count}</span>
                    </div>
                    <p className={`mt-2 font-mono text-2xl font-bold ${pnlTone(discipline.followed.total)}`}>{fmtPnl(discipline.followed.total, mode, balance)}</p>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded bg-canvas/50 px-2 py-2">
                        <p className="text-[10px] uppercase tracking-wider text-faint">Trades</p>
                        <p className="font-mono text-sm font-semibold text-ink">{discipline.followed.count}</p>
                      </div>
                      <div className="rounded bg-canvas/50 px-2 py-2">
                        <p className="text-[10px] uppercase tracking-wider text-faint">Win rate</p>
                        <p className="font-mono text-sm font-semibold text-profit">{discipline.followed.count ? fmtPct(discipline.followed.winRate, 1) : '—'}</p>
                      </div>
                      <div className="rounded bg-canvas/50 px-2 py-2">
                        <p className="text-[10px] uppercase tracking-wider text-faint">Avg P&L</p>
                        <p className={`font-mono text-sm font-semibold ${pnlTone(discipline.followed.avg)}`}>{discipline.followed.count ? fmtMoney(discipline.followed.avg, 0) : '—'}</p>
                      </div>
                    </div>
                  </Card>

                  <Card className="border-loss/20 p-4">
                    <div className="flex items-center justify-between">
                      <p className="flex items-center gap-2 text-sm font-semibold text-loss"><ShieldX className="h-4 w-4" /> Rule-breaking trades</p>
                      <span className="rounded bg-loss/15 px-2 py-0.5 font-mono text-xs font-bold text-loss">{discipline.broken.count}</span>
                    </div>
                    <p className={`mt-2 font-mono text-2xl font-bold ${pnlTone(discipline.broken.total)}`}>{fmtPnl(discipline.broken.total, mode, balance)}</p>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded bg-canvas/50 px-2 py-2">
                        <p className="text-[10px] uppercase tracking-wider text-faint">Trades</p>
                        <p className="font-mono text-sm font-semibold text-ink">{discipline.broken.count}</p>
                      </div>
                      <div className="rounded bg-canvas/50 px-2 py-2">
                        <p className="text-[10px] uppercase tracking-wider text-faint">Win rate</p>
                        <p className="font-mono text-sm font-semibold text-loss">{discipline.broken.count ? fmtPct(discipline.broken.winRate, 1) : '—'}</p>
                      </div>
                      <div className="rounded bg-canvas/50 px-2 py-2">
                        <p className="text-[10px] uppercase tracking-wider text-faint">Avg P&L</p>
                        <p className={`font-mono text-sm font-semibold ${pnlTone(discipline.broken.avg)}`}>{discipline.broken.count ? fmtMoney(discipline.broken.avg, 0) : '—'}</p>
                      </div>
                    </div>
                  </Card>
                </div>

                <Card className="mt-4 p-4">
                  <div className="grid gap-6 sm:grid-cols-2">
                    <div>
                      <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">Avg P&L per trade</p>
                      <ResponsiveContainer width="100%" height={160}>
                        <BarChart data={disciplineAvgData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(139,150,194,0.08)" vertical={false} />
                          <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={false} />
                          <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(v: number) => fmtCompactMoney(v)} width={54} />
                          <Tooltip content={<ChartTip formatter={(v: number) => fmtMoney(v)} />} cursor={{ fill: 'rgba(139,150,194,0.05)' }} />
                          <Bar dataKey="value" radius={[3, 3, 0, 0]} maxBarSize={56}>
                            {disciplineAvgData.map((d) => <Cell key={d.name} fill={d.fill} />)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div>
                      <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">Win rate</p>
                      <ResponsiveContainer width="100%" height={160}>
                        <BarChart data={disciplineWinData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(139,150,194,0.08)" vertical={false} />
                          <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={false} />
                          <YAxis tick={axisTick} tickLine={false} axisLine={false} domain={[0, 100]} tickFormatter={(v: number) => `${v}%`} width={54} />
                          <Tooltip content={<ChartTip formatter={(v: number) => `${v}%`} />} cursor={{ fill: 'rgba(139,150,194,0.05)' }} />
                          <Bar dataKey="value" radius={[3, 3, 0, 0]} maxBarSize={56}>
                            {disciplineWinData.map((d) => <Cell key={d.name} fill={d.fill} />)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </Card>
              </>
            )}
          </div>

          {/* Equity curve + donut */}
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
            <Card className="p-4">
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">Cumulative net P&L</p>
              <ResponsiveContainer width="100%" height={230}>
                <AreaChart data={equityData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2EBD85" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#2EBD85" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(139,150,194,0.08)" vertical={false} />
                  <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={fmtDateShort} minTickGap={40} />
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(v: number) => fmtCompactMoney(v)} width={58} />
                  <Tooltip content={<ChartTip formatter={(v: number) => fmtMoney(v)} labelFormatter={(l: string) => fmtDateShort(l)} />} cursor={{ stroke: 'rgba(139,150,194,0.25)' }} />
                  <Area type="monotone" dataKey="cum" stroke="#2EBD85" strokeWidth={2} fill="url(#eqGrad)" dot={false} activeDot={{ r: 3 }} />
                </AreaChart>
              </ResponsiveContainer>
            </Card>
            <Card className="p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-faint">Trade outcomes</p>
              <Donut slices={donutSlices} centerTop={fmtPct(tStats.winRate, 0)} centerBottom="Win rate" />
              <div className="mt-2 space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-dim"><span className="h-2 w-2 rounded-full bg-profit" /> Winning days</span>
                  <span className="font-mono font-semibold text-profit">{dStats.winningDays}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-dim"><span className="h-2 w-2 rounded-full bg-loss" /> Losing days</span>
                  <span className="font-mono font-semibold text-loss">{dStats.losingDays}</span>
                </div>
                <div className="flex items-center justify-between border-t border-edge/30 pt-2">
                  <span className="text-dim">Day win rate</span>
                  <span className="font-mono font-semibold text-ink">{fmtPct(dStats.dayWinRate, 1)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-dim">Avg day P&L</span>
                  <span className={`font-mono font-semibold ${pnlTone(dStats.avgDayPnl)}`}>{fmtPnl(dStats.avgDayPnl, mode, balance)}</span>
                </div>
              </div>
            </Card>
          </div>

          {/* Daily P&L */}
          <Card className="mt-4 p-4">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">Daily net P&L</p>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={dailyData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(139,150,194,0.08)" vertical={false} />
                <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={fmtDateShort} minTickGap={40} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(v: number) => fmtCompactMoney(v)} width={58} />
                <Tooltip content={<ChartTip formatter={(v: number) => fmtMoney(v)} labelFormatter={(l: string) => fmtDateShort(l)} />} cursor={{ fill: 'rgba(139,150,194,0.05)' }} />
                <Bar dataKey="pnl" radius={[3, 3, 0, 0]} maxBarSize={18}>
                  {dailyData.map((d) => (
                    <Cell key={d.date} fill={d.pnl >= 0 ? '#2EBD85' : '#E11D48'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Card>

          {/* Behavioral patterns from the trades in range */}
          <PatternsSection trades={trades} />

          {/* Symbol / weekday breakdown */}
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">Net P&L by symbol <span className="normal-case">(top {bySymbol.length})</span></p>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={bySymbol} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(139,150,194,0.08)" vertical={false} />
                  <XAxis dataKey="symbol" tick={axisTick} tickLine={false} axisLine={false} />
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(v: number) => fmtCompactMoney(v)} width={58} />
                  <Tooltip content={<ChartTip formatter={(v: number) => fmtMoney(v)} />} cursor={{ fill: 'rgba(139,150,194,0.05)' }} />
                  <Bar dataKey="pnl" radius={[3, 3, 0, 0]} maxBarSize={26}>
                    {bySymbol.map((d) => (
                      <Cell key={d.symbol} fill={d.pnl >= 0 ? '#2EBD85' : '#E11D48'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Card>
            <Card className="p-4">
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">Net P&L by weekday</p>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={byWeekday} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(139,150,194,0.08)" vertical={false} />
                  <XAxis dataKey="day" tick={axisTick} tickLine={false} axisLine={false} />
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(v: number) => fmtCompactMoney(v)} width={58} />
                  <Tooltip content={<ChartTip formatter={(v: number) => fmtMoney(v)} />} cursor={{ fill: 'rgba(139,150,194,0.05)' }} />
                  <Bar dataKey="pnl" radius={[3, 3, 0, 0]} maxBarSize={32}>
                    {byWeekday.map((d) => (
                      <Cell key={d.day} fill={d.pnl >= 0 ? '#2EBD85' : '#E11D48'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Card>
          </div>
        </>
      )}
    </motion.div>
  );
}
