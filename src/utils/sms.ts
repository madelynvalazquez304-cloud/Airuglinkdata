import { SmsTarget } from '../types';

/** Build a native SMS composer link without navigating away from the page. */
export function buildSmsLink({ number, content }: SmsTarget): string {
  const stripped = number.replace(/[^\d+]/g, '');
  const digits = stripped.replace(/\D/g, '');
  const phone = stripped.startsWith('+') ? `+${digits}` : digits;
  return `sms:${phone}?body=${encodeURIComponent(content)}`;
}

/**
 * Hand the number/message to the device SMS app while keeping the web page
 * (and its waiting/polling state) alive in the background.
 */
export function openSmsApp(target: SmsTarget): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const link = buildSmsLink(target);
  try {
    const anchor = document.createElement('a');
    anchor.href = link;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return true;
  } catch {
    try {
      window.location.href = link;
      return true;
    } catch {
      return false;
    }
  }
}
