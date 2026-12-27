import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, Matches } from 'class-validator';
import { PaymentEventType } from './payment-webhook.dto.js';

export class FakeGatewayParams {
  @ApiProperty({ description: 'From POST /bookings/{id}/payments' })
  @Matches(/^fake_[0-9a-f-]{36}$/)
  providerRef: string;
}

export class FinishPaymentDto {
  @ApiProperty({ enum: PaymentEventType })
  @IsEnum(PaymentEventType)
  type: PaymentEventType;
}
