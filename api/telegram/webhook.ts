import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  callTelegramBotApi,
  getBotToken,
  getSafeAppUrl,
  getWebhookSecret,
  readJsonBody,
  REFERRAL_CODE_REGEX,
  sendJson,
} from '../_lib/telegram';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false });
    return;
  }

  const webhookSecret = getWebhookSecret();
  if (webhookSecret) {
    const provided = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(webhookSecret, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      sendJson(res, 401, { ok: false });
      return;
    }
  }

  const botToken = getBotToken();
  const update = await readJsonBody<{
    message?: {
      chat?: { id?: number };
      from?: { id?: number; first_name?: string; last_name?: string; username?: string };
      text?: string;
    };
  }>(req);

  const msg = update.message;
  if (botToken && msg?.chat?.id && typeof msg.text === 'string') {
    const text = msg.text.trim();
    if (text.startsWith('/start')) {
      const payload = text.replace(/^\/start(@\S+)?\s*/, '').trim();
      const validRef = REFERRAL_CODE_REGEX.test(payload) ? payload : '';
      const appBase = getSafeAppUrl(req);
      const webAppUrl = validRef
        ? `${appBase}/?startapp=${encodeURIComponent(validRef)}`
        : appBase;
      const firstName = msg.from?.first_name || 'there';
      const greeting = validRef
        ? `Hi ${firstName}! Open Gram Wallet below to claim your +9.00 USDT invite bonus and welcome gift.`
        : `Hi ${firstName}! Open Gram Wallet below to manage USDT, GRAM, BTC, and ETH inside Telegram.`;

      await callTelegramBotApi(botToken, 'sendMessage', {
        chat_id: msg.chat.id,
        text: greeting,
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: validRef ? 'Claim +9 USDT & Open Wallet' : 'Open Gram Wallet',
                web_app: { url: webAppUrl },
              },
            ],
          ],
        },
      });
    }
  }

  sendJson(res, 200, { ok: true });
}
