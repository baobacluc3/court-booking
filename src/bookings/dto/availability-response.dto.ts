import { ApiProperty } from '@nestjs/swagger';

export class FreeSlotDto {
  @ApiProperty()
  startAt: Date;

  @ApiProperty()
  endAt: Date;
}

export class AvailabilityResponseDto {
  @ApiProperty({ example: '2026-01-15' })
  date: string;

  @ApiProperty({ type: [FreeSlotDto], description: 'Free gaps, half-open' })
  slots: FreeSlotDto[];
}
