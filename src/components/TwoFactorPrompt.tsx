import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ShieldCheck, X } from 'lucide-react';
import supabase from '../lib/supabase';
import { api } from '../lib/api';
import { useSettings } from '../contexts/SettingsContext';

/**
 * One-time, dismissible nudge to enable 2FA — shown on the dashboard until
 * the user either enrolls 2FA or dismisses it. Purely an encouragement:
 * nothing in the app is gated on 2FA.
 *
 * The dismissal is stored SERVER-SIDE per user (user_flags.dismissed_2fa_prompt,
 * RLS-protected) — never a global/shared flag — so one user dismissing it can
 * never hide it for anyone else, and it stays dismissed across devices.
 */
export default function TwoFactorPrompt() {
  const { settings, refresh } = useSettings();
  const [mfaEnrolled, setMfaEnrolled] = useState<boolean | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    supabase.auth.mfa.listFactors()
      .then(({ data }) => {
        setMfaEnrolled(Boolean(data?.totp?.some((f) => f.status === 'verified')));
      })
      .catch(() => setMfaEnrolled(false));
  }, []);

  const dismiss = async () => {
    setHidden(true); // hide immediately for this user only
    try {
      await api('/settings', { method: 'PUT', body: JSON.stringify({ dismissed_2fa_prompt: true }) });
      await refresh();
    } catch (err) {
      console.error('Failed to persist 2FA prompt dismissal:', err);
    }
  };

  // Hidden while loading, when already enrolled, or once dismissed (per user).
  const show =
    !hidden &&
    settings !== null &&
    !settings.dismissed_2fa_prompt &&
    mfaEnrolled === false;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.25 }}
          className="mt-4 flex flex-wrap items-center gap-3 rounded border border-profit/25 bg-panel/70 px-4 py-3 backdrop-blur-sm"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-profit/12 text-profit">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">Protect your account: enable two-factor authentication</p>
            <p className="text-[11px] text-faint">
              Add an authenticator-app code at sign-in — takes under a minute. Optional, but recommended for an account holding your trading data.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/app/settings"
              className="rounded bg-profit px-3.5 py-2 text-xs font-bold text-[var(--btn-ink)] transition hover:brightness-110"
            >
              Enable 2FA
            </Link>
            <button
              onClick={dismiss}
              className="rounded border border-edge/50 px-3 py-2 text-xs font-medium text-dim transition-colors hover:text-ink"
            >
              Not now
            </button>
            <button
              onClick={dismiss}
              aria-label="Dismiss 2FA prompt"
              className="rounded p-1.5 text-faint transition-colors hover:bg-white/[0.05] hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
