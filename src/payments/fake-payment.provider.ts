import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type { PaymentProvider } from './payment-provider.js';
import {
  isValidWebhook,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
} from './webhook-signature.js';

/** Stands in for a real gateway: no account, no network, no real money. */
@Injectable()
export class FakePaymentProvider implements PaymentProvider {
  readonly name = 'fake';
  private readonly secret: string;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    this.secret = config.get('PAYMENT_WEBHOOK_SECRET', { infer: true });
  }

  createPayment(): Promise<{ providerRef: string }> {
    return Promise.resolve({ providerRef: `fake_${randomUUID()}` });
  }

  isAuthenticWebhook(
    rawBody: Buffer,
    headers: IncomingHttpHeaders,
    now: Date,
  ): boolean {
    const timestamp = headers[TIMESTAMP_HEADER];
    const signature = headers[SIGNATURE_HEADER];
    return (
      typeof timestamp === 'string' &&
      typeof signature === 'string' &&
      isValidWebhook(this.secret, timestamp, signature, rawBody, now)
    );
  }
}
