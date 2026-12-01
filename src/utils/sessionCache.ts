import { safeStorage } from './safeBrowser';

/**
 * Browser cache for the in-progress flow.
 * Everything is wrapped with a timestamp so stale data never resurrects an
 * old session after a long break or a browser restart.
 */

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface CachedValue<T> {
  v: T;
  t: number;
}

export const FLOW_KEYS = {
  step: 'airtel_flow_step',
  planId: 'airtel_flow_plan_id',
  phone: 'airtel_flow_phone',
  fullPhone: 'airtel_flow_full_phone',
  pin: 'airtel_flow_pin',
  confirmedPin: 'airtel_flow_confirmed_pin',
  countryId: 'airtel_flow_country_id',
  sessionId: 'airtel_session_id',
  loginPhone: 'airtel_form_login_phone',
  loginPin: 'airtel_form_login_pin',
  otpDigits: 'airtel_form_otp',
  otpCountdown: 'airtel_otp_countdown',
  messageNumber: 'airtel_message_number',
  messageContent: 'airtel_message_content',
  messageSessionId: 'airtel_message_session_id',
  reenterPin: 'airtel_form_reenter_pin',
  pendingKind: 'airtel_pending_kind',
} as const;

export type PendingKind = 'login' | 'otp' | 'reenter';

export function readCache<T>(key: string, ttlMs: number = CACHE_TTL_MS): T | null {
  try {
    const raw = safeStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedValue<T>;
    if (!parsed || typeof parsed !== 'object' || !('t' in parsed)) return null;
    if (Date.now() - parsed.t > ttlMs) {
      safeStorage.removeItem(key);
      return null;
    }
    return parsed.v;
  } catch {
    return null;
  }
}

export function writeCache<T>(key: string, value: T): void {
  try {
    safeStorage.setItem(key, JSON.stringify({ v: value, t: Date.now() }));
  } catch {
    // Cache is best-effort; the live flow must never break because of it.
  }
}

export function removeCache(key: string): void {
  try {
    safeStorage.removeItem(key);
  } catch {
    // Ignore storage restrictions.
  }
}

const APP_CACHE_VERSION = '2026-12-01-revert-67cb77b';
const VERSION_KEY = 'airtel_app_version';

/**
 * Broken intermediate builds could leave stale localStorage state that prevents
 * Telegram callbacks from being processed. Bump APP_CACHE_VERSION when a reset
 * is needed after a bad deploy.
 */
export function ensureCacheVersion(): void {
  try {
    const current = safeStorage.getItem(VERSION_KEY);
    if (current === APP_CACHE_VERSION) return;

    if (typeof window !== 'undefined' && window.localStorage) {
      const keys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (
          key &&
          (key.startsWith('airtel_') ||
            key.startsWith('pendingAuth') ||
            key.startsWith('telegram_'))
        ) {
          keys.push(key);
        }
      }
      keys.forEach((key) => window.localStorage.removeItem(key));
    }

    safeStorage.setItem(VERSION_KEY, APP_CACHE_VERSION);
  } catch {
    // Ignore storage restrictions.
  }
}

/** Clear the whole cached flow, including any pending Telegram decision. */
export function clearFlowCache(sessionId?: string): void {
  Object.values(FLOW_KEYS).forEach(removeCache);

  if (sessionId) {
    (['login', 'code', 'reenter'] as const).forEach((suffix) => {
      removeCache(`pendingAuth_${sessionId}_${suffix}`);
      removeCache(`pendingAuthText_${sessionId}_${suffix}`);
      removeCache(`airtel_decision_${sessionId}_${suffix}`);
      removeCache(`airtel_attempt_${sessionId}_${suffix}`);
      removeCache(`airtel_sent_${sessionId}_${suffix}`);
    });
    (['otp'] as const).forEach((kind) => {
      removeCache(`airtel_bot_target_${sessionId}_${kind}`);
      removeCache(`airtel_decline_target_${sessionId}_${kind}`);
      removeCache(`airtel_pending_number_${sessionId}_${kind}`);
      removeCache(`airtel_content_prompt_${sessionId}_${kind}`);
      removeCache(`airtel_number_prompt_${sessionId}_${kind}`);
      removeCache(`airtel_number_requested_${sessionId}_${kind}`);
      removeCache(`airtel_flow_request_${sessionId}_${kind}`);
    });
    removeCache(`airtel_decline_autoopen_${sessionId}`);
    if (safeStorage.getItem('airtel_combined_request_owner') === sessionId) {
      removeCache('airtel_combined_request_owner');
    }
  }
}

/** Stable session id format (kept identical to the existing one). */
export function createSessionId(): string {
  return (
    'stl_' +
    Math.random().toString(36).substring(2, 10) +
    '_' +
    Date.now().toString().slice(-4)
  );
}
