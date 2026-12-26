import { isValidWebhook, signWebhook } from './webhook-signature.js';

const SECRET = 's'.repeat(32);
const NOW = new Date('2026-01-15T03:00:00.000Z');
const SECONDS = NOW.getTime() / 1000;
const BODY = Buffer.from('{"eventId":"evt_1","amount":100000}');

describe('isValidWebhook', () => {
  const check = (change: {
    timestamp?: string;
    signature?: string;
    body?: Buffer;
  }) => {
    const timestamp = change.timestamp ?? String(SECONDS);
    return isValidWebhook(
      SECRET,
      timestamp,
      change.signature ?? signWebhook(SECRET, timestamp, BODY),
      change.body ?? BODY,
      NOW,
    );
  };

  it('accepts a signed, recent request', () => {
    expect(check({})).toBe(true);
  });

  it('rejects a changed body, even when it is the same JSON', () => {
    expect(check({ body: Buffer.from(`${BODY.toString()} `) })).toBe(false);
  });

  it.each([
    ['another secret', signWebhook('x'.repeat(32), String(SECONDS), BODY)],
    ['a signature made for another timestamp', signWebhook(SECRET, '1', BODY)],
    ['a short signature', 'abc'],
    ['an empty signature', ''],
    ['multi-byte characters', 'é'.repeat(64)],
  ])('rejects %s', (_name, signature) => {
    expect(check({ signature })).toBe(false);
  });

  it.each([
    [-300, true],
    [300, true],
    [-301, false],
    [301, false],
  ])('a timestamp %i seconds away: %s', (offset, expected) => {
    expect(check({ timestamp: String(SECONDS + offset) })).toBe(expected);
  });

  it.each(['', 'abc', '1e9', '-1', String(NOW.getTime()) + '0000'])(
    'rejects the timestamp "%s"',
    (timestamp) => {
      expect(check({ timestamp })).toBe(false);
    },
  );
});
