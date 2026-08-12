import { setCors, requireUser, toCents, startTimer, rateLimit } from './_auth.js';

const TABLE = 'trades_v3';
const SORTABLE = { trade_date: 'trade_date', pnl: 'pnl', symbol: 'symbol', quantity: 'quantity' };
const FIELDS = [
  'trade_date', 'symbol', 'direction', 'entry_price', 'exit_price', 'quantity', 'commission', 'pnl',
  'entry_time', 'notes', 'image_url', 'risk_pct', 'profit', 'strategy', 'rr', 'stop_loss',
];
const EMOTIONS = ['Calm', 'Confident', 'FOMO', 'Revenge', 'Tilted', 'Impatient', 'Hesitant', 'Other'];

function sanitize(body) {
  const out = {};
  for (const f of FIELDS) if (body[f] !== undefined) out[f] = body[f];
  // user_id is NEVER taken from the request body — it is always derived from the verified JWT.
  delete out.user_id;
  if (out.symbol !== undefined) out.symbol = String(out.symbol).trim().toUpperCase().slice(0, 20);
  if (out.direction !== undefined && !['long', 'short'].includes(out.direction)) {
    throw Object.assign(new Error('Direction must be long or short'), { code: 400 });
  }
  const MAX_ABS = 1e9; // reject impossible magnitudes before they hit the DB
  for (const k of ['entry_price', 'exit_price', 'quantity', 'commission', 'pnl', 'risk_pct', 'profit', 'stop_loss']) {
    if (out[k] !== undefined && out[k] !== null) {
      const n = Number(out[k]);
      if (!Number.isFinite(n)) throw Object.assign(new Error(`Invalid value for ${k}`), { code: 400 });
      if (Math.abs(n) > MAX_ABS) throw Object.assign(new Error(`${k.replace(/_/g, ' ')} is out of range`), { code: 400 });
      out[k] = n;
    }
  }
  for (const k of ['entry_price', 'exit_price', 'quantity', 'commission', 'stop_loss']) {
    if (out[k] !== undefined && out[k] !== null && out[k] < 0) {
      throw Object.assign(new Error(`${k.replace(/_/g, ' ')} cannot be negative`), { code: 400 });
    }
  }
  // Store money at exact cent precision (display rounding happens client-side).
  for (const k of ['commission', 'pnl', 'profit']) {
    if (typeof out[k] === 'number') out[k] = toCents(out[k]) / 100;
  }
  if (out.risk_pct !== undefined && out.risk_pct !== null && (out.risk_pct < 0 || out.risk_pct > 100)) {
    throw Object.assign(new Error('Risk % must be between 0 and 100'), { code: 400 });
  }
  if (out.trade_date !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(out.trade_date)) {
      throw Object.assign(new Error('Invalid trade date'), { code: 400 });
    }
    const yr = Number(out.trade_date.slice(0, 4));
    if (yr < 1990 || yr > 2100 || Number.isNaN(new Date(out.trade_date).getTime())) {
      throw Object.assign(new Error('Trade date is out of range'), { code: 400 });
    }
  }
  if (out.entry_time !== undefined && out.entry_time !== null) {
    const tm = String(out.entry_time).slice(0, 5);
    if (tm && !/^([01]\d|2[0-3]):[0-5]\d$/.test(tm)) {
      throw Object.assign(new Error('Time must be HH:MM'), { code: 400 });
    }
    out.entry_time = tm || null;
  }
  if (out.notes !== undefined && out.notes !== null) {
    out.notes = String(out.notes).slice(0, 2000) || null;
  }
  if (out.strategy !== undefined && out.strategy !== null) {
    out.strategy = String(out.strategy).trim().slice(0, 60) || null;
  }
  if (out.rr !== undefined && out.rr !== null) {
    const rr = String(out.rr).trim().slice(0, 15);
    if (rr === '') out.rr = null;
    else if (!/^\d+(\.\d+)?:\d+(\.\d+)?$/.test(rr)) {
      throw Object.assign(new Error('R:R must look like 1:2.5'), { code: 400 });
    } else out.rr = rr;
  }
  if (out.image_url !== undefined && out.image_url !== null) {
    const url = String(out.image_url).slice(0, 600);
    if (url && !/^https?:\/\//.test(url)) throw Object.assign(new Error('Invalid image URL'), { code: 400 });
    out.image_url = url || null;
  }
  return out;
}

/* Rule-compliance data lives in a side table (one row per trade). */
function sanitizeCompliance(body) {
  const hasFollowed = body.rules_followed !== undefined;
  const hasChecked = body.checked_rule_ids !== undefined;
  if (!hasFollowed && !hasChecked) return null;
  const followed = body.rules_followed === null || body.rules_followed === undefined ? null : Boolean(body.rules_followed);
  let checked = [];
  if (Array.isArray(body.checked_rule_ids)) {
    checked = body.checked_rule_ids.map((x) => parseInt(x, 10)).filter((n) => Number.isFinite(n)).slice(0, 200);
  }
  return { followed, checked };
}

