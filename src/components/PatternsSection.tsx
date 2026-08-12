import { useMemo } from 'react';
import { Flame, Repeat, Brain, ShieldX, TrendingUp } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Trade } from '../lib/types';
import { fmtMoney, fmtPct, pnlTone } from '../lib/format';
import { Card } from './ui';

function PatternCard({ icon, title, headline, tone, detail }: {
  icon: ReactNode;
  title: string;
  headline: string;
  tone: string;
  detail: string;
}) {
  return (
    <Card className="p-4">
      <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-faint">{icon} {title}</p>
      <p className={`mt-1.5 font-mono text-lg font-bold ${tone}`}>{headline}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-dim">{detail}</p>
    </Card>
  );
}

/**
 * Rule-based behavioral patterns computed from the trades in the current
 * analytics range: revenge trading, overtrading, emotion-outcome correlation,
 * rule-breaking clusters and risk drift after losses.
 */
export default function PatternsSection({ trades }: { trades: Trade[] }) {
  const patterns = useMemo(() => {
    // -- group per day, sorted chronologically within the day
    const byDay = new Map<string, Trade[]>();
    for (const t of trades) {
      const arr = byDay.get(t.trade_date) ?? [];
      arr.push(t);
      byDay.set(t.trade_date, arr);
    }
    for (const arr of byDay.values()) {
      arr.sort((a, b) => (a.entry_time ?? '99:99').localeCompare(b.entry_time ?? '99:99') || a.id - b.id);
    }

    // Revenge trading: trades taken right after a loss on the same day, plus explicit Revenge tags.
    let afterLossCount = 0, afterLossPnl = 0;
    let riskAfterLossSum = 0, riskAfterLossN = 0;
    for (const arr of byDay.values()) {
      for (let i = 1; i < arr.length; i++) {
        if (arr[i - 1].pnl < 0) {
          afterLossCount++;
          afterLossPnl += arr[i].pnl;
          if (arr[i].risk_pct != null) { riskAfterLossSum += arr[i].risk_pct as number; riskAfterLossN++; }
        }
      }
    }
    const revengeTagged = trades.filter((t) => t.emotion_state === 'Revenge' || t.emotion_state === 'Tilted');
    const revengeTaggedPnl = revengeTagged.reduce((s, t) => s + t.pnl, 0);

    // Overtrading: days with well-above-average trade counts.
    const dayCounts = [...byDay.values()].map((a) => a.length);
    const avgPerDay = dayCounts.length ? dayCounts.reduce((s, n) => s + n, 0) / dayCounts.length : 0;
    const threshold = Math.max(5, Math.ceil(avgPerDay * 1.75));
    const heavyDays = [...byDay.values()].filter((a) => a.length >= threshold);
    const heavyPnl = heavyDays.reduce((s, a) => s + a.reduce((x, t) => x + t.pnl, 0), 0);
    const normalDays = [...byDay.values()].filter((a) => a.length < threshold);
    const normalAvg = normalDays.length ? normalDays.reduce((s, a) => s + a.reduce((x, t) => x + t.pnl, 0), 0) / normalDays.length : 0;

    // Emotion ↔ outcome correlation.
    const emoAgg = new Map<string, { count: number; wins: number; losses: number; pnl: number }>();
    for (const t of trades) {
      if (!t.emotion_state) continue;
      const e = emoAgg.get(t.emotion_state) ?? { count: 0, wins: 0, losses: 0, pnl: 0 };
      e.count++;
      if (t.pnl > 0) e.wins++;
      else if (t.pnl < 0) e.losses++;
      e.pnl += t.pnl;
      emoAgg.set(t.emotion_state, e);
    }
    const emotions = [...emoAgg.entries()]
      .map(([name, e]) => ({
        name,
        count: e.count,
        winRate: e.wins + e.losses > 0 ? (e.wins / (e.wins + e.losses)) * 100 : 0,
        avg: e.pnl / e.count,
      }))
      .sort((a, b) => b.count - a.count);

    // Rule-breaking clusters: days with 2+ rule-breaking trades.
    const clusterDays = [...byDay.values()].filter((a) => a.filter((t) => t.rules_followed === false).length >= 2);
    const clusterPnl = clusterDays.reduce((s, a) => s + a.reduce((x, t) => x + t.pnl, 0), 0);

    // Risk drift: avg risk% right after a loss vs baseline.
    const riskTrades = trades.filter((t) => t.risk_pct != null);
    const baselineRisk = riskTrades.length ? riskTrades.reduce((s, t) => s + (t.risk_pct as number), 0) / riskTrades.length : 0;
    const afterLossRisk = riskAfterLossN > 0 ? riskAfterLossSum / riskAfterLossN : null;

    return {
      afterLossCount, afterLossPnl, revengeTagged: revengeTagged.length, revengeTaggedPnl,
      heavyDayCount: heavyDays.length, heavyPnl, normalAvg, threshold,
      emotions,
      clusterDayCount: clusterDays.length, clusterPnl,
      baselineRisk, afterLossRisk, riskTracked: riskTrades.length,
    };
  }, [trades]);

  if (trades.length === 0) return null;

  const p = patterns;
  const hasAny = p.afterLossCount > 0 || p.revengeTagged > 0 || p.heavyDayCount > 0 || p.emotions.length > 0 || p.clusterDayCount > 0 || p.afterLossRisk !== null;

  return (
    <div className="mt-4">
      <h2 className="font-display text-sm font-bold uppercase tracking-wider text-dim">Patterns</h2>
      {!hasAny ? (
        <Card className="mt-2 p-5 text-center">
          <p className="text-sm font-semibold text-ink">Not enough tagged data yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-dim">
            Tag emotions, risk % and rule compliance when logging trades and XVL will surface revenge trading, overtrading, emotion-outcome and risk-drift patterns here.
          </p>
        </Card>
      ) : (
        <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(p.afterLossCount > 0 || p.revengeTagged > 0) && (
            <PatternCard
              icon={<Flame className="h-3.5 w-3.5" />}
              title="Revenge trading"
              headline={`${p.afterLossCount + p.revengeTagged > 0 ? fmtMoney(p.afterLossPnl + p.revengeTaggedPnl, 0) : '—'}`}
              tone={pnlTone(p.afterLossPnl + p.revengeTaggedPnl)}
              detail={`${p.afterLossCount} trade${p.afterLossCount === 1 ? '' : 's'} taken straight after a loss${p.revengeTagged > 0 ? ` + ${p.revengeTagged} tagged Revenge/Tilted` : ''}. Combined P&L shown.`}
            />
          )}
          {p.heavyDayCount > 0 && (
            <PatternCard
              icon={<Repeat className="h-3.5 w-3.5" />}
              title="Overtrading days"
              headline={`${p.heavyDayCount} day${p.heavyDayCount === 1 ? '' : 's'} · ${fmtMoney(p.heavyPnl, 0)}`}
              tone={pnlTone(p.heavyPnl)}
              detail={`Days with ${p.threshold}+ trades. Normal days average ${fmtMoney(p.normalAvg, 0)} — compare how heavy days stack up.`}
            />
          )}
          {p.emotions.length > 0 && (
            <Card className="p-4">
              <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-faint"><Brain className="h-3.5 w-3.5" /> Emotion {'↔'} outcome</p>
              <div className="mt-2 space-y-1.5">
                {p.emotions.slice(0, 4).map((e) => (
                  <div key={e.name} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink">{e.name} <span className="font-normal text-faint">{'×'}{e.count}</span></span>
                    <span className="font-mono text-dim">{fmtPct(e.winRate, 0)} WR {'·'} <span className={pnlTone(e.avg)}>{fmtMoney(e.avg, 0)}/trade</span></span>
                  </div>
                ))}
              </div>
            </Card>
          )}
          {p.clusterDayCount > 0 && (
            <PatternCard
              icon={<ShieldX className="h-3.5 w-3.5" />}
              title="Rule-breaking clusters"
              headline={`${p.clusterDayCount} day${p.clusterDayCount === 1 ? '' : 's'} · ${fmtMoney(p.clusterPnl, 0)}`}
              tone={pnlTone(p.clusterPnl)}
              detail="Days with 2+ rule-breaking trades. Broken discipline tends to compound within a session."
            />
          )}
          {p.afterLossRisk !== null && p.riskTracked >= 5 && (
            <PatternCard
              icon={<TrendingUp className="h-3.5 w-3.5" />}
              title="Risk drift after losses"
              headline={`${p.afterLossRisk.toFixed(2)}% vs ${p.baselineRisk.toFixed(2)}%`}
              tone={p.afterLossRisk > p.baselineRisk * 1.15 ? 'text-loss' : 'text-profit'}
              detail={p.afterLossRisk > p.baselineRisk * 1.15
                ? 'You size UP right after losing — a classic tilt signature. Watch it.'
                : 'Risk per trade stays steady after losses. Good discipline.'}
            />
          )}
        </div>
      )}
    </div>
  );
}
