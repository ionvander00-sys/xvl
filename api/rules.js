import { setCors, requireUser } from './_auth.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });
    const { client, user } = auth;
    const uid = user.id;

    if (req.method === 'GET') {
      let q = client.from('rules').select('*').eq('user_id', uid).order('id', { ascending: true });
      if (req.query.active === '1') q = q.eq('is_active', true);
      const { data, error } = await q;
      if (error) throw error;
      return res.status(200).json({ rules: data });
    }

    if (req.method === 'POST') {
      const text = String(req.body?.text ?? '').trim().slice(0, 300);
      if (!text) return res.status(400).json({ error: 'Rule text is required' });
      const { data, error } = await client
        .from('rules')
        .insert({ user_id: uid, text, is_active: true })
        .select()
        .single();
      if (error) throw error;
      return res.status(201).json(data);
    }

    if (req.method === 'PUT') {
      const { id } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Rule id is required' });
      const patch = {};
      if (req.body.text !== undefined) {
        const text = String(req.body.text).trim().slice(0, 300);
        if (!text) return res.status(400).json({ error: 'Rule text cannot be empty' });
        patch.text = text;
      }
      if (req.body.is_active !== undefined) patch.is_active = Boolean(req.body.is_active);
      if (Object.keys(patch).length === 0) return res.status(400).json({ error: 'Nothing to update' });
      const { data, error } = await client
        .from('rules')
        .update(patch)
        .eq('id', id)
        .eq('user_id', uid)
        .select();
      if (error) throw error;
      if (!data || data.length === 0) return res.status(404).json({ error: 'Rule not found' });
      return res.status(200).json(data[0]);
    }

    if (req.method === 'DELETE') {
      const { id } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Rule id is required' });
      const { error } = await client.from('rules').delete().eq('id', id).eq('user_id', uid);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('rules API error:', err);
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