/* Emotion/state tag also lives in a side table (one row per trade). */
function sanitizeEmotion(body) {
  if (body.emotion_state === undefined) return undefined; // no change requested
  const v = body.emotion_state;
  if (v === null || v === '') return null;
  const s = String(v).trim();
  const match = EMOTIONS.find((e) => e.toLowerCase() === s.toLowerCase());
  if (!match) throw Object.assign(new Error('Invalid emotion state'), { code: 400 });
  return match;
}

async function verifyAccount(client, uid, accountId) {
  const { data, error } = await client
    .from('trading_accounts')
    .select('id')
    .eq('id', accountId)
    .eq('user_id', uid)
    .limit(1);
  if (error) throw error;
  if (!data || data.length === 0) throw Object.assign(new Error('Trading account not found'), { code: 400 });
}

async function mergeExtras(client, uid, trades) {
  if (!trades.length) return trades;
  const ids = trades.map((t) => t.id);
  const [compRes, emoRes] = await Promise.all([
    client.from('trade_compliance').select('*').eq('user_id', uid).in('trade_id', ids),
    client.from('trade_emotions').select('*').eq('user_id', uid).in('trade_id', ids),
  ]);
  if (compRes.error) throw compRes.error;
  if (emoRes.error) throw emoRes.error;
  const compMap = new Map((compRes.data || []).map((c) => [c.trade_id, c]));
  const emoMap = new Map((emoRes.data || []).map((e) => [e.trade_id, e]));
  return trades.map((t) => {
    const c = compMap.get(t.id);
    const e = emoMap.get(t.id);
    return {
      ...t,
      rules_followed: c && c.rules_followed !== null ? Boolean(c.rules_followed) : null,
      checked_rule_ids: Array.isArray(c?.checked_rules) ? c.checked_rules : [],
      emotion_state: e?.emotion_state ?? null,
    };
  });
}

async function saveCompliance(client, uid, tradeId, comp) {
  if (comp === null) return;
  if (comp.followed === null && comp.checked.length === 0) {
    const { error } = await client.from('trade_compliance').delete().eq('trade_id', tradeId).eq('user_id', uid);
    if (error) throw error;
    return;
  }
  const { error } = await client
    .from('trade_compliance')
    .upsert({ trade_id: tradeId, user_id: uid, rules_followed: comp.followed, checked_rules: comp.checked }, { onConflict: 'trade_id' });
  if (error) throw error;
}

