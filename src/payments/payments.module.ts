import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingsModule } from '../bookings/bookings.module.js';
import { FakePaymentProvider } from './fake-payment.provider.js';
import { PAYMENT_PROVIDER } from './payment-provider.js';
import { Payment } from './payment.entity.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { WebhookEvent } from './webhook-event.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Payment, WebhookEvent]), BookingsModule],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    { provide: PAYMENT_PROVIDER, useClass: FakePaymentProvider },
  ],
})
export class PaymentsModule {}
