import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { UserRound, Wallet, ShieldAlert, LogOut, Landmark, Palette, Pencil, Archive, ArchiveRestore, Trash2, Plus, ClipboardList, ShieldCheck } from 'lucide-react';
import supabase from '../lib/supabase';
import { api, updateAccount, deleteAccount } from '../lib/api';
import type { TradingAccount, ThemeId } from '../lib/types';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAccounts } from '../contexts/AccountContext';
import { fmtMoney, pnlTone } from '../lib/format';
import { todayISO, prevWeekStart, weekRangeLabel } from '../lib/dates';
import ModeToggle from '../components/ModeToggle';
import ConfirmDialog from '../components/ConfirmDialog';
import AccountModal from '../components/AccountModal';
import { Card, Spinner } from '../components/ui';

const TYPE_LABEL: Record<string, string> = { evaluation: 'Evaluation', funded: 'Funded', personal: 'Personal' };

const THEMES: { id: ThemeId; name: string; desc: string; swatch: string[] }[] = [
  { id: 'original', name: 'Original', desc: 'Dark navy · green & red', swatch: ['#0B1226', '#111A38', '#2EBD85'] },
  { id: 'slate', name: 'Slate', desc: 'Near-black · mint accent', swatch: ['#0A0A0F', '#111116', '#5EEAA4'] },
];

