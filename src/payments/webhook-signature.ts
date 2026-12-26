import { createHmac, timingSafeEqual } from 'node:crypto';

export const TIMESTAMP_HEADER = 'x-webhook-timestamp';
export const SIGNATURE_HEADER = 'x-webhook-signature';
export const MAX_CLOCK_SKEW_SECONDS = 5 * 60;

/**
 * HMAC-SHA256 of "<timestamp>.<raw body>", in hex. The timestamp is part of
 * the signed text, so nobody can put a new timestamp on an old request.
 */
export function signWebhook(
  secret: string,
  timestamp: string,
  rawBody: Buffer | string,
): string {
  return createHmac('sha256', secret)
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest('hex');
}

export function isValidWebhook(
  secret: string,
  timestamp: string,
  signature: string,
  rawBody: Buffer,
  now: Date,
): boolean {
  if (!/^\d{1,12}$/.test(timestamp)) {
    return false;
  }
  const skew = Math.abs(now.getTime() / 1000 - Number(timestamp));
  if (skew > MAX_CLOCK_SKEW_SECONDS) {
    return false;
  }

  const expected = Buffer.from(signWebhook(secret, timestamp, rawBody));
  const actual = Buffer.from(signature);
  // timingSafeEqual throws when the lengths differ.
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
