/** Exhibition user-visible generation wait from submit (ms). */
export const EXHIBITION_VISIBLE_TIMEOUT_MS = 90_000;

/**
 * Extra client/server window after the visible deadline so finish RPC and
 * job transitions can complete after the provider abort. Not user-visible wait.
 */
export const EXHIBITION_SETTLEMENT_MARGIN_MS = 15_000;

/** Keep the exhibition fetch open long enough for settlement after a 90s abort. */
export const EXHIBITION_FETCH_TIMEOUT_MS =
  EXHIBITION_VISIBLE_TIMEOUT_MS + EXHIBITION_SETTLEMENT_MARGIN_MS;

/** Non-exhibition / default Qwen abort (unchanged). */
export const DEFAULT_PROVIDER_TIMEOUT_MS = 120_000;

/** Request header carrying the client-visible deadline (epoch ms). */
export const EXHIBITION_DEADLINE_HEADER = 'X-Spaceee-Exhibition-Deadline';

/** Remaining provider abort budget ending at the visible deadline. */
export function remainingProviderTimeoutMs(deadlineAt, now = Date.now()) {
  if (!Number.isFinite(deadlineAt)) return DEFAULT_PROVIDER_TIMEOUT_MS;
  return Math.max(1_000, Math.floor(deadlineAt - now));
}

export function exhibitionDeadlineExceeded(deadlineAt, now = Date.now()) {
  return Number.isFinite(deadlineAt) && now >= deadlineAt;
}

/**
 * Prefer the client-visible deadline when present and sane; otherwise fall back
 * to server-now + 90s. Rejects far-future/past values outside a small skew band.
 */
export function resolveExhibitionDeadlineAt(headerValue, now = Date.now()) {
  const fallback = now + EXHIBITION_VISIBLE_TIMEOUT_MS;
  const parsed = Number(headerValue);
  if (!Number.isFinite(parsed)) return fallback;
  const deadline = Math.floor(parsed);
  // Allow modest clock/network skew, but never extend past a full extra visible window.
  if (deadline < now - 5_000 || deadline > now + EXHIBITION_VISIBLE_TIMEOUT_MS + 5_000) return fallback;
  return deadline;
}

/** Client outcomes that must leave the shared session out of `generating`. */
export function isExhibitionTerminalTimeoutKind(kind) {
  return kind === 'request_timeout' || kind === 'needs_review' || kind === 'timeout';
}
