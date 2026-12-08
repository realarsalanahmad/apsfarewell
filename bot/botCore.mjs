import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const firebaseConfigPath = path.join(rootDir, 'firebase.config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));

const BOT_APP_NAME = 'aps-telegram-bot-app';
const firebaseApp =
  getApps().find((a) => a.name === BOT_APP_NAME) ||
  initializeApp(firebaseConfig, BOT_APP_NAME);

const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

const CODE_TTL_MINUTES = 10;
const SUB_ADMINS_FILE = path.join(__dirname, 'bot-admins.json');

export function normalizeHandle(raw) {
  return String(raw || '')
    .trim()
    .replace(/^@/, '')
    .toLowerCase();
}

function parseList(raw) {
  return String(raw || '')
    .split(',')
    .map(normalizeHandle)
    .filter(Boolean);
}

function getMainAdmins() {
  return new Set(
    parseList(
      process.env.TELEGRAM_MAIN_ADMINS ||
        process.env.TELEGRAM_ADMIN_IDS ||
        'fauxguy'
    )
  );
}

function loadSubAdmins() {
  const set = new Set(parseList(process.env.TELEGRAM_SUB_ADMINS));
  try {
    if (fs.existsSync(SUB_ADMINS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SUB_ADMINS_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const clean = normalizeHandle(item);
          if (clean) set.add(clean);
        }
      }
    }
  } catch {
    // ignore malformed file
  }
  return set;
}

const runtimeSubAdmins = loadSubAdmins();

function persistSubAdmins() {
  if (process.env.VERCEL) return false;
  try {
    fs.writeFileSync(
      SUB_ADMINS_FILE,
      JSON.stringify(Array.from(runtimeSubAdmins), null, 2),
      'utf8'
    );
    return true;
  } catch {
    return false;
  }
}

export function getBotToken() {
  return (process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

export function getWebhookSecret() {
  const explicit = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  if (explicit) return explicit;
  const token = getBotToken();
  if (!token) return '';
  return crypto
    .createHash('sha256')
    .update(`aps-webhook:${token}`)
    .digest('hex')
    .slice(0, 32);
}

function matchesSet(fromUser, targetSet) {
  if (!fromUser) return false;
  const idKey = normalizeHandle(fromUser.id);
  const userKey = normalizeHandle(fromUser.username);
  return (
    (idKey && targetSet.has(idKey)) || (userKey && targetSet.has(userKey))
  );
}

function isMainAdmin(fromUser) {
  return matchesSet(fromUser, getMainAdmins());
}

function isSubAdmin(fromUser) {
  return !isMainAdmin(fromUser) && matchesSet(fromUser, runtimeSubAdmins);
}

function isAnyAuthorized(fromUser) {
  return isMainAdmin(fromUser) || isSubAdmin(fromUser);
}

async function ensureBotFirebaseAuth() {
  const botEmail = (
    process.env.FIREBASE_BOT_EMAIL || 'aps-bot@apsfarewell.com'
  ).trim();
  const botPassword = (process.env.FIREBASE_BOT_PASSWORD || '').trim();

  if (!botPassword) {
    throw new Error(
      'Missing FIREBASE_BOT_PASSWORD in environment variables.'
    );
  }
  if (auth.currentUser) return auth.currentUser;

  try {
    const cred = await signInWithEmailAndPassword(auth, botEmail, botPassword);
    return cred.user;
  } catch (err) {
    const code = err?.code || '';
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Enable Email/Password sign-in in Firebase Console -> Authentication -> Sign-in method first.'
      );
    }
    if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
      const created = await createUserWithEmailAndPassword(
        auth,
        botEmail,
        botPassword
      );
      return created.user;
    }
    throw err;
  }
}

function generateAccessCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 7; i++) {
    rand += chars[crypto.randomInt(0, chars.length)];
  }
  return `APS${rand}`;
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function tgCall(method, body) {
  const token = getBotToken();
  if (!token) throw new Error('Missing TELEGRAM_BOT_TOKEN');
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!data.ok) {
    throw new Error(
      `Telegram API ${method} failed: ${data.description || 'Unknown'}`
    );
  }
  return data.result;
}

