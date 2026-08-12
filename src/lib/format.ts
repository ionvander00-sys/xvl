export type DisplayMode = 'usd' | 'pct';

export function fmtMoney(v: number, decimals = 2): string {
  const sign = v < 0 ? '-' : '';
  return `${sign}$${Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function fmtSignedMoney(v: number, decimals = 2): string {
  return (v > 0 ? '+' : '') + fmtMoney(v, decimals);
}

export function fmtCompactMoney(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}$${(abs / 1000).toFixed(0)}K`;
  if (abs >= 10000) return `${sign}$${(abs / 1000).toFixed(1)}K`;
  if (abs >= 1000) return `${sign}$${abs.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  if (abs === 0) return '$0';
  return `${sign}$${abs.toFixed(abs >= 100 ? 0 : 1)}`;
}

export function fmtPct(v: number, decimals = 1): string {
  return `${v.toFixed(decimals)}%`;
}

export function fmtPnl(v: number, mode: DisplayMode, balance: number, compact = false): string {
  if (mode === 'pct') {
    const base = balance > 0 ? balance : 10000;
    const p = (v / base) * 100;
    return `${p > 0 ? '+' : ''}${p.toFixed(2)}%`;
  }
  return compact ? fmtCompactMoney(v) : fmtMoney(v);
}

export function pnlTone(v: number): string {
  return v > 0 ? 'text-profit' : v < 0 ? 'text-loss' : 'text-dim';
}
