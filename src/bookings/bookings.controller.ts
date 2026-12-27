import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { PaginationQueryDto } from '../common/pagination/pagination.dto.js';
import { Role } from '../users/role.enum.js';
import { BookingsService } from './bookings.service.js';
import {
  BookingListDto,
  BookingResponseDto,
} from './dto/booking-response.dto.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';

@ApiTags('bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  @ApiCreatedResponse({ type: BookingResponseDto })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateBookingDto,
  ): Promise<BookingResponseDto> {
    return BookingResponseDto.from(await this.bookings.create(user, dto));
  }

  @Get('me')
  @ApiOkResponse({ type: BookingListDto })
  async findOwn(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationQueryDto,
  ): Promise<BookingListDto> {
    const [bookings, total] = await this.bookings.findOwn(user, query);
    return {
      data: bookings.map((booking) => BookingResponseDto.from(booking)),
      meta: { page: query.page, limit: query.limit, total },
    };
  }

  // This one and the next before ':id', which would read "pending" as an id.
  @Roles(Role.OWNER, Role.ADMIN)
  @Get('pending')
  @ApiOkResponse({ type: BookingListDto })
  async findPending(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationQueryDto,
  ): Promise<BookingListDto> {
    const [bookings, total] = await this.bookings.findPending(user, query);
    return {
      data: bookings.map((booking) => BookingResponseDto.from(booking)),
      meta: { page: query.page, limit: query.limit, total },
    };
  }

  @Roles(Role.OWNER, Role.ADMIN)
  @Get('upcoming')
  @ApiOkResponse({ type: BookingListDto })
  async findUpcoming(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationQueryDto,
  ): Promise<BookingListDto> {
    const [bookings, total] = await this.bookings.findUpcoming(user, query);
    return {
      data: bookings.map((booking) => BookingResponseDto.from(booking)),
      meta: { page: query.page, limit: query.limit, total },
    };
  }

  @Get(':id')
  @ApiOkResponse({ type: BookingResponseDto })
  async findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BookingResponseDto> {
    return BookingResponseDto.from(await this.bookings.findForViewer(user, id));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOkResponse({ type: BookingResponseDto })
  async cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BookingResponseDto> {
    return BookingResponseDto.from(await this.bookings.cancel(user, id));
  }

  @Roles(Role.OWNER, Role.ADMIN)
  @Post(':id/confirm')
  @HttpCode(200)
  @ApiOkResponse({ type: BookingResponseDto })
  async confirm(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BookingResponseDto> {
    return BookingResponseDto.from(await this.bookings.confirm(user, id));
  }
}
