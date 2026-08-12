import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { setCors, rateLimit, startTimer } from './_auth.js';

/**
 * Hardened server-side signup. All checks run on the server — client-side
 * validation is treated as untrusted:
 *  - strict email format validation
 *  - disposable/temp-mail domain blocklist
 *  - password policy: 8+ chars, not a common password, not in the
 *    HaveIBeenPwned breached-password corpus (k-anonymity range API —
 *    only the first 5 chars of the SHA-1 ever leave the server)
 *  - rate limiting per IP
 * Passwords are hashed by Supabase Auth (bcrypt) — never stored or logged here.
 */

const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'sharklasers.com',
  '10minutemail.com', '10minutemail.net', 'temp-mail.org', 'temp-mail.io', 'tempmail.dev', 'tempmail.com',
  'tempmailo.com', 'throwawaymail.com', 'yopmail.com', 'yopmail.fr', 'yopmail.net', 'getnada.com',
  'nada.email', 'maildrop.cc', 'dispostable.com', 'trashmail.com', 'trashmail.de', 'mailnesia.com',
  'mytemp.email', 'fakeinbox.com', 'spamgourmet.com', 'mintemail.com', 'mohmal.com', 'tempinbox.com',
  'emailondeck.com', 'burnermail.io', 'mail-temp.com', 'moakt.com', 'tmpmail.org', 'tmpmail.net',
  'inboxkitten.com', 'mailsac.com', 'crazymailing.com', '33mail.com', 'anonbox.net', 'spam4.me',
  'grr.la', 'harakirimail.com', 'tempr.email', 'discard.email', 'discardmail.com', 'wegwerfmail.de',
  'byom.de', 'trbvm.com', 'mvrht.net', 'mailcatch.com', 'onewaymail.com', 'proxymail.eu',
]);

const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123',
  'qwertyuiop', 'iloveyou', 'admin123', 'letmein1', 'welcome1', 'sunshine', 'trustno1',
  'football', 'baseball', 'superman', 'michael1', 'dragon123', 'monkey12', 'abcd1234', '11111111',
  'aa123456', 'qwer1234', 'passw0rd', 'p@ssw0rd', 'password!', '87654321', 'asdfghjkl',
]);

async function isBreachedPassword(password) {
  try {
    const sha1 = crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const resp = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      signal: ctrl.signal,
      headers: { 'Add-Padding': 'true' },
    });
    clearTimeout(timer);
    if (!resp.ok) return false; // fail open — availability over strictness
    const body = await resp.text();
    for (const line of body.split('\n')) {
      const [suf, count] = line.trim().split(':');
      if (suf === suffix && parseInt(count, 10) > 0) return true;
    }
    return false;
  } catch {
    return false; // HIBP unreachable — don't block signups
  }
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const done = startTimer('/api/signup', req);
  try {
    // Hard rate limit: mass fake-account creation protection.
    if (!rateLimit(req, 'signup', 5, 60 * 60_000)) {
      return res.status(429).json({ error: 'Too many signup attempts. Please try again later.' });
    }

    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    // -- Email checks (server-side, authoritative) --
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    const domain = email.split('@')[1];
    if (DISPOSABLE_DOMAINS.has(domain)) {
      return res.status(400).json({ error: 'Disposable email addresses are not allowed. Please use a real inbox, or sign in with Google.' });
    }
    if (!domain.includes('.') || domain.endsWith('.local') || domain.endsWith('.test') || domain.endsWith('.invalid')) {
      return res.status(400).json({ error: 'That email domain does not look deliverable.' });
    }

    // -- Password policy --
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    if (password.length > 128) {
      return res.status(400).json({ error: 'Password is too long.' });
    }
    const lowered = password.toLowerCase();
    if (COMMON_PASSWORDS.has(lowered) || lowered === email.split('@')[0].toLowerCase()) {
      return res.status(400).json({ error: 'That password is too common. Pick something harder to guess.' });
    }
    if (await isBreachedPassword(password)) {
      return res.status(400).json({ error: 'That password has appeared in known data breaches. Please choose a different one.' });
    }

    // Create the account through Supabase Auth (bcrypt hashing, never logged).
    const anon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
    const { data, error } = await anon.auth.signUp({ email, password });
    if (error) {
      const msg = /already registered/i.test(error.message)
        ? 'An account with this email already exists. Try signing in instead.'
        : error.message;
      return res.status(400).json({ error: msg });
    }

    // If the project requires email confirmation there is no session yet —
    // the account stays unverified (no app access) until the link is clicked.
    if (!data.session) {
      return res.status(200).json({ needsVerification: true });
    }
    return res.status(200).json({
      session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token },
    });
  } catch (err) {
    console.error('signup API error:', err?.message);
    return res.status(500).json({ error: 'Signup failed. Please try again.' });
  } finally {
    done();
  }
}