function mainMenuKeyboard() {
  return {
    inline_keyboard: [
      [{ text: '🎟️ Generate 10-Min Pass Code', callback_data: 'gen_code' }],
      [
        { text: '⏳ Active Codes', callback_data: 'list_codes' },
        { text: '🎫 Recent Passes', callback_data: 'list_passes' },
      ],
      [
        { text: '📊 Live Stats', callback_data: 'stats' },
        { text: '👥 Manage Admins', callback_data: 'manage_admins' },
      ],
    ],
  };
}

function subAdminKeyboard() {
  return {
    inline_keyboard: [
      [{ text: '🎟️ Generate 10-Min Pass Code (/pass)', callback_data: 'gen_code' }],
    ],
  };
}

function toMs(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  return 0;
}

async function createCodeInFirestore(note, adminLabel) {
  await ensureBotFirebaseAuth();
  const passAmountInr = Number(process.env.PASS_AMOUNT_INR || 1800);

  let code = generateAccessCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await getDoc(doc(db, 'access_codes', code));
    if (!existing.exists()) break;
    code = generateAccessCode();
  }

  const expiresAt = Timestamp.fromMillis(
    Date.now() + CODE_TTL_MINUTES * 60 * 1000
  );

  await setDoc(doc(db, 'access_codes', code), {
    code,
    amount: passAmountInr,
    note: String(note || '').slice(0, 160),
    createdAt: serverTimestamp(),
    expiresAt,
    used: false,
    usedBy: null,
    usedByEmail: null,
    usedByPassId: null,
    usedAt: null,
    createdBy: String(adminLabel || 'telegram-admin').slice(0, 120),
  });

  return { code, expiresAtMs: expiresAt.toMillis() };
}

async function handleGenerateCode(chatId, fromUser, note = '') {
  const main = isMainAdmin(fromUser);
  const adminLabel = fromUser.username
    ? `@${fromUser.username}`
    : `tg:${fromUser.id}`;
  const { code, expiresAtMs } = await createCodeInFirestore(note, adminLabel);
  const expTime = new Date(expiresAtMs).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });

  const text =
    `✅ <b>New 10-Min Single-Use Pass Code</b>\n\n` +
    `Code (tap to copy): <code>${code}</code>\n` +
    `Valid for: <b>${CODE_TTL_MINUTES} minutes</b> (until ${expTime} IST)\n` +
    `Uses: <b>1 use only</b>\n` +
    (note ? `Note: <i>${escapeHtml(note)}</i>\n` : '') +
    `\nSend this code to the student on WhatsApp.`;

  const replyMarkup = main
    ? {
        inline_keyboard: [
          [
            { text: '🎟️ Generate Another', callback_data: 'gen_code' },
            { text: '❌ Revoke', callback_data: `revoke:${code}` },
          ],
          [{ text: '🏠 Admin Menu', callback_data: 'menu' }],
        ],
      }
    : subAdminKeyboard();

  await tgCall('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: replyMarkup,
  });
}

async function handleManageAdmins(chatId) {
  const mainList = Array.from(getMainAdmins()).map(
    (m) => `• <code>${escapeHtml(m)}</code> (Main)`
  );
  const subList =
    runtimeSubAdmins.size > 0
      ? Array.from(runtimeSubAdmins).map(
          (s) => `• <code>${escapeHtml(s)}</code> (/pass only)`
        )
      : ['• <i>None added yet</i>'];

  const vercelNote = process.env.VERCEL
    ? `\n\n<i>On Vercel, add persistent sub-admins in Vercel Env Var <code>TELEGRAM_SUB_ADMINS</code> (comma-separated).</i>`
    : '';

  const text =
    `👥 <b>Bot Admin Management</b>\n\n` +
    `<b>Main Admin:</b>\n${mainList.join('\n')}\n\n` +
    `<b>Pass-Only Sub-Admins:</b>\n${subList.join('\n')}\n\n` +
    `<b>Commands:</b>\n` +
    `• <code>/addadmin @username</code> (or numeric ID)\n` +
    `• <code>/removeadmin @username</code>\n` +
    `• <code>/admins</code>${vercelNote}`;

  const removeButtons = Array.from(runtimeSubAdmins)
    .slice(0, 6)
    .map((s) => [{ text: `🗑️ Remove ${s}`, callback_data: `rmadmin:${s}` }]);
  removeButtons.push([{ text: '🏠 Admin Menu', callback_data: 'menu' }]);

  await tgCall('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: removeButtons },
  });
}

