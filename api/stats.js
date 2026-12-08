import { getPublicAttendees } from '../bot/botCore.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  // Edge cache briefly so homepage stays instant without hammering Firestore
  res.setHeader(
    'Cache-Control',
    'public, s-maxage=15, stale-while-revalidate=45'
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
