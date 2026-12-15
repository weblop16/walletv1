import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

export interface TelegramVerifiedUser {
  id: number;
  firstName: string;
  lastName: string;
  username: string;
  displayName: string;
  handle: string;
  photoUrl?: string;
}

export interface TelegramUserRecord {
  telegramId: string;
  referralCode: string;
  displayName: string;
  handle: string;
  photoUrl?: string;
  referredByCode: string;
  referredByTelegramId: string;
  referredByName: string;
  joinedAt: number;
  updatedAt: number;
}

export interface TelegramInviteRecord {
  id: string;
  referrerTelegramId: string;
  inviteeTelegramId: string;
  inviteeName: string;
  inviteeHandle: string;
  referralCode: string;
  rewardUsdt: number;
  joinedAt: number;
}

interface TelegramReferralStore {
  users: Record<string, TelegramUserRecord>;
  codeToTelegramId: Record<string, string>;
  invitesByReferrer: Record<string, TelegramInviteRecord[]>;
}

export const MAX_REWARDED_INVITES = 7;
export const REFERRAL_REWARD_USDT = 9;
export const REFERRAL_CODE_REGEX = /^ref_[a-zA-Z0-9_-]{4,36}$/;

const STORE_DIR = path.resolve('/tmp', 'gram-wallet-data');
const STORE_FILE = path.resolve(STORE_DIR, 'telegram-referrals.json');

export function getBotToken(): string {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token || token === 'MY_TELEGRAM_BOT_TOKEN') return '';
  return token;
}

export function getWebhookSecret(): string {
  const secret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  if (!secret || secret === 'MY_TELEGRAM_WEBHOOK_SECRET') return '';
  return secret;
}

export function getBotUsername(): string {
  const raw =
    process.env.VITE_TELEGRAM_BOT_USERNAME ||
    process.env.TELEGRAM_BOT_USERNAME ||
    'walletwebapp_bot';
  return raw.replace(/^@/, '').trim() || 'walletwebapp_bot';
}

export function getAppShortName(): string {
  return (
    process.env.VITE_TELEGRAM_APP_SHORT_NAME ||
    process.env.TELEGRAM_APP_SHORT_NAME ||
    'app'
  ).trim();
}

export function getSafeAppUrl(req: IncomingMessage): string {
  const configured = (process.env.APP_URL || '').trim();
  if (configured && configured !== 'MY_APP_URL') {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fallback to request headers
    }
  }

  const vercelUrl = (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '').trim();
  const protoRaw = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const safeProto = protoRaw === 'http' ? 'http' : 'https';
  const hostRaw = String(
    req.headers['x-forwarded-host'] || req.headers.host || vercelUrl || 'localhost:3000'
  )
    .split(',')[0]
    .trim();
  const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(hostRaw) ? hostRaw : 'localhost:3000';
  return `${safeProto}://${safeHost}`;
}

export function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

export async function readJsonBody<T = Record<string, unknown>>(
  req: IncomingMessage & { body?: unknown }
): Promise<T> {
  if (req.body && typeof req.body === 'object') {
    return req.body as T;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as T;
    } catch {
      return {} as T;
    }
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > 65536) {
      throw new Error('Payload too large');
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return {} as T;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
  } catch {
    return {} as T;
  }
}

export function verifyTelegramInitData(
  initData: string,
  botToken: string
): { user: TelegramVerifiedUser; startParam: string } | null {
  if (!initData || typeof initData !== 'string' || initData.length > 8192 || !botToken) {
    return null;
  }

  const params = new URLSearchParams(initData);
  const hash = (params.get('hash') || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hash)) {
    return null;
  }

  const authDate = Number(params.get('auth_date') || '0');
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate <= 0 || nowSeconds - authDate > 86400 * 7) {
    return null;
  }

  params.delete('hash');
  const entries = Array.from(params.entries()).sort(([a], [b]) => a.localeCompare(b));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expectedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex')
    .toLowerCase();

  const hashBuf = Buffer.from(hash, 'utf8');
  const expectedBuf = Buffer.from(expectedHash, 'utf8');
  if (hashBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(hashBuf, expectedBuf)) {
    return null;
  }

  const rawUser = params.get('user');
  if (!rawUser) return null;

  try {
    const parsed = JSON.parse(rawUser) as {
      id?: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
    };
    if (typeof parsed.id !== 'number' || !Number.isSafeInteger(parsed.id) || parsed.id <= 0) {
      return null;
    }

    const firstName = String(parsed.first_name || '').trim().slice(0, 64);
    const lastName = String(parsed.last_name || '').trim().slice(0, 64);
    const username = String(parsed.username || '').replace(/^@/, '').trim().slice(0, 64);
    const displayName =
      [firstName, lastName].filter(Boolean).join(' ').trim() || username || `User ${parsed.id}`;
    const handle = username ? `@${username}` : `@id${parsed.id}`;
    const photoUrl =
      typeof parsed.photo_url === 'string' && parsed.photo_url.startsWith('https://')
        ? parsed.photo_url.slice(0, 512)
        : undefined;

    return {
      user: {
        id: parsed.id,
        firstName,
        lastName,
        username,
        displayName: displayName.slice(0, 64),
        handle: handle.slice(0, 64),
        photoUrl,
      },
      startParam: (params.get('start_param') || '').trim(),
    };
  } catch {
    return null;
  }
}