async function handleListActiveCodes(chatId) {
  await ensureBotFirebaseAuth();
  const snap = await getDocs(collection(db, 'access_codes'));
  const now = Date.now();

  const active = [];
  let usedCount = 0;
  for (const d of snap.docs) {
    const data = d.data();
    if (data.used) {
      usedCount += 1;
      continue;
    }
    const expMs = toMs(data.expiresAt);
    if (expMs > now) {
      active.push({ ...data, expMs });
    }
  }
  active.sort((a, b) => a.expMs - b.expMs);

  if (active.length === 0) {
    await tgCall('sendMessage', {
      chat_id: chatId,
      text: `⏳ <b>No active unused codes right now.</b>\n(${usedCount} codes already redeemed)`,
      parse_mode: 'HTML',
      reply_markup: mainMenuKeyboard(),
    });
    return;
  }

  const lines = active.slice(0, 12).map((c) => {
    const minsLeft = Math.max(1, Math.ceil((c.expMs - now) / 60000));
    const notePart = c.note ? ` · ${escapeHtml(c.note)}` : '';
    const byPart = c.createdBy ? ` (${escapeHtml(c.createdBy)})` : '';
    return `• <code>${c.code}</code> — <b>${minsLeft}m left</b>${notePart}${byPart}`;
  });

  await tgCall('sendMessage', {
    chat_id: chatId,
    text: `⏳ <b>Active 10-Min Codes (${active.length})</b>\n\n${lines.join('\n')}`,
    parse_mode: 'HTML',
    reply_markup: mainMenuKeyboard(),
  });
}

async function handleListPasses(chatId, searchQuery = '') {
  await ensureBotFirebaseAuth();
  const q = query(collection(db, 'passes'), orderBy('createdAt', 'desc'));
  const snap = await getDocs(q);
  const all = snap.docs.map((d) => d.data());
  const cleanQ = searchQuery.trim().toLowerCase();

  const filtered = cleanQ
    ? all.filter(
        (p) =>
          String(p.name || '').toLowerCase().includes(cleanQ) ||
          String(p.passId || '').toLowerCase().includes(cleanQ) ||
          String(p.roll || '').toLowerCase().includes(cleanQ) ||
          String(p.deliveryEmail || '').toLowerCase().includes(cleanQ) ||
          String(p.utr || '').toLowerCase().includes(cleanQ)
      )
    : all;

  if (filtered.length === 0) {
    await tgCall('sendMessage', {
      chat_id: chatId,
      text: cleanQ
        ? `🔍 No passes found matching "<b>${escapeHtml(searchQuery)}</b>".`
        : '🎫 No passes issued yet.',
      parse_mode: 'HTML',
      reply_markup: mainMenuKeyboard(),
    });
    return;
  }

  const top = filtered.slice(0, 8);
  const lines = top.map((p) => {
    const gate = p.checkedIn ? '✅ Checked In' : '⬜ At Gate';
    return (
      `<b>${escapeHtml(p.passId)}</b> · ${escapeHtml(p.name)} (${escapeHtml(
        p.classSection
      )}, Roll #${escapeHtml(p.roll)})\n` +
      `   📧 ${escapeHtml(p.deliveryEmail)} · ${gate}`
    );
  });

  const keyboardRows = top.slice(0, 5).map((p) => [
    {
      text: p.checkedIn
        ? `↩️ Undo Check-In: ${p.passId}`
        : `✅ Check In: ${p.passId}`,
      callback_data: `checkin:${p.passId}`,
    },
  ]);
  keyboardRows.push([{ text: '🏠 Admin Menu', callback_data: 'menu' }]);

  await tgCall('sendMessage', {
    chat_id: chatId,
    text:
      `🎫 <b>${cleanQ ? 'Matching' : 'Recent'} Passes (${filtered.length} total)</b>\n\n` +
      lines.join('\n\n') +
      `\n\nTip: Use <code>/find name</code> to search.`,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: keyboardRows },
  });
}

