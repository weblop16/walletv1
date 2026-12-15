import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  getAppShortName,
  getBotToken,
  getRedisConfig,
  getSafeAppUrl,
  resolveBotUsername,
  sendJson,
} from '../_lib/telegram';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const botToken = getBotToken();
  const botUsername = await resolveBotUsername(botToken);

  sendJson(res, 200, {
    botUsername,
    appShortName: getAppShortName(),
    telegramServerAuthEnabled: Boolean(botToken),
    persistentStoreConfigured: Boolean(getRedisConfig()),
    appUrl: getSafeAppUrl(req),
  });
}
