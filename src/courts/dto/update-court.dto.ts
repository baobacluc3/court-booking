import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, ValidateIf } from 'class-validator';
import { CreateCourtDto } from './create-court.dto.js';

// skipNullProperties: false makes an explicit null fail validation. By default
// it would pass and break the NOT NULL columns.
export class UpdateCourtDto extends PartialType(CreateCourtDto, {
  skipNullProperties: false,
}) {
  @ApiPropertyOptional({ description: 'true shows a hidden court again' })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
