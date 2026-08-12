import { setCors, requireUser, toCents, fromCents, startTimer, rateLimit } from './_auth.js';

/**
 * XVL Assistant — answers questions about the logged-in user's OWN trading
 * data. Every query is scoped to the verified JWT user id (and the selected
 * trading account). Stats are computed server-side with the same fixed-point
 * cent math as Analytics; the answer layer then either:
 *  - passes the REAL computed numbers to an LLM (if ANTHROPIC_API_KEY or
 *    OPENAI_API_KEY is configured) with strict grounding instructions, or
 *  - uses the built-in deterministic answer engine (no key required).
 * Guardrails: market predictions / buy-sell advice are declined.
 */

const fmt = (c) => {
  const v = fromCents(c);
  const sign = v < 0 ? '-' : '';
  return `${sign}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
const pct = (v) => `${v.toFixed(1)}%`;

function computeStats(trades, extras, rules, account) {
  const byStrategy = new Map();
  const byEmotion = new Map();
  const byDay = new Map();
  let wins = 0, losses = 0, be = 0, netC = 0, grossWinC = 0, grossLossC = 0;
  let followed = { n: 0, pnlC: 0, wins: 0, losses: 0 };
  let broken = { n: 0, pnlC: 0, wins: 0, losses: 0 };
  const brokenRuleCounts = new Map();

  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonth = `${lastMonthDate.getFullYear()}-${String(lastMonthDate.getMonth() + 1).padStart(2, '0')}`;
  const monthAgg = { this: { n: 0, pnlC: 0, wins: 0, losses: 0, brokenN: 0 }, last: { n: 0, pnlC: 0, wins: 0, losses: 0, brokenN: 0 } };

  for (const t of trades) {
    const pC = toCents(t.pnl);
    netC += pC;
    if (pC > 0) { wins++; grossWinC += pC; } else if (pC < 0) { losses++; grossLossC += -pC; } else be++;

    const s = (t.strategy || '').trim();
    if (s) {
      const e = byStrategy.get(s) || { n: 0, pnlC: 0, wins: 0, losses: 0 };
      e.n++; e.pnlC += pC; if (pC > 0) e.wins++; else if (pC < 0) e.losses++;
      byStrategy.set(s, e);
    }
    const x = extras.get(t.id);
    if (x?.emotion) {
      const e = byEmotion.get(x.emotion) || { n: 0, pnlC: 0, wins: 0, losses: 0 };
      e.n++; e.pnlC += pC; if (pC > 0) e.wins++; else if (pC < 0) e.losses++;
      byEmotion.set(x.emotion, e);
    }
    const mk = t.trade_date.slice(0, 7);
    const m = mk === thisMonth ? monthAgg.this : mk === lastMonth ? monthAgg.last : null;
    if (m) { m.n++; m.pnlC += pC; if (pC > 0) m.wins++; else if (pC < 0) m.losses++; }

    if (x && x.rulesFollowed === true) { followed.n++; followed.pnlC += pC; if (pC > 0) followed.wins++; else if (pC < 0) followed.losses++; }
    if (x && x.rulesFollowed === false) {
      broken.n++; broken.pnlC += pC; if (pC > 0) broken.wins++; else if (pC < 0) broken.losses++;
      if (m) m.brokenN++;
      const checked = new Set(x.checked || []);
      for (const r of rules) if (!checked.has(r.id)) brokenRuleCounts.set(r.text, (brokenRuleCounts.get(r.text) || 0) + 1);
    }

    const arr = byDay.get(t.trade_date) || [];
    arr.push({ time: t.entry_time || '99:99', id: t.id, pC, risk: t.risk_pct });
    byDay.set(t.trade_date, arr);
  }

  // After-loss behaviour: trades taken immediately after a loss on the same day.
  let afterLoss = { n: 0, pnlC: 0, wins: 0, losses: 0, riskSum: 0, riskN: 0 };
  let baseline = { riskSum: 0, riskN: 0 };
  for (const arr of byDay.values()) {
    arr.sort((a, b) => a.time.localeCompare(b.time) || a.id - b.id);
    for (let i = 0; i < arr.length; i++) {
      if (arr[i].risk != null) { baseline.riskSum += Number(arr[i].risk); baseline.riskN++; }
      if (i > 0 && arr[i - 1].pC < 0) {
        afterLoss.n++; afterLoss.pnlC += arr[i].pC;
        if (arr[i].pC > 0) afterLoss.wins++; else if (arr[i].pC < 0) afterLoss.losses++;
        if (arr[i].risk != null) { afterLoss.riskSum += Number(arr[i].risk); afterLoss.riskN++; }
      }
    }
  }

  const wr = (w, l) => (w + l > 0 ? (w / (w + l)) * 100 : 0);
  const strategies = [...byStrategy.entries()].map(([name, e]) => ({ name, trades: e.n, netPnl: fromCents(e.pnlC), winRate: wr(e.wins, e.losses) })).sort((a, b) => b.netPnl - a.netPnl);
  const emotions = [...byEmotion.entries()].map(([name, e]) => ({ name, trades: e.n, netPnl: fromCents(e.pnlC), winRate: wr(e.wins, e.losses) })).sort((a, b) => b.trades - a.trades);
  const mostBroken = [...brokenRuleCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([text, n]) => ({ rule: text, timesBroken: n }));

  return {
    accountName: account?.name ?? 'your account',
    totalTrades: trades.length,
    wins, losses, breakeven: be,
    winRate: wr(wins, losses),
    netPnlC: netC,
    profitFactor: grossLossC > 0 ? grossWinC / grossLossC : (grossWinC > 0 ? null : 0),
    avgWinC: wins ? Math.round(grossWinC / wins) : 0,
    avgLossC: losses ? Math.round(grossLossC / losses) : 0,
    strategies, emotions,
    discipline: {
      followed: { trades: followed.n, netPnlC: followed.pnlC, winRate: wr(followed.wins, followed.losses) },
      broken: { trades: broken.n, netPnlC: broken.pnlC, winRate: wr(broken.wins, broken.losses) },
      mostBroken,
    },
    afterLoss: {
      trades: afterLoss.n, netPnlC: afterLoss.pnlC, winRate: wr(afterLoss.wins, afterLoss.losses),
      avgRisk: afterLoss.riskN ? afterLoss.riskSum / afterLoss.riskN : null,
      baselineRisk: baseline.riskN ? baseline.riskSum / baseline.riskN : null,
    },
    months: {
      thisMonth: { label: thisMonth, trades: monthAgg.this.n, netPnlC: monthAgg.this.pnlC, winRate: wr(monthAgg.this.wins, monthAgg.this.losses), ruleBreaks: monthAgg.this.brokenN },
      lastMonth: { label: lastMonth, trades: monthAgg.last.n, netPnlC: monthAgg.last.pnlC, winRate: wr(monthAgg.last.wins, monthAgg.last.losses), ruleBreaks: monthAgg.last.brokenN },
    },
  };
}

const OUT_OF_SCOPE = /\b(predict|prediction|forecast|will (the )?(market|price|stock|btc|bitcoin)|should i (buy|sell|short|long)|price target|next week.*(market|price)|tomorrow.*(market|price)|what stock|which stock should|crypto to buy|signal)\b/i;

/* Conversational intents — handled BEFORE any stats classification so
   greetings and small talk never get a stats dump or a broken reply. */
const GREETING = /^\s*(hi|hii+|hiya|hey+|heya|hello+|yo|yoo+|sup|whats? ?up|wass?up|good (morning|afternoon|evening)|howdy|greetings|hola)([ ,]+(there|man|dude|bro|friend|assistant|xvl|everyone|all))?\s*[!.?👋✌️😊]*\s*$/i;
const THANKS = /^\s*(thanks?( you| u)?( so much| a lot)?|thx|ty|tysm|cheers|appreciate (it|you)|nice|awesome|great|cool|perfect|got it|ok(ay)?|k)\s*[!.🙏👍]*\s*$/i;
const BYE = /^\s*(bye+|goodbye|see (ya|you)|later|good ?night|gn|cya)\s*[!.👋]*\s*$/i;
const WHO = /(what can you (do|help)|what do you do|who are you|what are you|how do you work|help me|^\s*help\s*$|what is this|introduce yourself|capabilities)/i;
const HOW_ARE_YOU = /^\s*(how are you|how'?s it going|how are things|you (ok|good|alright))\??\s*$/i;

function conversationalAnswer(q, s) {
  if (GREETING.test(q)) {
    const hasData = s.totalTrades > 0;
    return `Hey! I'm the XVL assistant — I analyze your own logged trading data.${hasData ? ` You've got **${s.totalTrades}** trades in ${s.accountName} to dig into.` : ''} Ask me about your win rate, best strategy, rule compliance, or how you trade after losses.`;
  }
  if (THANKS.test(q)) {
    return "You're welcome! Anything else you want to check — win rate, strategies, discipline, emotional patterns?";
  }
  if (BYE.test(q)) {
    return 'See you — good luck out there, and keep logging those trades!';
  }
  if (HOW_ARE_YOU.test(q)) {
    return "Doing great, thanks! More importantly — how's your trading going? Ask me for a snapshot and I'll pull your latest numbers.";
  }
  if (WHO.test(q)) {
    return `I'm the **XVL assistant**. I answer questions about your own trading journal — nothing made up, everything computed from your logged trades. I can tell you:\n- Your **win rate** and P&L (overall, this month, last month)\n- Which **strategy** performs best for you\n- How often you **break your rules** and what it costs\n- Whether you trade worse **after a loss** (revenge-trading check)\n- How your **emotional states** correlate with results\n\nI can't predict markets or give buy/sell advice — just honest analysis of your own data.`;
  }
  return null; // not conversational — fall through to stats classification
}

