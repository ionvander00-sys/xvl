import { createClient } from '@supabase/supabase-js';
import admin from './db-client.js';

export function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

// Verifies the bearer token and returns a per-user (RLS-scoped) client.
export async function requireUser(req) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return { error: 'Unauthorized', status: 401 };
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return { error: 'Invalid or expired session', status: 401 };
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    }
  );
  return { user: data.user, client };
}

/* ---- Fixed-point money helpers (server-side mirror of src/lib/money) ---- */

export function toCents(dollars) {
  const n = Number(dollars);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function fromCents(cents) {
  return cents / 100;
}

/* ---- Slow-query / error logging ----------------------------------------- */

const SLOW_MS = 1500;

/** Call at handler start; invoke the returned fn at the end to log timing. */
export function startTimer(route, req) {
  const t0 = Date.now();
  return () => {
    const ms = Date.now() - t0;
    if (ms > SLOW_MS) {
      console.warn(`[slow] ${route} ${req.method} took ${ms}ms`);
    }
  };
}

/* ---- Best-effort per-instance rate limiting ------------------------------ */
/* Serverless instances don't share memory, so this is a first line of
   defense per warm instance (Supabase Auth applies its own hard limits on
   login/signup upstream). */

const buckets = new Map();

export function rateLimit(req, name, limit = 30, windowMs = 60_000) {
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  const key = `${name}:${ip}`;
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now - b.start > windowMs) {
    b = { start: now, count: 0 };
    buckets.set(key, b);
  }
  b.count += 1;
  if (buckets.size > 5000) buckets.clear(); // bound memory
  return b.count <= limit;
}