async function handleStats(chatId) {
  await ensureBotFirebaseAuth();
  const [passSnap, codeSnap] = await Promise.all([
    getDocs(collection(db, 'passes')),
    getDocs(collection(db, 'access_codes')),
  ]);

  const passes = passSnap.docs.map((d) => d.data());
  const verified = passes.filter((p) => p.status === 'VERIFIED').length;
  const checkedIn = passes.filter((p) => p.checkedIn).length;

  const now = Date.now();
  const codes = codeSnap.docs.map((d) => d.data());
  const usedCodes = codes.filter((c) => c.used).length;
  const activeCodes = codes.filter(
    (c) => !c.used && toMs(c.expiresAt) > now
  ).length;

  const text =
    `📊 <b>APS Farewell Live Stats</b>\n\n` +
    `🎫 Total Passes: <b>${passes.length}</b>\n` +
    `✅ Verified Passes: <b>${verified}</b>\n` +
    `🚪 Checked In at Gate: <b>${checkedIn}</b>\n` +
    `⏳ Active Unused Codes: <b>${activeCodes}</b>\n` +
    `🔐 Redeemed Codes: <b>${usedCodes}</b>`;

  await tgCall('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: mainMenuKeyboard(),
  });
}

async function handleMessage(msg) {
  const chatId = msg.chat.id;
  const isPrivate = msg.chat?.type === 'private';
  const fromUser = msg.from;
  const fromId = fromUser?.id;
  const fromUsername = fromUser?.username ? `@${fromUser.username}` : 'none';
  const rawText = (msg.text || '').trim();

  // In groups/supergroups, ignore regular chat messages that aren't /commands
  if (!isPrivate && !rawText.startsWith('/')) {
    return;
  }

  // Strip @BotUsername from group commands like /pass@ziyadbrobot -> /pass
  const text = rawText.replace(/^(\/[a-zA-Z0-9_]+)@[a-zA-Z0-9_]+/, '$1');

  if (!isAnyAuthorized(fromUser)) {
    await tgCall('sendMessage', {
      chat_id: chatId,
      text:
        `🔒 <b>Unauthorized Telegram Account</b>\n\n` +
        `Username: <code>${escapeHtml(fromUsername)}</code>\n` +
        `User ID: <code>${fromId}</code>\n\n` +
        `Ask the main admin to run:\n<code>/addadmin ${
          fromUser?.username ? '@' + escapeHtml(fromUser.username) : fromId
        }</code>`,
      parse_mode: 'HTML',
    });
    return;
  }

  const main = isMainAdmin(fromUser);

  try {
    if (!main) {
      if (text === '/pass' || text.startsWith('/pass ')) {
        const note = text.replace(/^\/pass\s*/i, '').trim();
        await handleGenerateCode(chatId, fromUser, note);
      } else if (text === '/start' || text === '/help') {
        await tgCall('sendMessage', {
          chat_id: chatId,
          text:
            `🎟️ <b>APS Farewell — Pass Code Generator</b>\n\n` +
            `You have permission to generate 10-min single-use pass codes.\n` +
            `• Send <code>/pass</code> or <code>/pass Student Name</code>\n` +
            `• Or tap the button below:`,
          parse_mode: 'HTML',
          reply_markup: subAdminKeyboard(),
        });
      } else {
        await tgCall('sendMessage', {
          chat_id: chatId,
          text: `⛔ You only have access to <code>/pass</code> to generate a pass code.`,
          parse_mode: 'HTML',
          reply_markup: subAdminKeyboard(),
        });
      }
      return;
    }

    if (text === '/start' || text === '/admin' || text === '/menu') {
      await tgCall('sendMessage', {
        chat_id: chatId,
        text:
          `🛡️ <b>APS Farewell — Main Admin Panel</b>\n\n` +
          `<b>Pass & Code Commands:</b>\n` +
          `• <code>/pass</code> or <code>/pass Student Name</code> — Generate 10-min single-use code\n` +
          `• <code>/codes</code> — Active 10-min codes\n` +
          `• <code>/passes</code> — Recent passes &amp; Gate Check-In\n` +
          `• <code>/find query</code> — Search pass by name/roll/ID\n` +
          `• <code>/stats</code> — Live stats\n\n` +
          `<b>Bot Admin Setup (Main Admin Only):</b>\n` +
          `• <code>/addadmin @username</code> — Grant <code>/pass</code> access\n` +
          `• <code>/removeadmin @username</code> — Revoke access\n` +
          `• <code>/admins</code> — View all admins`,
        parse_mode: 'HTML',
        reply_markup: mainMenuKeyboard(),
      });
    } else if (text === '/passes') {
      await handleListPasses(chatId);
    } else if (text === '/codes') {
      await handleListActiveCodes(chatId);
    } else if (
      text === '/pass' ||
      text.startsWith('/pass ') ||
      text === '/code' ||
      text.startsWith('/code ') ||
      text === '/gen' ||
      text.startsWith('/gen ')
    ) {
      const note = text.replace(/^\/(pass|code|gen)\s*/i, '').trim();
      await handleGenerateCode(chatId, fromUser, note);
    } else if (text === '/find' || text.startsWith('/find ')) {
      const q = text.replace(/^\/find\s*/i, '').trim();
      await handleListPasses(chatId, q);
    } else if (text === '/stats') {
      await handleStats(chatId);
    } else if (text === '/admins') {
      await handleManageAdmins(chatId);
    } else if (text === '/addadmin' || text.startsWith('/addadmin ')) {
      const target = normalizeHandle(text.replace(/^\/addadmin\s*/i, ''));
      if (!target) {
        await tgCall('sendMessage', {
          chat_id: chatId,
          text: 'Usage: <code>/addadmin @username</code> or <code>/addadmin 123456789</code>',
          parse_mode: 'HTML',
        });
        return;
      }
      if (getMainAdmins().has(target)) {
        await tgCall('sendMessage', {
          chat_id: chatId,
          text: `ℹ️ <code>${escapeHtml(target)}</code> is already a Main Admin.`,
          parse_mode: 'HTML',
        });
        return;
      }
      runtimeSubAdmins.add(target);
      const savedLocal = persistSubAdmins();
      const extraHint = savedLocal
        ? ''
        : `\n\n<i>For permanent Vercel persistence across restarts, also add <code>${escapeHtml(
            Array.from(runtimeSubAdmins).join(',')
          )}</code> to <code>TELEGRAM_SUB_ADMINS</code> in Vercel Env Vars.</i>`;
      await tgCall('sendMessage', {
        chat_id: chatId,
        text: `✅ Added <code>${escapeHtml(
          target
        )}</code> as pass-only bot admin (can use <code>/pass</code>).${extraHint}`,
        parse_mode: 'HTML',
        reply_markup: mainMenuKeyboard(),
      });
    } else if (text === '/removeadmin' || text.startsWith('/removeadmin ')) {
      const target = normalizeHandle(text.replace(/^\/removeadmin\s*/i, ''));
      if (!target) {
        await tgCall('sendMessage', {
          chat_id: chatId,
          text: 'Usage: <code>/removeadmin @username</code>',
          parse_mode: 'HTML',
        });
        return;
      }
      const removed = runtimeSubAdmins.delete(target);
      persistSubAdmins();
      await tgCall('sendMessage', {
        chat_id: chatId,
        text: removed
          ? `🗑️ Removed <code>${escapeHtml(target)}</code> from bot admins.`
          : `ℹ️ <code>${escapeHtml(target)}</code> was not in the sub-admin list.`,
        parse_mode: 'HTML',
        reply_markup: mainMenuKeyboard(),
      });
    } else if (isPrivate) {
      await tgCall('sendMessage', {
        chat_id: chatId,
        text: 'Choose an admin action below:',
        reply_markup: mainMenuKeyboard(),
      });
    }
  } catch (err) {
    await tgCall('sendMessage', {
      chat_id: chatId,
      text: `⚠️ Error: <code>${escapeHtml(err.message || String(err))}</code>`,
      parse_mode: 'HTML',
    });
  }
}