export default function SettingsPage() {
  const { user } = useAuth();
  const { settings, save, theme, setTheme } = useSettings();
  const { accounts, currentAccount, refresh: refreshAccounts } = useAccounts();
  const [displayName, setDisplayName] = useState('');
  const [startingBalance, setStartingBalance] = useState('');
  const [defaultCommission, setDefaultCommission] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Trading accounts management
  const [accountModal, setAccountModal] = useState<{ open: boolean; initial: TradingAccount | null }>({ open: false, initial: null });
  const [busyAccountId, setBusyAccountId] = useState<number | null>(null);
  const [deletingAccount, setDeletingAccount] = useState<TradingAccount | null>(null);
  const [deleteAccountBusy, setDeleteAccountBusy] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);

  // Danger zone (wipes the currently selected account's trades)
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [wiped, setWiped] = useState(false);

  // Two-factor authentication (TOTP via Supabase MFA)
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaLoaded, setMfaLoaded] = useState(false);
  const [enrolling, setEnrolling] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaMsg, setMfaMsg] = useState<string | null>(null);

  const loadMfa = async () => {
    try {
      const { data } = await supabase.auth.mfa.listFactors();
      const verified = data?.totp?.find((f) => f.status === 'verified');
      setMfaFactorId(verified?.id ?? null);
    } catch (err) {
      console.error('Failed to load MFA factors:', err);
    } finally {
      setMfaLoaded(true);
    }
  };
  useEffect(() => { loadMfa(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const startEnroll = async () => {
    setMfaBusy(true);
    setMfaError(null);
    setMfaMsg(null);
    try {
      // Clear any stale unverified factors first
      const { data: existing } = await supabase.auth.mfa.listFactors();
      for (const f of existing?.all ?? []) {
        if (f.factor_type === 'totp' && f.status === 'unverified') {
          await supabase.auth.mfa.unenroll({ factorId: f.id });
        }
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'XVL Authenticator' });
      if (error) throw error;
      setEnrolling({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Could not start 2FA enrollment.');
    } finally {
      setMfaBusy(false);
    }
  };

  const confirmEnroll = async () => {
    if (!enrolling || mfaCode.trim().length < 6) { setMfaError('Enter the 6-digit code from your authenticator app.'); return; }
    setMfaBusy(true);
    setMfaError(null);
    try {
      const { data: challenge, error: cErr } = await supabase.auth.mfa.challenge({ factorId: enrolling.id });
      if (cErr) throw cErr;
      const { error: vErr } = await supabase.auth.mfa.verify({ factorId: enrolling.id, challengeId: challenge.id, code: mfaCode.trim() });
      if (vErr) throw new Error('Invalid code — check your authenticator app and try again.');
      setEnrolling(null);
      setMfaCode('');
      setMfaMsg('Two-factor authentication is now enabled. You’ll be asked for a code at every sign-in.');
      await loadMfa();
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setMfaBusy(false);
    }
  };

  const disableMfa = async () => {
    if (!mfaFactorId) return;
    setMfaBusy(true);
    setMfaError(null);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: mfaFactorId });
      if (error) throw error;
      setMfaFactorId(null);
      setMfaMsg('Two-factor authentication disabled.');
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Could not disable 2FA.');
    } finally {
      setMfaBusy(false);
    }
  };

  // Restore dismissed weekly review banner (per-user, per-week)
  const [restoring, setRestoring] = useState(false);
  const [restored, setRestored] = useState(false);
  const lastWeekStart = prevWeekStart(todayISO());

  const restoreReview = async () => {
    setRestoring(true);
    setError(null);
    try {
      await api('/reviews', {
        method: 'POST',
        body: JSON.stringify({ action: 'restore', week_start_date: lastWeekStart }),
      });
      setRestored(true);
      setTimeout(() => setRestored(false), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore the weekly review.');
    } finally {
      setRestoring(false);
    }
  };

  useEffect(() => {
    if (settings) {
      setDisplayName(settings.display_name ?? '');
      setStartingBalance(String(settings.starting_balance));
      setDefaultCommission(String(settings.default_commission));
    }
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const bal = Number(startingBalance);
    const comm = Number(defaultCommission);
    if (!Number.isFinite(bal) || bal < 0) return setError('Starting balance must be a positive number.');
    if (!Number.isFinite(comm) || comm < 0) return setError('Default commission must be zero or greater.');
    setSaving(true);
    try {
      await save({ display_name: displayName, starting_balance: bal, default_commission: comm });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (a: TradingAccount) => {
    setBusyAccountId(a.id);
    setAccountsError(null);
    try {
      await updateAccount(a.id, { archived: !a.archived });
      await refreshAccounts();
    } catch (err) {
      setAccountsError(err instanceof Error ? err.message : 'Failed to update account.');
    } finally {
      setBusyAccountId(null);
    }
  };

  const confirmDeleteAccount = async () => {
    if (!deletingAccount) return;
    setDeleteAccountBusy(true);
    setAccountsError(null);
    try {
      await deleteAccount(deletingAccount.id);
      setDeletingAccount(null);
      await refreshAccounts();
    } catch (err) {
      setAccountsError(err instanceof Error ? err.message : 'Failed to delete account.');
      setDeletingAccount(null);
    } finally {
      setDeleteAccountBusy(false);
    }
  };

  const wipeTrades = async () => {
    setWiping(true);
    try {
      await api('/trades', { method: 'DELETE', body: JSON.stringify({ all: true, account_id: currentAccount?.id }) });
      setConfirmOpen(false);
      setWiped(true);
      await refreshAccounts();
      setTimeout(() => setWiped(false), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete trades.');
    } finally {
      setWiping(false);
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const memberSince = user?.created_at
    ? new Date(user.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : '—';

  const inputCls = 'w-full rounded border border-edge/50 bg-canvas/70 px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-profit/50 focus:outline-none focus:ring-1 focus:ring-profit/30';
  const labelCls = 'mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-faint';

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="mx-auto max-w-2xl">
      <h1 className="grad-text font-display text-xl font-bold sm:text-2xl">Settings</h1>
      <p className="text-xs text-dim">Account, trading accounts, theme and data management.</p>

      <form onSubmit={handleSave}>
        <Card className="mt-5 p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink"><UserRound className="h-4 w-4 text-profit" /> Profile</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Display name</label>
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your name" className={inputCls} maxLength={60} />
            </div>
            <div>
              <label className={labelCls}>Email</label>
              <input value={user?.email ?? ''} disabled className={`${inputCls} opacity-60`} />
            </div>
          </div>
          <p className="mt-3 text-[11px] text-faint">Member since {memberSince}</p>
        </Card>

        <Card className="mt-4 p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Wallet className="h-4 w-4 text-profit" /> Journal preferences</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Base balance for % mode ($)</label>
              <input type="number" step="any" min="0" value={startingBalance} onChange={(e) => setStartingBalance(e.target.value)} className={`${inputCls} font-mono`} />
              <p className="mt-1.5 text-[11px] leading-relaxed text-faint">Used as the base for the % display mode across the whole app.</p>
            </div>
            <div>
              <label className={labelCls}>Default commission ($ / trade)</label>
              <input type="number" step="any" min="0" value={defaultCommission} onChange={(e) => setDefaultCommission(e.target.value)} className={`${inputCls} font-mono`} />
              <p className="mt-1.5 text-[11px] leading-relaxed text-faint">Pre-filled when logging a new trade. You can always override it.</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between rounded border border-edge/40 bg-canvas/50 px-4 py-3">
            <div>
              <p className="text-sm font-medium text-ink">P&L display mode</p>
              <p className="text-[11px] text-faint">Show performance in dollars or as % of the base balance.</p>
            </div>
            <ModeToggle />
          </div>
        </Card>

        {error && <p className="mt-3 rounded border border-loss/30 bg-loss/10 px-3 py-2 text-xs text-loss">{error}</p>}

        <div className="mt-4 flex items-center gap-3">
          <button
            type="submit"
            disabled={saving || !settings}
            className="flex items-center gap-2 rounded bg-profit px-4 py-2 text-sm font-bold text-[var(--btn-ink)] hover:brightness-110 disabled:opacity-60"
          >
            {saving && <Spinner className="h-3.5 w-3.5 text-[var(--btn-ink)]" />} Save changes
          </button>
          {saved && <span className="text-sm font-medium text-profit">Saved {'✓'}</span>}
        </div>
      </form>

      {/* Theme */}
      <Card className="mt-6 p-5">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Palette className="h-4 w-4 text-profit" /> Theme</p>
        <p className="mt-1 text-[11px] text-faint">Applies instantly and is saved to your profile.</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {THEMES.map((t) => (
            <button
              key={t.id}
              onClick={() => setTheme(t.id)}
              className={`rounded border p-3 text-left transition-colors ${
                theme === t.id ? 'nav-glow border-profit/50 bg-profit/[0.06]' : 'border-edge/50 bg-canvas/50 hover:border-edge'
              }`}
              aria-pressed={theme === t.id}
            >
              <span className="flex gap-1.5">
                {t.swatch.map((c, i) => (
                  <span key={i} className="h-4 w-4 rounded-sm border border-white/10" style={{ background: c }} />
                ))}
              </span>
              <span className="mt-2 block text-sm font-bold text-ink">{t.name} {theme === t.id && <span className="text-profit">{'✓'}</span>}</span>
              <span className="block text-[11px] text-faint">{t.desc}</span>
            </button>
          ))}
        </div>
      </Card>

      {/* Trading accounts */}
      <Card className="mt-6 p-5">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Landmark className="h-4 w-4 text-profit" /> Trading accounts</p>
          <button
            onClick={() => setAccountModal({ open: true, initial: null })}
            className="flex items-center gap-1.5 rounded bg-profit px-3 py-1.5 text-xs font-bold text-[var(--btn-ink)] hover:brightness-110"
          >
            <Plus className="h-3.5 w-3.5" /> Add account
          </button>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-faint">
          Each account keeps its own trades, balance, targets and limits. Switch between them from the header. Archiving hides an account from the switcher but keeps its history.
        </p>

        <div className="mt-4 space-y-2">
          {accounts.map((a) => (
            <div key={a.id} className={`flex items-center gap-3 rounded border border-edge/40 bg-canvas/40 px-3.5 py-2.5 ${a.archived ? 'opacity-55' : ''}`}>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-bold text-ink">
                  <span className="truncate">{a.name}</span>
                  <span className="shrink-0 rounded bg-white/[0.07] px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-faint">{TYPE_LABEL[a.account_type]}</span>
                  {a.archived && <span className="shrink-0 rounded bg-white/[0.07] px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-faint">Archived</span>}
                  {currentAccount?.id === a.id && <span className="shrink-0 rounded bg-profit/15 px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-profit">Selected</span>}
                </p>
                <p className="text-[11px] text-faint">
                  <span className={`font-mono font-semibold ${pnlTone(a.net_pnl)}`}>{fmtMoney(a.current_balance, 0)}</span>
                  {' · '}{a.trade_count} trades {'·'} started at {fmtMoney(a.starting_balance, 0)}
                </p>
              </div>
              <button
                onClick={() => setAccountModal({ open: true, initial: a })}
                aria-label={`Edit ${a.name}`}
                className="rounded p-1.5 text-faint hover:bg-white/[0.05] hover:text-ink"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => toggleArchive(a)}
                disabled={busyAccountId === a.id}
                aria-label={a.archived ? `Unarchive ${a.name}` : `Archive ${a.name}`}
                title={a.archived ? 'Unarchive' : 'Archive (hide from switcher, keep history)'}
                className="rounded p-1.5 text-faint hover:bg-white/[0.05] hover:text-ink disabled:opacity-50"
              >
                {a.archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
              </button>
              <button
                onClick={() => setDeletingAccount(a)}
                disabled={accounts.length <= 1}
                aria-label={`Delete ${a.name}`}
                title={accounts.length <= 1 ? 'You need at least one account' : 'Delete account and all its trades'}
                className="rounded p-1.5 text-faint hover:bg-loss/10 hover:text-loss disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
        {accountsError && <p className="mt-3 rounded border border-loss/30 bg-loss/10 px-3 py-2 text-xs text-loss">{accountsError}</p>}
      </Card>

      {/* Two-factor authentication */}
      <Card className="mt-6 p-5">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink"><ShieldCheck className="h-4 w-4 text-profit" /> Two-factor authentication</p>
        <p className="mt-1 text-[11px] leading-relaxed text-faint">
          Add an authenticator-app code (Google Authenticator, Authy, 1Password…) as a second step at sign-in. Recommended — this account holds your trading data.
        </p>

        {!mfaLoaded ? (
          <div className="mt-3"><Spinner className="h-4 w-4" /></div>
        ) : enrolling ? (
          <div className="mt-4">
            <div className="flex flex-col items-start gap-4 sm:flex-row">
              <img src={enrolling.qr} alt="Scan this QR code with your authenticator app" className="h-36 w-36 rounded border border-edge/50 bg-white p-1.5" />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-dim">1. Scan the QR code with your authenticator app (or enter the secret manually):</p>
                <p className="mt-1 break-all rounded border border-edge/40 bg-canvas/50 px-2 py-1.5 font-mono text-[11px] text-ink">{enrolling.secret}</p>
                <p className="mt-3 text-xs text-dim">2. Enter the 6-digit code it shows:</p>
                <div className="mt-1.5 flex gap-2">
                  <input
                    inputMode="numeric"
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-32 rounded border border-edge/50 bg-canvas/70 px-3 py-2 text-center font-mono text-sm tracking-[0.3em] text-ink focus:border-profit/50 focus:outline-none"
                  />
                  <button onClick={confirmEnroll} disabled={mfaBusy} className="flex items-center gap-2 rounded bg-profit px-3.5 py-2 text-xs font-bold text-[var(--btn-ink)] hover:brightness-110 disabled:opacity-60">
                    {mfaBusy && <Spinner className="h-3 w-3 text-[var(--btn-ink)]" />} Verify & enable
                  </button>
                  <button onClick={() => { setEnrolling(null); setMfaCode(''); }} className="rounded border border-edge/50 px-3 py-2 text-xs font-medium text-dim hover:text-ink">
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : mfaFactorId ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-medium text-profit"><ShieldCheck className="h-4 w-4" /> Enabled — codes required at sign-in</p>
            <button onClick={disableMfa} disabled={mfaBusy} className="rounded border border-loss/40 bg-loss/10 px-3.5 py-2 text-xs font-bold text-loss hover:bg-loss/20 disabled:opacity-60">
              Disable 2FA
            </button>
          </div>
        ) : (
          <button onClick={startEnroll} disabled={mfaBusy} className="mt-3 flex items-center gap-2 rounded bg-profit px-3.5 py-2 text-xs font-bold text-[var(--btn-ink)] hover:brightness-110 disabled:opacity-60">
            {mfaBusy && <Spinner className="h-3 w-3 text-[var(--btn-ink)]" />} Enable 2FA
          </button>
        )}
        {mfaError && <p className="mt-3 rounded border border-loss/30 bg-loss/10 px-3 py-2 text-xs text-loss">{mfaError}</p>}
        {mfaMsg && <p className="mt-3 rounded border border-profit/30 bg-profit/10 px-3 py-2 text-xs text-profit">{mfaMsg}</p>}
      </Card>

      {/* Weekly review banner */}
      <Card className="mt-6 p-5">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink"><ClipboardList className="h-4 w-4 text-profit" /> Weekly review banner</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-ink">Show dismissed weekly review</p>
            <p className="text-[11px] text-faint">
              Dismissed the {'“'}Last week review{'”'} card by mistake? Bring back the {weekRangeLabel(lastWeekStart)} review on your Calendar. Only affects your own view.
            </p>
          </div>
          <button
            onClick={restoreReview}
            disabled={restoring}
            className="flex items-center gap-2 rounded border border-edge/50 px-3.5 py-2 text-xs font-semibold text-dim hover:bg-white/[0.04] hover:text-ink disabled:opacity-50"
          >
            {restoring && <Spinner className="h-3 w-3" />} Restore banner
          </button>
        </div>
        {restored && <p className="mt-3 text-xs font-medium text-profit">Weekly review restored {'—'} it will show on your Calendar again.</p>}
      </Card>

      <Card className="mt-6 border-loss/25 p-5">
        <p className="flex items-center gap-2 text-sm font-semibold text-loss"><ShieldAlert className="h-4 w-4" /> Danger zone</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-ink">Delete all trades in {'“'}{currentAccount?.name ?? 'current account'}{'”'}</p>
            <p className="text-[11px] text-faint">Permanently removes every trade in the selected account. Other accounts, notes and settings are kept.</p>
          </div>
          <button
            onClick={() => setConfirmOpen(true)}
            className="rounded border border-loss/40 bg-loss/10 px-3.5 py-2 text-xs font-bold text-loss hover:bg-loss/20"
          >
            Delete trades
          </button>
        </div>
        {wiped && <p className="mt-3 text-xs font-medium text-profit">All trades in the account deleted.</p>}
      </Card>

      <div className="mt-6 flex justify-center">
        <button onClick={signOut} className="flex items-center gap-2 rounded border border-edge/50 px-4 py-2 text-sm font-medium text-dim hover:text-loss">
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>

      <AccountModal
        open={accountModal.open}
        onClose={() => setAccountModal({ open: false, initial: null })}
        initial={accountModal.initial}
      />
      <ConfirmDialog
        open={!!deletingAccount}
        title={`Delete “${deletingAccount?.name ?? ''}”?`}
        message="This permanently deletes the account AND all of its trades, compliance and emotion data. This cannot be undone. Consider archiving instead."
        confirmLabel="Delete account"
        loading={deleteAccountBusy}
        onConfirm={confirmDeleteAccount}
        onCancel={() => setDeletingAccount(null)}
      />
      <ConfirmDialog
        open={confirmOpen}
        title={`Delete ALL trades in “${currentAccount?.name ?? ''}”?`}
        message="This will permanently erase this account's entire trade history — calendar, analytics and streaks will reset. This cannot be undone."
        confirmLabel="Yes, delete everything"
        loading={wiping}
        onConfirm={wipeTrades}
        onCancel={() => setConfirmOpen(false)}
      />
    </motion.div>
  );
}
