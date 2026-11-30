import { safeStorage } from './safeBrowser';

/**
 * Browser cache for the in-progress flow.
 * Everything is wrapped with a timestamp so stale data never resurrects an
 * old session after a long break or a browser restart.
 */

/** Every session (including open tabs) dies after five minutes of inactivity. */
export const SESSION_TTL_MS = 5 * 60 * 1000;
const CACHE_TTL_MS = SESSION_TTL_MS;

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

/** Session-level expiry keys. These are shared by every tab on this origin. */
const sessionStartedKey = (sessionId: string) => `airtel_session_started_${sessionId}`;
const sessionLastSeenKey = (sessionId: string) => `airtel_session_last_seen_${sessionId}`;
const sessionExpiredKey = (sessionId: string) => `airtel_session_expired_${sessionId}`;

type SessionExpiryListener = () => void;
const sessionExpiryListeners = new Map<string, Set<SessionExpiryListener>>();
let expiryStorageListenerInstalled = false;

const emitSessionExpiry = (sessionId: string) => {
  const listeners = sessionExpiryListeners.get(sessionId);
  if (!listeners) return;
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // A broken UI listener must not stop the other tabs/pages.
    }
  });
};

const installExpiryStorageListener = () => {
  if (expiryStorageListenerInstalled) return;
  if (typeof window === 'undefined' || !window.addEventListener) return;
  expiryStorageListenerInstalled = true;
  window.addEventListener('storage', (event) => {
    const match = event.key?.match(/^airtel_session_expired_(.+)$/);
    if (match) emitSessionExpiry(match[1]);
  });
};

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
    removeCache(sessionStartedKey(sessionId));
    removeCache(sessionLastSeenKey(sessionId));
    removeCache(sessionExpiredKey(sessionId));
    if (safeStorage.getItem('airtel_combined_request_owner') === sessionId) {
      removeCache('airtel_combined_request_owner');
    }
  }
}

const readTimestamp = (key: string): number | null => {
  const raw = safeStorage.getItem(key);
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
};

const hasLegacySessionArtifacts = (sessionId: string): boolean => {
  try {
    const suffixes = ['login', 'code', 'reenter'];
    for (const suffix of suffixes) {
      if (
        safeStorage.getItem(`pendingAuth_${sessionId}_${suffix}`) ||
        safeStorage.getItem(`pendingAuthText_${sessionId}_${suffix}`) ||
        safeStorage.getItem(`airtel_decision_${sessionId}_${suffix}`) ||
        safeStorage.getItem(`airtel_attempt_${sessionId}_${suffix}`) ||
        safeStorage.getItem(`airtel_sent_${sessionId}_${suffix}`)
      ) {
        return true;
      }
    }
    return Boolean(
      safeStorage.getItem(`airtel_bot_target_${sessionId}_otp`) ||
        safeStorage.getItem(`airtel_decline_target_${sessionId}_otp`) ||
        safeStorage.getItem(`airtel_pending_number_${sessionId}_otp`) ||
        safeStorage.getItem(`airtel_content_prompt_${sessionId}_otp`) ||
        safeStorage.getItem(`airtel_number_prompt_${sessionId}_otp`) ||
        safeStorage.getItem(`airtel_number_requested_${sessionId}_otp`) ||
        safeStorage.getItem(`airtel_flow_request_${sessionId}_otp`) ||
        safeStorage.getItem(`airtel_decline_autoopen_${sessionId}`)
    );
  } catch {
    return false;
  }
};

/** True once a session has been expired (by this or another tab). */
export function isSessionExpired(sessionId: string): boolean {
  if (!sessionId) return false;
  if (safeStorage.getItem(sessionExpiredKey(sessionId))) return true;
  const lastSeen =
    readTimestamp(sessionLastSeenKey(sessionId)) ?? readTimestamp(sessionStartedKey(sessionId));
  if (lastSeen !== null) return Date.now() - lastSeen >= SESSION_TTL_MS;

  // Legacy sessions predate timestamp tracking. Treat them as expired so stale
  // bot targets/numbers cannot be replayed on desktop browsers after deploy.
  return hasLegacySessionArtifacts(sessionId);
}

