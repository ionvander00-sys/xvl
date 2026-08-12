import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, TrendingUp, TrendingDown, ImagePlus, Trash2, Maximize2, ScrollText } from 'lucide-react';
import { api, fetchStrategies, uploadTradeImage, fetchRules } from '../lib/api';
import { prepareImageUpload, isAllowedImage } from '../lib/image';
import type { Trade, Rule } from '../lib/types';
import { useSettings } from '../contexts/SettingsContext';
import { useAccounts } from '../contexts/AccountContext';
import { EMOTIONS } from './EmotionBadge';
import { fmtMoney, pnlTone } from '../lib/format';
import { netPnlFromPrices, roundMoney } from '../lib/money';
import { todayISO } from '../lib/dates';
import { Spinner } from './ui';
import Lightbox from './Lightbox';

type EntryMode = 'prices' | 'manual';

interface ImageState {
  file: File | null; // newly selected file (not yet uploaded)
  preview: string | null; // object URL or existing public URL
  existingUrl: string | null; // already-uploaded URL kept on save
}

const EMPTY_IMAGE: ImageState = { file: null, preview: null, existingUrl: null };

/** Accepts "2.5" or "1:2.5" and returns a normalized "a:b" string (or null/undefined on empty/invalid). */
function normalizeRR(input: string): string | null | undefined {
  const s = input.trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return `1:${s}`;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/);
  if (m) return `${m[1]}:${m[2]}`;
  return undefined;
}

