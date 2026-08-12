import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { createAccount, updateAccount } from '../lib/api';
import type { TradingAccount, AccountType } from '../lib/types';
import { useAccounts } from '../contexts/AccountContext';
import { Spinner } from './ui';

const TYPES: { id: AccountType; label: string }[] = [
  { id: 'evaluation', label: 'Evaluation' },
  { id: 'funded', label: 'Funded' },
  { id: 'personal', label: 'Personal' },
];

export default function AccountModal({ open, onClose, initial = null }: {
  open: boolean;
  onClose: () => void;
  initial?: TradingAccount | null; // null = create
}) {
  const { refresh, selectAccount } = useAccounts();
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('evaluation');
  const [startBal, setStartBal] = useState('');
  const [target, setTarget] = useState('');
  const [daily, setDaily] = useState('');
  const [dd, setDD] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);
    if (initial) {
      setName(initial.name);
      setType(initial.account_type);
      setStartBal(String(initial.starting_balance));
      setTarget(initial.profit_target ? String(initial.profit_target) : '');
      setDaily(initial.max_daily_loss ? String(initial.max_daily_loss) : '');
      setDD(initial.max_drawdown ? String(initial.max_drawdown) : '');
    } else {
      setName('');
      setType('evaluation');
      setStartBal('');
      setTarget('');
      setDaily('');
      setDD('');
    }
  }, [open, initial]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError('Account name is required.');
    const nums: Record<string, number> = {};
    for (const [key, val, label] of [
      ['starting_balance', startBal, 'Starting balance'],
      ['profit_target', target, 'Profit target'],
      ['max_daily_loss', daily, 'Max daily loss'],
      ['max_drawdown', dd, 'Max drawdown'],
    ] as const) {
      const n = val === '' ? 0 : Number(val);
      if (!Number.isFinite(n) || n < 0) return setError(`${label} must be zero or greater.`);
      nums[key] = n;
    }
    if (!initial && nums.starting_balance <= 0) return setError('Starting balance is required.');

    setSaving(true);
    try {
      if (initial) {
        await updateAccount(initial.id, { name: name.trim(), account_type: type, ...nums });
      } else {
        const created = await createAccount({ name: name.trim(), account_type: type, ...nums });
        selectAccount(created.id);
      }
      await refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save account.');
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
          className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-canvas/80 p-4 pt-14 backdrop-blur-sm sm:items-center sm:pt-4"
          onClick={onClose}
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.16 }}
            onSubmit={submit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg border border-edge/50 bg-panel p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-ink">{initial ? 'Edit trading account' : 'Add trading account'}</h2>
              <button type="button" onClick={onClose} className="rounded p-1.5 text-dim hover:bg-white/[0.05] hover:text-ink">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className={labelCls}>Account name</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder='e.g. "Apex 50K Eval" or "Personal Live"' className={inputCls} maxLength={60} autoFocus />
            </div>

            <div className="mt-3">
              <label className={labelCls}>Account type</label>
              <div className="flex rounded border border-edge/50 bg-canvas/70 p-0.5">
                {TYPES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setType(t.id)}
                    className={`flex-1 rounded-sm py-1.5 text-xs font-bold transition-colors ${type === t.id ? 'bg-profit/15 text-profit' : 'text-faint hover:text-dim'}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Starting balance ($)</label>
                <input type="number" step="any" min="0" value={startBal} onChange={(e) => setStartBal(e.target.value)} placeholder="50000" className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className={labelCls}>Profit target ($)</label>
                <input type="number" step="any" min="0" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="0 = none" className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className={labelCls}>Max daily loss ($)</label>
                <input type="number" step="any" min="0" value={daily} onChange={(e) => setDaily(e.target.value)} placeholder="0 = none" className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className={labelCls}>Max drawdown ($)</label>
                <input type="number" step="any" min="0" value={dd} onChange={(e) => setDD(e.target.value)} placeholder="0 = none" className={`${inputCls} font-mono`} />
              </div>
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
                {initial ? 'Save changes' : 'Create account'}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