function deterministicAnswer(q, s) {
  const money = (c) => `**${fmt(c)}**`;

  // 1. Small talk / meta questions first — no stats lookup forced.
  const convo = conversationalAnswer(q, s);
  if (convo) return convo;

  // 2. Out-of-scope guardrail.
  if (OUT_OF_SCOPE.test(q)) {
    return "I can't predict markets or give buy/sell advice — I only analyze your own logged trading data. Try asking about your win rate, best strategy, rule compliance, or how you trade after losses.";
  }

  // 3. Data questions need data.
  if (s.totalTrades === 0) {
    return `There are no trades logged in ${s.accountName} yet, so there's nothing to analyze. Log a few trades and ask me again — or ask "what can you do?" to see how I can help once you do.`;
  }
  const ql = q.toLowerCase();

  if (/(win rate|winrate|how often.*win|percentage.*win)/.test(ql)) {
    const scope = /this month/.test(ql) ? s.months.thisMonth : /last month/.test(ql) ? s.months.lastMonth : null;
    if (scope) {
      if (scope.trades === 0) return `You have no trades logged in ${scope.label}.`;
      return `In ${scope.label} (${s.accountName}):\n- Win rate: **${pct(scope.winRate)}** across **${scope.trades}** trades\n- Net P&L: ${money(scope.netPnlC)}`;
    }
    return `Across all **${s.totalTrades}** trades in ${s.accountName}:\n- Win rate: **${pct(s.winRate)}** (${s.wins}W / ${s.losses}L${s.breakeven ? ` / ${s.breakeven}BE` : ''})\n- Avg winner: ${money(s.avgWinC)} · Avg loser: ${money(-s.avgLossC)}\n- Profit factor: **${s.profitFactor === null ? '∞' : s.profitFactor.toFixed(2)}**`;
  }

  if (/(strateg|setup|play|system)/.test(ql)) {
    if (s.strategies.length === 0) return "You haven't tagged any trades with a strategy yet — add a strategy when logging trades and I can break down performance per setup.";
    const lines = s.strategies.slice(0, 5).map((x) => `- **${x.name}**: ${x.trades} trades · ${pct(x.winRate)} win rate · **${x.netPnl < 0 ? '-' : ''}$${Math.abs(x.netPnl).toLocaleString('en-US', { maximumFractionDigits: 0 })}** net`);
    const best = s.strategies[0];
    return `Your best strategy by net P&L is **${best.name}**.\n${lines.join('\n')}`;
  }

  if (/(rule|discipl|compliance|break|broke|broken)/.test(ql)) {
    const d = s.discipline;
    if (d.followed.trades + d.broken.trades === 0) return "You haven't tracked rule compliance on any trades yet — tick the rule checklist when logging a trade and I can compare disciplined vs undisciplined performance.";
    const scope = /last month/.test(ql) ? ` In ${s.months.lastMonth.label} specifically, you broke your rules on **${s.months.lastMonth.ruleBreaks}** trade${s.months.lastMonth.ruleBreaks === 1 ? '' : 's'}.` : /this month/.test(ql) ? ` In ${s.months.thisMonth.label} specifically, you broke your rules on **${s.months.thisMonth.ruleBreaks}** trade${s.months.thisMonth.ruleBreaks === 1 ? '' : 's'}.` : '';
    const mb = d.mostBroken.length ? `\n- Most-broken rule: **${d.mostBroken[0].rule}** (×${d.mostBroken[0].timesBroken})` : '';
    return `Rule compliance in ${s.accountName}:\n- Followed rules: **${d.followed.trades}** trades · ${pct(d.followed.winRate)} win rate · ${money(d.followed.netPnlC)}\n- Broke rules: **${d.broken.trades}** trades · ${pct(d.broken.winRate)} win rate · ${money(d.broken.netPnlC)}${mb}${scope}\n\nThe gap between those two lines is what discipline is worth to you.`;
  }

  if (/(after (a )?loss|revenge|tilt|losing streak|worse after)/.test(ql)) {
    const a = s.afterLoss;
    if (a.trades === 0) return "You don't have any same-day trades taken right after a loss yet, so there's no after-loss pattern to measure.";
    const risk = a.avgRisk != null && a.baselineRisk != null
      ? `\n- Risk after a loss: **${a.avgRisk.toFixed(2)}%** vs **${a.baselineRisk.toFixed(2)}%** baseline${a.avgRisk > a.baselineRisk * 1.15 ? ' — you size UP after losing, a classic tilt signature' : ' — sizing stays steady, good discipline'}`
      : '';
    const overall = a.winRate < s.winRate - 5 ? `That's **${(s.winRate - a.winRate).toFixed(1)}pp below** your overall ${pct(s.winRate)} win rate — yes, you trade worse right after a loss.` : `That's in line with your overall ${pct(s.winRate)} win rate — no strong revenge-trading pattern in the numbers.`;
    return `Trades taken immediately after a loss (same day):\n- **${a.trades}** trades · ${pct(a.winRate)} win rate · ${money(a.netPnlC)}${risk}\n\n${overall}`;
  }

  if (/(emotion|state|feel|calm|fomo|tilted|confident)/.test(ql)) {
    if (s.emotions.length === 0) return 'No emotion tags logged yet — pick a State when logging trades and I can show which mental states cost you money.';
    const lines = s.emotions.slice(0, 5).map((x) => `- **${x.name}**: ${x.trades} trades · ${pct(x.winRate)} win rate · **${x.netPnl < 0 ? '-' : ''}$${Math.abs(x.netPnl).toLocaleString('en-US', { maximumFractionDigits: 0 })}** net`);
    return `Performance by emotional state:\n${lines.join('\n')}`;
  }

  if (/(p&l|pnl|profit|how much.*(made|lost)|net)/.test(ql)) {
    const scope = /this month/.test(ql) ? s.months.thisMonth : /last month/.test(ql) ? s.months.lastMonth : null;
    if (scope) return `${scope.label}: ${money(scope.pnlC ?? scope.netPnlC)} net across **${scope.trades}** trades (${pct(scope.winRate)} win rate).`;
    return `All-time in ${s.accountName}: ${money(s.netPnlC)} net across **${s.totalTrades}** trades.\n- Win rate: **${pct(s.winRate)}**\n- Profit factor: **${s.profitFactor === null ? '∞' : s.profitFactor.toFixed(2)}**`;
  }

  if (/(how many trades|trade count|total trades)/.test(ql)) {
    return `You've logged **${s.totalTrades}** trades in ${s.accountName} (${s.wins} winners, ${s.losses} losers${s.breakeven ? `, ${s.breakeven} breakeven` : ''}). This month: **${s.months.thisMonth.trades}**, last month: **${s.months.lastMonth.trades}**.`;
  }

  // Snapshot-style asks get the grounded summary.
  if (/(snapshot|summary|overview|how am i (doing|trading)|performance|stats|what should i work on|improve|advice)/.test(ql)) {
    return `Here's a snapshot of ${s.accountName}:\n- **${s.totalTrades}** trades · **${pct(s.winRate)}** win rate · ${money(s.netPnlC)} net\n- Profit factor: **${s.profitFactor === null ? '∞' : s.profitFactor.toFixed(2)}** · Avg win ${money(s.avgWinC)} / avg loss ${money(-s.avgLossC)}\n- Rule-following trades: **${s.discipline.followed.trades}** · rule-breaking: **${s.discipline.broken.trades}**\n\nAsk me about your win rate, best strategy, rule breaks, emotions, or how you trade after losses.`;
  }

  // Couldn't classify — honest fallback instead of forcing a stats dump.
  return `I couldn't quite find that — could you rephrase? I'm best at questions like:\n- "What's my win rate this month?"\n- "Which strategy performs best for me?"\n- "How often do I break my rules?"\n- "Am I trading worse after a loss?"\n\nOr just ask for a **snapshot** of ${s.accountName}.`;
}

