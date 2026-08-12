import { createClient } from '@supabase/supabase-js';
import { setCors, rateLimit, startTimer } from './_auth.js';

/**
 * Rate-limited login proxy with lockout. Credentials are verified by
 * Supabase Auth (bcrypt); this layer adds brute-force protection:
 *  - per-IP limit: 15 attempts / 10 min
 *  - per-email lockout: 8 failed attempts locks that email for 10 minutes
 * Passwords are never logged; failures return a generic message.
 */

const failedByEmail = new Map(); // email -> { count, first }
const LOCK_AFTER = 8;
const WINDOW_MS = 10 * 60_000;

function emailFailures(email) {
  const now = Date.now();
  let rec = failedByEmail.get(email);
  if (!rec || now - rec.first > WINDOW_MS) {
    rec = { count: 0, first: now };
    failedByEmail.set(email, rec);
  }
  if (failedByEmail.size > 5000) failedByEmail.clear();
  return rec;
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const done = startTimer('/api/login', req);
  try {
    if (!rateLimit(req, 'login', 15, WINDOW_MS)) {
      return res.status(429).json({ error: 'Too many login attempts from this connection. Try again in a few minutes.' });
    }

    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });

    const rec = emailFailures(email);
    if (rec.count >= LOCK_AFTER) {
      return res.status(429).json({ error: 'This account is temporarily locked after repeated failed attempts. Try again in ~10 minutes.' });
    }

    const anon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
    const { data, error } = await anon.auth.signInWithPassword({ email, password });
    if (error) {
      rec.count += 1;
      const remaining = Math.max(0, LOCK_AFTER - rec.count);
      const msg = /email not confirmed/i.test(error.message)
        ? 'Please verify your email before signing in — check your inbox for the confirmation link.'
        : `Invalid email or password.${remaining <= 3 ? ` ${remaining} attempt${remaining === 1 ? '' : 's'} left before a temporary lock.` : ''}`;
      return res.status(401).json({ error: msg });
    }

    failedByEmail.delete(email);
    return res.status(200).json({
      session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token },
    });
  } catch (err) {
    console.error('login API error:', err?.message);
    return res.status(500).json({ error: 'Login failed. Please try again.' });
  } finally {
    done();
  }
}
