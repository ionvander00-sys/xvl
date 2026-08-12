import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, Camera, Plus, CalendarDays, Flame, Trophy, TrendingDown } from 'lucide-react';
import { fetchTrades } from '../lib/api';
import type { Trade } from '../lib/types';
import { aggregateByDay, sortedDays, computeDayStats } from '../lib/stats';
import type { DayAgg } from '../lib/stats';
import { monthWeeks, monthLabel, daysInMonth, pad2, todayISO, shiftMonth, fmtDateShort } from '../lib/dates';
import { fmtPnl, fmtMoney, pnlTone, fmtPct } from '../lib/format';
import type { DisplayMode } from '../lib/format';
import { useSettings } from '../contexts/SettingsContext';
import { useAccounts } from '../contexts/AccountContext';
import ModeToggle from '../components/ModeToggle';
import Donut from '../components/Donut';
import PropStatusWidget from '../components/PropStatusWidget';
import EquityCurveCard from '../components/EquityCurveCard';
import GoalsBanner from '../components/GoalsBanner';
import TwoFactorPrompt from '../components/TwoFactorPrompt';
import WeeklyReviewCard from '../components/WeeklyReviewCard';
import TradeModal from '../components/TradeModal';
import CountUp from '../components/CountUp';
import { Card, ErrorBanner, SkeletonBlock } from '../components/ui';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function DayCell({ iso, agg, mode, balance, isToday, onClick }: {
  iso: string;
  agg: DayAgg | undefined;
  mode: DisplayMode;
  balance: number;
  isToday: boolean;
  onClick: () => void;
}) {
  const dayNum = Number(iso.slice(8));
  const cls = !agg
    ? 'border-white/[0.05] bg-white/[0.015] hover:border-white/[0.15]'
    : agg.pnl > 0
      ? 'border-profit/25 bg-profit/[0.10] hover:border-profit/60'
      : agg.pnl < 0
        ? 'border-loss/25 bg-loss/[0.10] hover:border-loss/60'
        : 'border-white/10 bg-white/[0.04] hover:border-white/25';
  return (
    <button
      onClick={onClick}
      aria-label={`View ${iso}`}
      className={`group flex min-h-[62px] flex-col rounded-xl border p-1.5 text-left transition-colors sm:min-h-[88px] sm:p-2 ${cls} ${isToday ? 'ring-1 ring-mint/50' : ''}`}
    >
      <span className={`self-end text-[10px] font-medium sm:text-[11px] ${isToday ? 'text-mint' : 'text-faint'}`}>{dayNum}</span>
      {agg && (
        <div className="mt-auto min-w-0">
          <p className={`truncate font-mono text-[11px] font-bold leading-tight sm:text-[13px] ${pnlTone(agg.pnl)}`}>
            {fmtPnl(agg.pnl, mode, balance, true)}
          </p>
          <p className="truncate text-[9px] text-dim sm:text-[10px]">{agg.count} trade{agg.count === 1 ? '' : 's'}</p>
        </div>
      )}
    </button>
  );
}

