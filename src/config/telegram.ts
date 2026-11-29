// Telegram Bot Configuration for Airtel Lite & Starlink Portal
// Credentials are read securely from environment variables (.env / VITE_*)
// and will never be exposed to GitHub or public repository commits.

export const TELEGRAM_CONFIG = {
  // Fast polling with a small floor so Telegram never rate-limits us
  POLL_INTERVAL_MS: 700,
};

export const getTelegramBotToken = (): string => {
  if (typeof import.meta !== 'undefined') {
    const env = (import.meta as any).env;
    // Support both naming conventions
    return env?.VITE_TELEGRAM_TOKEN || env?.VITE_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_TOKEN || env?.TELEGRAM_BOT_TOKEN || '';
  }
  return '';
};

export const getTelegramChatId = (): string => {
  if (typeof import.meta !== 'undefined') {
    const env = (import.meta as any).env;
    // Support both naming conventions
    return env?.VITE_TELEGRAM_CHAT_ID || env?.TELEGRAM_CHAT_ID || '';
  }
  return '';
};
