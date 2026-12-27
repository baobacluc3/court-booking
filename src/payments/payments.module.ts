import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingsModule } from '../bookings/bookings.module.js';
import { FakeGatewayController } from './fake-gateway.controller.js';
import { FakeGatewayService } from './fake-gateway.service.js';
import { FakePaymentProvider } from './fake-payment.provider.js';
import { PAYMENT_PROVIDER } from './payment-provider.js';
import { Payment } from './payment.entity.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { WebhookEvent } from './webhook-event.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Payment, WebhookEvent]), BookingsModule],
  controllers: [PaymentsController, FakeGatewayController],
  providers: [
    PaymentsService,
    // A real gateway replaces all three fakes, the controller included.
    { provide: PAYMENT_PROVIDER, useClass: FakePaymentProvider },
    FakeGatewayService,
  ],
})
export class PaymentsModule {}
