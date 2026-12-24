import { ApiProperty } from '@nestjs/swagger';
import { IsDateKey } from '../../common/validation/is-date-key.decorator.js';

export class AvailabilityQueryDto {
  @ApiProperty({ example: '2026-01-15', description: 'Asia/Ho_Chi_Minh date' })
  @IsDateKey()
  date: string;
}
