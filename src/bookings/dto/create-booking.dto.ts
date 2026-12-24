import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDate, IsUUID } from 'class-validator';

export class CreateBookingDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  courtId: string;

  @ApiProperty({ example: '2026-01-15T03:00:00.000Z' })
  @Type(() => Date)
  @IsDate()
  startAt: Date;

  @ApiProperty({ example: '2026-01-15T04:00:00.000Z' })
  @Type(() => Date)
  @IsDate()
  endAt: Date;
}
