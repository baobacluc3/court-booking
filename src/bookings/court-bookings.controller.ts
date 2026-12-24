import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { PaginationQueryDto } from '../common/pagination/pagination.dto.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { Role } from '../users/role.enum.js';
import { BookingsService } from './bookings.service.js';
import { AvailabilityQueryDto } from './dto/availability-query.dto.js';
import { AvailabilityResponseDto } from './dto/availability-response.dto.js';
import {
  BookingListDto,
  BookingResponseDto,
} from './dto/booking-response.dto.js';

/** Booking-related routes nested under /courts, registered from BookingsModule. */
@ApiTags('courts')
@Controller('courts')
export class CourtBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Public()
  @Get(':id/availability')
  @ApiOkResponse({ type: AvailabilityResponseDto })
  findAvailability(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: AvailabilityQueryDto,
  ): Promise<AvailabilityResponseDto> {
    return this.bookings.getAvailability(id, query.date);
  }

  @Roles(Role.OWNER, Role.ADMIN)
  @Get(':id/bookings')
  @ApiBearerAuth()
  @ApiOkResponse({ type: BookingListDto })
  async findForCourt(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
  ): Promise<BookingListDto> {
    const [bookings, total] = await this.bookings.findForCourt(user, id, query);
    return {
      data: bookings.map((booking) => BookingResponseDto.from(booking)),
      meta: { page: query.page, limit: query.limit, total },
    };
  }
}