export default function CalendarPage() {
  const navigate = useNavigate();
  const { mode, balance } = useSettings();
  const { currentAccount, refresh: refreshAccounts } = useAccounts();
  const now = new Date();
  const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [propRefresh, setPropRefresh] = useState(0);
  const exportRef = useRef<HTMLDivElement>(null);

  const from = `${cursor.y}-${pad2(cursor.m + 1)}-01`;
  const to = `${cursor.y}-${pad2(cursor.m + 1)}-${pad2(daysInMonth(cursor.y, cursor.m))}`;

  const accountId = currentAccount?.id;

  const load = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTrades({ from, to, account_id: accountId, limit: 10000, sort: 'trade_date', dir: 'asc' });
      setTrades(data.trades);
      setPropRefresh((v) => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load trades.');
    } finally {
      setLoading(false);
    }
  }, [from, to, accountId]);

  const onTradeSaved = useCallback(() => {
    load();
    refreshAccounts(); // keep switcher balances live
  }, [load, refreshAccounts]);

  useEffect(() => { load(); }, [load]);

  const dayMap = useMemo(() => aggregateByDay(trades), [trades]);
  const days = useMemo(() => sortedDays(dayMap), [dayMap]);
  const stats = useMemo(() => computeDayStats(days), [days]);
  const weeks = useMemo(() => monthWeeks(cursor.y, cursor.m), [cursor.y, cursor.m]);
  const today = todayISO();

  const handleExport = async () => {
    if (!exportRef.current || exporting) return;
    setExporting(true);
    try {
      const { toPng } = await import('html-to-image');
      const url = await toPng(exportRef.current, { pixelRatio: 2, backgroundColor: '#0B1226', cacheBust: true });
      const a = document.createElement('a');
      a.href = url;
      a.download = `XVL-${monthLabel(cursor.y, cursor.m).replace(' ', '-')}.png`;
      a.click();
    } catch (err) {
      console.error('Export failed:', err);
      setError('Screenshot export failed. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const donutSlices = [
    { name: 'Winning days', value: stats.winningDays, color: '#2EBD85' },
    { name: 'Losing days', value: stats.losingDays, color: '#E11D48' },
    { name: 'Breakeven', value: stats.breakevenDays, color: '#3D4A7A' },
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          <button onClick={() => setCursor((c) => shiftMonth(c.y, c.m, -1))} aria-label="Previous month" className="rounded-lg border border-edge/50 p-2 text-dim hover:bg-white/[0.05] hover:text-ink">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button onClick={() => setCursor((c) => shiftMonth(c.y, c.m, 1))} aria-label="Next month" className="rounded-lg border border-edge/50 p-2 text-dim hover:bg-white/[0.05] hover:text-ink">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <h1 className="grad-text font-display text-xl font-bold sm:text-2xl">{monthLabel(cursor.y, cursor.m)}</h1>
        {(cursor.y !== now.getFullYear() || cursor.m !== now.getMonth()) && (
          <button onClick={() => setCursor({ y: now.getFullYear(), m: now.getMonth() })} className="rounded-lg border border-edge/50 px-2.5 py-1 text-xs font-medium text-dim hover:text-ink">
            Today
          </button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <ModeToggle />
          <button
            onClick={handleExport}
            disabled={exporting || loading}
            className="flex items-center gap-1.5 rounded-lg border border-edge/50 px-3 py-1.5 text-xs font-semibold text-dim hover:bg-white/[0.05] hover:text-ink disabled:opacity-50"
          >
            <Camera className="h-3.5 w-3.5" /> {exporting ? 'Exporting…' : 'Export'}
          </button>
          <button
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-profit px-3 py-1.5 text-xs font-bold text-[var(--btn-ink)] hover:brightness-110"
          >
            <Plus className="h-3.5 w-3.5" /> Log trade
          </button>
        </div>
      </div>

      {error && <div className="mt-4"><ErrorBanner message={error} onRetry={load} /></div>}

      <TwoFactorPrompt />

      <WeeklyReviewCard />

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* Calendar */}
        <div ref={exportRef} className="rounded-2xl border border-edge/40 bg-panel/70 p-3 backdrop-blur-sm sm:p-4">
          <div className="mb-3 flex items-center justify-between px-1">
            <span className="font-display text-sm font-bold text-ink">{monthLabel(cursor.y, cursor.m)}</span>
            <span className={`font-mono text-sm font-bold ${pnlTone(stats.netPnl)}`}>
              {loading ? '…' : fmtPnl(stats.netPnl, mode, balance)}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-[repeat(7,minmax(0,1fr))_84px] sm:gap-2">
            {DOW.map((d) => (
              <div key={d} className="pb-1 text-center text-[10px] font-semibold uppercase tracking-wider text-faint">{d}</div>
            ))}
            <div className="hidden pb-1 text-center text-[10px] font-semibold uppercase tracking-wider text-faint sm:block">Week</div>
          </div>

          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3, 4].map((i) => <SkeletonBlock key={i} className="h-[88px]" />)}
            </div>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${cursor.y}-${cursor.m}-${accountId ?? 0}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
            {weeks.map((week, wi) => {
              const weekDays = week.filter((d): d is string => !!d && dayMap.has(d)).map((d) => dayMap.get(d)!);
              const weekPnl = weekDays.reduce((s, d) => s + d.pnl, 0);
              return (
                <div key={wi} className="mt-1.5 grid grid-cols-7 gap-1.5 sm:mt-2 sm:grid-cols-[repeat(7,minmax(0,1fr))_84px] sm:gap-2">
                  {week.map((iso, di) =>
                    iso ? (
                      <DayCell
                        key={iso}
                        iso={iso}
                        agg={dayMap.get(iso)}
                        mode={mode}
                        balance={balance}
                        isToday={iso === today}
                        onClick={() => navigate(`/app/day/${iso}`)}
                      />
                    ) : (
                      <div key={`e${di}`} className="rounded-xl border border-transparent" />
                    )
                  )}
                  <div className="hidden flex-col justify-center rounded-xl border border-edge/30 bg-canvas/40 px-2 py-1.5 sm:flex">
                    <span className="text-[9px] font-semibold uppercase tracking-wider text-faint">Wk {wi + 1}</span>
                    <span className={`font-mono text-[12px] font-bold ${weekDays.length ? pnlTone(weekPnl) : 'text-faint'}`}>
                      {weekDays.length ? fmtPnl(weekPnl, mode, balance, true) : '—'}
                    </span>
                    <span className="text-[9px] text-faint">{weekDays.length} day{weekDays.length === 1 ? '' : 's'}</span>
                  </div>
                </div>
              );
            })}
            </motion.div>
            </AnimatePresence>
          )}
        </div>

        {/* Right stats column */}
        <div className="space-y-4">
          <GoalsBanner />
          <PropStatusWidget refreshKey={propRefresh} />
          <EquityCurveCard compact refreshKey={propRefresh} />
          <Card className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-wider text-faint">Monthly net P&L</p>
            {loading ? (
              <SkeletonBlock className="mt-2 h-8 w-32" />
            ) : (
              <p className={`mt-1 font-mono text-3xl font-bold ${pnlTone(stats.netPnl)}`}>
                <CountUp value={stats.netPnl} format={(v) => fmtPnl(v, mode, balance)} />
              </p>
            )}
            <div className="mt-3 flex items-center gap-4 text-xs text-dim">
              <span className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-faint" /> {stats.totalTrades} trades</span>
              <span>Fees {fmtMoney(stats.totalCommission, 0)}</span>
            </div>
          </Card>

          <Card className="p-4">
            {loading ? (
              <SkeletonBlock className="h-[170px]" />
            ) : (
              <Donut slices={donutSlices} centerTop={fmtPct(stats.dayWinRate, 0)} centerBottom="Day win rate" />
            )}
            <div className="mt-2 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-dim"><span className="h-2 w-2 rounded-full bg-profit" /> Winning days</span>
                <span className="font-mono font-semibold text-profit">{stats.winningDays}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-dim"><span className="h-2 w-2 rounded-full bg-loss" /> Losing days</span>
                <span className="font-mono font-semibold text-loss">{stats.losingDays}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-dim"><span className="h-2 w-2 rounded-full bg-[#3D4A7A]" /> Breakeven days</span>
                <span className="font-mono font-semibold text-dim">{stats.breakevenDays}</span>
              </div>
              <div className="flex items-center justify-between border-t border-edge/30 pt-2">
                <span className="text-dim">Trading days</span>
                <span className="font-mono font-semibold text-ink">{stats.tradingDays}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-dim">Avg day P&L</span>
                <span className={`font-mono font-semibold ${pnlTone(stats.avgDayPnl)}`}>{fmtPnl(stats.avgDayPnl, mode, balance)}</span>
              </div>
            </div>
          </Card>

          <Card className="space-y-2.5 p-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-dim"><Flame className="h-3.5 w-3.5 text-mint" /> Current streak</span>
              <span className={`font-mono font-semibold ${stats.currentStreak > 0 ? 'text-profit' : stats.currentStreak < 0 ? 'text-loss' : 'text-dim'}`}>
                {stats.currentStreak === 0 ? '—' : `${Math.abs(stats.currentStreak)} ${stats.currentStreak > 0 ? 'green' : 'red'} day${Math.abs(stats.currentStreak) === 1 ? '' : 's'}`}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-dim">Best win streak</span>
              <span className="font-mono font-semibold text-profit">{stats.maxWinStreak} day{stats.maxWinStreak === 1 ? '' : 's'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-dim">Worst loss streak</span>
              <span className="font-mono font-semibold text-loss">{stats.maxLossStreak} day{stats.maxLossStreak === 1 ? '' : 's'}</span>
            </div>
            <div className="flex items-center justify-between border-t border-edge/30 pt-2.5">
              <span className="flex items-center gap-2 text-dim"><Trophy className="h-3.5 w-3.5 text-profit" /> Best day</span>
              <span className="font-mono font-semibold text-profit">
                {stats.bestDay && stats.bestDay.pnl > 0 ? `${fmtPnl(stats.bestDay.pnl, mode, balance, true)} · ${fmtDateShort(stats.bestDay.date)}` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-dim"><TrendingDown className="h-3.5 w-3.5 text-loss" /> Worst day</span>
              <span className="font-mono font-semibold text-loss">
                {stats.worstDay && stats.worstDay.pnl < 0 ? `${fmtPnl(stats.worstDay.pnl, mode, balance, true)} · ${fmtDateShort(stats.worstDay.date)}` : '—'}
              </span>
            </div>
          </Card>

          {!loading && stats.tradingDays === 0 && (
            <Card className="p-4 text-center">
              <p className="text-sm font-semibold text-ink">No trades in {monthLabel(cursor.y, cursor.m)}</p>
              <p className="mt-1 text-xs text-dim">Log your first trade and your calendar will light up automatically.</p>
              <button onClick={() => setModalOpen(true)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-profit px-3 py-1.5 text-xs font-bold text-[var(--btn-ink)] hover:brightness-110">
                <Plus className="h-3.5 w-3.5" /> Log a trade
              </button>
            </Card>
          )}
        </div>
      </div>

      <TradeModal open={modalOpen} onClose={() => setModalOpen(false)} onSaved={onTradeSaved} />
    </motion.div>
  );
}
