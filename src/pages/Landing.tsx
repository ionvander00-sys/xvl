import { Link, Navigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight, CalendarDays, ScrollText, Brain, Landmark, Activity, ClipboardList,
  Check, X, TrendingUp, ShieldCheck, Flame,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Wordmark, Logo } from '../components/Logo';

const fadeUp = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-60px' },
  transition: { duration: 0.5, ease: 'easeOut' as const },
};

const OTHERS = [
  'Just a log of your trades',
  'No accountability system',
  'You figure out your own patterns',
  'No concept of prop firm limits',
  'Discipline lives in your head',
  'Spreadsheet-grade analytics',
];

const XVL = [
  'Tracks rule-following vs rule-breaking performance after every trade',
  'Detects behavioral patterns — revenge trading, overtrading, risk drift after losses',
  'Built-in prop firm account tracking: profit target, drawdown, daily loss limit',
  'Weekly review prompts with saved reflections you can scroll back through',
  'Full calendar P&L view + deep analytics, not just a spreadsheet',
  'Emotion tagging so you can see which mental states cost you money',
];

const FEATURES = [
  { icon: CalendarDays, title: 'Trade logging', desc: 'Log every trade with prices, risk %, R:R, strategy, chart screenshots and notes — auto-organized into a calendar P&L heatmap.' },
  { icon: ScrollText, title: 'Rule compliance', desc: 'Define your own trading rules, tick them off on each trade, and see exactly what breaking them costs you.' },
  { icon: Brain, title: 'Pattern detection', desc: 'Rule-based analysis surfaces revenge trading, overtrading days, emotion-outcome links and risk drift after losses.' },
  { icon: Landmark, title: 'Prop firm tracking', desc: 'Multiple accounts with live progress bars toward profit target, max drawdown and daily loss limit — with early warnings.' },
  { icon: Activity, title: 'Equity curve', desc: 'A continuous balance line across your whole account history, per trading account, plus win/loss and symbol breakdowns.' },
  { icon: ClipboardList, title: 'Weekly reviews', desc: 'Every new week, XVL summarizes last week — P&L, win rate, discipline %, most-broken rule — and saves your takeaway.' },
];

const HERO_STATS = [
  { icon: TrendingUp, label: 'Calendar P&L view' },
  { icon: ShieldCheck, label: 'Discipline analytics' },
  { icon: Flame, label: 'Pattern detection' },
  { icon: Landmark, label: 'Prop firm limits' },
];

