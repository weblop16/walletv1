import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  getAppShortName,
  getBotToken,
  getBotUsername,
  getRedisConfig,
  getSafeAppUrl,
  sendJson,
} from '../_lib/telegram';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  sendJson(res, 200, {
    botUsername: getBotUsername(),
    appShortName: getAppShortName(),
    telegramServerAuthEnabled: Boolean(getBotToken()),
    persistentStoreConfigured: Boolean(getRedisConfig()),
    appUrl: getSafeAppUrl(req),
  });
}
