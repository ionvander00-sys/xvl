import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Plus, Check, Settings2, Landmark } from 'lucide-react';
import { useAccounts } from '../contexts/AccountContext';
import { fmtMoney, pnlTone } from '../lib/format';
import AccountModal from './AccountModal';

const TYPE_LABEL: Record<string, string> = { evaluation: 'Eval', funded: 'Funded', personal: 'Personal' };

/**
 * Compact always-visible account selector (like a session widget):
 * account name on top, live balance underneath, dropdown to switch.
 */
export default function AccountSwitcher({ compact = false }: { compact?: boolean }) {
  const { activeAccounts, currentAccount, selectAccount, loading } = useAccounts();
  const [open, setOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  if (loading && !currentAccount) {
    return <div className="h-10 w-36 animate-pulse rounded bg-white/[0.05]" />;
  }
  if (!currentAccount) return null;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex w-full items-center gap-2 rounded border px-2.5 py-1.5 text-left transition-colors ${
          open ? 'border-profit/40 bg-profit/[0.06] nav-glow' : 'border-edge/50 bg-canvas/60 hover:border-edge'
        }`}
      >
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-profit/12 text-profit">
          <Landmark className="h-3.5 w-3.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-bold leading-tight text-ink">{currentAccount.name}</span>
          <span className={`block font-mono text-[11px] font-semibold leading-tight ${pnlTone(currentAccount.net_pnl)}`}>
            {fmtMoney(currentAccount.current_balance, 0)}
          </span>
        </span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-faint transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
            role="listbox"
            className={`absolute z-50 mt-1.5 w-64 overflow-hidden rounded-md border border-edge/60 bg-panel shadow-2xl ${compact ? 'right-0' : 'left-0'}`}
          >
            <p className="border-b border-edge/40 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-faint">
              Trading accounts
            </p>
            <div className="max-h-64 overflow-y-auto">
              {activeAccounts.map((a) => (
                <button
                  key={a.id}
                  role="option"
                  aria-selected={a.id === currentAccount.id}
                  onClick={() => { selectAccount(a.id); setOpen(false); }}
                  className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-white/[0.04] ${
                    a.id === currentAccount.id ? 'bg-profit/[0.07]' : ''
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-ink">{a.name}</span>
                      <span className="shrink-0 rounded bg-white/[0.07] px-1 py-px text-[9px] font-bold uppercase tracking-wider text-faint">
                        {TYPE_LABEL[a.account_type] ?? a.account_type}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`font-mono text-[11px] font-semibold ${pnlTone(a.net_pnl)}`}>{fmtMoney(a.current_balance, 0)}</span>
                      <span className="text-[10px] text-faint">{a.trade_count} trades</span>
                    </span>
                  </span>
                  {a.id === currentAccount.id && <Check className="h-3.5 w-3.5 shrink-0 text-profit" />}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 border-t border-edge/40 p-1.5">
              <button
                onClick={() => { setOpen(false); setModalOpen(true); }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-semibold text-profit hover:bg-profit/10"
              >
                <Plus className="h-3.5 w-3.5" /> Add account
              </button>
              <Link
                to="/app/settings"
                onClick={() => setOpen(false)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-semibold text-dim hover:bg-white/[0.05] hover:text-ink"
              >
                <Settings2 className="h-3.5 w-3.5" /> Manage
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AccountModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  );
}
