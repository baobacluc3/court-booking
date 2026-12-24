import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { PaginationQueryDto } from '../common/pagination/pagination.dto.js';
import { Role } from '../users/role.enum.js';
import { BookingsService } from './bookings.service.js';
import {
  AvailabilityDto,
  AvailabilityQueryDto,
} from './dto/availability.dto.js';
import {
  CourtBookingListDto,
  CourtBookingResponseDto,
} from './dto/booking-response.dto.js';

/** The routes under /courts/:id that are about bookings. */
@ApiTags('bookings')
@Controller('courts/:id')
export class CourtBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Public()
  @Get('availability')
  @ApiOkResponse({ type: AvailabilityDto })
  async availability(
    @Param('id', ParseUUIDPipe) courtId: string,
    @Query() { date }: AvailabilityQueryDto,
  ): Promise<AvailabilityDto> {
    return { date, slots: await this.bookings.findFreeSlots(courtId, date) };
  }

  @Roles(Role.OWNER, Role.ADMIN)
  @Get('bookings')
  @ApiBearerAuth()
  @ApiOkResponse({ type: CourtBookingListDto })
  async list(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) courtId: string,
    @Query() query: PaginationQueryDto,
  ): Promise<CourtBookingListDto> {
    const [bookings, total] = await this.bookings.findByCourt(
      user,
      courtId,
      query,
    );
    return {
      data: bookings.map((booking) => CourtBookingResponseDto.from(booking)),
      meta: { page: query.page, limit: query.limit, total },
    };
  }
}