async function readStore(): Promise<TelegramReferralStore> {
  try {
    const raw = await fs.readFile(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<TelegramReferralStore>;
    return {
      users: parsed.users || {},
      codeToTelegramId: parsed.codeToTelegramId || {},
      invitesByReferrer: parsed.invitesByReferrer || {},
    };
  } catch {
    return {
      users: {},
      codeToTelegramId: {},
      invitesByReferrer: {},
    };
  }
}

async function writeStore(store: TelegramReferralStore): Promise<void> {
  await fs.mkdir(STORE_DIR, { recursive: true });
  const tempFile = path.resolve(STORE_DIR, `telegram-referrals.${process.pid}.tmp`);
  await fs.writeFile(tempFile, JSON.stringify(store, null, 2), 'utf8');
  await fs.rename(tempFile, STORE_FILE);
}

let storeQueue: Promise<unknown> = Promise.resolve();

export function enqueueStoreMutation<T>(
  fn: (store: TelegramReferralStore) => Promise<T> | T
): Promise<T> {
  const next = storeQueue.then(async () => {
    const store = await readStore();
    const result = await fn(store);
    await writeStore(store);
    return result;
  });
  storeQueue = next.catch(() => undefined);
  return next;
}

export async function callTelegramBotApi(
  botToken: string,
  method: 'sendMessage',
  payload: Record<string, unknown>
): Promise<void> {
  if (!botToken) return;
  try {
    await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-fatal notification failure
  }
}

export function buildFriendJoinedBotMessage(
  invitee: TelegramUserRecord,
  rewardUsdt: number
): string {
  const rawHandle = invitee.handle ? invitee.handle.replace(/^@/, '').trim() : '';
  const friendIdentifier =
    (rawHandle && !/^id\d+$/.test(rawHandle) ? rawHandle : '') ||
    invitee.displayName ||
    rawHandle ||
    'Friend';
  const earnedLine =
    rewardUsdt > 0 ? `\n\nYou earned +${rewardUsdt.toFixed(2)} USDT.` : '';
  return `A friend joined!\n\nYour friend (${friendIdentifier}) just created a Gram Wallet using your invite link.${earnedLine}`;
}

export function applyReferralClaim(params: {
  store: TelegramReferralStore;
  invitee: TelegramUserRecord;
  candidateCode: string;
}): {
  claimed: boolean;
  reason?: string;
  referrerName?: string;
  referrerTelegramId?: string;
  rewardUsdt?: number;
  shouldNotifyReferrer?: boolean;
} {
  const { store, invitee, candidateCode } = params;
  const cleanCode = candidateCode.trim();
  if (!REFERRAL_CODE_REGEX.test(cleanCode)) {
    return { claimed: false, reason: 'Invalid referral code format.' };
  }
  if (invitee.referredByTelegramId) {
    return { claimed: false, reason: 'Referral bonus already claimed for this Telegram account.' };
  }
  if (invitee.referralCode === cleanCode) {
    return { claimed: false, reason: 'You cannot use your own referral link.' };
  }

  let referrerId = store.codeToTelegramId[cleanCode];
  if (!referrerId) {
    const tgMatch = /^ref_tg_(\d+)$/.exec(cleanCode);
    if (tgMatch) {
      referrerId = tgMatch[1];
      store.codeToTelegramId[cleanCode] = referrerId;
    }
  }

  if (!referrerId) {
    return { claimed: false, reason: 'Referral code not found on Telegram sync yet.' };
  }
  if (referrerId === invitee.telegramId) {
    return { claimed: false, reason: 'You cannot refer yourself.' };
  }

  const now = Date.now();
  if (!store.users[referrerId]) {
    store.users[referrerId] = {
      telegramId: referrerId,
      referralCode: cleanCode,
      displayName: 'Friend',
      handle: `@id${referrerId}`,
      referredByCode: '',
      referredByTelegramId: '',
      referredByName: '',
      joinedAt: now,
      updatedAt: now,
    };
  }

  const referrer = store.users[referrerId];
  const existingInvites = store.invitesByReferrer[referrerId] || [];
  const alreadyListed = existingInvites.some(
    (inv) => inv.inviteeTelegramId === invitee.telegramId
  );

  invitee.referredByCode = cleanCode;
  invitee.referredByTelegramId = referrerId;
  invitee.referredByName = referrer.displayName;
  invitee.updatedAt = now;

  const rewardUsdt = existingInvites.length < MAX_REWARDED_INVITES ? REFERRAL_REWARD_USDT : 0;

  if (!alreadyListed) {
    const invite: TelegramInviteRecord = {
      id: `tg_${invitee.telegramId}`,
      referrerTelegramId: referrerId,
      inviteeTelegramId: invitee.telegramId,
      inviteeName: invitee.displayName,
      inviteeHandle: invitee.handle,
      referralCode: cleanCode,
      rewardUsdt,
      joinedAt: now,
    };
    store.invitesByReferrer[referrerId] = [invite, ...existingInvites];
  }

  return {
    claimed: true,
    referrerName: referrer.displayName,
    referrerTelegramId: referrerId,
    rewardUsdt,
    shouldNotifyReferrer: !alreadyListed,
  };
}
