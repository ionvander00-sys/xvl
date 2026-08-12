import { setCors, requireUser, toCents, fromCents, startTimer } from './_auth.js';

const TYPES = ['evaluation', 'funded', 'personal'];

function sanitize(body) {
  const out = {};
  if (body.name !== undefined) {
    const name = String(body.name).trim().slice(0, 60);
    if (!name) throw Object.assign(new Error('Account name is required'), { code: 400 });
    out.name = name;
  }
  if (body.account_type !== undefined) {
    if (!TYPES.includes(body.account_type)) throw Object.assign(new Error('Account type must be evaluation, funded or personal'), { code: 400 });
    out.account_type = body.account_type;
  }
  for (const k of ['starting_balance', 'profit_target', 'max_daily_loss', 'max_drawdown']) {
    if (body[k] !== undefined) {
      const n = Number(body[k]);
      if (!Number.isFinite(n) || n < 0) throw Object.assign(new Error(`${k.replace(/_/g, ' ')} must be zero or greater`), { code: 400 });
      out[k] = n;
    }
  }
  if (body.archived !== undefined) out.archived = Boolean(body.archived);
  return out;
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  const done = startTimer('/api/accounts', req);
  try {
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });
    const { client, user } = auth;
    const uid = user.id;

    if (req.method === 'GET') {
      let { data: accounts, error } = await client
        .from('trading_accounts')
        .select('*')
        .eq('user_id', uid)
        .order('id', { ascending: true });
      if (error) throw error;

      // Every user always has at least one account.
      if (!accounts || accounts.length === 0) {
        const { data: settings } = await client.from('user_settings').select('starting_balance').eq('user_id', uid).limit(1);
        const startBal = Number(settings?.[0]?.starting_balance) || 10000;
        const { data: created, error: insErr } = await client
          .from('trading_accounts')
          .insert({ user_id: uid, name: 'Main Account', account_type: 'personal', starting_balance: startBal })
          .select()
          .single();
        if (insErr) throw insErr;
        accounts = [created];
      }

      // Aggregate per-account P&L in one query.
      const { data: pnlRows, error: pErr } = await client
        .from('trades_v3')
        .select('account_id,pnl')
        .eq('user_id', uid)
        .limit(10000);
      if (pErr) throw pErr;
      // Exact per-account aggregation in integer cents.
      const agg = new Map();
      for (const r of pnlRows || []) {
        const cur = agg.get(r.account_id) || { pnlC: 0, count: 0 };
        cur.pnlC += toCents(r.pnl);
        cur.count += 1;
        agg.set(r.account_id, cur);
      }
      const enriched = accounts.map((a) => {
        const s = agg.get(a.id) || { pnlC: 0, count: 0 };
        return {
          ...a,
          net_pnl: fromCents(s.pnlC),
          trade_count: s.count,
          current_balance: fromCents(toCents(a.starting_balance) + s.pnlC),
        };
      });
      return res.status(200).json({ accounts: enriched });
    }

    if (req.method === 'POST') {
      const patch = sanitize(req.body || {});
      if (!patch.name) return res.status(400).json({ error: 'Account name is required' });
      const row = {
        user_id: uid,
        name: patch.name,
        account_type: patch.account_type ?? 'personal',
        starting_balance: patch.starting_balance ?? 10000,
        profit_target: patch.profit_target ?? 0,
        max_daily_loss: patch.max_daily_loss ?? 0,
        max_drawdown: patch.max_drawdown ?? 0,
      };
      const { data, error } = await client.from('trading_accounts').insert(row).select().single();
      if (error) throw error;
      return res.status(201).json({ ...data, net_pnl: 0, trade_count: 0, current_balance: Number(data.starting_balance) || 0 });
    }

    if (req.method === 'PUT') {
      const { id } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Account id is required' });
      const patch = sanitize(req.body);
      if (Object.keys(patch).length === 0) return res.status(400).json({ error: 'Nothing to update' });
      const { data, error } = await client
        .from('trading_accounts')
        .update(patch)
        .eq('id', id)
        .eq('user_id', uid)
        .select();
      if (error) throw error;
      if (!data || data.length === 0) return res.status(404).json({ error: 'Account not found' });
      return res.status(200).json(data[0]);
    }

    if (req.method === 'DELETE') {
      const { id } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Account id is required' });
      // Never delete the last account.
      const { data: all, error: aErr } = await client.from('trading_accounts').select('id').eq('user_id', uid);
      if (aErr) throw aErr;
      if ((all || []).length <= 1) return res.status(400).json({ error: 'You need at least one trading account' });

      // Cascade: remove this account's trades + their side-table rows.
      const { data: tids, error: tErr } = await client.from('trades_v3').select('id').eq('user_id', uid).eq('account_id', id).limit(10000);
      if (tErr) throw tErr;
      const ids = (tids || []).map((t) => t.id);
      if (ids.length) {
        for (let i = 0; i < ids.length; i += 500) {
          const chunk = ids.slice(i, i + 500);
          const { error: cErr } = await client.from('trade_compliance').delete().eq('user_id', uid).in('trade_id', chunk);
          if (cErr) throw cErr;
          const { error: eErr } = await client.from('trade_emotions').delete().eq('user_id', uid).in('trade_id', chunk);
          if (eErr) throw eErr;
        }
        const { error: dErr } = await client.from('trades_v3').delete().eq('user_id', uid).eq('account_id', id);
        if (dErr) throw dErr;
      }
      const { error } = await client.from('trading_accounts').delete().eq('id', id).eq('user_id', uid);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('accounts API error:', err);
    return res.status(err.code === 400 ? 400 : 500).json({ error: err.message || 'Server error' });
  } finally {
    done();
  }
}
