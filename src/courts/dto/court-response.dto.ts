import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../common/pagination/pagination.dto.js';
import type { Court } from '../court.entity.js';
import { Sport } from '../sport.enum.js';

export class CourtResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  ownerId: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: Sport })
  sport: Sport;

  @ApiProperty()
  district: string;

  @ApiProperty()
  address: string;

  @ApiProperty({ description: 'VND' })
  pricePerHour: number;

  @ApiProperty({ example: '06:00' })
  openTime: string;

  @ApiProperty({ example: '22:00' })
  closeTime: string;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty()
  createdAt: Date;

  static from(court: Court): CourtResponseDto {
    const dto = new CourtResponseDto();
    dto.id = court.id;
    dto.ownerId = court.ownerId;
    dto.name = court.name;
    dto.sport = court.sport;
    dto.district = court.district;
    dto.address = court.address;
    dto.pricePerHour = court.pricePerHour;
    // HH:MM:SS -> HH:MM
    dto.openTime = court.openTime.slice(0, 5);
    dto.closeTime = court.closeTime.slice(0, 5);
    dto.isActive = court.isActive;
    dto.createdAt = court.createdAt;
    return dto;
  }
}

export class CourtListDto {
  @ApiProperty({ type: [CourtResponseDto] })
  data: CourtResponseDto[];

  @ApiProperty()
  meta: PaginationMetaDto;
}
