import { setCors, requireUser, toCents, fromCents, startTimer } from './_auth.js';

/**
 * Account status for the dashboard widget: equity, drawdown usage and
 * today's P&L for ONE trading account (the one selected in the switcher).
 */
export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  const done = startTimer('/api/prop', req);
  try {
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });
    const { client, user } = auth;
    const uid = user.id;

    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

    const accountId = parseInt(req.query.account_id || '', 10);
    if (!Number.isFinite(accountId)) return res.status(400).json({ error: 'account_id is required' });

    const { data: accounts, error: aErr } = await client
      .from('trading_accounts')
      .select('*')
      .eq('id', accountId)
      .eq('user_id', uid)
      .limit(1);
    if (aErr) throw aErr;
    const account = accounts?.[0];
    if (!account) return res.status(404).json({ error: 'Account not found' });

    const { data: trades, error: tErr } = await client
      .from('trades_v3')
      .select('trade_date,pnl')
      .eq('user_id', uid)
      .eq('account_id', accountId)
      .order('trade_date', { ascending: true })
      .order('id', { ascending: true })
      .limit(10000);
    if (tErr) throw tErr;

    // Exact fixed-point equity walk: all accumulation in integer cents so
    // balance/drawdown figures can never pick up float drift.
    const startingC = toCents(account.starting_balance);
    const today = /^\d{4}-\d{2}-\d{2}$/.test(req.query.today || '') ? req.query.today : null;

    let equityC = startingC;
    let peakC = startingC;
    let maxDrawdownSeenC = 0;
    let todayPnlC = 0;
    let netPnlC = 0;
    for (const t of trades) {
      const pC = toCents(t.pnl);
      netPnlC += pC;
      equityC += pC;
      if (equityC > peakC) peakC = equityC;
      const ddC = peakC - equityC;
      if (ddC > maxDrawdownSeenC) maxDrawdownSeenC = ddC;
      if (today && t.trade_date === today) todayPnlC += pC;
    }

    return res.status(200).json({
      account,
      stats: {
        currentBalance: fromCents(equityC),
        netPnl: fromCents(netPnlC),
        todayPnl: fromCents(todayPnlC),
        peakEquity: fromCents(peakC),
        drawdownUsed: fromCents(Math.max(0, peakC - equityC)),
        maxDrawdownSeen: fromCents(maxDrawdownSeenC),
        tradeCount: trades.length,
      },
    });
  } catch (err) {
    console.error('prop API error:', err);
    return res.status(500).json({ error: err.message || 'Server error' });
  } finally {
    done();
  }
}
