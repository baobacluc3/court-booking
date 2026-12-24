import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination/pagination.dto.js';
import { IsText } from '../../common/validation/is-text.decorator.js';
import { Sport } from '../sport.enum.js';
import { MAX_PRICE_PER_HOUR } from './create-court.dto.js';

const SORT_FIELDS = ['createdAt', 'pricePerHour', 'name'] as const;
const SORT_ORDERS = ['asc', 'desc'] as const;

export class ListCourtsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: Sport })
  @IsOptional()
  @IsEnum(Sport)
  sport?: Sport;

  @ApiPropertyOptional({ description: 'Exact name', example: 'Bình Thạnh' })
  @IsOptional()
  @IsText(100)
  district?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: MAX_PRICE_PER_HOUR })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_PRICE_PER_HOUR)
  minPrice: number = 0;

  @ApiPropertyOptional({ minimum: 0, maximum: MAX_PRICE_PER_HOUR })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_PRICE_PER_HOUR)
  maxPrice: number = MAX_PRICE_PER_HOUR;

  @ApiPropertyOptional({ enum: SORT_FIELDS, default: 'createdAt' })
  @IsIn(SORT_FIELDS)
  sort: (typeof SORT_FIELDS)[number] = 'createdAt';

  @ApiPropertyOptional({ enum: SORT_ORDERS, default: 'desc' })
  @IsIn(SORT_ORDERS)
  order: (typeof SORT_ORDERS)[number] = 'desc';
}
