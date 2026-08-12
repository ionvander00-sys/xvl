import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import { fetchAccounts } from '../lib/api';
import type { TradingAccount } from '../lib/types';
import { useAuth } from './AuthContext';

interface AccountCtx {
  accounts: TradingAccount[]; // all, incl. archived
  activeAccounts: TradingAccount[]; // shown in the switcher
  currentAccount: TradingAccount | null;
  loading: boolean;
  selectAccount: (id: number) => void;
  refresh: () => Promise<void>;
}

const AccountContext = createContext<AccountCtx>({
  accounts: [],
  activeAccounts: [],
  currentAccount: null,
  loading: true,
  selectAccount: () => {},
  refresh: async () => {},
});

export function AccountProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<TradingAccount[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const storageKey = user ? `trd-account-${user.id}` : null;

  const refresh = useCallback(async () => {
    if (!user) {
      setAccounts([]);
      setSelectedId(null);
      setLoading(false);
      return;
    }
    try {
      const list = await fetchAccounts();
      setAccounts(list);
    } catch (err) {
      console.error('Failed to load trading accounts:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setLoading(true);
    if (storageKey) {
      const saved = parseInt(localStorage.getItem(storageKey) ?? '', 10);
      setSelectedId(Number.isFinite(saved) ? saved : null);
    }
    refresh();
  }, [refresh, storageKey]);

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.archived), [accounts]);

  const currentAccount = useMemo(() => {
    if (activeAccounts.length === 0) return null;
    return activeAccounts.find((a) => a.id === selectedId) ?? activeAccounts[0];
  }, [activeAccounts, selectedId]);

  const selectAccount = useCallback((id: number) => {
    setSelectedId(id);
    if (storageKey) localStorage.setItem(storageKey, String(id));
  }, [storageKey]);

  return (
    <AccountContext.Provider value={{ accounts, activeAccounts, currentAccount, loading, selectAccount, refresh }}>
      {children}
    </AccountContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAccounts = () => useContext(AccountContext);
