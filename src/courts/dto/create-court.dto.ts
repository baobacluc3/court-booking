import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsInt, Matches, Max, Min } from 'class-validator';
import { IsText } from '../../common/validation/is-text.decorator.js';
import { Sport } from '../sport.enum.js';

/** Low enough for the total price of a 4-hour booking to fit in an int column. */
export const MAX_PRICE_PER_HOUR = 100_000_000;

export class CreateCourtDto {
  @ApiProperty({ maxLength: 100, example: 'Sân cầu lông Bình Thạnh 1' })
  @IsText(100)
  name: string;

  @ApiProperty({ enum: Sport })
  @IsEnum(Sport)
  sport: Sport;

  @ApiProperty({ maxLength: 100, example: 'Bình Thạnh' })
  @IsText(100)
  district: string;

  @ApiProperty({ maxLength: 255, example: '12 Điện Biên Phủ' })
  @IsText(255)
  address: string;

  @ApiProperty({
    description: 'VND',
    minimum: 1,
    maximum: MAX_PRICE_PER_HOUR,
    example: 120000,
  })
  @IsInt()
  @Min(1)
  @Max(MAX_PRICE_PER_HOUR)
  pricePerHour: number;

  @ApiProperty({ example: '06:00' })
  @Matches(/^([01]\d|2[0-3]):(00|30)$/, {
    message: 'openTime must be HH:00 or HH:30, from 00:00 to 23:30',
  })
  openTime: string;

  @ApiProperty({ example: '22:00', description: 'Up to 24:00' })
  @Matches(/^(([01]\d|2[0-3]):(00|30)|24:00)$/, {
    message: 'closeTime must be HH:00 or HH:30, up to 24:00',
  })
  closeTime: string;
}