async function saveEmotion(client, uid, tradeId, emotion) {
  if (emotion === undefined) return;
  if (emotion === null) {
    const { error } = await client.from('trade_emotions').delete().eq('trade_id', tradeId).eq('user_id', uid);
    if (error) throw error;
    return;
  }
  const { error } = await client
    .from('trade_emotions')
    .upsert({ trade_id: tradeId, user_id: uid, emotion_state: emotion }, { onConflict: 'trade_id' });
  if (error) throw error;
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  const done = startTimer('/api/trades', req);
  try {
    if (req.method !== 'GET' && !rateLimit(req, 'trades-mutate', 60, 60_000)) {
      return res.status(429).json({ error: 'Too many requests — slow down a moment.' });
    }
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });
    const { client, user } = auth;
    // Every query below is explicitly scoped to the verified JWT user id.
    const uid = user.id;

    if (req.method === 'GET') {
      const accountId = parseInt(req.query.account_id || '', 10);
      const hasAccount = Number.isFinite(accountId);

      // Distinct strategies for the autocomplete, most-used first — only this user's.
      if (req.query.facet === 'strategies') {
        let q = client.from(TABLE).select('strategy').eq('user_id', uid).not('strategy', 'is', null).limit(2000);
        if (hasAccount) q = q.eq('account_id', accountId);
        const { data, error } = await q;
        if (error) throw error;
        const counts = new Map();
        for (const row of data) {
          const s = (row.strategy || '').trim();
          if (s) counts.set(s, (counts.get(s) || 0) + 1);
        }
        const strategies = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s).slice(0, 40);
        return res.status(200).json({ strategies });
      }

      // Lightweight full-history feed for the equity curve (chronological order,
      // same ordering as the account-status balance calculation).
      if (req.query.facet === 'equity') {
        let q = client
          .from(TABLE)
          .select('trade_date,pnl')
          .eq('user_id', uid)
          .order('trade_date', { ascending: true })
          .order('id', { ascending: true })
          .limit(10000);
        if (hasAccount) q = q.eq('account_id', accountId);
        const { data, error } = await q;
        if (error) throw error;
        return res.status(200).json({ points: data });
      }

      const { from, to, symbol, direction, sort = 'trade_date', dir = 'desc' } = req.query;
      const limit = Math.min(parseInt(req.query.limit || '100', 10) || 100, 10000);
      const offset = parseInt(req.query.offset || '0', 10) || 0;

      let q = client.from(TABLE).select('*', { count: 'exact' }).eq('user_id', uid);
      if (hasAccount) q = q.eq('account_id', accountId);
      if (from) q = q.gte('trade_date', from);
      if (to) q = q.lte('trade_date', to);
      if (symbol) q = q.ilike('symbol', `%${String(symbol).trim()}%`);
      if (direction && ['long', 'short'].includes(direction)) q = q.eq('direction', direction);

      const asc = dir === 'asc';
      const col = SORTABLE[sort] || 'trade_date';
      q = q.order(col, { ascending: asc });
      if (col !== 'trade_date') q = q.order('trade_date', { ascending: asc });
      q = q.order('entry_time', { ascending: asc, nullsFirst: false }).order('id', { ascending: asc });
      q = q.range(offset, offset + limit - 1);

      const { data, count, error } = await q;
      if (error) throw error;
      const merged = await mergeExtras(client, uid, data);
      return res.status(200).json({ trades: merged, total: count ?? data.length });
    }

    if (req.method === 'POST') {
      const t = sanitize(req.body || {});
      const comp = sanitizeCompliance(req.body || {});
      const emotion = sanitizeEmotion(req.body || {});
      const accountId = parseInt(req.body?.account_id ?? '', 10);
      if (!Number.isFinite(accountId)) return res.status(400).json({ error: 'Trading account is required' });
      await verifyAccount(client, uid, accountId);
      if (!t.symbol) return res.status(400).json({ error: 'Symbol is required' });
      if (!t.trade_date) return res.status(400).json({ error: 'Date is required' });
      if (!t.direction) return res.status(400).json({ error: 'Direction is required' });
      if (!(t.quantity > 0)) return res.status(400).json({ error: 'Quantity must be greater than 0' });
      if (typeof t.pnl !== 'number') return res.status(400).json({ error: 'P&L is required' });
      const { data, error } = await client.from(TABLE).insert({ ...t, user_id: uid, account_id: accountId }).select().single();
      if (error) throw error;
      // Compensating rollback: if side-table writes fail, remove the trade so
      // a partial record can never exist.
      try {
        await saveCompliance(client, uid, data.id, comp);
        await saveEmotion(client, uid, data.id, emotion);
      } catch (sideErr) {
        await client.from(TABLE).delete().eq('id', data.id).eq('user_id', uid);
        throw sideErr;
      }
      const [merged] = await mergeExtras(client, uid, [data]);
      return res.status(201).json(merged);
    }

    if (req.method === 'PUT') {
      const { id } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Trade id is required' });
      const t = sanitize(req.body);
      const comp = sanitizeCompliance(req.body);
      const emotion = sanitizeEmotion(req.body);
      // Allow moving a trade between the user's own accounts.
      if (req.body.account_id !== undefined) {
        const accountId = parseInt(req.body.account_id, 10);
        if (!Number.isFinite(accountId)) return res.status(400).json({ error: 'Invalid trading account' });
        await verifyAccount(client, uid, accountId);
        t.account_id = accountId;
      }
      const { data, error } = await client
        .from(TABLE)
        .update(t)
        .eq('id', id)
        .eq('user_id', uid) // ownership check: can only edit your own trades
        .select();
      if (error) throw error;
      if (!data || data.length === 0) return res.status(404).json({ error: 'Trade not found' });
      await saveCompliance(client, uid, data[0].id, comp);
      await saveEmotion(client, uid, data[0].id, emotion);
      const [merged] = await mergeExtras(client, uid, [data[0]]);
      return res.status(200).json(merged);
    }

    if (req.method === 'DELETE') {
      const { id, all, account_id } = req.body || {};
      if (all === true) {
        // Scoped wipe: only the given account's trades (or everything if none given).
        let idsQ = client.from(TABLE).select('id').eq('user_id', uid).limit(10000);
        if (account_id !== undefined && account_id !== null) idsQ = idsQ.eq('account_id', account_id);
        const { data: tids, error: iErr } = await idsQ;
        if (iErr) throw iErr;
        const ids = (tids || []).map((t) => t.id);
        for (let i = 0; i < ids.length; i += 500) {
          const chunk = ids.slice(i, i + 500);
          const { error: cErr } = await client.from('trade_compliance').delete().eq('user_id', uid).in('trade_id', chunk);
          if (cErr) throw cErr;
          const { error: eErr } = await client.from('trade_emotions').delete().eq('user_id', uid).in('trade_id', chunk);
          if (eErr) throw eErr;
        }
        let delQ = client.from(TABLE).delete().eq('user_id', uid);
        if (account_id !== undefined && account_id !== null) delQ = delQ.eq('account_id', account_id);
        const { error } = await delQ;
        if (error) throw error;
        return res.status(200).json({ ok: true });
      }
      if (!id) return res.status(400).json({ error: 'Trade id is required' });
      const { error: cErr } = await client.from('trade_compliance').delete().eq('trade_id', id).eq('user_id', uid);
      if (cErr) throw cErr;
      const { error: eErr } = await client.from('trade_emotions').delete().eq('trade_id', id).eq('user_id', uid);
      if (eErr) throw eErr;
      const { error } = await client
        .from(TABLE)
        .delete()
        .eq('id', id)
        .eq('user_id', uid); // ownership check: can only delete your own trades
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('trades API error:', err);
    return res.status(err.code === 400 ? 400 : 500).json({ error: err.message || 'Server error' });
  } finally {
    done();
  }
}
