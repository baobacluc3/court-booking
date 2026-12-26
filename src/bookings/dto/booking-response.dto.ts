import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../common/pagination/pagination.dto.js';
import type { Booking } from '../booking.entity.js';
import { BookingStatus } from '../booking-status.enum.js';

export class BookingResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  courtId: string;

  @ApiProperty()
  courtName: string;

  @ApiProperty()
  courtDistrict: string;

  @ApiProperty()
  courtAddress: string;

  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ description: 'Full name of the booker' })
  customerName: string;

  @ApiProperty()
  startAt: Date;

  @ApiProperty()
  endAt: Date;

  @ApiProperty({ enum: BookingStatus })
  status: BookingStatus;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'When a PENDING booking stops holding its slot',
  })
  expiresAt: Date | null;

  @ApiProperty({ description: 'VND' })
  totalPrice: number;

  @ApiProperty()
  createdAt: Date;

  /** The booking must come with its court and its user. */
  static from(booking: Booking): BookingResponseDto {
    const dto = new BookingResponseDto();
    dto.id = booking.id;
    dto.courtId = booking.courtId;
    dto.courtName = booking.court.name;
    dto.courtDistrict = booking.court.district;
    dto.courtAddress = booking.court.address;
    dto.userId = booking.userId;
    dto.customerName = booking.user.fullName;
    dto.startAt = booking.startAt;
    dto.endAt = booking.endAt;
    dto.status = booking.status;
    dto.expiresAt = booking.expiresAt;
    dto.totalPrice = booking.totalPrice;
    dto.createdAt = booking.createdAt;
    return dto;
  }
}

export class BookingListDto {
  @ApiProperty({ type: [BookingResponseDto] })
  data: BookingResponseDto[];

  @ApiProperty()
  meta: PaginationMetaDto;
}