export default function TradeModal({ open, onClose, onSaved, initial = null, defaultDate }: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  initial?: Trade | null;
  defaultDate?: string;
}) {
  const { settings } = useSettings();
  const { currentAccount } = useAccounts();
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState('');
  const [symbol, setSymbol] = useState('');
  const [direction, setDirection] = useState<'long' | 'short'>('long');
  const [entryMode, setEntryMode] = useState<EntryMode>('prices');
  const [entry, setEntry] = useState('');
  const [exit, setExit] = useState('');
  const [stop, setStop] = useState('');
  const [qty, setQty] = useState('');
  const [commission, setCommission] = useState('0');
  const [manualPnl, setManualPnl] = useState('');
  const [riskPct, setRiskPct] = useState('');
  const [profit, setProfit] = useState('');
  const [profitTouched, setProfitTouched] = useState(false);
  const [strategy, setStrategy] = useState('');
  const [emotion, setEmotion] = useState('');
  const [strategyFocus, setStrategyFocus] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [rrManual, setRrManual] = useState('');
  const [notes, setNotes] = useState('');
  const [activeRules, setActiveRules] = useState<Rule[]>([]);
  const [checkedIds, setCheckedIds] = useState<Set<number>>(new Set());
  const [followedOverride, setFollowedOverride] = useState<boolean | null>(null); // null = auto-suggest
  const [image, setImage] = useState<ImageState>(EMPTY_IMAGE);
  const [dragging, setDragging] = useState(false);
  const [enlarged, setEnlarged] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);

  const releaseObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);
    setDragging(false);
    setEnlarged(null);
    releaseObjectUrl();
    if (initial) {
      setDate(initial.trade_date);
      setTime(initial.entry_time ?? '');
      setSymbol(initial.symbol);
      setDirection(initial.direction);
      const hasPrices = initial.entry_price != null && initial.exit_price != null;
      setEntryMode(hasPrices ? 'prices' : 'manual');
      setEntry(initial.entry_price != null ? String(initial.entry_price) : '');
      setExit(initial.exit_price != null ? String(initial.exit_price) : '');
      setStop(initial.stop_loss != null ? String(initial.stop_loss) : '');
      setQty(String(initial.quantity));
      setCommission(String(initial.commission));
      setManualPnl(String(initial.pnl));
      setRiskPct(initial.risk_pct != null ? String(initial.risk_pct) : '');
      setProfit(initial.profit != null ? String(initial.profit) : String(initial.pnl));
      setProfitTouched(initial.profit != null && initial.profit !== initial.pnl);
      setStrategy(initial.strategy ?? '');
      setEmotion(initial.emotion_state ?? '');
      setRrManual(initial.stop_loss == null ? (initial.rr ?? '') : '');
      setNotes(initial.notes ?? '');
      setCheckedIds(new Set(initial.checked_rule_ids ?? []));
      setFollowedOverride(initial.rules_followed);
      setImage({ file: null, preview: initial.image_url, existingUrl: initial.image_url });
    } else {
      setDate(defaultDate ?? todayISO());
      setTime('');
      setSymbol('');
      setDirection('long');
      setEntryMode('prices');
      setEntry('');
      setExit('');
      setStop('');
      setQty('');
      setCommission(String(settings?.default_commission ?? 0));
      setManualPnl('');
      setRiskPct('');
      setProfit('');
      setProfitTouched(false);
      setStrategy('');
      setEmotion('');
      setRrManual('');
      setNotes('');
      setCheckedIds(new Set());
      setFollowedOverride(null);
      setImage(EMPTY_IMAGE);
    }
  }, [open, initial, defaultDate, settings?.default_commission]);

  // Previously used strategies for the autocomplete dropdown + the user's active rules checklist.
  useEffect(() => {
    if (!open) return;
    fetchStrategies().then(setSuggestions).catch(() => {});
    fetchRules(true).then(setActiveRules).catch(() => setActiveRules([]));
  }, [open]);

  const toggleRule = (id: number) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    // Ticking boxes returns the overall toggle to auto-suggest mode.
    setFollowedOverride(null);
  };

  // Auto-suggestion: "No" if any active rule checkbox is left unchecked.
  const autoFollowed = activeRules.length > 0 ? activeRules.every((r) => checkedIds.has(r.id)) : null;
  const effectiveFollowed = followedOverride !== null ? followedOverride : autoFollowed;
  const showRulesSection = activeRules.length > 0 || (initial != null && initial.rules_followed !== null);

  const acceptFile = (file: File | null | undefined) => {
    if (!file) return;
    if (!isAllowedImage(file)) {
      setError('Only PNG, JPG or WebP images are supported.');
      return;
    }
    setError(null);
    releaseObjectUrl();
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setImage((prev) => ({ ...prev, file, preview: url }));
  };

  // Paste-from-clipboard support while the modal is open.
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          acceptFile(item.getAsFile());
          e.preventDefault();
          return;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => () => releaseObjectUrl(), []);

  const netPreview = useMemo(() => {
    const q = Number(qty);
    const comm = Number(commission) || 0;
    if (entryMode === 'manual') {
      const v = Number(manualPnl);
      return Number.isFinite(v) && manualPnl !== '' ? roundMoney(v) : null;
    }
    const e = Number(entry), x = Number(exit);
    if (!Number.isFinite(e) || !Number.isFinite(x) || !Number.isFinite(q) || entry === '' || exit === '' || qty === '') return null;
    // Fixed-point: computed in cents so previews match stored values exactly.
    return netPnlFromPrices(e, x, q, direction, comm);
  }, [entryMode, entry, exit, qty, commission, manualPnl, direction]);

  // Profit auto-fills from Net P&L until the user overrides it manually.
  useEffect(() => {
    if (profitTouched) return;
    setProfit(netPreview === null ? '' : String(netPreview));
  }, [netPreview, profitTouched]);

  // Auto R:R when a stop-loss price is present: risk/share = |entry - stop|, reward/share = |exit - entry|.
  const autoRR = useMemo(() => {
    if (entryMode !== 'prices' || stop === '' || entry === '' || exit === '') return null;
    const e = Number(entry), s = Number(stop), x = Number(exit);
    if (!Number.isFinite(e) || !Number.isFinite(s) || !Number.isFinite(x)) return null;
    const risk = Math.abs(e - s);
    if (risk <= 0) return null;
    const reward = Math.abs(x - e);
    return `1:${(reward / risk).toFixed(2).replace(/\.?0+$/, '') || '0'}`;
  }, [entryMode, entry, exit, stop]);

  const filteredSuggestions = useMemo(() => {
    const q = strategy.trim().toLowerCase();
    return suggestions
      .filter((s) => s.toLowerCase() !== q && (!q || s.toLowerCase().includes(q)))
      .slice(0, 6);
  }, [suggestions, strategy]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!symbol.trim()) return setError('Symbol is required.');
    if (!date) return setError('Date is required.');
    const q = Number(qty);
    if (!Number.isFinite(q) || q <= 0) return setError('Quantity must be greater than 0.');
    const comm = Number(commission);
    if (!Number.isFinite(comm) || comm < 0) return setError('Commission must be zero or greater.');
    if (entryMode === 'prices') {
      if (entry === '' || exit === '' || !Number.isFinite(Number(entry)) || !Number.isFinite(Number(exit))) {
        return setError('Entry and exit prices are required.');
      }
      if (stop !== '' && (!Number.isFinite(Number(stop)) || Number(stop) < 0)) {
        return setError('Stop-loss must be a valid price.');
      }
    } else if (manualPnl === '' || !Number.isFinite(Number(manualPnl))) {
      return setError('Net P&L is required.');
    }
    if (netPreview === null) return setError('Could not calculate P&L — check your inputs.');
    if (riskPct !== '') {
      const r = Number(riskPct);
      if (!Number.isFinite(r) || r < 0 || r > 100) return setError('Risk % must be between 0 and 100.');
    }
    if (profit !== '' && !Number.isFinite(Number(profit))) {
      return setError('Profit must be a valid dollar amount.');
    }
    let rrValue: string | null = autoRR;
    if (!rrValue) {
      const normalized = normalizeRR(rrManual);
      if (normalized === undefined) return setError('R:R must look like "1:2.5" (or just "2.5").');
      rrValue = normalized;
    }

    if (!initial && !currentAccount) return setError('No trading account selected.');

    setSaving(true);
    try {
      // Upload the screenshot first (if a new one was attached).
      let imageUrl: string | null = image.preview ? image.existingUrl : null;
      if (image.file) {
        const prep = await prepareImageUpload(image.file);
        imageUrl = await uploadTradeImage(prep.fileName, prep.fileBase64, prep.contentType);
      }

      const payload = {
        trade_date: date,
        symbol: symbol.trim().toUpperCase(),
        direction,
        quantity: q,
        commission: comm,
        entry_time: time || null,
        notes: notes.trim() || null,
        entry_price: entryMode === 'prices' ? Number(entry) : null,
        exit_price: entryMode === 'prices' ? Number(exit) : null,
        stop_loss: entryMode === 'prices' && stop !== '' ? Number(stop) : null,
        pnl: netPreview,
        risk_pct: riskPct === '' ? null : Number(riskPct),
        profit: profit === '' ? null : Number(profit),
        strategy: strategy.trim() || null,
        rr: rrValue,
        image_url: imageUrl,
        rules_followed: showRulesSection ? effectiveFollowed : null,
        checked_rule_ids: [...checkedIds].filter((id) => activeRules.some((r) => r.id === id)),
        emotion_state: emotion || null,
      };

      if (initial) {
        await api('/trades', { method: 'PUT', body: JSON.stringify({ id: initial.id, ...payload }) });
      } else {
        await api('/trades', { method: 'POST', body: JSON.stringify({ ...payload, account_id: currentAccount!.id }) });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save trade.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = 'w-full rounded border border-edge/50 bg-canvas/70 px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-profit/50 focus:outline-none focus:ring-1 focus:ring-profit/30';
  const labelCls = 'mb-1 block text-[11px] font-medium uppercase tracking-wider text-faint';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-canvas/80 p-4 pt-8 backdrop-blur-sm sm:pt-6"
          onClick={onClose}
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.16 }}
            onSubmit={submit}
            onClick={(e) => e.stopPropagation()}
            className="mb-8 w-full max-w-xl rounded-lg border border-edge/50 bg-panel p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-ink">{initial ? 'Edit trade' : 'Log a trade'}</h2>
              <button type="button" onClick={onClose} className="rounded p-1.5 text-dim hover:bg-white/[0.05] hover:text-ink">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Date</label>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} required />
              </div>
              <div>
                <label className={labelCls}>Time <span className="normal-case text-faint/70">(optional)</span></label>
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Symbol</label>
                <input
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                  placeholder="AAPL"
                  className={`${inputCls} font-mono uppercase`}
                  maxLength={20}
                />
              </div>
              <div>
                <label className={labelCls}>Direction</label>
                <div className="flex rounded border border-edge/50 bg-canvas/70 p-0.5">
                  <button
                    type="button"
                    onClick={() => setDirection('long')}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-sm py-1.5 text-xs font-semibold transition-colors ${direction === 'long' ? 'bg-profit/15 text-profit' : 'text-faint hover:text-dim'}`}
                  >
                    <TrendingUp className="h-3.5 w-3.5" /> LONG
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirection('short')}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-sm py-1.5 text-xs font-semibold transition-colors ${direction === 'short' ? 'bg-loss/15 text-loss' : 'text-faint hover:text-dim'}`}
                  >
                    <TrendingDown className="h-3.5 w-3.5" /> SHORT
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <div className="flex rounded border border-edge/50 bg-canvas/70 p-0.5">
                {(['prices', 'manual'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEntryMode(m)}
                    className={`rounded-sm px-3 py-1 text-xs font-semibold transition-colors ${entryMode === m ? 'bg-white/[0.08] text-ink' : 'text-faint hover:text-dim'}`}
                  >
                    {m === 'prices' ? 'Entry / Exit prices' : 'Direct net P&L'}
                  </button>
                ))}
              </div>
            </div>

            {entryMode === 'prices' ? (
              <div className="mt-3 grid grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>Entry</label>
                  <input type="number" step="any" min="0" value={entry} onChange={(e) => setEntry(e.target.value)} placeholder="0.00" className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className={labelCls}>Exit</label>
                  <input type="number" step="any" min="0" value={exit} onChange={(e) => setExit(e.target.value)} placeholder="0.00" className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className={labelCls}>Stop-loss <span className="normal-case text-faint/70">(opt.)</span></label>
                  <input type="number" step="any" min="0" value={stop} onChange={(e) => setStop(e.target.value)} placeholder="0.00" className={`${inputCls} font-mono`} />
                </div>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Net P&L ($)</label>
                  <input type="number" step="any" value={manualPnl} onChange={(e) => setManualPnl(e.target.value)} placeholder="e.g. 250 or -120" className={`${inputCls} font-mono`} />
                </div>
              </div>
            )}

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className={labelCls}>Quantity</label>
                <input type="number" step="any" min="0" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="100" className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className={labelCls}>Commission</label>
                <input type="number" step="any" min="0" value={commission} onChange={(e) => setCommission(e.target.value)} className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className={labelCls}>Risk (%)</label>
                <input type="number" step="any" min="0" max="100" value={riskPct} onChange={(e) => setRiskPct(e.target.value)} placeholder="1.0" className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className={labelCls}>
                  R:R{' '}
                  {autoRR && <span className="rounded-sm bg-profit/15 px-1 py-px text-[9px] font-bold normal-case text-profit">auto</span>}
                </label>
                <input
                  value={autoRR ?? rrManual}
                  onChange={(e) => setRrManual(e.target.value)}
                  disabled={!!autoRR}
                  placeholder="1:2.5"
                  className={`${inputCls} font-mono ${autoRR ? 'opacity-70' : ''}`}
                  title={autoRR ? 'Calculated from entry, stop-loss and exit' : 'e.g. 1:2.5'}
                />
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className={labelCls}>Profit ($) <span className="normal-case text-faint/70">(auto from net P&L)</span></label>
                <input
                  type="number"
                  step="any"
                  value={profit}
                  onChange={(e) => { setProfit(e.target.value); setProfitTouched(true); }}
                  placeholder="0.00"
                  className={`${inputCls} font-mono ${profit !== '' ? pnlTone(Number(profit)) : ''}`}
                />
              </div>
              <div className="relative">
                <label className={labelCls}>Strategy</label>
                <input
                  value={strategy}
                  onChange={(e) => setStrategy(e.target.value)}
                  onFocus={() => setStrategyFocus(true)}
                  onBlur={() => setTimeout(() => setStrategyFocus(false), 120)}
                  placeholder="Breakout, FVG, Liquidity Sweep…"
                  className={inputCls}
                  maxLength={60}
                  autoComplete="off"
                />
                {strategyFocus && filteredSuggestions.length > 0 && (
                  <div className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded border border-edge/60 bg-panel2 shadow-2xl">
                    {filteredSuggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onMouseDown={(e) => { e.preventDefault(); setStrategy(s); setStrategyFocus(false); }}
                        className="block w-full px-3 py-1.5 text-left text-xs text-dim hover:bg-white/[0.06] hover:text-ink"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className={labelCls}>State <span className="normal-case text-faint/70">(emotion)</span></label>
                <select
                  value={emotion}
                  onChange={(e) => setEmotion(e.target.value)}
                  className={`${inputCls} cursor-pointer`}
                >
                  <option value="">{'—'} none {'—'}</option>
                  {EMOTIONS.map((e) => (
                    <option key={e} value={e}>{e}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Chart screenshot upload */}
            <div className="mt-3">
              <label className={labelCls}>Chart screenshot <span className="normal-case text-faint/70">(PNG / JPG / WebP · drag, click or paste)</span></label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => { acceptFile(e.target.files?.[0]); e.target.value = ''; }}
              />
              {image.preview ? (
                <div className="flex items-center gap-3 rounded border border-edge/50 bg-canvas/50 p-2.5">
                  <button
                    type="button"
                    onClick={() => setEnlarged(image.preview)}
                    className="group relative shrink-0 overflow-hidden rounded border border-edge/50"
                    title="Click to enlarge"
                  >
                    <img src={image.preview} alt="Chart screenshot preview" className="h-16 w-24 object-cover" />
                    <span className="absolute inset-0 flex items-center justify-center bg-canvas/60 opacity-0 transition-opacity group-hover:opacity-100">
                      <Maximize2 className="h-4 w-4 text-ink" />
                    </span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-ink">{image.file ? image.file.name : 'Attached screenshot'}</p>
                    <p className="text-[11px] text-faint">{image.file ? 'Will upload on save' : 'Stored with this trade'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded border border-edge/50 px-2.5 py-1.5 text-[11px] font-semibold text-dim hover:text-ink"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={() => { releaseObjectUrl(); setImage(EMPTY_IMAGE); }}
                    aria-label="Remove screenshot"
                    className="rounded p-1.5 text-faint hover:bg-loss/10 hover:text-loss"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => { e.preventDefault(); setDragging(false); acceptFile(e.dataTransfer.files?.[0]); }}
                  className={`flex w-full flex-col items-center gap-1.5 rounded border border-dashed px-4 py-5 transition-colors ${
                    dragging ? 'border-profit/70 bg-profit/[0.06]' : 'border-edge/60 bg-canvas/40 hover:border-profit/40 hover:bg-canvas/60'
                  }`}
                >
                  <ImagePlus className={`h-5 w-5 ${dragging ? 'text-profit' : 'text-faint'}`} />
                  <span className="text-xs font-medium text-dim">
                    {dragging ? 'Drop to attach' : 'Drop a chart screenshot, click to browse, or paste from clipboard'}
                  </span>
                </button>
              )}
            </div>

            <div className="mt-3">
              <label className={labelCls}>Notes <span className="normal-case text-faint/70">(optional)</span></label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Setup, mistakes, what you'd repeat…"
                className={`${inputCls} resize-none`}
              />
            </div>

            {/* Rule compliance checklist */}
            {showRulesSection && (
              <div className="mt-3 rounded border border-edge/40 bg-canvas/40 p-3">
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-faint">
                  <ScrollText className="h-3.5 w-3.5" /> Rule checklist
                </p>
                {activeRules.length > 0 ? (
                  <div className="space-y-1.5">
                    {activeRules.map((r) => (
                      <label key={r.id} className="flex cursor-pointer items-start gap-2.5 rounded px-1.5 py-1 hover:bg-white/[0.03]">
                        <input
                          type="checkbox"
                          checked={checkedIds.has(r.id)}
                          onChange={() => toggleRule(r.id)}
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer rounded-sm border-edge accent-[#2EBD85]"
                        />
                        <span className={`text-xs leading-snug ${checkedIds.has(r.id) ? 'text-ink' : 'text-dim'}`}>{r.text}</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-faint">No active rules right now — manage them on the Rules page.</p>
                )}
                <div className="mt-3 flex items-center justify-between border-t border-edge/30 pt-2.5">
                  <span className="text-xs font-medium text-dim">
                    Followed my rules?
                    {followedOverride === null && activeRules.length > 0 && (
                      <span className="ml-1.5 rounded-sm bg-white/[0.08] px-1 py-px text-[9px] font-bold uppercase text-faint">auto</span>
                    )}
                  </span>
                  <div className="flex rounded border border-edge/50 bg-canvas/70 p-0.5">
                    <button
                      type="button"
                      onClick={() => setFollowedOverride(true)}
                      className={`rounded-sm px-3 py-1 text-xs font-bold transition-colors ${
                        effectiveFollowed === true ? 'bg-profit/15 text-profit' : 'text-faint hover:text-dim'
                      }`}
                    >
                      YES
                    </button>
                    <button
                      type="button"
                      onClick={() => setFollowedOverride(false)}
                      className={`rounded-sm px-3 py-1 text-xs font-bold transition-colors ${
                        effectiveFollowed === false ? 'bg-loss/15 text-loss' : 'text-faint hover:text-dim'
                      }`}
                    >
                      NO
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 flex items-center justify-between rounded border border-edge/40 bg-canvas/50 px-4 py-3">
              <span className="text-xs font-medium uppercase tracking-wider text-faint">Net P&L</span>
              <span className={`font-mono text-lg font-bold ${netPreview === null ? 'text-faint' : pnlTone(netPreview)}`}>
                {netPreview === null ? '—' : fmtMoney(netPreview)}
              </span>
            </div>

            {error && <p className="mt-3 rounded border border-loss/30 bg-loss/10 px-3 py-2 text-xs text-loss">{error}</p>}

            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded border border-edge/50 px-4 py-2 text-sm font-medium text-dim hover:bg-white/[0.04] hover:text-ink">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-2 rounded bg-profit px-4 py-2 text-sm font-bold text-[var(--btn-ink)] hover:brightness-110 disabled:opacity-60"
              >
                {saving && <Spinner className="h-3.5 w-3.5 text-[var(--btn-ink)]" />}
                {saving ? (image.file ? 'Uploading…' : 'Saving…') : initial ? 'Save changes' : 'Add trade'}
              </button>
            </div>
          </motion.form>

          <Lightbox url={enlarged} onClose={() => setEnlarged(null)} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
