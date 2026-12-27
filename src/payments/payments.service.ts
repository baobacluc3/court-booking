import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, In, Repository } from 'typeorm';
import { BookingStatus } from '../bookings/booking-status.enum.js';
import { Booking } from '../bookings/booking.entity.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { isPgError, PgErrorCode } from '../common/database/pg-error.js';
import type { AuthUser } from '../common/decorators/current-user.decorator.js';
import {
  PaymentEventType,
  type PaymentWebhookDto,
} from './dto/payment-webhook.dto.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment-provider.js';
import { PaymentStatus } from './payment-status.enum.js';
import { ONE_PENDING_PAYMENT_INDEX, Payment } from './payment.entity.js';
import { WebhookEvent } from './webhook-event.entity.js';

/** Every list of bookings loads all their payments, so nobody can add them forever. */
const MAX_PAYMENTS_PER_BOOKING = 10;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly bookings: BookingsService,
  ) {}

  /**
   * Opens a payment for a PENDING booking. Safe to repeat: while a payment is
   * PENDING, every call returns that same payment.
   */
  async create(
    user: AuthUser,
    bookingId: string,
    now: Date = new Date(),
  ): Promise<Payment> {
    const booking = await this.bookings.findOrThrow(bookingId);
    if (booking.userId !== user.id) {
      throw new ForbiddenException({
        code: 'NOT_BOOKING_OWNER',
        message: 'You can only pay for your own booking',
      });
    }
    const overdue = booking.expiresAt !== null && booking.expiresAt <= now;
    if (booking.status !== BookingStatus.PENDING || overdue) {
      throw new ConflictException({
        code: 'BOOKING_NOT_PAYABLE',
        message: 'Booking is not waiting for payment',
      });
    }

    const existing = await this.findPending(bookingId);
    if (existing) {
      return existing;
    }
    if (booking.payments.length >= MAX_PAYMENTS_PER_BOOKING) {
      throw new ConflictException({
        code: 'TOO_MANY_PAYMENTS',
        message: 'This booking has too many payments',
      });
    }

    // Outside any transaction: a slow gateway must not hold database locks.
    const { providerRef } = await this.provider.createPayment({
      bookingId,
      amount: booking.totalPrice,
    });
    try {
      return await this.payments.save(
        this.payments.create({
          bookingId,
          provider: this.provider.name,
          providerRef,
          amount: booking.totalPrice,
        }),
      );
    } catch (error) {
      if (
        !isPgError(
          error,
          PgErrorCode.UNIQUE_VIOLATION,
          ONE_PENDING_PAYMENT_INDEX,
        )
      ) {
        throw error;
      }
      // A parallel request was first. Our providerRef was never shown to
      // anyone, so nobody can pay it.
      const winner = await this.findPending(bookingId);
      if (!winner) {
        throw new ConflictException({
          code: 'PAYMENT_STATE_CHANGED',
          message: 'The payment has just changed, try again',
        });
      }
      return winner;
    }
  }

  /**
   * Applies one webhook event. Everything is in one transaction: if any step
   * fails, the event is forgotten too, and the gateway's next attempt starts
   * from a clean state.
   */
  handleWebhook(event: PaymentWebhookDto): Promise<{ duplicate: boolean }> {
    return this.payments.manager.transaction(async (manager) => {
      if (!(await this.claimEvent(manager, event.eventId))) {
        return { duplicate: true };
      }

      const found = await manager.findOneBy(Payment, {
        provider: this.provider.name,
        providerRef: event.providerRef,
      });
      if (!found) {
        throw new NotFoundException({
          code: 'PAYMENT_NOT_FOUND',
          message: 'Payment not found',
        });
      }

      // Every flow locks the booking first. Cancel, expiry, confirm and other
      // webhooks of this booking now wait until this transaction ends.
      const booking = await manager.findOneOrFail(Booking, {
        where: { id: found.bookingId },
        lock: { mode: 'pessimistic_write' },
      });

      if (event.type === PaymentEventType.FAILED) {
        // The booking stays PENDING: the user can try again until it expires.
        await manager.update(
          Payment,
          { id: found.id, status: PaymentStatus.PENDING },
          { status: PaymentStatus.FAILED },
        );
      } else {
        await this.settle(manager, found.id, booking, event.amount);
      }
      return { duplicate: false };
    });
  }

  /**
   * Records the event id. False when it is already there. A parallel copy of
   * the same event waits here until the first one commits or rolls back.
   */
  private async claimEvent(
    manager: EntityManager,
    eventId: string,
  ): Promise<boolean> {
    const result = await manager
      .createQueryBuilder()
      .insert()
      .into(WebhookEvent)
      .values({ provider: this.provider.name, eventId })
      .orIgnore()
      .returning('event_id')
      .execute();
    return (result.raw as unknown[]).length === 1;
  }

  /** Money has arrived: it either pays for the booking or must be refunded. */
  private async settle(
    manager: EntityManager,
    paymentId: string,
    booking: Booking,
    paidAmount: number,
  ): Promise<void> {
    // Read again: the status may have changed while waiting for the lock.
    const payment = await manager.findOneByOrFail(Payment, { id: paymentId });
    const refundReason =
      paidAmount !== payment.amount
        ? `paid ${paidAmount} instead of ${payment.amount}`
        : await this.whyBookingCannotTakeMoney(manager, payment, booking);

    // FAILED too: some gateways report a failed attempt, then a success.
    const { affected } = await manager.update(
      Payment,
      {
        id: payment.id,
        status: In([PaymentStatus.PENDING, PaymentStatus.FAILED]),
      },
      {
        status: refundReason
          ? PaymentStatus.REFUND_REQUIRED
          : PaymentStatus.SUCCEEDED,
      },
    );
    if (affected !== 1) {
      return; // Already settled by another event.
    }
    if (refundReason) {
      this.logger.warn(`Payment ${payment.id} needs a refund: ${refundReason}`);
      return;
    }
    // Matches nothing when the court owner already confirmed it by hand.
    await manager.update(
      Booking,
      { id: booking.id, status: BookingStatus.PENDING },
      { status: BookingStatus.CONFIRMED },
    );
  }

  private async whyBookingCannotTakeMoney(
    manager: EntityManager,
    payment: Payment,
    booking: Booking,
  ): Promise<string | null> {
    if (
      booking.status !== BookingStatus.PENDING &&
      booking.status !== BookingStatus.CONFIRMED
    ) {
      return `booking is ${booking.status}`;
    }
    const alreadyPaid = await manager.existsBy(Payment, {
      bookingId: payment.bookingId,
      status: PaymentStatus.SUCCEEDED,
    });
    return alreadyPaid ? 'booking is already paid' : null;
  }

  private findPending(bookingId: string): Promise<Payment | null> {
    return this.payments.findOneBy({
      bookingId,
      status: PaymentStatus.PENDING,
    });
  }
}