async function handleCallbackQuery(cq) {
  const chatId = cq.message?.chat?.id;
  if (!chatId) return;
  const fromUser = cq.from;
  const data = cq.data || '';

  if (!isAnyAuthorized(fromUser)) {
    await tgCall('answerCallbackQuery', {
      callback_query_id: cq.id,
      text: `Unauthorized (ID: ${fromUser?.id})`,
      show_alert: true,
    });
    return;
  }

  const main = isMainAdmin(fromUser);

  if (!main && data !== 'gen_code') {
    await tgCall('answerCallbackQuery', {
      callback_query_id: cq.id,
      text: 'Main admin only. You can only generate /pass codes.',
      show_alert: true,
    });
    return;
  }

  await tgCall('answerCallbackQuery', { callback_query_id: cq.id });

  try {
    if (data === 'menu') {
      await tgCall('sendMessage', {
        chat_id: chatId,
        text: '🛡️ <b>APS Farewell Main Admin Menu</b>',
        parse_mode: 'HTML',
        reply_markup: mainMenuKeyboard(),
      });
    } else if (data === 'gen_code') {
      await handleGenerateCode(chatId, fromUser, '');
    } else if (data === 'list_codes') {
      await handleListActiveCodes(chatId);
    } else if (data === 'list_passes') {
      await handleListPasses(chatId);
    } else if (data === 'stats') {
      await handleStats(chatId);
    } else if (data === 'manage_admins') {
      await handleManageAdmins(chatId);
    } else if (data.startsWith('rmadmin:')) {
      const target = normalizeHandle(data.slice('rmadmin:'.length));
      runtimeSubAdmins.delete(target);
      persistSubAdmins();
      await handleManageAdmins(chatId);
    } else if (data.startsWith('revoke:')) {
      const code = data.slice('revoke:'.length);
      await ensureBotFirebaseAuth();
      await deleteDoc(doc(db, 'access_codes', code));
      await tgCall('sendMessage', {
        chat_id: chatId,
        text: `🗑️ Revoked & deleted code <code>${escapeHtml(code)}</code>.`,
        parse_mode: 'HTML',
      });
    } else if (data.startsWith('checkin:')) {
      const passId = data.slice('checkin:'.length);
      await ensureBotFirebaseAuth();
      const ref = doc(db, 'passes', passId);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await tgCall('sendMessage', {
          chat_id: chatId,
          text: `❌ Pass <code>${escapeHtml(passId)}</code> not found.`,
          parse_mode: 'HTML',
        });
        return;
      }
      const next = !snap.data().checkedIn;
      await updateDoc(ref, {
        checkedIn: next,
        checkedInAt: next ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
      const proofToken = snap.data().verifyToken;
      if (proofToken) {
        await updateDoc(doc(db, 'pass_proofs', String(proofToken)), {
          checkedIn: next,
        }).catch(() => {});
      }
      await tgCall('sendMessage', {
        chat_id: chatId,
        text: next
          ? `✅ <b>${escapeHtml(passId)}</b> (${escapeHtml(
              snap.data().name
            )}) marked <b>Checked In</b>!`
          : `↩️ <b>${escapeHtml(passId)}</b> check-in cleared.`,
        parse_mode: 'HTML',
      });
    }
  } catch (err) {
    await tgCall('sendMessage', {
      chat_id: chatId,
      text: `⚠️ Error: <code>${escapeHtml(err.message || String(err))}</code>`,
      parse_mode: 'HTML',
    });
  }
}

export async function getPublicAttendees() {
  await ensureBotFirebaseAuth();
  const snap = await getDocs(collection(db, 'passes'));
  const attendees = snap.docs
    .map((d) => d.data())
    .filter((p) => p && p.status === 'VERIFIED' && p.name)
    .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt))
    .map((p) => ({
      name: String(p.name || '').trim().slice(0, 80),
      classSection: String(p.classSection || '').trim().slice(0, 20),
    }));

  return {
    totalJoined: attendees.length,
    attendees,
  };
}

export async function processTelegramUpdate(upd) {
  if (!upd || typeof upd !== 'object') return;
  if (upd.message) {
    await handleMessage(upd.message);
  } else if (upd.callback_query) {
    await handleCallbackQuery(upd.callback_query);
  }
}
