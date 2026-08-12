import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ChevronLeft, ChevronRight, Plus, Pencil, Trash2, NotebookPen, LineChart } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { api, fetchTrades } from '../lib/api';
import type { Trade, DailyNote } from '../lib/types';
import { computeTradeStats, profitFactorLabel } from '../lib/stats';
import { isValidISO, shiftDay, fmtDateLong } from '../lib/dates';
import { fmtMoney, fmtCompactMoney, fmtPnl, fmtPct, pnlTone } from '../lib/format';
import { useSettings } from '../contexts/SettingsContext';
import { useAccounts } from '../contexts/AccountContext';
import EmotionBadge from '../components/EmotionBadge';
import ModeToggle from '../components/ModeToggle';
import TradeModal from '../components/TradeModal';
import ConfirmDialog from '../components/ConfirmDialog';
import Lightbox from '../components/Lightbox';
import ChartTip from '../components/ChartTip';
import CountUp from '../components/CountUp';
import { Card, ErrorBanner, EmptyState, SkeletonBlock, StatTile, Spinner } from '../components/ui';

export default function DayDetail() {
  const { date } = useParams<{ date: string }>();
  const navigate = useNavigate();
  const { mode, balance } = useSettings();
  const { currentAccount, refresh: refreshAccounts } = useAccounts();
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Trade | null>(null);
  const [deleting, setDeleting] = useState<Trade | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [noteLoaded, setNoteLoaded] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);

  const valid = isValidISO(date);
  const accountId = currentAccount?.id;

  const load = useCallback(async () => {
    if (!valid || !accountId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTrades({ from: date, to: date, account_id: accountId, limit: 1000, sort: 'trade_date', dir: 'asc' });
      setTrades(data.trades);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load trades.');
    } finally {
      setLoading(false);
    }
  }, [date, valid, accountId]);

  const onTradeSaved = useCallback(() => {
    load();
    refreshAccounts();
  }, [load, refreshAccounts]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!valid) return;
    setNoteLoaded(false);
    setNote('');
    api<{ note: DailyNote | null }>(`/notes?date=${date}`)
      .then((d) => setNote(d.note?.content ?? ''))
      .catch((err) => console.error('Failed to load note:', err))
      .finally(() => setNoteLoaded(true));
  }, [date, valid]);

  const stats = useMemo(() => computeTradeStats(trades), [trades]);

  const chartData = useMemo(() => {
    let runC = 0; // integer cents — exact cumulative walk
    return [
      { label: 'Open', cum: 0 },
      ...trades.map((t, i) => {
        runC += Math.round(t.pnl * 100);
        return { label: t.entry_time ? t.entry_time : `#${i + 1}`, cum: runC / 100 };
      }),
    ];
  }, [trades]);

  if (!valid) return <Navigate to="/" replace />;

  const dayIso = date!;
  const chartUp = stats.netPnl >= 0;
  const chartColor = chartUp ? '#2EBD85' : '#E11D48';

  const saveNote = async () => {
    setNoteSaving(true);
    setNoteSaved(false);
    try {
      await api('/notes', { method: 'POST', body: JSON.stringify({ note_date: dayIso, content: note }) });
      setNoteSaved(true);
      setTimeout(() => setNoteSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save note.');
    } finally {
      setNoteSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api('/trades', { method: 'DELETE', body: JSON.stringify({ id: deleting.id }) });
      setDeleting(null);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete trade.');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/app" className="flex items-center gap-1.5 rounded-lg border border-edge/50 px-2.5 py-1.5 text-xs font-medium text-dim hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" /> Calendar
        </Link>
        <div className="flex items-center gap-1">
          <button onClick={() => navigate(`/app/day/${shiftDay(dayIso, -1)}`)} aria-label="Previous day" className="rounded-lg border border-edge/50 p-1.5 text-dim hover:text-ink">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button onClick={() => navigate(`/app/day/${shiftDay(dayIso, 1)}`)} aria-label="Next day" className="rounded-lg border border-edge/50 p-1.5 text-dim hover:text-ink">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <h1 className="grad-text font-display text-lg font-bold sm:text-xl">{fmtDateLong(dayIso)}</h1>
        <div className="ml-auto flex items-center gap-2">
          <ModeToggle />
          <button
            onClick={() => { setEditing(null); setModalOpen(true); }}
            className="flex items-center gap-1.5 rounded-lg bg-profit px-3 py-1.5 text-xs font-bold text-[var(--btn-ink)] hover:brightness-110"
          >
            <Plus className="h-3.5 w-3.5" /> Add trade
          </button>
        </div>
      </div>

      {error && <div className="mt-4"><ErrorBanner message={error} onRetry={load} /></div>}

      {loading ? (
        <div className="mt-5 space-y-4">
          <SkeletonBlock className="h-24" />
          <SkeletonBlock className="h-56" />
          <SkeletonBlock className="h-64" />
        </div>
      ) : trades.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            icon={<LineChart className="h-5 w-5" />}
            title="No trades on this day"
            message="Log a trade for this date and XVL will build the day's running P&L, win rate and stats instantly."
            action={
              <button onClick={() => { setEditing(null); setModalOpen(true); }} className="mt-1 flex items-center gap-1.5 rounded-lg bg-profit px-3.5 py-2 text-xs font-bold text-[var(--btn-ink)] hover:brightness-110">
                <Plus className="h-3.5 w-3.5" /> Log a trade
              </button>
            }
          />
        </div>
      ) : (
        <>
          {/* Headline + metrics */}
          <div className="mt-5 grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
            <Card className="flex flex-col justify-center p-5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-faint">Net P&L</p>
              <p className={`mt-1 font-mono text-3xl font-bold ${pnlTone(stats.netPnl)}`}>
                <CountUp value={stats.netPnl} format={(v) => fmtPnl(v, mode, balance)} />
              </p>
              <p className="mt-2 text-xs text-dim">
                {stats.total} trade{stats.total === 1 ? '' : 's'} · {stats.winners}W / {stats.losers}L{stats.breakeven ? ` / ${stats.breakeven}BE` : ''}
              </p>
            </Card>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatTile label="Win rate" value={fmtPct(stats.winRate, 1)} tone={stats.winRate >= 50 ? 'text-profit' : 'text-loss'} />
              <StatTile label="Profit factor" value={profitFactorLabel(stats.profitFactor)} />
              <StatTile label="Gross P&L" value={fmtMoney(stats.netPnl + stats.totalCommission)} tone={pnlTone(stats.netPnl + stats.totalCommission)} />
              <StatTile label="Commissions" value={fmtMoney(stats.totalCommission)} />
              <StatTile label="Avg winner" value={stats.winners ? fmtMoney(stats.avgWin) : '—'} tone="text-profit" />
              <StatTile label="Avg loser" value={stats.losers ? fmtMoney(-stats.avgLoss) : '—'} tone="text-loss" />
              <StatTile label="Largest win" value={stats.winners ? fmtMoney(stats.largestWin) : '—'} tone="text-profit" />
              <StatTile label="Volume" value={stats.totalVolume.toLocaleString('en-US')} sub="shares / contracts" />
            </div>
          </div>

          {/* Running P&L chart */}
          <Card className="mt-4 p-4">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">Running net P&L</p>
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={chartData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="dayGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={chartColor} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={chartColor} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(139,150,194,0.08)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#5A6591', fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={20} />
                <YAxis tick={{ fill: '#5A6591', fontSize: 10 }} tickLine={false} axisLine={false} tickFormatter={(v: number) => fmtCompactMoney(v)} width={58} />
                <Tooltip content={<ChartTip formatter={(v: number) => fmtMoney(v)} />} cursor={{ stroke: 'rgba(139,150,194,0.25)' }} />
                <Area type="monotone" dataKey="cum" stroke={chartColor} strokeWidth={2} fill="url(#dayGrad)" dot={false} activeDot={{ r: 3 }} />
              </AreaChart>
            </ResponsiveContainer>
          </Card>

          {/* Trade table */}
          <Card className="mt-4 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1120px] text-left text-sm">
                <thead>
                  <tr className="border-b border-edge/40 text-[10px] uppercase tracking-wider text-faint">
                    <th className="px-4 py-3 font-semibold">Time</th>
                    <th className="px-4 py-3 font-semibold">Symbol</th>
                    <th className="px-4 py-3 font-semibold">Side</th>
                    <th className="px-4 py-3 font-semibold">Strategy</th>
                    <th className="px-4 py-3 font-semibold">State</th>
                    <th className="px-4 py-3 text-right font-semibold">Entry</th>
                    <th className="px-4 py-3 text-right font-semibold">Exit</th>
                    <th className="px-4 py-3 text-right font-semibold">Qty</th>
                    <th className="px-4 py-3 text-right font-semibold">R:R</th>
                    <th className="px-4 py-3 text-right font-semibold">Fees</th>
                    <th className="px-4 py-3 text-right font-semibold">Net P&L</th>
                    <th className="px-4 py-3 text-center font-semibold">Chart</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {trades.map((t) => (
                    <tr key={t.id} className="border-b border-edge/20 transition-colors last:border-0 hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5 font-mono text-xs text-dim">{t.entry_time ?? '—'}</td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-ink">{t.symbol}</td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${t.direction === 'long' ? 'bg-profit/15 text-profit' : 'bg-loss/15 text-loss'}`}>
                          {t.direction}
                        </span>
                      </td>
                      <td className="max-w-[130px] px-4 py-2.5">
                        {t.strategy ? (
                          <span className="inline-block max-w-full truncate rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-dim" title={t.strategy}>{t.strategy}</span>
                        ) : (
                          <span className="text-xs text-faint">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5"><EmotionBadge state={t.emotion_state} /></td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-dim">{t.entry_price != null ? t.entry_price.toLocaleString('en-US', { maximumFractionDigits: 4 }) : '—'}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-dim">{t.exit_price != null ? t.exit_price.toLocaleString('en-US', { maximumFractionDigits: 4 }) : '—'}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-dim">{t.quantity.toLocaleString('en-US')}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-dim">{t.rr ?? '—'}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-dim">{fmtMoney(t.commission)}</td>
                      <td className={`px-4 py-2.5 text-right font-mono text-sm font-bold ${pnlTone(t.pnl)}`}>{fmtPnl(t.pnl, mode, balance)}</td>
                      <td className="px-4 py-2.5 text-center">
                        {t.image_url ? (
                          <button onClick={() => setLightbox(t.image_url)} className="inline-block overflow-hidden rounded border border-edge/50 align-middle transition-colors hover:border-profit/60" title="View chart screenshot">
                            <img src={t.image_url} alt={`${t.symbol} chart`} className="h-7 w-11 object-cover" loading="lazy" />
                          </button>
                        ) : (
                          <span className="text-xs text-faint">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-1">
                          <button onClick={() => { setEditing(t); setModalOpen(true); }} aria-label="Edit trade" className="rounded-lg p-1.5 text-faint hover:bg-white/[0.05] hover:text-ink">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button onClick={() => setDeleting(t)} aria-label="Delete trade" className="rounded-lg p-1.5 text-faint hover:bg-loss/10 hover:text-loss">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {/* Notes */}
      <Card className="mt-4 p-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-faint">
            <NotebookPen className="h-3.5 w-3.5" /> Daily journal note
          </p>
          <div className="flex items-center gap-2">
            {noteSaved && <span className="text-xs font-medium text-profit">Saved ✓</span>}
            <button
              onClick={saveNote}
              disabled={noteSaving || !noteLoaded}
              className="flex items-center gap-1.5 rounded-lg border border-edge/50 px-3 py-1.5 text-xs font-semibold text-dim hover:bg-white/[0.05] hover:text-ink disabled:opacity-50"
            >
              {noteSaving && <Spinner className="h-3 w-3" />} Save note
            </button>
          </div>
        </div>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={!noteLoaded}
          rows={4}
          placeholder={noteLoaded ? 'How did the session go? Setups, mistakes, market conditions…' : 'Loading note…'}
          className="w-full resize-y rounded-xl border border-edge/50 bg-canvas/60 px-3.5 py-3 text-sm leading-relaxed text-ink placeholder:text-faint focus:border-profit/50 focus:outline-none focus:ring-1 focus:ring-profit/30 disabled:opacity-60"
        />
      </Card>

      <TradeModal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setEditing(null); }}
        onSaved={onTradeSaved}
        initial={editing}
        defaultDate={dayIso}
      />
      <ConfirmDialog
        open={!!deleting}
        title="Delete this trade?"
        message={deleting ? `${deleting.symbol} ${deleting.direction.toUpperCase()} · ${fmtMoney(deleting.pnl)} on ${deleting.trade_date}. This cannot be undone.` : ''}
        loading={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
      <Lightbox url={lightbox} onClose={() => setLightbox(null)} />
    </motion.div>
  );
}
