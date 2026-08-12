import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Landmark, AlertTriangle, ShieldCheck } from 'lucide-react';
import { fetchAccountStatus } from '../lib/api';
import type { TradingAccount, PropStats } from '../lib/types';
import CountUp from './CountUp';
import { useAccounts } from '../contexts/AccountContext';
import { fmtMoney, pnlTone } from '../lib/format';
import { todayISO } from '../lib/dates';
import { Card, SkeletonBlock } from './ui';

const WARN = '#F0B429';
const TYPE_LABEL: Record<string, string> = { evaluation: 'Evaluation', funded: 'Funded', personal: 'Personal' };

function LimitBar({ label, used, limit, fillGood = false, sub }: {
  label: string;
  used: number; // amount consumed toward the limit/target (>= 0)
  limit: number;
  fillGood?: boolean; // true => filling the bar is good (profit target)
  sub?: string;
}) {
  const pct = limit > 0 ? Math.min(100, Math.max(0, (used / limit) * 100)) : 0;
  const breached = limit > 0 && used >= limit;
  const approaching = !breached && limit > 0 && pct >= 80;
  const color = fillGood
    ? 'rgb(var(--glow-rgb))'
    : breached ? 'var(--color-loss)' : approaching ? WARN : 'var(--color-dim)';
  const fill = fillGood
    ? 'var(--grad-accent)'
    : breached ? 'var(--grad-loss)' : 'none';

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-faint">{label}</span>
        <span className="font-mono text-[11px] font-semibold text-dim">
          {fmtMoney(used, 0)} <span className="text-faint">/ {fmtMoney(limit, 0)}</span>
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-sm bg-white/[0.06]">
        <div
          className="h-full rounded-sm transition-all duration-500"
          style={{
            width: `${pct}%`,
            backgroundColor: color,
            backgroundImage: fill,
            boxShadow: pct > 0 ? `0 0 8px ${color}` : undefined,
          }}
        />
      </div>
      <div className="mt-0.5 flex items-center justify-between">
        <span className="text-[10px] text-faint">{sub}</span>
        {!fillGood && breached && (
          <span className="flex items-center gap-1 text-[10px] font-bold text-loss"><AlertTriangle className="h-3 w-3" /> Limit breached</span>
        )}
        {!fillGood && approaching && (
          <span className="flex items-center gap-1 text-[10px] font-bold" style={{ color: WARN }}><AlertTriangle className="h-3 w-3" /> Approaching limit</span>
        )}
        {fillGood && pct >= 100 && (
          <span className="flex items-center gap-1 text-[10px] font-bold text-profit"><ShieldCheck className="h-3 w-3" /> Target hit</span>
        )}
      </div>
    </div>
  );
}

export default function PropStatusWidget({ refreshKey = 0 }: { refreshKey?: number }) {
  const { currentAccount } = useAccounts();
  const [account, setAccount] = useState<TradingAccount | null>(null);
  const [stats, setStats] = useState<PropStats | null>(null);
  const [loading, setLoading] = useState(true);

  const accountId = currentAccount?.id;

  const load = useCallback(async () => {
    if (!accountId) return;
    try {
      const data = await fetchAccountStatus(accountId, todayISO());
      setAccount(data.account);
      setStats(data.stats);
    } catch (err) {
      console.error('Failed to load account status:', err);
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => { setLoading(true); load(); }, [load, refreshKey]);

  if (!accountId) return null;
  if (loading) return <SkeletonBlock className="h-40" />;
  if (!account || !stats) return null;

  const hasLimits = account.profit_target > 0 || account.max_drawdown > 0 || account.max_daily_loss > 0;
  const profitProgress = Math.max(0, stats.netPnl);
  const dailyLossUsed = Math.max(0, -stats.todayPnl);

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Landmark className="h-4 w-4 text-profit" /> <span className="truncate">{account.name}</span>
        </p>
        <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
          account.account_type === 'funded' ? 'bg-profit/15 text-profit' : 'bg-white/[0.08] text-dim'
        }`}>
          {TYPE_LABEL[account.account_type] ?? account.account_type}
        </span>
      </div>

      <div className="mt-2 flex items-baseline justify-between">
        <span className="text-[11px] font-medium uppercase tracking-wider text-faint">Current balance</span>
        <span className="font-mono text-xl font-bold text-ink">
          <CountUp value={stats.currentBalance} format={(v) => fmtMoney(v)} />
        </span>
      </div>
      <div className="flex items-baseline justify-between">
        <span className="text-[10px] text-faint">Started at {fmtMoney(account.starting_balance, 0)}</span>
        <span className={`font-mono text-[11px] font-semibold ${pnlTone(stats.netPnl)}`}>
          {stats.netPnl >= 0 ? '+' : ''}{fmtMoney(stats.netPnl, 0)} total
        </span>
      </div>

      {hasLimits && (
        <div className="mt-3 space-y-3">
          {account.profit_target > 0 && (
            <LimitBar
              label="Profit target"
              used={profitProgress}
              limit={account.profit_target}
              fillGood
              sub={`${Math.min(100, Math.max(0, (profitProgress / account.profit_target) * 100)).toFixed(0)}% of target`}
            />
          )}
          {account.max_drawdown > 0 && (
            <LimitBar
              label="Max drawdown"
              used={stats.drawdownUsed}
              limit={account.max_drawdown}
              sub={`Peak equity ${fmtMoney(stats.peakEquity, 0)}`}
            />
          )}
          {account.max_daily_loss > 0 && (
            <LimitBar
              label="Daily loss limit"
              used={dailyLossUsed}
              limit={account.max_daily_loss}
              sub={`Today's P&L: ${stats.todayPnl >= 0 ? '+' : ''}${fmtMoney(stats.todayPnl, 0)}`}
            />
          )}
        </div>
      )}

      <Link to="/app/settings" className="mt-3 block text-right text-[11px] font-medium text-faint hover:text-profit">
        Edit account settings {'→'}
      </Link>
    </Card>
  );
}
