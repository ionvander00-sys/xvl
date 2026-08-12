import { setCors, requireUser, toCents, fromCents, startTimer } from './_auth.js';

function shiftISO(iso, delta) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  const done = startTimer('/api/reviews', req);
  try {
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });
    const { client, user } = auth;
    const uid = user.id;

    if (req.method === 'GET') {
      const weekStart = req.query.week_start;

      // History list of past reviews.
      if (!weekStart) {
        const { data, error } = await client
          .from('weekly_reviews')
          .select('*')
          .eq('user_id', uid)
          .order('week_start_date', { ascending: false })
          .limit(200);
        if (error) throw error;
        return res.status(200).json({ reviews: data });
      }

      // Auto-generated stats for one week + existing review (if any).
      // Stats respect the currently selected trading account (account_id param);
      // the takeaway itself is one per user per week.
      if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) return res.status(400).json({ error: 'Invalid week_start' });
      const weekEnd = shiftISO(weekStart, 6);
      const accountId = parseInt(req.query.account_id || '', 10);

      let tradesQ = client.from('trades_v3').select('id,pnl').eq('user_id', uid).gte('trade_date', weekStart).lte('trade_date', weekEnd).limit(5000);
      if (Number.isFinite(accountId)) tradesQ = tradesQ.eq('account_id', accountId);

      // Dismissal is scoped per USER + week (+ account) — a private row in
      // review_dismissals, never a shared/global flag. RLS enforces the same.
      let dismissQ = client.from('review_dismissals').select('id').eq('user_id', uid).eq('week_start_date', weekStart).limit(1);
      if (Number.isFinite(accountId)) dismissQ = dismissQ.eq('account_id', accountId);

      const [tradesRes, rulesRes, reviewRes, dismissRes] = await Promise.all([
        tradesQ,
        client.from('rules').select('id,text').eq('user_id', uid),
        client.from('weekly_reviews').select('*').eq('user_id', uid).eq('week_start_date', weekStart).limit(1),
        dismissQ,
      ]);
      for (const r of [tradesRes, rulesRes, reviewRes, dismissRes]) if (r.error) throw r.error;

      const trades = tradesRes.data;
      let comp = [];
      if (trades.length) {
        const { data, error } = await client
          .from('trade_compliance')
          .select('*')
          .eq('user_id', uid)
          .in('trade_id', trades.map((t) => t.id));
        if (error) throw error;
        comp = data;
      }

      let wins = 0, losses = 0, totalPnlC = 0;
      for (const t of trades) {
        const pC = toCents(t.pnl);
        totalPnlC += pC;
        if (pC > 0) wins++;
        else if (pC < 0) losses++;
      }
      const followed = comp.filter((c) => c.rules_followed === true).length;

      // Most-broken rule: for rule-breaking trades, count rules NOT ticked on that trade.
      const ruleMap = new Map(rulesRes.data.map((r) => [r.id, r.text]));
      const brokenCounts = new Map();
      for (const c of comp) {
        if (c.rules_followed !== false) continue;
        const checked = new Set(Array.isArray(c.checked_rules) ? c.checked_rules : []);
        for (const [rid] of ruleMap) {
          if (!checked.has(rid)) brokenCounts.set(rid, (brokenCounts.get(rid) || 0) + 1);
        }
      }
      let mostBroken = null;
      for (const [rid, count] of brokenCounts) {
        if (!mostBroken || count > mostBroken.count) mostBroken = { id: rid, text: ruleMap.get(rid) ?? 'Deleted rule', count };
      }

      const total = trades.length;
      return res.status(200).json({
        review: reviewRes.data?.[0] ?? null,
        dismissed: (dismissRes.data?.length ?? 0) > 0,
        stats: {
          weekStart,
          weekEnd,
          totalTrades: total,
          wins,
          losses,
          winRate: wins + losses > 0 ? (wins / (wins + losses)) * 100 : 0,
          totalPnl: fromCents(totalPnlC),
          trackedTrades: comp.length,
          followedTrades: followed,
          disciplinePct: total > 0 ? (followed / total) * 100 : 0,
          mostBrokenRule: mostBroken,
        },
      });
    }

    if (req.method === 'POST') {
      const { week_start_date, action } = req.body || {};

      // Dismiss / restore the weekly review banner — per user, per week,
      // per account. Writes a row keyed by the verified JWT user id only.
      if (action === 'dismiss' || action === 'restore') {
        if (!week_start_date || !/^\d{4}-\d{2}-\d{2}$/.test(week_start_date)) {
          return res.status(400).json({ error: 'Valid week_start_date is required' });
        }
        const accId = req.body.account_id != null ? parseInt(req.body.account_id, 10) : null;
        if (action === 'dismiss') {
          // Idempotent: skip if this user already dismissed this week/account.
          let existQ = client.from('review_dismissals').select('id').eq('user_id', uid).eq('week_start_date', week_start_date).limit(1);
          if (Number.isFinite(accId)) existQ = existQ.eq('account_id', accId);
          const { data: existing, error: exErr } = await existQ;
          if (exErr) throw exErr;
          if (!existing?.length) {
            const { error } = await client
              .from('review_dismissals')
              .insert({ user_id: uid, week_start_date, account_id: Number.isFinite(accId) ? accId : null });
            if (error) throw error;
          }
          return res.status(200).json({ ok: true, dismissed: true });
        }
        // restore: clear this user's dismissals for the week (all accounts,
        // so “bring it back” always works even after switching accounts).
        const { error } = await client
          .from('review_dismissals')
          .delete()
          .eq('user_id', uid)
          .eq('week_start_date', week_start_date);
        if (error) throw error;
        return res.status(200).json({ ok: true, dismissed: false });
      }

      const text = String(req.body?.takeaway_text ?? '').trim().slice(0, 4000);
      if (!week_start_date || !/^\d{4}-\d{2}-\d{2}$/.test(week_start_date)) {
        return res.status(400).json({ error: 'Valid week_start_date is required' });
      }
      if (!text) return res.status(400).json({ error: 'Takeaway text is required' });

      const { data: existing, error: selErr } = await client
        .from('weekly_reviews')
        .select('id')
        .eq('user_id', uid)
        .eq('week_start_date', week_start_date)
        .limit(1);
      if (selErr) throw selErr;

      if (existing?.length) {
        const { data, error } = await client
          .from('weekly_reviews')
          .update({ takeaway_text: text })
          .eq('id', existing[0].id)
          .eq('user_id', uid)
          .select()
          .single();
        if (error) throw error;
        return res.status(200).json(data);
      }
      const { data, error } = await client
        .from('weekly_reviews')
        .insert({ user_id: uid, week_start_date, takeaway_text: text })
        .select()
        .single();
      if (error) throw error;
      return res.status(201).json(data);
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('reviews API error:', err);
    return res.status(500).json({ error: err.message || 'Server error' });
  } finally {
    done();
  }
}
