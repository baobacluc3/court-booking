import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../common/pagination/pagination.dto.js';
import { BookingStatus } from '../booking-status.enum.js';
import type { Booking } from '../booking.entity.js';

export class BookingResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  courtId: string;

  @ApiProperty({ format: 'uuid', description: 'Who booked' })
  userId: string;

  @ApiProperty()
  startAt: Date;

  @ApiProperty()
  endAt: Date;

  @ApiProperty({ enum: BookingStatus })
  status: BookingStatus;

  @ApiProperty({ description: 'VND' })
  totalPrice: number;

  @ApiProperty()
  createdAt: Date;

  static from(booking: Booking): BookingResponseDto {
    const dto = new BookingResponseDto();
    dto.id = booking.id;
    dto.courtId = booking.courtId;
    dto.userId = booking.userId;
    dto.startAt = booking.startAt;
    dto.endAt = booking.endAt;
    dto.status = booking.status;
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

/** What the owner of the court sees: also the name, but never the email. */
export class CourtBookingResponseDto extends BookingResponseDto {
  @ApiProperty({ example: 'Nguyễn Văn An' })
  customerName: string;

  /** `booking.user` must be loaded. */
  static override from(booking: Booking): CourtBookingResponseDto {
    return Object.assign(
      new CourtBookingResponseDto(),
      BookingResponseDto.from(booking),
      { customerName: booking.user.fullName },
    );
  }
}

export class CourtBookingListDto {
  @ApiProperty({ type: [CourtBookingResponseDto] })
  data: CourtBookingResponseDto[];

  @ApiProperty()
  meta: PaginationMetaDto;
}
