import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, Link } from 'react-router-dom';
import { CalendarDays, ListOrdered, ScrollText, ChartPie, Target, Settings, LogOut, Landmark, PanelLeftClose, PanelLeftOpen, ShieldCheck, ShieldOff } from 'lucide-react';
import supabase from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAccounts } from '../contexts/AccountContext';
import { fmtMoney } from '../lib/format';
import { Logo } from './Logo';
import AccountSwitcher from './AccountSwitcher';
import ChatWidget from './ChatWidget';

const NAV = [
  { to: '/app', label: 'Calendar', icon: CalendarDays },
  { to: '/app/trades', label: 'Trades', icon: ListOrdered },
  { to: '/app/rules', label: 'Rules', icon: ScrollText },
  { to: '/app/goals', label: 'Goals', icon: Target },
  { to: '/app/analytics', label: 'Analytics', icon: ChartPie },
  { to: '/app/settings', label: 'Settings', icon: Settings },
];

const SIDEBAR_KEY = 'trd-sidebar-open';

export default function Layout() {
  const { user } = useAuth();
  const { settings } = useSettings();
  const { currentAccount } = useAccounts();
  const navigate = useNavigate();

  // Manual toggle only (no hover triggers). State persists across reloads.
  const [open, setOpen] = useState(() => localStorage.getItem(SIDEBAR_KEY) !== '0');

  // Unobtrusive 2FA status indicator (informational only — nothing is gated).
  const [mfaOn, setMfaOn] = useState<boolean | null>(null);
  useEffect(() => {
    supabase.auth.mfa.listFactors()
      .then(({ data }) => setMfaOn(Boolean(data?.totp?.some((f) => f.status === 'verified'))))
      .catch(() => setMfaOn(null));
  }, []);

  const toggle = () => {
    setOpen((v) => {
      localStorage.setItem(SIDEBAR_KEY, v ? '0' : '1');
      return !v;
    });
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  const name = settings?.display_name || user?.email?.split('@')[0] || 'Trader';

  // Labels fade/slide in sync with the width tween (same duration + easing).
  const labelCls = (extra = '') =>
    `whitespace-nowrap transition-[opacity,transform] duration-[220ms] ease-in-out ${
      open ? 'opacity-100 translate-x-0' : 'pointer-events-none opacity-0 -translate-x-2'
    } ${extra}`;

  return (
    <div className="min-h-screen">
      {/* Desktop sidebar: manual-toggle icon rail <-> full width */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 hidden flex-col overflow-hidden border-r border-edge/30 bg-panel/80 backdrop-blur-md transition-[width] duration-[220ms] ease-in-out lg:flex ${
          open ? 'w-60' : 'w-[68px]'
        }`}
      >
        {/* Logo + toggle */}
        <div className={`flex items-center pb-3 pt-5 ${open ? 'justify-between pl-[14px] pr-3' : 'flex-col gap-2 px-[14px]'}`}>
          <div className="flex items-center gap-2.5">
            <Logo className="h-10 w-10 shrink-0" />
            <span className={labelCls('font-display text-lg font-extrabold tracking-[0.18em] text-ink') + (open ? '' : ' absolute')}>
              XVL
            </span>
          </div>
          <button
            onClick={toggle}
            title={open ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-expanded={open}
            className="rounded-lg border border-edge/40 p-1.5 text-faint transition-colors hover:border-edge hover:bg-white/[0.04] hover:text-ink"
          >
            {open ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>
        </div>

        {/* Account switcher: full when open, icon chip when collapsed */}
        <div className="px-3 pb-4">
          <div className={open ? '' : 'hidden'}>
            <AccountSwitcher />
          </div>
          {!open && (
            <button
              onClick={toggle}
              title={currentAccount ? `${currentAccount.name} · ${fmtMoney(currentAccount.current_balance, 0)}` : 'Trading account'}
              aria-label="Expand sidebar to switch accounts"
              className="flex h-10 w-full items-center justify-center rounded border border-edge/50 bg-canvas/60 text-profit transition-colors hover:border-profit/40"
            >
              <Landmark className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Nav */}
        <nav className="flex-1 space-y-1 px-3">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/app'}
              title={label}
              className={({ isActive }) =>
                `relative flex items-center gap-3 rounded-lg py-2.5 text-sm font-medium transition-colors duration-[220ms] ${
                  open ? 'px-3' : 'justify-center px-0'
                } ${
                  isActive
                    ? 'nav-glow bg-profit/10 text-profit'
                    : 'text-dim hover:bg-white/[0.04] hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {/* Left-edge accent so the active page reads even collapsed */}
                  {isActive && <span className="absolute left-0 top-1/2 h-5 w-[2.5px] -translate-y-1/2 rounded-full bg-profit" style={{ boxShadow: '0 0 8px rgba(var(--glow-rgb), 0.7)' }} />}
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span className={labelCls() + (open ? '' : ' absolute')}>
                    {label}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Profile */}
        <div className="border-t border-edge/30 p-3">
          <div className={`flex items-center gap-3 ${open ? '' : 'justify-center'}`}>
            <div
              title={name}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-profit/15 font-display text-sm font-bold text-profit"
            >
              {name.charAt(0).toUpperCase()}
            </div>
            {open && (
              <>
                <div className="min-w-0 flex-1">
                  <p className={labelCls('flex items-center gap-1.5 truncate text-sm font-semibold text-ink')}>
                    {name}
                    {mfaOn !== null && (
                      <Link
                        to="/app/settings"
                        title={mfaOn ? '2FA enabled' : '2FA off — click to enable in Settings'}
                        className={`inline-flex items-center gap-0.5 rounded px-1 py-px text-[9px] font-bold uppercase tracking-wider ${
                          mfaOn ? 'bg-profit/15 text-profit' : 'bg-white/[0.07] text-faint hover:text-dim'
                        }`}
                      >
                        {mfaOn ? <ShieldCheck className="h-2.5 w-2.5" /> : <ShieldOff className="h-2.5 w-2.5" />}
                        2FA
                      </Link>
                    )}
                  </p>
                  <p className={labelCls('truncate text-[11px] text-faint')}>{user?.email}</p>
                </div>
                <button onClick={signOut} title="Sign out" className="rounded-lg p-2 text-dim transition-colors hover:bg-white/[0.05] hover:text-loss">
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
          {!open && (
            <button
              onClick={signOut}
              title="Sign out"
              aria-label="Sign out"
              className="mt-2 flex w-full items-center justify-center rounded-lg p-2 text-faint transition-colors hover:bg-white/[0.05] hover:text-loss"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-edge/30 bg-canvas/80 px-4 py-2.5 backdrop-blur lg:hidden">
        <Logo className="h-8 w-8" />
        <div className="flex items-center gap-2">
          <div className="w-44">
            <AccountSwitcher compact />
          </div>
          <button onClick={signOut} aria-label="Sign out" className="rounded-lg border border-edge/50 p-2 text-dim hover:text-loss">
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Content: gutter follows the sidebar width with the same tween */}
      <main
        className={`px-4 pb-24 pt-5 transition-[padding] duration-[220ms] ease-in-out sm:px-6 lg:pb-10 lg:pr-8 lg:pt-8 ${
          open ? 'lg:pl-[264px]' : 'lg:pl-[92px]'
        }`}
      >
        <div className="mx-auto max-w-[1240px]">
          <Outlet />
        </div>
      </main>

      {/* AI assistant — answers questions about the user's own trading data */}
      <ChatWidget />

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-edge/40 bg-panel/95 backdrop-blur lg:hidden">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/app'}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[10px] font-semibold ${
                isActive ? 'text-profit' : 'text-faint'
              }`
            }
          >
            <Icon className="h-5 w-5" />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
