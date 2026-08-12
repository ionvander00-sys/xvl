import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CalendarDays, ChartPie, Flame, ArrowRight, ShieldCheck } from 'lucide-react';
import supabase from '../lib/supabase';
import { signInWithGoogle } from '../lib/googleAuth';
import { useAuth } from '../contexts/AuthContext';
import { Logo, Wordmark } from '../components/Logo';
import { Spinner } from '../components/ui';

function GoogleButton({ primary = false }: { primary?: boolean }) {
  return (
    <button
      onClick={() => signInWithGoogle('XVL')}
      className={`relative flex w-full items-center justify-center gap-2.5 rounded-lg py-2.5 text-sm font-semibold transition ${
        primary
          ? 'border border-profit/40 bg-profit/10 text-ink hover:bg-profit/15'
          : 'border border-edge/50 bg-white/[0.03] text-ink hover:bg-white/[0.06]'
      }`}
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
        <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A11 11 0 0 0 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
      </svg>
      Continue with Google
      {primary && (
        <span className="absolute -top-2 right-3 rounded bg-profit px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-[var(--btn-ink)]">
          Recommended
        </span>
      )}
    </button>
  );
}

export default function Login() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [isSignUp, setIsSignUp] = useState(() => searchParams.get('mode') === 'signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // TOTP 2FA challenge step (shown when the account has MFA enrolled)
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState('');

  useEffect(() => {
    if (!loading && user && !mfaRequired) navigate('/app', { replace: true });
  }, [user, loading, navigate, mfaRequired]);

  const finishOrChallenge = async () => {
    // If this account has TOTP enrolled, require the second factor.
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === 'aal2' && aal.nextLevel !== aal.currentLevel) {
      setMfaRequired(true);
      return;
    }
    navigate('/app', { replace: true });
  };

  const doAuth = async (em: string, pw: string, signUp: boolean) => {
    setError(null);
    setInfo(null);
    if (!em.trim()) return setError('Email is required.');
    if (signUp && pw.length < 8) return setError('Password must be at least 8 characters.');
    if (!signUp && pw.length < 1) return setError('Password is required.');
    setBusy(true);
    try {
      // Server-side endpoints: validation, disposable-email blocklist, breached-
      // password checks, rate limiting and lockout all happen on the backend.
      const res = await fetch(signUp ? '/api/signup' : '/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: em.trim(), password: pw }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Authentication failed.');

      if (body?.needsVerification) {
        setInfo('Account created — check your inbox and click the verification link before signing in.');
        return;
      }
      if (body?.session) {
        const { error: sErr } = await supabase.auth.setSession(body.session);
        if (sErr) throw sErr;
        await finishOrChallenge();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const verifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mfaCode.trim().length < 6) return setError('Enter the 6-digit code from your authenticator app.');
    setBusy(true);
    try {
      const { data: factors, error: fErr } = await supabase.auth.mfa.listFactors();
      if (fErr) throw fErr;
      const totp = factors?.totp?.[0];
      if (!totp) throw new Error('No authenticator found on this account.');
      const { data: challenge, error: cErr } = await supabase.auth.mfa.challenge({ factorId: totp.id });
      if (cErr) throw cErr;
      const { error: vErr } = await supabase.auth.mfa.verify({ factorId: totp.id, challengeId: challenge.id, code: mfaCode.trim() });
      if (vErr) throw new Error('Invalid code — try again.');
      setMfaRequired(false);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const inputCls = 'w-full rounded-lg border border-edge/50 bg-canvas/70 px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-profit/50 focus:outline-none focus:ring-1 focus:ring-profit/30';

  return (
    <div className="flex min-h-screen">
      {/* Brand panel */}
      <div className="relative hidden flex-1 flex-col justify-between overflow-hidden border-r border-edge/30 bg-panel/40 p-10 lg:flex">
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-profit/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-[#3757c9]/15 blur-3xl" />
        <Link to="/"><Wordmark /></Link>
        <div className="relative">
          <motion.h1
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="font-display text-4xl font-extrabold leading-tight text-ink xl:text-5xl"
          >
            Journal every trade.
            <br />
            <span className="text-profit">See what actually works.</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="mt-4 max-w-md text-sm leading-relaxed text-dim"
          >
            XVL turns your trade log into a calendar P&L heatmap, day-by-day breakdowns,
            win-rate analytics and streak tracking — automatically.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="mt-8 grid max-w-md grid-cols-3 gap-3"
          >
            {[
              { icon: CalendarDays, label: 'Calendar P&L' },
              { icon: ChartPie, label: 'Deep analytics' },
              { icon: Flame, label: 'Streak tracking' },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="rounded-xl border border-edge/40 bg-canvas/50 p-3">
                <Icon className="h-4 w-4 text-profit" />
                <p className="mt-2 text-xs font-semibold text-ink">{label}</p>
              </div>
            ))}
          </motion.div>
        </div>
        <p className="relative text-[11px] text-faint">Built for traders who treat trading like a business.</p>
      </div>

      {/* Auth form */}
      <div className="flex flex-1 items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-sm"
        >
          <div className="mb-6 flex justify-center lg:hidden">
            <Logo className="h-12 w-12" />
          </div>

          {mfaRequired ? (
            <>
              <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-ink">
                <ShieldCheck className="h-5 w-5 text-profit" /> Two-factor check
              </h2>
              <p className="mt-1 text-sm text-dim">Enter the 6-digit code from your authenticator app.</p>
              <form onSubmit={verifyMfa} className="mt-6 space-y-3">
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  maxLength={6}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                  className={`${inputCls} text-center font-mono text-lg tracking-[0.4em]`}
                  autoFocus
                />
                {error && <p className="rounded-lg border border-loss/30 bg-loss/10 px-3 py-2 text-xs text-loss">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-profit py-2.5 text-sm font-bold text-[var(--btn-ink)] transition hover:brightness-110 disabled:opacity-60"
                >
                  {busy ? <Spinner className="h-4 w-4 text-[var(--btn-ink)]" /> : <ShieldCheck className="h-4 w-4" />}
                  Verify
                </button>
                <button
                  type="button"
                  onClick={async () => { await supabase.auth.signOut(); setMfaRequired(false); setMfaCode(''); }}
                  className="w-full text-center text-xs text-faint hover:text-ink"
                >
                  Cancel and sign out
                </button>
              </form>
            </>
          ) : (
            <>
              <h2 className="font-display text-2xl font-bold text-ink">
                {isSignUp ? 'Create your account' : 'Welcome back'}
              </h2>
              <p className="mt-1 text-sm text-dim">
                {isSignUp ? 'Google sign-in is the fastest, most secure way to start.' : 'Sign in to your trading journal.'}
              </p>

              {isSignUp && (
                <div className="mt-6">
                  <GoogleButton primary />
                  <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-faint">
                    <span className="h-px flex-1 bg-edge/40" /> or use email <span className="h-px flex-1 bg-edge/40" />
                  </div>
                </div>
              )}

              <form onSubmit={(e) => { e.preventDefault(); doAuth(email, password, isSignUp); }} className={`space-y-3 ${isSignUp ? '' : 'mt-6'}`}>
                <input
                  type="email"
                  placeholder="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputCls}
                  autoComplete="email"
                />
                <input
                  type="password"
                  placeholder={isSignUp ? 'Password (8+ characters)' : 'Password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputCls}
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                />
                {isSignUp && (
                  <p className="text-[11px] leading-relaxed text-faint">
                    8+ characters. Disposable email addresses and passwords found in known breaches are rejected.
                  </p>
                )}
                {error && <p className="rounded-lg border border-loss/30 bg-loss/10 px-3 py-2 text-xs text-loss">{error}</p>}
                {info && <p className="rounded-lg border border-profit/30 bg-profit/10 px-3 py-2 text-xs text-profit">{info}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-profit py-2.5 text-sm font-bold text-[var(--btn-ink)] transition hover:brightness-110 disabled:opacity-60"
                >
                  {busy ? <Spinner className="h-4 w-4 text-[var(--btn-ink)]" /> : <ArrowRight className="h-4 w-4" />}
                  {isSignUp ? 'Create account' : 'Sign in'}
                </button>
              </form>

              {!isSignUp && (
                <>
                  <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-faint">
                    <span className="h-px flex-1 bg-edge/40" /> or <span className="h-px flex-1 bg-edge/40" />
                  </div>
                  <GoogleButton />
                </>
              )}

              <p className="mt-6 text-center text-sm text-dim">
                {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                <button onClick={() => { setIsSignUp(!isSignUp); setError(null); setInfo(null); }} className="font-semibold text-profit hover:underline">
                  {isSignUp ? 'Sign in' : 'Sign up free'}
                </button>
              </p>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
