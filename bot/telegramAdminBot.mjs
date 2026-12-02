import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getBotToken, processTelegramUpdate, tgCall } from './botCore.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const envLocalPath = path.join(rootDir, '.env.local');
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath, override: true });
}

if (!getBotToken()) {
  console.error('❌ Missing TELEGRAM_BOT_TOKEN in .env.local');
  process.exit(1);
}

async function startBot() {
  const me = await tgCall('getMe', {});
  console.log(`🤖 Telegram Admin Bot connected as @${me.username} (id: ${me.id})`);
  console.log(
    `👑 Main Admin(s): ${
      process.env.TELEGRAM_MAIN_ADMINS || process.env.TELEGRAM_ADMIN_IDS || 'fauxguy'
    }`
  );

  let offset = 0;
  while (true) {
    try {
      const updates = await tgCall('getUpdates', {
        offset,
        timeout: 25,
        allowed_updates: ['message', 'callback_query'],
      });
      for (const upd of updates) {
        offset = upd.update_id + 1;
        await processTelegramUpdate(upd);
      }
    } catch (err) {
      console.error('Polling error:', err.message || err);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

void startBot();
