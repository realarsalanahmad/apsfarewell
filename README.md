# Aligarh Public School Farewell — Official Entry Pass

Official Class XII (Batch 2026–27) Farewell registration, Google account-linked pass storage, single-use 10-minute verification codes via Telegram Admin Bot, scannable QR entry proof, and downloadable Digital ATM Card & PDF portal.

## Local Development

```bash
npm install
npm run dev
```

## Telegram Admin Bot (Local Polling)

```bash
npm run bot
```

## Production Deployment (Vercel)

1. Push to GitHub and import into Vercel (`npm run build` → `dist`).
2. Add environment variables in Vercel Project Settings (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_MAIN_ADMINS`, `TELEGRAM_WEBHOOK_SECRET`, `FIREBASE_BOT_EMAIL`, `FIREBASE_BOT_PASSWORD`, `PASS_AMOUNT_INR`).
3. Add your Vercel domain to Firebase Console → Authentication → Authorized domains.
4. Register the Telegram webhook by visiting `/api/telegram?setup=1&secret=<setup-secret>`.
