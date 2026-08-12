/**
 * Unit tests for XVL core calculation functions (money math, trade stats,
 * day stats, streaks, profit factor, equity walks) with known input/output
 * pairs. Run via: node tests/run-tests.mjs
 */
import assert from 'node:assert/strict';
import { toCents, fromCents, sumMoney, addMoney, roundMoney, netPnlFromPrices } from './build/money.js';
import { aggregateByDay, sortedDays, computeDayStats, computeTradeStats, profitFactorLabel } from './build/stats.js';

const t = (over = {}) => ({
  id: 1, user_id: 'u', account_id: 1, trade_date: '2026-01-05', symbol: 'AAPL', direction: 'long',
  entry_price: null, exit_price: null, quantity: 100, commission: 0, pnl: 0, entry_time: null,
  notes: null, image_url: null, risk_pct: null, profit: null, strategy: null, rr: null,
  stop_loss: null, rules_followed: null, checked_rule_ids: [], emotion_state: null,
  created_at: '', ...over,
});

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('money.ts');
test('toCents rounds float noise', () => {
  assert.equal(toCents(0.1 + 0.2), 30);
  assert.equal(toCents(231.10), 23110);
  assert.equal(toCents(-97.8), -9780);
});
test('sumMoney is exact where floats drift', () => {
  // 0.1 added 10 times drifts under float math (0.9999999999999999)
  assert.equal(sumMoney(Array(10).fill(0.1)), 1);
  assert.equal(sumMoney([266.5, -97.8, 385.9, -50.2]), 504.4);
});
test('addMoney / roundMoney', () => {
  assert.equal(addMoney(0.1, 0.2), 0.3);
  assert.equal(roundMoney(1.005000001), 1.01);
});
test('netPnlFromPrices long/short with commission', () => {
  // long: (231.10-228.40)*100 - 3.50 = 266.50
  assert.equal(netPnlFromPrices(228.4, 231.1, 100, 'long', 3.5), 266.5);
  // short: (244.20-246.10)*50 - 2.80 = -97.80
  assert.equal(netPnlFromPrices(244.2, 246.1, 50, 'short', 2.8), -97.8);
  // fractional qty
  assert.equal(netPnlFromPrices(10, 11, 2.5, 'long', 0), 2.5);
  // float trap: 0.29 per-share diff * 3 shares
  assert.equal(netPnlFromPrices(1.01, 1.30, 3, 'long', 0), 0.87);
});

console.log('stats.ts — computeTradeStats');
test('empty input', () => {
  const s = computeTradeStats([]);
  assert.equal(s.total, 0);
  assert.equal(s.winRate, 0);
  assert.equal(s.netPnl, 0);
  assert.equal(s.profitFactor, 0);
});
test('known mixed set', () => {
  const s = computeTradeStats([
    t({ pnl: 100, commission: 1, quantity: 10 }),
    t({ pnl: -50, commission: 1, quantity: 20 }),
    t({ pnl: 200, commission: 2, quantity: 30 }),
    t({ pnl: 0, commission: 1, quantity: 5 }),
  ]);
  assert.equal(s.total, 4);
  assert.equal(s.winners, 2);
  assert.equal(s.losers, 1);
  assert.equal(s.breakeven, 1);
  assert.equal(s.winRate, (2 / 3) * 100);
  assert.equal(s.netPnl, 250);
  assert.equal(s.grossProfit, 300);
  assert.equal(s.grossLoss, 50);
  assert.equal(s.profitFactor, 6);
  assert.equal(s.avgWin, 150);
  assert.equal(s.avgLoss, 50);
  assert.equal(s.largestWin, 200);
  assert.equal(s.largestLoss, -50);
  assert.equal(s.expectancy, 62.5);
  assert.equal(s.totalCommission, 5);
  assert.equal(s.totalVolume, 65);
});
test('float-noise input still sums exactly', () => {
  const s = computeTradeStats(Array(10).fill(null).map(() => t({ pnl: 0.1 })));
  assert.equal(s.netPnl, 1);
  assert.equal(s.grossProfit, 1);
});
test('consecutive win/loss streaks', () => {
  const s = computeTradeStats([1, 1, -1, -1, -1, 1, 0, 1, 1, 1].map((p) => t({ pnl: p })));
  assert.equal(s.maxConsecWins, 3);
  assert.equal(s.maxConsecLosses, 3);
});
test('profit factor infinite when no losses', () => {
  const s = computeTradeStats([t({ pnl: 10 })]);
  assert.equal(s.profitFactor, null);
  assert.equal(profitFactorLabel(s.profitFactor), '∞');
});

console.log('stats.ts — aggregateByDay / computeDayStats');
test('day aggregation groups and sums exactly', () => {
  const map = aggregateByDay([
    t({ trade_date: '2026-01-05', pnl: 0.1, commission: 0.1 }),
    t({ trade_date: '2026-01-05', pnl: 0.2, commission: 0.1 }),
    t({ trade_date: '2026-01-06', pnl: -5, commission: 1 }),
  ]);
  assert.equal(map.size, 2);
  const d5 = map.get('2026-01-05');
  assert.equal(d5.pnl, 0.3); // would be 0.30000000000000004 with float math
  assert.equal(d5.count, 2);
  assert.equal(d5.wins, 2);
  assert.equal(d5.commission, 0.2);
});
test('day stats: streaks, win rate, best/worst', () => {
  const days = sortedDays(aggregateByDay([
    t({ trade_date: '2026-01-05', pnl: 100 }),
    t({ trade_date: '2026-01-06', pnl: 50 }),
    t({ trade_date: '2026-01-07', pnl: -30 }),
    t({ trade_date: '2026-01-08', pnl: -20 }),
    t({ trade_date: '2026-01-09', pnl: 80 }),
  ]));
  const s = computeDayStats(days);
  assert.equal(s.tradingDays, 5);
  assert.equal(s.winningDays, 3);
  assert.equal(s.losingDays, 2);
  assert.equal(s.dayWinRate, 60);
  assert.equal(s.netPnl, 180);
  assert.equal(s.maxWinStreak, 2);
  assert.equal(s.maxLossStreak, 2);
  assert.equal(s.currentStreak, 1);
  assert.equal(s.bestDay.pnl, 100);
  assert.equal(s.worstDay.pnl, -30);
  assert.equal(s.avgDayPnl, 36);
});

console.log('equity walk & drawdown (mirror of api/prop.js math)');
test('drawdown from peak, exact cents', () => {
  const start = 1000;
  const pnls = [100, -50.1, -50.1, 200.2];
  let equityC = Math.round(start * 100), peakC = equityC, maxDDC = 0;
  for (const p of pnls) {
    equityC += Math.round(p * 100);
    if (equityC > peakC) peakC = equityC;
    maxDDC = Math.max(maxDDC, peakC - equityC);
  }
  assert.equal(equityC / 100, 1200);
  assert.equal(peakC / 100, 1200);
  assert.equal(maxDDC / 100, 100.2); // 1100 peak -> 999.8 trough
});

console.log(`\nAll ${passed} tests passed.`);
