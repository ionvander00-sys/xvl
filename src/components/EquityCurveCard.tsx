import { useCallback, useEffect, useState } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine } from 'recharts';
import { Activity } from 'lucide-react';
import { api } from '../lib/api';
import { useAccounts } from '../contexts/AccountContext';
import { fmtMoney, fmtCompactMoney, pnlTone } from '../lib/format';
import { fmtDateShort } from '../lib/dates';
import ChartTip from './ChartTip';
import { Card, SkeletonBlock } from './ui';

interface Pt {
  label: string; // 'Start' or YYYY-MM-DD
  bal: number;
}

/**
 * Continuous account-balance line across the ENTIRE history of the currently
 * selected trading account: starting balance + cumulative net P&L after every
 * trade, in chronological order (not per-day like the Running P&L chart).
 */
export default function EquityCurveCard({ compact = false, refreshKey = 0 }: { compact?: boolean; refreshKey?: number }) {
  const { currentAccount } = useAccounts();
  const [data, setData] = useState<Pt[] | null>(null);
  const [start, setStart] = useState(0);
  const [error, setError] = useState(false);

  const accountId = currentAccount?.id;
  const startingBalance = currentAccount?.starting_balance ?? 0;

  const load = useCallback(async () => {
    if (!accountId) return;
    try {
      const eq = await api<{ points: { trade_date: string; pnl: number | string }[] }>(`/trades?facet=equity&account_id=${accountId}`);
      // Exact fixed-point balance walk in integer cents (no float drift).
      let runC = Math.round(startingBalance * 100);
      const pts: Pt[] = [{ label: 'Start', bal: runC / 100 }];
      for (const p of eq.points) {
        runC += Math.round((Number(p.pnl) || 0) * 100);
        pts.push({ label: p.trade_date, bal: runC / 100 });
      }
      setStart(startingBalance);
      setData(pts);
      setError(false);
    } catch (err) {
      console.error('Failed to load equity curve:', err);
      setError(true);
      setData([]);
    }
  }, [accountId, startingBalance]);

  useEffect(() => { load(); }, [load, refreshKey]);

  if (!accountId || data === null) return <SkeletonBlock className={compact ? 'h-44' : 'h-72'} />;

  const last = data.length ? data[data.length - 1].bal : start;
  const up = last >= start;
  const color = up ? 'rgb(var(--glow-rgb))' : 'var(--color-loss)';
  const gradColor = up ? '#2EBD85' : '#E11D48';
  const hasTrades = data.length > 1;

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-faint">
          <Activity className="h-3.5 w-3.5" /> Equity curve {'·'} {currentAccount?.name}
        </p>
        {hasTrades && (
          <span className={`font-mono text-sm font-bold ${pnlTone(last - start)}`}>{fmtMoney(last)}</span>
        )}
      </div>
      {error ? (
        <p className="py-8 text-center text-xs text-loss">Could not load equity data.</p>
      ) : !hasTrades ? (
        <p className="py-8 text-center text-xs text-faint">
          No trades yet {'—'} this account's equity curve will grow from {fmtMoney(start, 0)} as you log trades.
        </p>
      ) : (
        <ResponsiveContainer width="100%" height={compact ? 150 : 260}>
          <AreaChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={`eqCurve-${compact ? 'c' : 'f'}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={gradColor} stopOpacity={0.3} />
                <stop offset="100%" stopColor={gradColor} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(139,150,194,0.08)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: 'var(--color-faint)', fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              minTickGap={compact ? 50 : 40}
              tickFormatter={(v: string) => (v === 'Start' ? '' : fmtDateShort(v))}
            />
            <YAxis
              tick={{ fill: 'var(--color-faint)', fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => fmtCompactMoney(v)}
              width={compact ? 46 : 58}
              domain={['auto', 'auto']}
            />
            <Tooltip
              content={
                <ChartTip
                  formatter={(v: number) => fmtMoney(v)}
                  labelFormatter={(l: string) => (l === 'Start' ? 'Starting balance' : fmtDateShort(l))}
                />
              }
              cursor={{ stroke: 'rgba(139,150,194,0.25)' }}
            />
            <ReferenceLine y={start} stroke="rgba(139,150,194,0.35)" strokeDasharray="4 4" />
            <Area type="monotone" dataKey="bal" stroke={color} strokeWidth={2} fill={`url(#eqCurve-${compact ? 'c' : 'f'})`} dot={false} activeDot={{ r: 3 }} />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </Card>
  );
}
