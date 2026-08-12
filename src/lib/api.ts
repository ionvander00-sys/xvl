import supabase from './supabase';
import type { Trade, UserSettings, Rule, TradingAccount, PropStats } from './types';

/**
 * Small read-through cache for GET requests.
 *
 * Expensive views (Analytics, Patterns, calendar month loads, equity feeds)
 * hit the same endpoints repeatedly when switching accounts/months back and
 * forth. GETs are cached briefly and the WHOLE cache is invalidated on any
 * mutation, so displayed numbers can never drift from source data.
 */
const CACHE_TTL_MS = 30_000;
const getCache = new Map<string, { at: number; body: unknown }>();

function cacheGet(key: string): unknown | undefined {
  const hit = getCache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    getCache.delete(key);
    return undefined;
  }
  return hit.body;
}

export function clearApiCache() {
  getCache.clear();
}

export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const isGet = method === 'GET';

  if (isGet) {
    const cached = cacheGet(path);
    if (cached !== undefined) return cached as T;
  } else {
    // Any mutation invalidates all cached reads (trades affect balances,
    // analytics, reviews, account aggregates — safest to drop everything).
    clearApiCache();
  }

  const { data: { session } } = await supabase.auth.getSession();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (session) headers.Authorization = `Bearer ${session.access_token}`;

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...options,
      headers: { ...headers, ...(options.headers as Record<string, string> | undefined) },
    });
  } catch {
    throw new Error('Network error — check your connection and try again.');
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error((body && (body as { error?: string }).error) || `Request failed (${res.status})`);
  }
  if (isGet) getCache.set(path, { at: Date.now(), body });
  return body as T;
}

/* PostgREST can serialize numerics as strings; normalize once at the boundary. */
export function normalizeTrade(t: Record<string, unknown>): Trade {
  return {
    ...(t as unknown as Trade),
    account_id: t.account_id == null ? null : Number(t.account_id),
    entry_price: t.entry_price == null ? null : Number(t.entry_price),
    exit_price: t.exit_price == null ? null : Number(t.exit_price),
    quantity: Number(t.quantity),
    commission: Number(t.commission ?? 0),
    pnl: Number(t.pnl),
    risk_pct: t.risk_pct == null ? null : Number(t.risk_pct),
    profit: t.profit == null ? null : Number(t.profit),
    stop_loss: t.stop_loss == null ? null : Number(t.stop_loss),
    image_url: (t.image_url as string) ?? null,
    strategy: (t.strategy as string) ?? null,
    rr: (t.rr as string) ?? null,
    rules_followed: t.rules_followed == null ? null : Boolean(t.rules_followed),
    checked_rule_ids: Array.isArray(t.checked_rule_ids) ? (t.checked_rule_ids as number[]) : [],
    emotion_state: (t.emotion_state as string) ?? null,
  };
}

export function normalizeSettings(s: Record<string, unknown>): UserSettings {
  return {
    ...(s as unknown as UserSettings),
    starting_balance: Number(s.starting_balance ?? 10000),
    default_commission: Number(s.default_commission ?? 0),
    theme: s.theme === 'slate' ? 'slate' : 'original',
    dismissed_2fa_prompt: Boolean(s.dismissed_2fa_prompt),
  };
}

export function normalizeAccount(a: Record<string, unknown>): TradingAccount {
  return {
    ...(a as unknown as TradingAccount),
    starting_balance: Number(a.starting_balance ?? 0),
    profit_target: Number(a.profit_target ?? 0),
    max_daily_loss: Number(a.max_daily_loss ?? 0),
    max_drawdown: Number(a.max_drawdown ?? 0),
    archived: Boolean(a.archived),
    net_pnl: Number(a.net_pnl ?? 0),
    trade_count: Number(a.trade_count ?? 0),
    current_balance: Number(a.current_balance ?? a.starting_balance ?? 0),
  };
}

export interface TradesResponse {
  trades: Trade[];
  total: number;
}

export async function fetchTrades(params: Record<string, string | number | undefined>): Promise<TradesResponse> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  }
  const data = await api<{ trades: Record<string, unknown>[]; total: number }>(`/trades?${qs.toString()}`);
  return { trades: data.trades.map(normalizeTrade), total: data.total };
}

export async function fetchStrategies(): Promise<string[]> {
  const data = await api<{ strategies: string[] }>('/trades?facet=strategies');
  return data.strategies ?? [];
}

export async function uploadTradeImage(fileName: string, fileBase64: string, contentType: string): Promise<string> {
  const data = await api<{ url: string }>('/upload', {
    method: 'POST',
    body: JSON.stringify({ fileName, fileBase64, contentType }),
  });
  return data.url;
}

/* ---- Rules ---- */

export async function fetchRules(activeOnly = false): Promise<Rule[]> {
  const data = await api<{ rules: Rule[] }>(`/rules${activeOnly ? '?active=1' : ''}`);
  return data.rules ?? [];
}

export async function createRule(text: string): Promise<Rule> {
  return api<Rule>('/rules', { method: 'POST', body: JSON.stringify({ text }) });
}

export async function updateRule(id: number, patch: { text?: string; is_active?: boolean }): Promise<Rule> {
  return api<Rule>('/rules', { method: 'PUT', body: JSON.stringify({ id, ...patch }) });
}

export async function deleteRule(id: number): Promise<void> {
  await api('/rules', { method: 'DELETE', body: JSON.stringify({ id }) });
}

/* ---- Trading accounts ---- */

export async function fetchAccounts(): Promise<TradingAccount[]> {
  const data = await api<{ accounts: Record<string, unknown>[] }>('/accounts');
  return (data.accounts ?? []).map(normalizeAccount);
}

export async function createAccount(patch: Partial<TradingAccount>): Promise<TradingAccount> {
  const data = await api<Record<string, unknown>>('/accounts', { method: 'POST', body: JSON.stringify(patch) });
  return normalizeAccount(data);
}

export async function updateAccount(id: number, patch: Partial<TradingAccount>): Promise<void> {
  await api('/accounts', { method: 'PUT', body: JSON.stringify({ id, ...patch }) });
}

export async function deleteAccount(id: number): Promise<void> {
  await api('/accounts', { method: 'DELETE', body: JSON.stringify({ id }) });
}

export async function fetchAccountStatus(accountId: number, today: string): Promise<{ account: TradingAccount; stats: PropStats }> {
  const data = await api<{ account: Record<string, unknown>; stats: PropStats }>(`/prop?account_id=${accountId}&today=${today}`);
  return { account: normalizeAccount(data.account), stats: data.stats };
}
