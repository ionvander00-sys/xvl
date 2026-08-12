import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { X, ClipboardList, Check } from 'lucide-react';
import { api } from '../lib/api';
import type { WeeklyReview } from '../lib/types';
import { useAccounts } from '../contexts/AccountContext';
import { prevWeekStart, todayISO, weekRangeLabel } from '../lib/dates';
import { fmtMoney, fmtPct, pnlTone } from '../lib/format';
import { Spinner } from './ui';

interface WeekStats {
  totalTrades: number;
  winRate: number;
  totalPnl: number;
  disciplinePct: number;
  trackedTrades: number;
  mostBrokenRule: { text: string; count: number } | null;
}

/**
 * "Last Week Review" prompt — shows at the top of the Calendar page at the
 * start of each new week until the user writes a takeaway or dismisses it.
 * Stats reflect the currently selected trading account.
 *
 * Dismissal is stored SERVER-SIDE per user + week + account (review_dismissals
 * table, RLS-protected) — never a shared flag — so one user dismissing the
 * banner can never hide it for anyone else. Restorable from Settings.
 */
export default function WeeklyReviewCard() {
  const { currentAccount } = useAccounts();
  const weekStart = prevWeekStart(todayISO());
  const [dismissed, setDismissed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [stats, setStats] = useState<WeekStats | null>(null);
  const [review, setReview] = useState<WeeklyReview | null>(null);
  const [takeaway, setTakeaway] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accountId = currentAccount?.id;

  useEffect(() => {
    if (!accountId) return;
    setLoaded(false);
    api<{ review: WeeklyReview | null; dismissed: boolean; stats: WeekStats }>(`/reviews?week_start=${weekStart}&account_id=${accountId}`)
      .then((d) => {
        setStats(d.stats);
        setReview(d.review);
        setDismissed(Boolean(d.dismissed));
      })
      .catch((err) => console.error('Failed to load weekly review:', err))
      .finally(() => setLoaded(true));
  }, [weekStart, accountId]);

  const dismiss = async () => {
    setDismissed(true); // hide immediately for this user only
    try {
      await api('/reviews', {
        method: 'POST',
        body: JSON.stringify({ action: 'dismiss', week_start_date: weekStart, account_id: accountId }),
      });
    } catch (err) {
      console.error('Failed to persist dismissal:', err);
    }
  };

  const save = async () => {
    if (!takeaway.trim()) { setError('Write a short takeaway first.'); return; }
    setSaving(true);
    setError(null);
    try {
      const r = await api<WeeklyReview>('/reviews', {
        method: 'POST',
        body: JSON.stringify({ week_start_date: weekStart, takeaway_text: takeaway.trim() }),
      });
      setReview(r);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save your review.');
    } finally {
      setSaving(false);
    }
  };

  // Hidden when: dismissed (this user only), still loading, no trades last
  // week, or already reviewed earlier.
  if (dismissed || !loaded || !stats || stats.totalTrades === 0) return null;
  if (review && !saved) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="mt-4 rounded border border-profit/25 bg-panel/70 p-4 backdrop-blur-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
          <ClipboardList className="h-4 w-4 text-profit" /> Last week review
          <span className="font-normal text-faint">{'·'} {weekRangeLabel(weekStart)} {'·'} {currentAccount?.name}</span>
        </p>
        <button onClick={dismiss} aria-label="Dismiss weekly review" className="rounded p-1.5 text-faint hover:bg-white/[0.05] hover:text-ink">
          <X className="h-4 w-4" />
        </button>
      </div>

      {saved ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-profit/30 bg-profit/10 px-3.5 py-2.5">
          <p className="flex items-center gap-2 text-sm font-medium text-profit">
            <Check className="h-4 w-4" /> Takeaway saved to your weekly reviews.
          </p>
          <Link to="/app/rules?tab=reviews" className="text-xs font-semibold text-profit underline-offset-2 hover:underline">
            View past reviews {'→'}
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            <div className="rounded border border-edge/30 bg-canvas/40 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-faint">Trades</p>
              <p className="font-mono text-sm font-bold text-ink">{stats.totalTrades}</p>
            </div>
            <div className="rounded border border-edge/30 bg-canvas/40 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-faint">Win rate</p>
              <p className={`font-mono text-sm font-bold ${stats.winRate >= 50 ? 'text-profit' : 'text-loss'}`}>{fmtPct(stats.winRate, 0)}</p>
            </div>
            <div className="rounded border border-edge/30 bg-canvas/40 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-faint">Total P&L</p>
              <p className={`font-mono text-sm font-bold ${pnlTone(stats.totalPnl)}`}>{fmtMoney(stats.totalPnl, 0)}</p>
            </div>
            <div className="rounded border border-edge/30 bg-canvas/40 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-faint">Discipline</p>
              <p className={`font-mono text-sm font-bold ${stats.disciplinePct >= 70 ? 'text-profit' : stats.disciplinePct >= 40 ? 'text-ink' : 'text-loss'}`}>
                {stats.trackedTrades > 0 ? fmtPct(stats.disciplinePct, 0) : '—'}
              </p>
            </div>
            <div className="col-span-2 rounded border border-edge/30 bg-canvas/40 px-3 py-2 sm:col-span-1">
              <p className="text-[10px] uppercase tracking-wider text-faint">Most-broken rule</p>
              {stats.mostBrokenRule ? (
                <p className="truncate text-xs font-semibold text-loss" title={stats.mostBrokenRule.text}>
                  {stats.mostBrokenRule.text} <span className="font-mono">{'×'}{stats.mostBrokenRule.count}</span>
                </p>
              ) : (
                <p className="text-xs font-semibold text-profit">None {'✓'}</p>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              value={takeaway}
              onChange={(e) => setTakeaway(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }}
              placeholder="What's your takeaway from last week?"
              maxLength={4000}
              className="w-full rounded border border-edge/50 bg-canvas/70 px-3.5 py-2 text-sm text-ink placeholder:text-faint focus:border-profit/50 focus:outline-none focus:ring-1 focus:ring-profit/30"
            />
            <button
              onClick={save}
              disabled={saving}
              className="flex shrink-0 items-center justify-center gap-2 rounded bg-profit px-4 py-2 text-sm font-bold text-[var(--btn-ink)] hover:brightness-110 disabled:opacity-60"
            >
              {saving && <Spinner className="h-3.5 w-3.5 text-[var(--btn-ink)]" />} Save takeaway
            </button>
          </div>
          {error && <p className="mt-2 rounded border border-loss/30 bg-loss/10 px-3 py-1.5 text-xs text-loss">{error}</p>}
        </>
      )}
    </motion.div>
  );
}
