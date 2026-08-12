import { setCors, requireUser } from './_auth.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const auth = await requireUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });
    const { client, user } = auth;
    // Every query below is explicitly scoped to the verified JWT user id.
    const uid = user.id;

    if (req.method === 'GET') {
      const { date } = req.query;
      if (!date) return res.status(400).json({ error: 'date query param is required' });
      const { data, error } = await client
        .from('daily_notes')
        .select('*')
        .eq('user_id', uid)
        .eq('note_date', date)
        .limit(1);
      if (error) throw error;
      return res.status(200).json({ note: data?.[0] ?? null });
    }

    if (req.method === 'POST') {
      const { note_date, content } = req.body || {};
      if (!note_date || !/^\d{4}-\d{2}-\d{2}$/.test(note_date)) {
        return res.status(400).json({ error: 'Valid note_date is required' });
      }
      const text = String(content ?? '').slice(0, 8000);

      const { data: existing, error: selErr } = await client
        .from('daily_notes')
        .select('id')
        .eq('user_id', uid)
        .eq('note_date', note_date)
        .limit(1);
      if (selErr) throw selErr;

      if (existing?.length) {
        if (!text.trim()) {
          const { error } = await client
            .from('daily_notes')
            .delete()
            .eq('id', existing[0].id)
            .eq('user_id', uid);
          if (error) throw error;
          return res.status(200).json({ note: null });
        }
        const { data, error } = await client
          .from('daily_notes')
          .update({ content: text, updated_at: new Date().toISOString() })
          .eq('id', existing[0].id)
          .eq('user_id', uid)
          .select()
          .single();
        if (error) throw error;
        return res.status(200).json({ note: data });
      }

      if (!text.trim()) return res.status(200).json({ note: null });
      const { data, error } = await client
        .from('daily_notes')
        .insert({ user_id: uid, note_date, content: text })
        .select()
        .single();
      if (error) throw error;
      return res.status(201).json({ note: data });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('notes API error:', err);
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
