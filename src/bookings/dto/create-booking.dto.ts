import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { IsDateTime } from '../../common/validation/is-date-time.decorator.js';

export class CreateBookingDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  courtId: string;

  @ApiProperty({
    example: '2026-12-25T10:00:00+07:00',
    description: 'On the hour or the half hour, with an offset',
  })
  @IsDateTime()
  startAt: Date;

  @ApiProperty({
    example: '2026-12-25T11:30:00+07:00',
    description: '1 to 4 hours after startAt, on the same day',
  })
  @IsDateTime()
  endAt: Date;
}