export default function Landing() {
  const { user, loading } = useAuth();

  // Logged-in users go straight to the app dashboard.
  if (!loading && user) return <Navigate to="/app" replace />;

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-edge/30 bg-canvas/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Wordmark />
          <div className="flex items-center gap-2">
            <Link to="/login" className="rounded border border-edge/50 px-3.5 py-2 text-sm font-semibold text-dim transition-colors hover:text-ink">
              Log in
            </Link>
            <Link to="/login?mode=signup" className="rounded bg-profit px-3.5 py-2 text-sm font-bold text-[var(--btn-ink)] transition hover:brightness-110">
              Sign up free
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute left-1/2 top-16 h-[420px] w-[680px] -translate-x-1/2 rounded-full bg-profit/[0.13] blur-[110px]" />
        <div className="pointer-events-none absolute -right-24 top-64 h-72 w-72 rounded-full bg-[#3757c9]/15 blur-3xl" />
        <div className="relative mx-auto max-w-4xl px-4 pb-16 pt-20 text-center sm:px-6 sm:pt-28">
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5 }} className="mb-6 flex justify-center">
            <Logo className="h-14 w-14 drop-shadow-[0_0_24px_rgba(46,189,133,0.45)]" />
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
            className="font-display text-4xl font-extrabold leading-tight sm:text-6xl"
          >
            <span className="grad-text">Your strategy isn't the problem.</span>
            <br />
            <span className="grad-text-profit">Your execution is.</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.12 }}
            className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-dim sm:text-lg"
          >
            XVL is a trading journal that holds you accountable. Log trades, track rule compliance,
            catch behavioral patterns like revenge trading and overtrading, and monitor prop firm
            account limits — all in one dashboard.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.22 }}
            className="mt-8 flex flex-wrap items-center justify-center gap-3"
          >
            <Link to="/login?mode=signup" className="flex items-center gap-2 rounded bg-profit px-6 py-3 text-sm font-bold text-[var(--btn-ink)] transition hover:brightness-110">
              Get started free <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/login" className="rounded border border-edge/60 px-6 py-3 text-sm font-semibold text-dim transition-colors hover:border-edge hover:text-ink">
              Log in
            </Link>
          </motion.div>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.35 }}
            className="mx-auto mt-12 grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4"
          >
            {HERO_STATS.map(({ icon: Icon, label }) => (
              <div key={label} className="card-glow rounded border border-edge/40 bg-panel/60 px-3 py-3 backdrop-blur-sm">
                <Icon className="mx-auto h-4 w-4 text-profit" />
                <p className="mt-1.5 text-[11px] font-semibold text-dim">{label}</p>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* Comparison */}
      <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
        <motion.div {...fadeUp} className="text-center">
          <h2 className="grad-text font-display text-2xl font-extrabold sm:text-4xl">Built for traders who care about discipline</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-dim">Most journals stop at logging. XVL is built around the part that actually loses you money — breaking your own rules.</p>
        </motion.div>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <motion.div {...fadeUp} className="rounded border border-edge/40 bg-panel/40 p-6">
            <h3 className="text-sm font-bold uppercase tracking-wider text-faint">Other journals</h3>
            <ul className="mt-4 space-y-3">
              {OTHERS.map((line) => (
                <li key={line} className="flex items-start gap-2.5 text-sm text-faint">
                  <X className="mt-0.5 h-4 w-4 shrink-0 text-faint/60" /> {line}
                </li>
              ))}
            </ul>
          </motion.div>
          <motion.div
            {...fadeUp}
            transition={{ ...fadeUp.transition, delay: 0.1 }}
            className="rounded border border-profit/40 bg-panel/70 p-6"
            style={{ boxShadow: '0 0 40px -12px rgba(var(--glow-rgb), 0.35)' }}
          >
            <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-profit"><Logo className="h-5 w-5" /> XVL</h3>
            <ul className="mt-4 space-y-3">
              {XVL.map((line) => (
                <li key={line} className="flex items-start gap-2.5 text-sm text-ink">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-profit" /> {line}
                </li>
              ))}
            </ul>
          </motion.div>
        </div>
      </section>

      {/* Feature grid */}
      <section className="border-t border-edge/20 bg-panel/20">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <motion.h2 {...fadeUp} className="grad-text text-center font-display text-2xl font-extrabold sm:text-4xl">Why XVL</motion.h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, desc }, i) => (
              <motion.div
                key={title}
                {...fadeUp}
                transition={{ ...fadeUp.transition, delay: (i % 3) * 0.08 }}
                className="card-glow rounded border border-edge/40 bg-panel/60 p-5"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded bg-profit/12 text-profit">
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <h3 className="mt-3 text-sm font-bold text-ink">{title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-dim">{desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* About */}
      <section className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
        <motion.div {...fadeUp}>
          <h2 className="grad-text font-display text-2xl font-extrabold sm:text-3xl">About XVL</h2>
          <p className="mt-4 text-sm leading-relaxed text-dim sm:text-base">
            XVL was built for prop firm and serious retail traders who already have a strategy — and keep
            sabotaging it. Instead of just storing your trades, XVL logs and analyzes rule compliance after
            each trade, correlates your emotional state with outcomes, and puts your challenge limits on the
            dashboard so you always know where you stand. Fix the execution, and the results follow.
          </p>
          <Link to="/login?mode=signup" className="mt-8 inline-flex items-center gap-2 rounded bg-profit px-6 py-3 text-sm font-bold text-[var(--btn-ink)] transition hover:brightness-110">
            Start journaling free <ArrowRight className="h-4 w-4" />
          </Link>
        </motion.div>
      </section>

      {/* Footer */}
      <footer className="border-t border-edge/30">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 sm:flex-row sm:px-6">
          <Wordmark compact />
          <div className="flex items-center gap-4 text-sm">
            <Link to="/login" className="text-dim transition-colors hover:text-ink">Log in</Link>
            <Link to="/login?mode=signup" className="font-semibold text-profit transition hover:brightness-110">Sign up</Link>
          </div>
          <p className="text-[11px] text-faint">XVL — journal every trade. Fix your execution.</p>
        </div>
      </footer>
    </div>
  );
}
