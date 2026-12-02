import crypto from 'crypto';
import {
  getBotToken,
  getWebhookSecret,
  processTelegramUpdate,
  tgCall,
} from '../bot/botCore.mjs';

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (!getBotToken()) {
    res.status(500).json({ ok: false, error: 'Missing TELEGRAM_BOT_TOKEN' });
    return;
  }

  // GET /api/telegram -> health check or ?setup=1&secret=... to register Telegram webhook
  if (req.method === 'GET') {
    const setup = req.query?.setup === '1';
    if (!setup) {
      res.status(200).json({ ok: true, bot: 'APS Farewell Telegram Admin Bot' });
      return;
    }

    const expectedSecret = getWebhookSecret();
    const providedSecret = String(req.query?.secret || '');
    if (
      !safeEqual(providedSecret, expectedSecret.slice(0, 12)) &&
      !safeEqual(providedSecret, expectedSecret)
    ) {
      res.status(403).json({
        ok: false,
        error: 'Provide valid ?setup=1&secret=... query parameter',
      });
      return;
    }

    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const webhookUrl = `${proto}://${host}/api/telegram`;

    try {
      await tgCall('setWebhook', {
        url: webhookUrl,
        secret_token: expectedSecret,
        allowed_updates: ['message', 'callback_query'],
      });
      res.status(200).json({ ok: true, webhookUrl });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message || String(err) });
    }
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  // Timing-safe verification of Telegram's secret token header
  const expectedSecret = getWebhookSecret();
  const headerSecret = String(
    req.headers['x-telegram-bot-api-secret-token'] || ''
  );
  if (!expectedSecret || !safeEqual(headerSecret, expectedSecret)) {
    res.status(401).json({ ok: false, error: 'Invalid webhook secret' });
    return;
  }

  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ ok: false, error: 'Invalid payload' });
    return;
  }

  try {
    await processTelegramUpdate(req.body);
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    res.status(200).json({ ok: true });
  }
}
