import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, Search, Download, Pencil, Trash2, ChevronLeft, ChevronRight, ArrowUpDown, ArrowUp, ArrowDown, ListOrdered, X } from 'lucide-react';
import { api, fetchTrades } from '../lib/api';
import type { Trade } from '../lib/types';
import { fmtMoney, fmtPnl, pnlTone } from '../lib/format';
import { fmtDateShort } from '../lib/dates';
import { useSettings } from '../contexts/SettingsContext';
import { useAccounts } from '../contexts/AccountContext';
import EmotionBadge from '../components/EmotionBadge';
import TradeModal from '../components/TradeModal';
import ConfirmDialog from '../components/ConfirmDialog';
import Lightbox from '../components/Lightbox';
import { Card, EmptyState, ErrorBanner, SkeletonBlock } from '../components/ui';

const PAGE_SIZE = 25;

type SortCol = 'trade_date' | 'symbol' | 'quantity' | 'pnl';

export default function TradesPage() {
  const { mode, balance } = useSettings();
  const { currentAccount, refresh: refreshAccounts } = useAccounts();
  const [symbolInput, setSymbolInput] = useState('');
  const [symbol, setSymbol] = useState('');
  const [direction, setDirection] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState<{ col: SortCol; dir: 'asc' | 'desc' }>({ col: 'trade_date', dir: 'desc' });
  const [page, setPage] = useState(0);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Trade | null>(null);
  const [deleting, setDeleting] = useState<Trade | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);

  // Debounce the symbol search
  useEffect(() => {
    const t = setTimeout(() => { setSymbol(symbolInput.trim()); setPage(0); }, 350);
    return () => clearTimeout(t);
  }, [symbolInput]);

  const accountId = currentAccount?.id;

  const load = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchTrades({
        from: from || undefined,
        to: to || undefined,
        symbol: symbol || undefined,
        direction: direction || undefined,
        account_id: accountId,
        sort: sort.col,
        dir: sort.dir,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      });
      setTrades(data.trades);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load trades.');
    } finally {
      setLoading(false);
    }
  }, [from, to, symbol, direction, sort, page, accountId]);

  const onTradeSaved = useCallback(() => {
    load();
    refreshAccounts();
  }, [load, refreshAccounts]);

  useEffect(() => { load(); }, [load]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = !!(symbol || direction || from || to);

  const toggleSort = (col: SortCol) => {
    setPage(0);
    setSort((s) => (s.col === col ? { col, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { col, dir: 'desc' }));
  };

  const clearFilters = () => {
    setSymbolInput('');
    setSymbol('');
    setDirection('');
    setFrom('');
    setTo('');
    setPage(0);
  };

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const data = await fetchTrades({
        from: from || undefined,
        to: to || undefined,
        symbol: symbol || undefined,
        direction: direction || undefined,
        account_id: accountId,
        sort: 'trade_date',
        dir: 'asc',
        limit: 10000,
        offset: 0,
      });
      const rows = [
        ['Date', 'Time', 'Symbol', 'Direction', 'Entry', 'Exit', 'Stop Loss', 'Quantity', 'Commission', 'Net P&L', 'Profit', 'Risk %', 'R:R', 'Strategy', 'State', 'Rules Followed', 'Notes', 'Image URL'],
        ...data.trades.map((t) => [
          t.trade_date, t.entry_time ?? '', t.symbol, t.direction,
          t.entry_price ?? '', t.exit_price ?? '', t.stop_loss ?? '', t.quantity, t.commission, t.pnl,
          t.profit ?? '', t.risk_pct ?? '', t.rr ?? '', t.strategy ?? '', t.emotion_state ?? '',
          t.rules_followed == null ? '' : t.rules_followed ? 'yes' : 'no',
          t.notes ?? '', t.image_url ?? '',
        ]),
      ];
      const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'trd-trades.csv';
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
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

  const SortIcon = useMemo(() => {
    // eslint-disable-next-line react/display-name
    return ({ col }: { col: SortCol }) =>
      sort.col !== col ? <ArrowUpDown className="h-3 w-3 opacity-40" /> : sort.dir === 'asc' ? <ArrowUp className="h-3 w-3 text-profit" /> : <ArrowDown className="h-3 w-3 text-profit" />;
  }, [sort]);

  const inputCls = 'rounded-lg border border-edge/50 bg-canvas/70 px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-profit/50 focus:outline-none focus:ring-1 focus:ring-profit/30';

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="grad-text font-display text-xl font-bold sm:text-2xl">Trades</h1>
          <p className="text-xs text-dim">{loading ? 'Loading…' : `${total.toLocaleString('en-US')} trade${total === 1 ? '' : 's'}${hasFilters ? ' matching filters' : ' logged'}`}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={exportCsv}
            disabled={exporting || total === 0}
            className="flex items-center gap-1.5 rounded-lg border border-edge/50 px-3 py-1.5 text-xs font-semibold text-dim hover:bg-white/[0.05] hover:text-ink disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button
            onClick={() => { setEditing(null); setModalOpen(true); }}
            className="flex items-center gap-1.5 rounded-lg bg-profit px-3 py-1.5 text-xs font-bold text-[var(--btn-ink)] hover:brightness-110"
          >
            <Plus className="h-3.5 w-3.5" /> Log trade
          </button>
        </div>
      </div>

      {/* Filters */}
      <Card className="mt-4 flex flex-wrap items-center gap-2 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
          <input
            value={symbolInput}
            onChange={(e) => setSymbolInput(e.target.value.toUpperCase())}
            placeholder="Search symbol"
            className={`${inputCls} w-40 pl-9 font-mono uppercase`}
          />
        </div>
        <select
          value={direction}
          onChange={(e) => { setDirection(e.target.value); setPage(0); }}
          className={`${inputCls} cursor-pointer`}
        >
          <option value="">All sides</option>
          <option value="long">Long</option>
          <option value="short">Short</option>
        </select>
        <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0); }} className={inputCls} aria-label="From date" />
        <span className="text-xs text-faint">to</span>
        <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(0); }} className={inputCls} aria-label="To date" />
        {hasFilters && (
          <button onClick={clearFilters} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-dim hover:text-loss">
            <X className="h-3.5 w-3.5" /> Clear
          </button>
        )}
      </Card>

      {error && <div className="mt-4"><ErrorBanner message={error} onRetry={load} /></div>}

      {/* Table */}
      <Card className="mt-4 overflow-hidden">
        {loading ? (
          <div className="space-y-2 p-4">
            {[...Array(8)].map((_, i) => <SkeletonBlock key={i} className="h-10" />)}
          </div>
        ) : trades.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<ListOrdered className="h-5 w-5" />}
              title={hasFilters ? 'No trades match your filters' : 'No trades logged yet'}
              message={hasFilters ? 'Try widening the date range or clearing the symbol filter.' : 'Log your first trade to start building your journal, calendar and analytics.'}
              action={
                hasFilters ? (
                  <button onClick={clearFilters} className="rounded-lg border border-edge/50 px-3.5 py-2 text-xs font-semibold text-dim hover:text-ink">Clear filters</button>
                ) : (
                  <button onClick={() => { setEditing(null); setModalOpen(true); }} className="flex items-center gap-1.5 rounded-lg bg-profit px-3.5 py-2 text-xs font-bold text-[var(--btn-ink)] hover:brightness-110">
                    <Plus className="h-3.5 w-3.5" /> Log a trade
                  </button>
                )
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead>
                <tr className="border-b border-edge/40 text-[10px] uppercase tracking-wider text-faint">
                  <th className="px-4 py-3 font-semibold">
                    <button onClick={() => toggleSort('trade_date')} className="flex items-center gap-1 uppercase tracking-wider hover:text-ink">Date <SortIcon col="trade_date" /></button>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <button onClick={() => toggleSort('symbol')} className="flex items-center gap-1 uppercase tracking-wider hover:text-ink">Symbol <SortIcon col="symbol" /></button>
                  </th>
                  <th className="px-4 py-3 font-semibold">Side</th>
                  <th className="px-4 py-3 font-semibold">Strategy</th>
                  <th className="px-4 py-3 font-semibold">State</th>
                  <th className="px-4 py-3 text-right font-semibold">Entry</th>
                  <th className="px-4 py-3 text-right font-semibold">Exit</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    <button onClick={() => toggleSort('quantity')} className="ml-auto flex items-center gap-1 uppercase tracking-wider hover:text-ink">Qty <SortIcon col="quantity" /></button>
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">Fees</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    <button onClick={() => toggleSort('pnl')} className="ml-auto flex items-center gap-1 uppercase tracking-wider hover:text-ink">Net P&L <SortIcon col="pnl" /></button>
                  </th>
                  <th className="px-4 py-3 text-center font-semibold">Chart</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {trades.map((t) => (
                  <tr key={t.id} className="border-b border-edge/20 transition-colors last:border-0 hover:bg-white/[0.02]">
                    <td className="px-4 py-2.5">
                      <Link to={`/app/day/${t.trade_date}`} className="font-mono text-xs text-dim underline-offset-2 hover:text-profit hover:underline">
                        {fmtDateShort(t.trade_date)}{t.entry_time ? ` · ${t.entry_time}` : ''}
                      </Link>
                    </td>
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
        )}

        {!loading && trades.length > 0 && (
          <div className="flex items-center justify-between border-t border-edge/40 px-4 py-3">
            <p className="text-xs text-dim">
              Showing <span className="font-mono text-ink">{page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)}</span> of <span className="font-mono text-ink">{total.toLocaleString('en-US')}</span>
            </p>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} className="rounded-lg border border-edge/50 p-1.5 text-dim hover:text-ink disabled:opacity-40" aria-label="Previous page">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="font-mono text-xs text-dim">{page + 1} / {pages}</span>
              <button onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1} className="rounded-lg border border-edge/50 p-1.5 text-dim hover:text-ink disabled:opacity-40" aria-label="Next page">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </Card>

      <TradeModal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setEditing(null); }}
        onSaved={onTradeSaved}
        initial={editing}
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
