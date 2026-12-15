import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  applyReferralClaim,
  buildFriendJoinedBotMessage,
  callTelegramBotApi,
  enqueueStoreMutation,
  getBotToken,
  readJsonBody,
  REFERRAL_REWARD_USDT,
  sendJson,
  TelegramUserRecord,
  verifyTelegramInitData,
} from '../_lib/telegram';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { claimed: false, reason: 'Method not allowed' });
    return;
  }

  const botToken = getBotToken();
  if (!botToken) {
    sendJson(res, 503, {
      claimed: false,
      configured: false,
      reason: 'TELEGRAM_BOT_TOKEN is not configured on the server.',
    });
    return;
  }

  const body = await readJsonBody<{ initData?: string; referralCode?: string }>(req);
  const verified = verifyTelegramInitData(body.initData || '', botToken);
  if (!verified) {
    sendJson(res, 401, {
      claimed: false,
      reason: 'Invalid or expired Telegram session signature.',
    });
    return;
  }

  const tgId = String(verified.user.id);
  const referralCode = `ref_tg_${tgId}`;
  const candidateCode = (body.referralCode || '').trim();

  const outcome = await enqueueStoreMutation((store) => {
    const now = Date.now();
    const existing = store.users[tgId];
    const userRecord: TelegramUserRecord = existing
      ? {
          ...existing,
          displayName: verified.user.displayName,
          handle: verified.user.handle,
          photoUrl: verified.user.photoUrl,
          updatedAt: now,
        }
      : {
          telegramId: tgId,
          referralCode,
          displayName: verified.user.displayName,
          handle: verified.user.handle,
          photoUrl: verified.user.photoUrl,
          referredByCode: '',
          referredByTelegramId: '',
          referredByName: '',
          joinedAt: now,
          updatedAt: now,
        };

    store.users[tgId] = userRecord;
    store.codeToTelegramId[referralCode] = tgId;

    const claimResult = applyReferralClaim({
      store,
      invitee: userRecord,
      candidateCode,
    });

    return {
      profile: userRecord,
      invitedFriends: store.invitesByReferrer[tgId] || [],
      claimResult,
    };
  });

  if (
    outcome.claimResult.claimed &&
    outcome.claimResult.shouldNotifyReferrer &&
    outcome.claimResult.referrerTelegramId
  ) {
    await callTelegramBotApi(botToken, 'sendMessage', {
      chat_id: outcome.claimResult.referrerTelegramId,
      text: buildFriendJoinedBotMessage(
        outcome.profile,
        outcome.claimResult.rewardUsdt ?? REFERRAL_REWARD_USDT
      ),
    });
  }

  sendJson(res, 200, {
    claimed: outcome.claimResult.claimed,
    reason: outcome.claimResult.reason,
    referrerName: outcome.claimResult.referrerName,
    profile: outcome.profile,
    invitedFriends: outcome.invitedFriends,
  });
}
