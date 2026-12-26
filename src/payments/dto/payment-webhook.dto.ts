import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsInt, IsString, Length, Min } from 'class-validator';

export enum PaymentEventType {
  SUCCEEDED = 'payment.succeeded',
  FAILED = 'payment.failed',
}

export class PaymentWebhookDto {
  @ApiProperty({ description: 'Same id every time the event is sent again' })
  @IsString()
  @Length(1, 255)
  eventId: string;

  @ApiProperty({ enum: PaymentEventType })
  @IsEnum(PaymentEventType)
  type: PaymentEventType;

  @ApiProperty()
  @IsString()
  @Length(1, 255)
  providerRef: string;

  @ApiProperty({ description: 'VND the customer actually paid' })
  @IsInt()
  @Min(1)
  amount: number;
}

export class WebhookResultDto {
  @ApiProperty({ description: 'true: handled before, nothing was done' })
  duplicate: boolean;
}
