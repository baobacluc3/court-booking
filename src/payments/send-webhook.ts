import type { PaymentWebhookDto } from './dto/payment-webhook.dto.js';
import {
  SIGNATURE_HEADER,
  signWebhook,
  TIMESTAMP_HEADER,
} from './webhook-signature.js';

/** Plays the payment gateway: signs an event and sends it to the running app. */
export function sendWebhook(
  appUrl: string,
  secret: string,
  event: PaymentWebhookDto,
): Promise<Response> {
  const body = JSON.stringify(event);
  const timestamp = String(Math.floor(Date.now() / 1000));
  return fetch(new URL('/api/v1/payments/webhook', appUrl), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [TIMESTAMP_HEADER]: timestamp,
      [SIGNATURE_HEADER]: signWebhook(secret, timestamp, body),
    },
    body,
  });
}
