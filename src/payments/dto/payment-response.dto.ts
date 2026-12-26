import { ApiProperty } from '@nestjs/swagger';
import { PaymentStatus } from '../payment-status.enum.js';
import type { Payment } from '../payment.entity.js';

export class PaymentResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  bookingId: string;

  @ApiProperty()
  provider: string;

  @ApiProperty()
  providerRef: string;

  @ApiProperty({ description: 'VND' })
  amount: number;

  @ApiProperty({ enum: PaymentStatus })
  status: PaymentStatus;

  @ApiProperty()
  createdAt: Date;

  static from(payment: Payment): PaymentResponseDto {
    const dto = new PaymentResponseDto();
    dto.id = payment.id;
    dto.bookingId = payment.bookingId;
    dto.provider = payment.provider;
    dto.providerRef = payment.providerRef;
    dto.amount = payment.amount;
    dto.status = payment.status;
    dto.createdAt = payment.createdAt;
    return dto;
  }
}
