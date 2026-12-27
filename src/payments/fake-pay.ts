import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { loadEnvFile } from '../config/load-env-file.js';
import { PaymentEventType } from './dto/payment-webhook.dto.js';
import { sendWebhook } from './send-webhook.js';

// Reports a payment by hand. The web app has a page for the usual cases, this
// also does the unusual ones: a wrong amount, or the same event twice.
const USAGE = `Usage: npm run fake:pay -- --ref <providerRef> --amount <VND>
  --failed          report a failed payment instead of a successful one
  --event-id <id>   reuse an id to see a repeated event being ignored
  --url <url>       default: http://localhost:<PORT>`;

const { values } = parseArgs({
  options: {
    ref: { type: 'string' },
    amount: { type: 'string' },
    failed: { type: 'boolean', default: false },
    'event-id': { type: 'string' },
    url: { type: 'string' },
  },
});
loadEnvFile();
const secret = process.env.PAYMENT_WEBHOOK_SECRET;

if (!values.ref || !values.amount) {
  console.error(USAGE);
  process.exitCode = 1;
} else if (!secret) {
  console.error('PAYMENT_WEBHOOK_SECRET must be set, the same as in the app');
  process.exitCode = 1;
} else {
  const event = {
    eventId: values['event-id'] ?? `evt_${randomUUID()}`,
    type: values.failed ? PaymentEventType.FAILED : PaymentEventType.SUCCEEDED,
    providerRef: values.ref,
    amount: Number(values.amount),
  };
  const app = values.url ?? `http://localhost:${process.env.PORT ?? 3000}`;

  console.log('Sent:    ', JSON.stringify(event));
  const response = await sendWebhook(app, secret, event);
  console.log('Received:', response.status, await response.text());
  process.exitCode = response.ok ? 0 : 1;
}
