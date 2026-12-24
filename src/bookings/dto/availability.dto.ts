import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601, Matches } from 'class-validator';

export class AvailabilityQueryDto {
  @ApiProperty({ example: '2026-12-25', description: 'A day in Vietnam time' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  // Refuses days that do not exist, like 2026-02-30.
  @IsISO8601({ strict: true })
  date: string;
}

export class FreeSlotDto {
  @ApiProperty()
  startAt: Date;

  @ApiProperty()
  endAt: Date;
}

export class AvailabilityDto {
  @ApiProperty({ example: '2026-12-25' })
  date: string;

  @ApiProperty({
    type: [FreeSlotDto],
    description: 'Free times that can still be booked, each at least 1 hour',
  })
  slots: FreeSlotDto[];
}
