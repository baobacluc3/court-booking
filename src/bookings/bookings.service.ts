import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, MoreThan, Repository } from 'typeorm';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';
import type { PaginationQueryDto } from '../common/pagination/pagination.dto.js';
import { CourtsService } from '../courts/courts.service.js';
import { Role } from '../users/role.enum.js';
import {
  bookableRange,
  BOOKING_TIME_ERRORS,
  calculatePrice,
  canCancelConfirmed,
  checkBookingTime,
  freeRanges,
  type TimeRange,
} from './booking-rules.js';
import { ACTIVE_STATUSES, BookingStatus } from './booking-status.enum.js';
import { Booking } from './booking.entity.js';
import type { CreateBookingDto } from './dto/create-booking.dto.js';

@Injectable()
export class BookingsService {
  constructor(
    @InjectRepository(Booking) private readonly bookings: Repository<Booking>,
    private readonly courts: CourtsService,
  ) {}

  async create(user: AuthUser, dto: CreateBookingDto): Promise<Booking> {
    const court = await this.courts.findActive(dto.courtId);
    const timeError = checkBookingTime(dto, court, new Date());
    if (timeError) {
      throw new BadRequestException({
        code: timeError,
        message: BOOKING_TIME_ERRORS[timeError],
      });
    }

    const booking = this.bookings.create({
      courtId: court.id,
      userId: user.id,
      startAt: dto.startAt,
      endAt: dto.endAt,
      status: BookingStatus.PENDING,
      totalPrice: calculatePrice(court.pricePerHour, dto),
      expiresAt: null,
    });
    await this.insert(booking);
    return booking;
  }

  /** The times of a day that can still be booked. */
  async findFreeSlots(courtId: string, date: string): Promise<TimeRange[]> {
    const court = await this.courts.findActive(courtId);
    const range = bookableRange(date, court, new Date());
    if (!range) {
      return [];
    }

    const booked = await this.bookings.find({
      where: {
        courtId,
        status: In(ACTIVE_STATUSES),
        startAt: LessThan(range.endAt),
        endAt: MoreThan(range.startAt),
      },
      order: { startAt: 'asc' },
    });
    return freeRanges(range, booked);
  }

  /** One page of the bookings this user made, and how many there are. */
  findMine(
    user: AuthUser,
    { page, limit }: PaginationQueryDto,
  ): Promise<[Booking[], number]> {
    return this.bookings.findAndCount({
      where: { userId: user.id },
      order: { startAt: 'desc', id: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  /** Same for a court, with the user who booked. For whoever manages it. */
  async findByCourt(
    user: AuthUser,
    courtId: string,
    { page, limit }: PaginationQueryDto,
  ): Promise<[Booking[], number]> {
    await this.courts.findManaged(user, courtId);
    return this.bookings.findAndCount({
      where: { courtId },
      relations: { user: true },
      order: { startAt: 'desc', id: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  /** For the user who booked, the owner of the court and ADMIN. */
  async findVisible(user: AuthUser, id: string): Promise<Booking> {
    const booking = await this.findWithCourt(id);
    const isVisible =
      booking.userId === user.id ||
      booking.court.ownerId === user.id ||
      user.role === Role.ADMIN;
    if (!isVisible) {
      throw new ForbiddenException({
        code: 'BOOKING_NOT_VISIBLE',
        message: 'You can only see your own bookings and those on your courts',
      });
    }
    return booking;
  }

  /** Only the user who booked can cancel, not the owner of the court. */
  async cancel(user: AuthUser, id: string): Promise<Booking> {
    const booking = await this.findWithCourt(id);
    if (booking.userId !== user.id) {
      throw new ForbiddenException({
        code: 'NOT_BOOKING_OWNER',
        message: 'You can only cancel your own bookings',
      });
    }
    if (!ACTIVE_STATUSES.includes(booking.status)) {
      throw this.notCancellable();
    }
    if (
      booking.status === BookingStatus.CONFIRMED &&
      !canCancelConfirmed(booking.startAt, new Date())
    ) {
      throw new ConflictException({
        code: 'TOO_LATE_TO_CANCEL',
        message: 'A confirmed booking can be cancelled up to 2 hours before',
      });
    }

    // The status may have changed since it was read. The condition makes sure
    // that of several changes at once, only one wins.
    const { affected } = await this.bookings.update(
      { id, status: booking.status },
      { status: BookingStatus.CANCELLED },
    );
    if (affected !== 1) {
      throw this.notCancellable();
    }
    booking.status = BookingStatus.CANCELLED;
    return booking;
  }

  /**
   * Adds the booking, or answers 409 when bookings_no_overlap forbids it.
   *
   * There is no SELECT to look for overlaps first: another request could insert
   * between the two. And it is ON CONFLICT DO NOTHING, not an INSERT that fails:
   * with that, many requests for one slot wait for each other and deadlock.
   */
  private async insert(booking: Booking): Promise<void> {
    const result = await this.bookings
      .createQueryBuilder()
      .insert()
      .values(booking)
      .orIgnore()
      .execute();

    // RETURNING gives back the new row, or nothing after a conflict.
    if (result.raw.length === 0) {
      throw new ConflictException({
        code: 'SLOT_TAKEN',
        message: 'This court is already booked at that time',
      });
    }
  }

  private async findWithCourt(id: string): Promise<Booking> {
    const booking = await this.bookings.findOne({
      where: { id },
      relations: { court: true },
    });
    if (!booking) {
      throw new NotFoundException({
        code: 'BOOKING_NOT_FOUND',
        message: 'Booking not found',
      });
    }
    return booking;
  }

  private notCancellable(): ConflictException {
    return new ConflictException({
      code: 'BOOKING_NOT_CANCELLABLE',
      message: 'This booking is cancelled, expired or was just changed',
    });
  }
}
