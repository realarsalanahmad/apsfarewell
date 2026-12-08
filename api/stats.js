import { getPublicAttendees } from '../bot/botCore.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  // Keep browser fresh while briefly caching on Vercel Edge (10s)
  res.setHeader(
    'Cache-Control',
    'public, max-age=0, must-revalidate, s-maxage=10, stale-while-revalidate=10'
  );

  try {
    const stats = await getPublicAttendees();
    res.status(200).json({ ok: true, ...stats });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err?.message || 'Unable to load farewell attendees',
    });
  }
}
