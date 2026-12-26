import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  type RawBodyRequest,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment-provider.js';

/** Guards run before pipes, so an unsigned body is never even validated. */
@Injectable()
export class WebhookSignatureGuard implements CanActivate {
  constructor(
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const { rawBody, headers } = context
      .switchToHttp()
      .getRequest<RawBodyRequest<Request>>();
    // The exact bytes received: JSON.stringify(body) could differ from them.
    if (
      !rawBody ||
      !this.provider.isAuthenticWebhook(rawBody, headers, new Date())
    ) {
      throw new UnauthorizedException({
        code: 'INVALID_WEBHOOK_SIGNATURE',
        message: 'Webhook signature is missing, wrong or too old',
      });
    }
    return true;
  }
}