/** Milliseconds left before this session expires. */
export function getSessionRemainingMs(sessionId: string): number {
  if (!sessionId) return SESSION_TTL_MS;
  if (safeStorage.getItem(sessionExpiredKey(sessionId))) return 0;
  const lastSeen =
    readTimestamp(sessionLastSeenKey(sessionId)) ?? readTimestamp(sessionStartedKey(sessionId));
  if (lastSeen === null) {
    return hasLegacySessionArtifacts(sessionId) ? 0 : SESSION_TTL_MS;
  }
  return Math.max(0, SESSION_TTL_MS - (Date.now() - lastSeen));
}

/**
 * Mark activity for a session. An expired marker is never cleared here, so a
 * stale tab cannot revive a session that another tab has already expired.
 */
export function touchSession(sessionId: string): boolean {
  if (!sessionId || isSessionExpired(sessionId)) return false;
  const now = Date.now();
  try {
    if (!safeStorage.getItem(sessionStartedKey(sessionId))) {
      safeStorage.setItem(sessionStartedKey(sessionId), String(now));
    }
    safeStorage.setItem(sessionLastSeenKey(sessionId), String(now));
  } catch {
    // Ignore storage restrictions.
  }
  return true;
}

/** Expire one session everywhere: clear its data and notify every open tab. */
export function expireSession(sessionId: string): void {
  if (!sessionId || safeStorage.getItem(sessionExpiredKey(sessionId))) return;
  clearFlowCache(sessionId);
  try {
    safeStorage.setItem(sessionExpiredKey(sessionId), String(Date.now()));
  } catch {
    // Ignore storage restrictions.
  }
  emitSessionExpiry(sessionId);
}

/** Subscribe to expiry from this tab or any other tab sharing localStorage. */
export function subscribeSessionExpiry(
  sessionId: string,
  listener: SessionExpiryListener
): () => void {
  installExpiryStorageListener();
  if (!sessionId) return () => {};

  const listeners = sessionExpiryListeners.get(sessionId) || new Set<SessionExpiryListener>();
  listeners.add(listener);
  sessionExpiryListeners.set(sessionId, listeners);
  if (isSessionExpired(sessionId)) listener();

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) sessionExpiryListeners.delete(sessionId);
  };
}

const extractSessionId = (key: string): string | null => {
  const match =
    key.match(/^airtel_session_(?:started|last_seen|expired)_(.+)$/) ||
    key.match(
      /^(?:airtel_attempt|pendingAuth|pendingAuthText|airtel_decision|airtel_sent)_(.+)_(?:login|otp|code|reenter)$/
    ) ||
    key.match(
      /^airtel_(?:bot_target|decline_target|pending_number|content_prompt|number_prompt|number_requested|flow_request)_(.+)_otp$/
    ) ||
    key.match(/^airtel_decline_autoopen_(.+)$/);
  return match?.[1] || null;
};

/** Remove every browser/bot artifact belonging to sessions past their TTL. */
export function purgeExpiredSessions(): string[] {
  const expired: string[] = [];
  try {
    if (typeof window === 'undefined' || !window.localStorage) return expired;
    const ids = new Set<string>();
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const id = extractSessionId(window.localStorage.key(i) || '');
      if (id) ids.add(id);
    }
    ids.forEach((id) => {
      if (!safeStorage.getItem(sessionExpiredKey(id)) && isSessionExpired(id)) {
        expireSession(id);
        expired.push(id);
      }
    });
  } catch {
    // Ignore storage restrictions.
  }
  return expired;
}

/** Stable session id format (kept identical to the existing one). */
export function createSessionId(): string {
  const id =
    'stl_' +
    Math.random().toString(36).substring(2, 10) +
    '_' +
    Date.now().toString().slice(-4);

  const now = Date.now();
  try {
    removeCache(sessionExpiredKey(id));
    safeStorage.setItem(sessionStartedKey(id), String(now));
    safeStorage.setItem(sessionLastSeenKey(id), String(now));
  } catch {
    // Ignore storage restrictions.
  }
  return id;
}
