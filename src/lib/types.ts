export interface Trade {
  id: number;
  user_id: string;
  account_id: number | null; // owning trading account
  trade_date: string; // YYYY-MM-DD
  symbol: string;
  direction: 'long' | 'short';
  entry_price: number | null;
  exit_price: number | null;
  quantity: number;
  commission: number;
  pnl: number; // net P&L (after commission)
  entry_time: string | null; // HH:MM
  notes: string | null;
  image_url: string | null; // chart screenshot (Supabase Storage public URL)
  risk_pct: number | null; // % of account risked
  profit: number | null; // realized $ profit/loss (defaults to net P&L, manually overridable)
  strategy: string | null; // free-text setup name, e.g. "Breakout"
  rr: string | null; // risk:reward, e.g. "1:2.5"
  stop_loss: number | null; // stop-loss price (drives auto R:R)
  rules_followed: boolean | null; // overall "followed my rules?" (null = untracked)
  checked_rule_ids: number[]; // ids of rules ticked on this trade
  emotion_state: string | null; // Calm / Confident / FOMO / Revenge / Tilted / Impatient / Hesitant / Other
  created_at: string;
}

export type ThemeId = 'original' | 'slate';

export interface UserSettings {
  user_id: string;
  display_name: string | null;
  starting_balance: number;
  default_commission: number;
  theme: ThemeId;
  dismissed_2fa_prompt: boolean;
}

export interface DailyNote {
  id: number;
  user_id: string;
  note_date: string;
  content: string;
  updated_at: string;
}

export interface Rule {
  id: number;
  user_id: string;
  text: string;
  is_active: boolean;
  created_at: string;
}

export type AccountType = 'evaluation' | 'funded' | 'personal';

export interface TradingAccount {
  id: number;
  user_id: string;
  name: string;
  account_type: AccountType;
  starting_balance: number;
  profit_target: number;
  max_daily_loss: number;
  max_drawdown: number;
  archived: boolean;
  created_at: string;
  // computed by the API
  net_pnl: number;
  trade_count: number;
  current_balance: number;
}

export interface Goal {
  id: number;
  user_id: string;
  text: string;
  created_at: string;
}

export interface WeeklyReview {
  id: number;
  user_id: string;
  week_start_date: string; // Monday, YYYY-MM-DD
  takeaway_text: string;
  created_at: string;
}

export interface PropStats {
  currentBalance: number;
  netPnl: number;
  todayPnl: number;
  peakEquity: number;
  drawdownUsed: number;
  maxDrawdownSeen: number;
  tradeCount: number;
}
