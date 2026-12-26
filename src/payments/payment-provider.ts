import type { IncomingHttpHeaders } from 'node:http';

/** Injection token: interfaces do not exist at run time. */
export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

/** What the app needs from a payment gateway. */
export interface PaymentProvider {
  readonly name: string;

  /** Opens a payment at the gateway and returns the gateway's id for it. */
  createPayment(input: {
    bookingId: string;
    amount: number;
  }): Promise<{ providerRef: string }>;

  /** Whether a webhook really comes from the gateway, unchanged and recent. */
  isAuthenticWebhook(
    rawBody: Buffer,
    headers: IncomingHttpHeaders,
    now: Date,
  ): boolean;
}
