import { InjectQueue } from '@nestjs/bullmq';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { In, LessThan, LessThanOrEqual, MoreThan, Repository } from 'typeorm';
import { isPgError, PgErrorCode } from '../common/database/pg-error.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';
import type { PaginationQueryDto } from '../common/pagination/pagination.dto.js';
import { startOfVietnamDay } from '../common/time/vietnam-time.js';
import { CourtsService } from '../courts/courts.service.js';
import { PaymentStatus } from '../payments/payment-status.enum.js';
import { Payment } from '../payments/payment.entity.js';
import { Role } from '../users/role.enum.js';
import {
  BOOKING_EXPIRY_QUEUE,
  EXPIRE_BOOKING_JOB,
  type ExpireBookingData,
} from './booking-expiry.queue.js';
import {
  type BookingWindow,
  CANCELLABLE_STATUSES,
  PENDING_TTL_MS,
  assertValidWindow,
  assertWithinOpeningHours,
  calculateTotalPrice,
  canCancelConfirmed,
  freeSlots,
} from './booking-rules.js';
import { BookingStatus } from './booking-status.enum.js';
import { Booking, NO_OVERLAP_CONSTRAINT } from './booking.entity.js';
import type { CreateBookingDto } from './dto/create-booking.dto.js';

const MAX_DEADLOCK_RETRIES = 2;

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    @InjectRepository(Booking) private readonly bookings: Repository<Booking>,
    private readonly courts: CourtsService,
    @InjectQueue(BOOKING_EXPIRY_QUEUE)
    private readonly expiryQueue: Queue<ExpireBookingData>,
  ) {}

  async create(
    user: AuthUser,
    dto: CreateBookingDto,
    now: Date = new Date(),
  ): Promise<Booking> {
    const court = await this.courts.findActive(dto.courtId);
    const window: BookingWindow = { startAt: dto.startAt, endAt: dto.endAt };
    assertValidWindow(window, now);
    assertWithinOpeningHours(window, court);

    const expiresAt = new Date(now.getTime() + PENDING_TTL_MS);
    const booking = await this.insertWithRetry({
      courtId: court.id,
      userId: user.id,
      startAt: dto.startAt,
      endAt: dto.endAt,
      totalPrice: calculateTotalPrice(window, court.pricePerHour),
      expiresAt,
    });
    this.scheduleExpiry(booking.id, expiresAt);
    return booking;
  }

  /** One page of the caller's own bookings, newest first. */
  findOwn(
    user: AuthUser,
    query: PaginationQueryDto,
  ): Promise<[Booking[], number]> {
    return this.bookings.findAndCount({
      where: { userId: user.id },
      order: { createdAt: 'desc', id: 'asc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
  }

  /** One page of the bookings on a court the caller manages, soonest first. */
  async findForCourt(
    user: AuthUser,
    courtId: string,
    query: PaginationQueryDto,
  ): Promise<[Booking[], number]> {
    await this.courts.findManaged(user, courtId);
    return this.bookings.findAndCount({
      where: { courtId },
      order: { startAt: 'asc', id: 'asc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
  }

  async getAvailability(
    courtId: string,
    dateKey: string,
  ): Promise<{ date: string; slots: BookingWindow[] }> {
    const court = await this.courts.findActive(courtId);
    const dayStart = startOfVietnamDay(dateKey);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    const busy = await this.bookings.find({
      where: {
        courtId: court.id,
        status: In([BookingStatus.PENDING, BookingStatus.CONFIRMED]),
        startAt: LessThan(dayEnd),
        endAt: MoreThan(dayStart),
      },
      select: { startAt: true, endAt: true },
    });

    return {
      date: dateKey,
      slots: freeSlots(
        { openTime: court.openTime, closeTime: court.closeTime },
        dateKey,
        busy,
      ),
    };
  }

  /** The booker, the court's owner, or ADMIN may view a booking. */
  async findForViewer(user: AuthUser, id: string): Promise<Booking> {
    const booking = await this.bookings.findOne({
      where: { id },
      relations: { court: true },
    });
    if (!booking) {
      throw this.notFound();
    }
    const isBooker = booking.userId === user.id;
    const isCourtOwner = booking.court.ownerId === user.id;
    if (!isBooker && !isCourtOwner && user.role !== Role.ADMIN) {
      throw new ForbiddenException();
    }
    return booking;
  }

  /**
   * Only the booker may cancel. CONFIRMED needs 2 hours of notice; PENDING does
   * not. A payment that already succeeded becomes REFUND_REQUIRED in the same
   * transaction, so a cancelled booking can never keep the money.
   */
  cancel(user: AuthUser, id: string, now: Date = new Date()): Promise<Booking> {
    return this.bookings.manager.transaction(async (manager) => {
      // Locked, so the status checked here is still true when it is updated.
      const booking = await manager.findOne(Booking, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!booking) {
        throw this.notFound();
      }
      if (booking.userId !== user.id) {
        throw new ForbiddenException({
          code: 'NOT_BOOKING_OWNER',
          message: 'You can only cancel your own booking',
        });
      }
      if (
        booking.status === BookingStatus.CONFIRMED &&
        !canCancelConfirmed(booking.startAt, now)
      ) {
        throw new ConflictException({
          code: 'CANCELLATION_TOO_LATE',
          message: 'Cannot cancel within 2 hours of the start time',
        });
      }

      const { affected } = await manager.update(
        Booking,
        { id, status: In(CANCELLABLE_STATUSES) },
        { status: BookingStatus.CANCELLED },
      );
      if (affected !== 1) {
        throw new ConflictException({
          code: 'BOOKING_NOT_CANCELLABLE',
          message: 'Booking is not in a cancellable state',
        });
      }
      await manager.update(
        Payment,
        { bookingId: id, status: PaymentStatus.SUCCEEDED },
        { status: PaymentStatus.REFUND_REQUIRED },
      );
      return manager.findOneByOrFail(Booking, { id });
    });
  }

  /** The court's owner or ADMIN may confirm a PENDING booking by hand. */
  async confirm(user: AuthUser, id: string): Promise<Booking> {
    const booking = await this.findOrThrow(id);
    await this.courts.findManaged(user, booking.courtId);

    const { affected } = await this.bookings.update(
      { id, status: BookingStatus.PENDING },
      { status: BookingStatus.CONFIRMED },
    );
    if (affected !== 1) {
      throw new ConflictException({
        code: 'BOOKING_NOT_PENDING',
        message: 'Booking is not pending',
      });
    }
    return this.findOrThrow(id);
  }

  /**
   * PENDING -> EXPIRED once expires_at has passed. Safe to run any number of
   * times: a booking that was confirmed, cancelled or already expired does not
   * match the condition, and nothing happens.
   */
  async expire(id: string, now: Date = new Date()): Promise<boolean> {
    const { affected } = await this.bookings.update(
      { id, status: BookingStatus.PENDING, expiresAt: LessThanOrEqual(now) },
      { status: BookingStatus.EXPIRED },
    );
    return affected === 1;
  }

  /** The same transition for every overdue booking. Returns how many expired. */
  async expireOverdue(now: Date = new Date()): Promise<number> {
    const { affected } = await this.bookings.update(
      { status: BookingStatus.PENDING, expiresAt: LessThanOrEqual(now) },
      { status: BookingStatus.EXPIRED },
    );
    return affected ?? 0;
  }

  /**
   * Not awaited on purpose. The booking is already saved, and while Redis is
   * down add() waits for a reconnection, which would hang the request. If the
   * job is lost, the sweep expires the booking from expires_at.
   */
  private scheduleExpiry(bookingId: string, expiresAt: Date): void {
    this.expiryQueue
      .add(
        EXPIRE_BOOKING_JOB,
        { bookingId },
        {
          jobId: bookingId,
          delay: Math.max(0, expiresAt.getTime() - Date.now()),
          attempts: 5,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: true,
          removeOnFail: 1000,
        },
      )
      .catch((error: unknown) => {
        this.logger.warn(
          `No expiry job for booking ${bookingId}, left to the sweep: ${String(error)}`,
        );
      });
  }

  async findOrThrow(id: string): Promise<Booking> {
    const booking = await this.bookings.findOneBy({ id });
    if (!booking) {
      throw this.notFound();
    }
    return booking;
  }

  private notFound(): NotFoundException {
    return new NotFoundException({
      code: 'BOOKING_NOT_FOUND',
      message: 'Booking not found',
    });
  }

  /**
   * The GiST exclusion constraint can deadlock two concurrent inserts into
   * overlapping ranges (a documented PostgreSQL behaviour), so a real
   * conflict (23P01) and a deadlock (40P01, retried) need separate handling.
   */
  private async insertWithRetry(data: {
    courtId: string;
    userId: string;
    startAt: Date;
    endAt: Date;
    totalPrice: number;
    expiresAt: Date;
  }): Promise<Booking> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.bookings.save(this.bookings.create(data));
      } catch (error) {
        if (
          isPgError(
            error,
            PgErrorCode.EXCLUSION_VIOLATION,
            NO_OVERLAP_CONSTRAINT,
          )
        ) {
          throw new ConflictException({
            code: 'SLOT_TAKEN',
            message: 'This time slot is already booked',
          });
        }
        if (
          isPgError(error, PgErrorCode.DEADLOCK_DETECTED) &&
          attempt < MAX_DEADLOCK_RETRIES
        ) {
          continue;
        }
        throw error;
      }
    }
  }
}
