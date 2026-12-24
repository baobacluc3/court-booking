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
import { PaginationQueryDto } from '../common/pagination/pagination.dto.js';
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

  // Declared before :id, or "me" would be taken for an id.
  @Get('me')
  @ApiOkResponse({ type: BookingListDto })
  async listMine(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationQueryDto,
  ): Promise<BookingListDto> {
    const [bookings, total] = await this.bookings.findMine(user, query);
    return {
      data: bookings.map((booking) => BookingResponseDto.from(booking)),
      meta: { page: query.page, limit: query.limit, total },
    };
  }

  @Get(':id')
  @ApiOkResponse({ type: BookingResponseDto })
  async get(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BookingResponseDto> {
    return BookingResponseDto.from(await this.bookings.findVisible(user, id));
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
}