async function llmAnswer(question, stats, history) {
  const system = `You are the XVL assistant — a friendly, concise helper inside the XVL trading journal app. Personality: warm, direct, knowledgeable about trading journaling and discipline.

Behavior rules:
1. Respond naturally to greetings, thanks, and general conversation like a normal assistant — do NOT force statistics into small talk. A "hi" gets a friendly hello and a brief offer to help.
2. If asked what you can do or who you are, introduce yourself: you analyze the user's own logged trading data — win rate, P&L, strategy performance, rule compliance, after-loss behavior, emotion-outcome patterns.
3. When the user asks a DATA question, answer ONLY using the computed statistics provided below — never invent or estimate numbers. If the stats provided don't cover what they asked, say you couldn't find that and suggest a rephrase — never guess.
4. DECLINE market predictions, price forecasts, or buy/sell recommendations — redirect to the user's own journal data instead.
5. Formatting: **bold** key numbers, simple "- " bullet lists, money as $X,XXX.XX. Keep answers under 150 words.
6. This is analysis of logged data, not financial advice.

USER'S COMPUTED STATS (authoritative — use these numbers only):\n${JSON.stringify(stats)}`;
  const msgs = history.slice(-8).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));
  msgs.push({ role: 'user', content: question });

  if (process.env.ANTHROPIC_API_KEY) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: 'claude-3-5-haiku-latest', max_tokens: 500, system, messages: msgs }),
    });
    if (!r.ok) throw new Error(`anthropic ${r.status}`);
    const j = await r.json();
    return j.content?.[0]?.text;
  }
  if (process.env.OPENAI_API_KEY) {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: 'gpt-4o-mini', max_tokens: 500, messages: [{ role: 'system', content: system }, ...msgs] }),
    });
    if (!r.ok) throw new Error(`openai ${r.status}`);
    const j = await r.json();
    return j.choices?.[0]?.message?.content;
  }
  return null;
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  const done = startTimer('/api/chat', req);
  try {
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });
    const { client, user } = auth;
    const uid = user.id;

    if (req.method === 'GET') {
      const { data, error } = await client
        .from('chat_messages')
        .select('*')
        .eq('user_id', uid)
        .order('id', { ascending: true })
        .limit(200);
      if (error) throw error;
      return res.status(200).json({ messages: data });
    }

    if (req.method === 'DELETE') {
      const { error } = await client.from('chat_messages').delete().eq('user_id', uid);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'POST') {
      // Per-user rate limit to control LLM cost / abuse.
      if (!rateLimit(req, `chat:${uid}`, 30, 60 * 60_000)) {
        return res.status(429).json({ error: 'Message limit reached (30/hour). Please try again later.' });
      }
      const question = String(req.body?.message ?? '').trim().slice(0, 1000);
      if (!question) return res.status(400).json({ error: 'Message is required' });
      const accountId = parseInt(req.body?.account_id ?? '', 10);

      // --- Gather this user's data (strictly uid-scoped) ---
      let tq = client.from('trades_v3').select('id,trade_date,symbol,strategy,pnl,entry_time,risk_pct').eq('user_id', uid).order('trade_date').order('id').limit(10000);
      if (Number.isFinite(accountId)) tq = tq.eq('account_id', accountId);
      const [tradesRes, rulesRes, accRes] = await Promise.all([
        tq,
        client.from('rules').select('id,text').eq('user_id', uid),
        Number.isFinite(accountId)
          ? client.from('trading_accounts').select('id,name').eq('user_id', uid).eq('id', accountId).limit(1)
          : Promise.resolve({ data: [], error: null }),
      ]);
      for (const r of [tradesRes, rulesRes, accRes]) if (r.error) throw r.error;
      const trades = tradesRes.data;

      const extras = new Map();
      if (trades.length) {
        const ids = trades.map((t) => t.id);
        const [compRes, emoRes] = await Promise.all([
          client.from('trade_compliance').select('trade_id,rules_followed,checked_rules').eq('user_id', uid).in('trade_id', ids),
          client.from('trade_emotions').select('trade_id,emotion_state').eq('user_id', uid).in('trade_id', ids),
        ]);
        if (compRes.error) throw compRes.error;
        if (emoRes.error) throw emoRes.error;
        for (const c of compRes.data) extras.set(c.trade_id, { rulesFollowed: c.rules_followed, checked: c.checked_rules });
        for (const e of emoRes.data) {
          const cur = extras.get(e.trade_id) || {};
          cur.emotion = e.emotion_state;
          extras.set(e.trade_id, cur);
        }
      }

      const stats = computeStats(trades, extras, rulesRes.data, accRes.data?.[0]);

      // --- Answer: LLM (grounded) if configured, deterministic otherwise ---
      // Every path below is wrapped so the user ALWAYS gets a valid reply —
      // no silent failures, no empty responses.
      let answer = null;
      if (!OUT_OF_SCOPE.test(question) && (process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY)) {
        try {
          const { data: hist } = await client.from('chat_messages').select('role,content').eq('user_id', uid).order('id', { ascending: false }).limit(8);
          answer = await llmAnswer(question, {
            ...stats,
            netPnl: fmt(stats.netPnlC), avgWin: fmt(stats.avgWinC), avgLoss: fmt(stats.avgLossC),
          }, (hist || []).reverse());
        } catch (e) {
          console.error('LLM call failed, using deterministic engine:', e.message);
        }
      }
      if (!answer || typeof answer !== 'string' || !answer.trim()) {
        try {
          answer = deterministicAnswer(question, stats);
        } catch (e) {
          console.error('deterministic answer failed:', e.message);
          answer = null;
        }
      }
      // Last-resort fallback — guaranteed sensible reply no matter what broke.
      if (!answer || typeof answer !== 'string' || !answer.trim()) {
        answer = "I couldn't find that — could you rephrase? Try asking about your win rate, best strategy, rule compliance, or how you trade after losses.";
      }

      // Persist both sides of the exchange.
      const { error: insErr } = await client.from('chat_messages').insert([
        { user_id: uid, role: 'user', content: question },
        { user_id: uid, role: 'assistant', content: answer },
      ]);
      if (insErr) throw insErr;

      return res.status(200).json({ answer });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('chat API error:', err);
    return res.status(500).json({ error: err.message || 'Server error' });
  } finally {
    done();
  }
}
