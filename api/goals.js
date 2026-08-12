import { setCors, requireUser, startTimer, rateLimit } from './_auth.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  const done = startTimer('/api/goals', req);
  try {
    if (req.method !== 'GET' && !rateLimit(req, 'goals-mutate', 60, 60_000)) {
      return res.status(429).json({ error: 'Too many requests — slow down a moment.' });
    }
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });
    const { client, user } = auth;
    // Every query below is explicitly scoped to the verified JWT user id.
    const uid = user.id;

    if (req.method === 'GET') {
      const limit = Math.min(parseInt(req.query.limit || '200', 10) || 200, 500);
      const { data, error } = await client
        .from('goals')
        .select('*')
        .eq('user_id', uid)
        .order('id', { ascending: true })
        .limit(limit);
      if (error) throw error;
      return res.status(200).json({ goals: data });
    }

    if (req.method === 'POST') {
      const text = String(req.body?.text ?? '').trim().slice(0, 300);
      if (!text) return res.status(400).json({ error: 'Goal text is required' });
      const { data, error } = await client
        .from('goals')
        .insert({ user_id: uid, text })
        .select()
        .single();
      if (error) throw error;
      return res.status(201).json(data);
    }

    if (req.method === 'PUT') {
      const { id } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Goal id is required' });
      const text = String(req.body?.text ?? '').trim().slice(0, 300);
      if (!text) return res.status(400).json({ error: 'Goal text cannot be empty' });
      const { data, error } = await client
        .from('goals')
        .update({ text })
        .eq('id', id)
        .eq('user_id', uid) // ownership check
        .select();
      if (error) throw error;
      if (!data || data.length === 0) return res.status(404).json({ error: 'Goal not found' });
      return res.status(200).json(data[0]);
    }

    if (req.method === 'DELETE') {
      const { id } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Goal id is required' });
      const { error } = await client.from('goals').delete().eq('id', id).eq('user_id', uid);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('goals API error:', err);
    return res.status(500).json({ error: err.message || 'Server error' });
  } finally {
    done();
  }
}
