import { setCors, requireUser } from './_auth.js';

const DEFAULTS = { starting_balance: 10000, default_commission: 0, display_name: null };
const THEMES = ['original', 'slate'];

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });
    const { client, user } = auth;

    if (req.method === 'GET') {
      const [settingsRes, prefsRes, flagsRes] = await Promise.all([
        client.from('user_settings').select('*').eq('user_id', user.id).limit(1),
        client.from('user_prefs').select('*').eq('user_id', user.id).limit(1),
        client.from('user_flags').select('*').eq('user_id', user.id).limit(1),
      ]);
      if (settingsRes.error) throw settingsRes.error;
      if (prefsRes.error) throw prefsRes.error;
      if (flagsRes.error) throw flagsRes.error;

      let settings = settingsRes.data?.[0];
      if (!settings) {
        const { data: created, error: insErr } = await client
          .from('user_settings')
          .insert({ user_id: user.id, ...DEFAULTS })
          .select()
          .single();
        if (insErr) throw insErr;
        settings = created;
      }
      const theme = THEMES.includes(prefsRes.data?.[0]?.theme) ? prefsRes.data[0].theme : 'original';
      const dismissed_2fa_prompt = Boolean(flagsRes.data?.[0]?.dismissed_2fa_prompt);
      return res.status(200).json({ ...settings, theme, dismissed_2fa_prompt });
    }

    if (req.method === 'PUT') {
      const body = req.body || {};
      const patch = {};
      if (body.starting_balance !== undefined) {
        const n = Number(body.starting_balance);
        if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: 'Starting balance must be a positive number' });
        patch.starting_balance = n;
      }
      if (body.default_commission !== undefined) {
        const n = Number(body.default_commission);
        if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: 'Default commission must be zero or greater' });
        patch.default_commission = n;
      }
      if (body.display_name !== undefined) {
        patch.display_name = String(body.display_name).trim().slice(0, 60) || null;
      }

      // Per-user prompt dismissal flag — a private row keyed by the verified
      // JWT user id (RLS-enforced), never a global/shared setting.
      if (body.dismissed_2fa_prompt !== undefined) {
        const { error: fErr } = await client
          .from('user_flags')
          .upsert({ user_id: user.id, dismissed_2fa_prompt: Boolean(body.dismissed_2fa_prompt), updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
        if (fErr) throw fErr;
      }

      let theme;
      if (body.theme !== undefined) {
        if (!THEMES.includes(body.theme)) return res.status(400).json({ error: 'Unknown theme' });
        theme = body.theme;
        const { error: pErr } = await client
          .from('user_prefs')
          .upsert({ user_id: user.id, theme }, { onConflict: 'user_id' });
        if (pErr) throw pErr;
      }

      let settings;
      if (Object.keys(patch).length > 0) {
        const { data, error } = await client
          .from('user_settings')
          .upsert({ user_id: user.id, ...patch }, { onConflict: 'user_id' })
          .select()
          .single();
        if (error) throw error;
        settings = data;
      } else {
        const { data, error } = await client.from('user_settings').select('*').eq('user_id', user.id).limit(1);
        if (error) throw error;
        settings = data?.[0] ?? { user_id: user.id, ...DEFAULTS };
      }

      if (theme === undefined) {
        const { data: prefs } = await client.from('user_prefs').select('theme').eq('user_id', user.id).limit(1);
        theme = THEMES.includes(prefs?.[0]?.theme) ? prefs[0].theme : 'original';
      }
      const { data: flags } = await client.from('user_flags').select('dismissed_2fa_prompt').eq('user_id', user.id).limit(1);
      return res.status(200).json({ ...settings, theme, dismissed_2fa_prompt: Boolean(flags?.[0]?.dismissed_2fa_prompt) });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('settings API error:', err);
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
