import { randomUUID } from 'node:crypto';
import {
  BadGatewayException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type { PaymentEventType } from './dto/payment-webhook.dto.js';
import { PaymentStatus } from './payment-status.enum.js';
import { Payment } from './payment.entity.js';
import { sendWebhook } from './send-webhook.js';

/**
 * The other side of FakePaymentProvider: the gateway where the customer pays.
 * It never changes a payment or a booking itself. Like a real gateway, it only
 * reports to the app, with a signed webhook over HTTP.
 */
@Injectable()
export class FakeGatewayService {
  private readonly logger = new Logger(FakeGatewayService.name);

  constructor(
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async find(providerRef: string): Promise<Payment> {
    const payment = await this.payments.findOneBy({ providerRef });
    if (!payment) {
      throw new NotFoundException({
        code: 'PAYMENT_NOT_FOUND',
        message: 'Payment not found',
      });
    }
    return payment;
  }

  /** The customer pays, or the payment fails. Returns what the app made of it. */
  async finish(
    providerRef: string,
    type: PaymentEventType,
    appUrl: string,
  ): Promise<Payment> {
    const { status, amount } = await this.find(providerRef);
    if (status !== PaymentStatus.PENDING) {
      throw new ConflictException({
        code: 'PAYMENT_ALREADY_FINISHED',
        message: 'This payment is already finished',
      });
    }

    const secret = this.config.get('PAYMENT_WEBHOOK_SECRET', { infer: true });
    const answer = await sendWebhook(appUrl, secret, {
      eventId: `evt_${randomUUID()}`,
      type,
      providerRef,
      amount,
    }).catch((error: Error) => {
      throw this.webhookFailed(String(error.cause));
    });
    if (!answer.ok) {
      throw this.webhookFailed(`the app answered with ${answer.status}`);
    }
    return this.find(providerRef);
  }

  /** A real gateway would send it again later. Here the customer can press again. */
  private webhookFailed(reason: string): BadGatewayException {
    this.logger.error(`Webhook failed: ${reason}`);
    return new BadGatewayException({
      code: 'WEBHOOK_FAILED',
      message: 'The app did not take the webhook',
    });
  }
}
