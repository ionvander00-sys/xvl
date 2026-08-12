import admin from './db-client.js';
import { setCors, rateLimit } from './_auth.js';

const BUCKET = 'trade-screenshots';
const ALLOWED = ['image/png', 'image/jpeg', 'image/webp'];

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!rateLimit(req, 'upload', 20, 60_000)) {
    return res.status(429).json({ error: 'Too many uploads — wait a minute and try again.' });
  }
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ error: 'Unauthorized' });
    const { data, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !data?.user) return res.status(401).json({ error: 'Invalid or expired session' });

    const { fileName, fileBase64, contentType } = req.body || {};
    if (!fileBase64 || !contentType) return res.status(400).json({ error: 'Missing file data' });
    if (!ALLOWED.includes(contentType)) {
      return res.status(400).json({ error: 'Only PNG, JPG or WebP images are allowed' });
    }
    const buffer = Buffer.from(fileBase64, 'base64');
    if (buffer.length < 100) return res.status(400).json({ error: 'Image data is empty or corrupted' });
    if (buffer.length > 5 * 1024 * 1024) return res.status(400).json({ error: 'Image must be under 5MB' });

    const safe = String(fileName || 'chart').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80) || 'chart';
    const path = `${data.user.id}/${Date.now()}-${safe}`;
    const { error } = await admin.storage.from(BUCKET).upload(path, buffer, { contentType, upsert: false });
    if (error) throw error;

    const { data: urlData } = admin.storage.from(BUCKET).getPublicUrl(path);
    return res.status(200).json({ url: urlData.publicUrl });
  } catch (err) {
    console.error('upload API error:', err);
    return res.status(500).json({ error: err.message || 'Upload failed' });
  }
}
