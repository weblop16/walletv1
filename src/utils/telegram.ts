export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
}

interface TelegramWebAppInstance {
  initData: string;
  initDataUnsafe?: {
    user?: TelegramUser;
    start_param?: string;
  };
  platform?: string;
  version?: string;
  isExpanded?: boolean;
  ready: () => void;
  expand: () => void;
  close: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
  BackButton?: {
    isVisible: boolean;
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export interface ResolvedTelegramProfile {
  telegramId: number | null;
  displayName: string;
  handle: string;
  photoUrl?: string;
  startParam?: string;
  isTelegram: boolean;
}

const REF_CODE_REGEX = /^ref_[a-zA-Z0-9_-]{4,36}$/;

export function getTelegramWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

export function getTelegramInitData(): string {
  return getTelegramWebApp()?.initData || '';
}

export function isInsideTelegramClient(): boolean {
  const tg = getTelegramWebApp();
  return Boolean(tg && tg.initData && tg.initData.length > 0);
}

export function buildTelegramReferralCode(telegramId: number | string): string {
  const clean = String(telegramId).replace(/[^0-9]/g, '');
  return clean ? `ref_tg_${clean}` : '';
}

export function initTelegramWebApp(): void {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    tg.disableVerticalSwipes?.();
    tg.setHeaderColor?.('#F3F4F6');
    tg.setBackgroundColor?.('#F3F4F6');
    tg.setBottomBarColor?.('#FFFFFF');
  } catch {
    // Ignore unsupported methods on older Telegram clients
  }
}

function extractValidRefCode(raw?: string | null): string | undefined {
  const clean = (raw || '').trim();
  return REF_CODE_REGEX.test(clean) ? clean : undefined;
}

export function detectReferralStartParam(): string | undefined {
  const tg = getTelegramWebApp();

  const unsafeParam = extractValidRefCode(tg?.initDataUnsafe?.start_param);
  if (unsafeParam) return unsafeParam;

  if (tg?.initData) {
    try {
      const initParams = new URLSearchParams(tg.initData);
      const fromInitData = extractValidRefCode(initParams.get('start_param'));
      if (fromInitData) return fromInitData;
    } catch {
      // Ignore malformed initData
    }
  }

  if (typeof window !== 'undefined') {
    const searchParams = new URLSearchParams(window.location.search);
    const fromQuery = extractValidRefCode(
      searchParams.get('tgWebAppStartParam') ||
        searchParams.get('startapp') ||
        searchParams.get('start') ||
        searchParams.get('ref')
    );
    if (fromQuery) return fromQuery;

    if (window.location.hash && window.location.hash.length > 1) {
      const hashParams = new URLSearchParams(window.location.hash.slice(1));
      const directHash = extractValidRefCode(
        hashParams.get('tgWebAppStartParam') || hashParams.get('startapp')
      );
      if (directHash) return directHash;

      const tgWebAppData = hashParams.get('tgWebAppData');
      if (tgWebAppData) {
        try {
          const dataParams = new URLSearchParams(tgWebAppData);
          const fromHashData = extractValidRefCode(dataParams.get('start_param'));
          if (fromHashData) return fromHashData;
        } catch {
          // Ignore malformed hash data
        }
      }
    }
  }

  return undefined;
}

export function getTelegramProfile(): ResolvedTelegramProfile {
  const tg = getTelegramWebApp();
  const user = tg?.initDataUnsafe?.user;
  const startParam = detectReferralStartParam();

  if (!user) {
    return {
      telegramId: null,
      displayName: '',
      handle: '',
      isTelegram: Boolean(tg && tg.initData),
      startParam,
    };
  }

  const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
  const displayName = fullName || user.username || `User ${user.id}`;
  const cleanHandle = user.username
    ? `@${user.username.replace(/^@/, '')}`
    : `@id${user.id}`;

  return {
    telegramId: user.id,
    displayName,
    handle: cleanHandle,
    photoUrl: user.photo_url,
    startParam,
    isTelegram: true,
  };
}

export function getTelegramStorageKey(baseKey: string): string {
  const profile = getTelegramProfile();
  return profile.telegramId ? `${baseKey}_tg_${profile.telegramId}` : baseKey;
}

export type TelegramInviteLinkMode = 'miniapp' | 'bot_start' | 'web';

export function getDefaultTelegramBotUsername(): string {
  const rawBot =
    (import.meta.env.VITE_TELEGRAM_BOT_USERNAME as string | undefined) || 'GramWs_bot';
  return rawBot.replace(/^@/, '').trim() || 'GramWs_bot';
}

export function getDefaultTelegramAppShortName(): string {
  return ((import.meta.env.VITE_TELEGRAM_APP_SHORT_NAME as string | undefined) ?? 'app').trim();
}

export function getInviteLink(
  referralCode: string,
  options?: {
    botUsername?: string;
    appShortName?: string;
    mode?: 'miniapp' | 'bot_start';
  }
): string {
  const botUsername =
    (options?.botUsername || getDefaultTelegramBotUsername()).replace(/^@/, '').trim() ||
    'GramWs_bot';
  if (options?.mode === 'bot_start') {
    return `https://t.me/${botUsername}?start=${encodeURIComponent(referralCode)}`;
  }
  const shortName =
    options?.appShortName !== undefined
      ? options.appShortName.trim()
      : getDefaultTelegramAppShortName();
  if (shortName) {
    return `https://t.me/${botUsername}/${encodeURIComponent(shortName)}?startapp=${encodeURIComponent(
      referralCode
    )}`;
  }
  return `https://t.me/${botUsername}?startapp=${encodeURIComponent(referralCode)}`;
}

export function getWebInviteLink(referralCode: string): string {
  if (typeof window === 'undefined') return getInviteLink(referralCode);
  return `${window.location.origin}/?startapp=${encodeURIComponent(referralCode)}`;
}

export function buildTelegramShareUrl(url: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}

export function openInExternalBrowser(targetUrl?: string): boolean {
  const url = targetUrl || (typeof window !== 'undefined' ? window.location.href : '');
  if (!url) return false;
  const tg = getTelegramWebApp();
  if (tg?.openLink) {
    try {
      tg.openLink(url);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function triggerHaptic(
  type: 'light' | 'medium' | 'success' | 'warning' | 'error' = 'light'
): void {
  const tg = getTelegramWebApp();
  if (!tg?.HapticFeedback) return;
  try {
    if (type === 'light' || type === 'medium') {
      tg.HapticFeedback.impactOccurred(type);
    } else {
      tg.HapticFeedback.notificationOccurred(type);
    }
  } catch {
    // Ignore on unsupported clients
  }
}

export async function shareViaTelegramOrBrowser(
  url: string,
  text: string
): Promise<'telegram' | 'native' | 'copied'> {
  const tg = getTelegramWebApp();
  if (tg?.openTelegramLink && tg.initData) {
    tg.openTelegramLink(buildTelegramShareUrl(url, text));
    return 'telegram';
  }

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ title: 'Gram Wallet', text, url });
      return 'native';
    } catch {
      // Fallback to clipboard copy
    }
  }

  try {
    await navigator.clipboard.writeText(url || text);
  } catch {
    // Ignore clipboard rejection
  }
  return 'copied';
}
