import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, EntityManager } from 'typeorm';
import { BookingStatus } from '../src/bookings/booking-status.enum.js';
import { Booking } from '../src/bookings/booking.entity.js';
import { BookingsService } from '../src/bookings/bookings.service.js';
import type { BookingResponseDto } from '../src/bookings/dto/booking-response.dto.js';
import {
  startOfVietnamDay,
  toVietnamParts,
} from '../src/common/time/vietnam-time.js';
import { Court } from '../src/courts/court.entity.js';
import { Sport } from '../src/courts/sport.enum.js';
import type { PaymentResponseDto } from '../src/payments/dto/payment-response.dto.js';
import { PaymentEventType } from '../src/payments/dto/payment-webhook.dto.js';
import { PaymentStatus } from '../src/payments/payment-status.enum.js';
import { Payment } from '../src/payments/payment.entity.js';
import { PaymentsService } from '../src/payments/payments.service.js';
import {
  SIGNATURE_HEADER,
  signWebhook,
  TIMESTAMP_HEADER,
} from '../src/payments/webhook-signature.js';
import { Role } from '../src/users/role.enum.js';
import { createTestApp } from './utils/create-test-app.js';
import { createUser, type TestUser } from './utils/create-user.js';

const HOUR_MS = 60 * 60 * 1000;
const PRICE = 100_000;

describe('Payments', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let bookings: BookingsService;
  let owner: TestUser;
  let user: TestUser;
  let courtId: string;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    bookings = app.get(BookingsService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await db.query('TRUNCATE users, webhook_events CASCADE');
    owner = await createUser(app, Role.OWNER);
    user = await createUser(app, Role.USER);
    const court = await db.getRepository(Court).save({
      ownerId: owner.id,
      name: 'Sân A',
      sport: Sport.BADMINTON,
      district: 'Bình Thạnh',
      address: '12 Điện Biên Phủ',
      pricePerHour: PRICE,
      openTime: '06:00',
      closeTime: '22:00',
    });
    courtId = court.id;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const http = () => request(app.getHttpServer());
  /** Books 10:00-11:00 Vietnam time, five days from now. */
  const createBooking = async (): Promise<string> => {
    const { dateKey } = toVietnamParts(new Date(Date.now() + 120 * HOUR_MS));
    const start = startOfVietnamDay(dateKey).getTime() + 10 * HOUR_MS;
    const res = await http()
      .post('/api/v1/bookings')
      .set('Authorization', user.auth)
      .send({
        courtId,
        startAt: new Date(start).toISOString(),
        endAt: new Date(start + HOUR_MS).toISOString(),
      })
      .expect(201);
    return (res.body as { id: string }).id;
  };
  const pay = (id: string, by: TestUser = user) =>
    http()
      .post(`/api/v1/bookings/${id}/payments`)
      .set('Authorization', by.auth);
  const createPayment = async (id: string): Promise<PaymentResponseDto> =>
    (await pay(id).expect(201)).body as PaymentResponseDto;
  const cancel = (id: string) =>
    http()
      .post(`/api/v1/bookings/${id}/cancel`)
      .set('Authorization', user.auth);
  const confirm = (id: string) =>
    http()
      .post(`/api/v1/bookings/${id}/confirm`)
      .set('Authorization', owner.auth);

  const succeeded = (providerRef: string, change: object = {}) => ({
    eventId: `evt_${randomUUID()}`,
    type: PaymentEventType.SUCCEEDED,
    providerRef,
    amount: PRICE,
    ...change,
  });
  const failed = (providerRef: string) =>
    succeeded(providerRef, { type: PaymentEventType.FAILED });
  const webhook = (
    event: object,
    {
      secret = process.env.PAYMENT_WEBHOOK_SECRET ?? '',
      timestamp = String(Math.floor(Date.now() / 1000)),
    } = {},
  ) => {
    const body = JSON.stringify(event);
    return http()
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set(TIMESTAMP_HEADER, timestamp)
      .set(SIGNATURE_HEADER, signWebhook(secret, timestamp, body))
      .send(body);
  };

  /** The booking as the API shows it to the customer. */
  const getBooking = async (id: string): Promise<BookingResponseDto> =>
    (
      await http()
        .get(`/api/v1/bookings/${id}`)
        .set('Authorization', user.auth)
        .expect(200)
    ).body as BookingResponseDto;
  const bookingStatus = async (id: string) =>
    (await db.getRepository(Booking).findOneByOrFail({ id })).status;
  const paymentStatus = async (id: string) =>
    (await db.getRepository(Payment).findOneByOrFail({ id })).status;
  const countEvents = async () =>
    (
      await db.query<[{ count: number }]>(
        'SELECT count(*)::int AS count FROM webhook_events',
      )
    )[0].count;
  const makeOverdue = (id: string) =>
    db
      .getRepository(Booking)
      .update({ id }, { expiresAt: new Date(Date.now() - 1000) });
  /** Resolves once some query is really waiting for a row lock. */
  const someoneIsBlocked = () =>
    vi.waitFor(async () => {
      const rows = await db.query<unknown[]>(
        `SELECT 1 FROM pg_stat_activity
         WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      expect(rows).not.toHaveLength(0);
    });

  describe('POST /bookings/:id/payments', () => {
    it('opens a PENDING payment for the price of the booking', async () => {
      const bookingId = await createBooking();
      const res = await pay(bookingId).expect(201);

      expect(res.body).toEqual({
        id: expect.any(String),
        bookingId,
        provider: 'fake',
        providerRef: expect.any(String),
        amount: PRICE,
        status: 'PENDING',
        createdAt: expect.any(String),
      });
    });

    it('returns the same payment when it is called again', async () => {
      const bookingId = await createBooking();
      const first = await createPayment(bookingId);
      expect(await createPayment(bookingId)).toEqual(first);
    });

    it('opens one payment for 10 parallel requests', async () => {
      const bookingId = await createBooking();
      const responses = await Promise.all(
        Array.from({ length: 10 }, () => pay(bookingId)),
      );

      expect(responses.map((res) => res.status)).toEqual(
        Array.from({ length: 10 }, () => 201),
      );
      const ids = responses.map((res) => (res.body as PaymentResponseDto).id);
      expect(new Set(ids).size).toBe(1);
      expect(await db.getRepository(Payment).count()).toBe(1);
    });

    it('stops after 10 payments that failed', async () => {
      const bookingId = await createBooking();
      for (let i = 0; i < 10; i++) {
        const { providerRef } = await createPayment(bookingId);
        // While it is open, it can still be asked for again. The last one too.
        expect((await createPayment(bookingId)).providerRef).toBe(providerRef);
        await webhook(failed(providerRef)).expect(200);
      }

      const res = await pay(bookingId).expect(409);

      expect(res.body.code).toBe('TOO_MANY_PAYMENTS');
      await confirm(bookingId).expect(200); // paying at the court still works
    });

    it('answers 401, 403 and 404 to the wrong callers', async () => {
      const bookingId = await createBooking();
      await http().post(`/api/v1/bookings/${bookingId}/payments`).expect(401);
      await pay(bookingId, owner).expect(403);
      await pay(randomUUID()).expect(404);
    });

    it('answers 409 when the booking no longer waits for payment', async () => {
      const bookingId = await createBooking();
      await makeOverdue(bookingId);
      const res = await pay(bookingId).expect(409);
      expect(res.body.code).toBe('BOOKING_NOT_PAYABLE');

      await cancel(bookingId).expect(200);
      await pay(bookingId).expect(409);
    });
  });

  describe('webhook signature', () => {
    it.each([
      ['a wrong secret', { secret: 'wrong'.repeat(8) }],
      [
        'a timestamp older than 5 minutes',
        { timestamp: String(Math.floor(Date.now() / 1000) - 310) },
      ],
    ])('answers 401 to %s and changes nothing', async (_name, options) => {
      const bookingId = await createBooking();
      const payment = await createPayment(bookingId);

      const res = await webhook(succeeded(payment.providerRef), options).expect(
        401,
      );

      expect(res.body.code).toBe('INVALID_WEBHOOK_SIGNATURE');
      expect(await countEvents()).toBe(0);
      expect(await paymentStatus(payment.id)).toBe(PaymentStatus.PENDING);
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.PENDING);
    });

    it('answers 401 without a signature, before looking at the body', async () => {
      await http().post('/api/v1/payments/webhook').expect(401);
      await http().post('/api/v1/payments/webhook').send({ a: 1 }).expect(401);
    });

    it('answers 400 to a signed body with a wrong shape', async () => {
      await webhook({ hello: 'world' }).expect(400);
      expect(await countEvents()).toBe(0);
    });
  });

  describe('payment.succeeded', () => {
    it('confirms the booking', async () => {
      const bookingId = await createBooking();
      const payment = await createPayment(bookingId);

      const res = await webhook(succeeded(payment.providerRef)).expect(200);

      expect(res.body).toEqual({ duplicate: false });
      expect(await paymentStatus(payment.id)).toBe(PaymentStatus.SUCCEEDED);
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.CONFIRMED);
    });

    it('handles an event sent 5 times in parallel once', async () => {
      const bookingId = await createBooking();
      const payment = await createPayment(bookingId);
      const event = succeeded(payment.providerRef);

      const responses = await Promise.all(
        Array.from({ length: 5 }, () => webhook(event)),
      );

      expect(responses.map((res) => res.status)).toEqual(
        Array.from({ length: 5 }, () => 200),
      );
      const handled = responses.filter((res) => !res.body.duplicate);
      expect(handled).toHaveLength(1);
      expect(await countEvents()).toBe(1);
      expect(await paymentStatus(payment.id)).toBe(PaymentStatus.SUCCEEDED);
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.CONFIRMED);
    });

    it('does not count one payment twice when the event id differs', async () => {
      const bookingId = await createBooking();
      const payment = await createPayment(bookingId);

      await Promise.all([
        webhook(succeeded(payment.providerRef)).expect(200),
        webhook(succeeded(payment.providerRef)).expect(200),
      ]);

      expect(await paymentStatus(payment.id)).toBe(PaymentStatus.SUCCEEDED);
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.CONFIRMED);
    });

    it('does not confirm when the amount is wrong', async () => {
      const bookingId = await createBooking();
      const payment = await createPayment(bookingId);

      await webhook(
        succeeded(payment.providerRef, { amount: PRICE - 1 }),
      ).expect(200);

      expect(await paymentStatus(payment.id)).toBe(
        PaymentStatus.REFUND_REQUIRED,
      );
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.PENDING);
    });

    it.each([BookingStatus.EXPIRED, BookingStatus.CANCELLED])(
      'asks for a refund when the booking is already %s',
      async (status) => {
        const bookingId = await createBooking();
        const payment = await createPayment(bookingId);
        if (status === BookingStatus.EXPIRED) {
          await makeOverdue(bookingId);
          expect(await bookings.expire(bookingId)).toBe(true);
        } else {
          await cancel(bookingId).expect(200);
        }

        await webhook(succeeded(payment.providerRef)).expect(200);

        expect(await paymentStatus(payment.id)).toBe(
          PaymentStatus.REFUND_REQUIRED,
        );
        expect(await bookingStatus(bookingId)).toBe(status);
      },
    );

    it('accepts the money when the owner confirmed by hand first', async () => {
      const bookingId = await createBooking();
      const payment = await createPayment(bookingId);
      await confirm(bookingId).expect(200);

      await webhook(succeeded(payment.providerRef)).expect(200);

      expect(await paymentStatus(payment.id)).toBe(PaymentStatus.SUCCEEDED);
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.CONFIRMED);
    });
  });

  describe('payment.failed', () => {
    it('leaves the booking PENDING, and a new payment can be opened', async () => {
      const bookingId = await createBooking();
      const first = await createPayment(bookingId);
      await webhook(failed(first.providerRef)).expect(200);

      expect(await paymentStatus(first.id)).toBe(PaymentStatus.FAILED);
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.PENDING);
      expect((await createPayment(bookingId)).id).not.toBe(first.id);
    });

    it('does not undo a success that arrived first', async () => {
      const bookingId = await createBooking();
      const payment = await createPayment(bookingId);
      await webhook(succeeded(payment.providerRef)).expect(200);
      await webhook(failed(payment.providerRef)).expect(200);

      expect(await paymentStatus(payment.id)).toBe(PaymentStatus.SUCCEEDED);
    });

    it('refunds the second payment when both end up paid', async () => {
      const bookingId = await createBooking();
      const first = await createPayment(bookingId);
      await webhook(failed(first.providerRef)).expect(200);
      const second = await createPayment(bookingId);

      await Promise.all([
        webhook(succeeded(first.providerRef)).expect(200),
        webhook(succeeded(second.providerRef)).expect(200),
      ]);

      const statuses = [
        await paymentStatus(first.id),
        await paymentStatus(second.id),
      ].sort();
      expect(statuses).toEqual([
        PaymentStatus.REFUND_REQUIRED,
        PaymentStatus.SUCCEEDED,
      ]);
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.CONFIRMED);
    });
  });

  describe('when something goes wrong half way', () => {
    it('rolls everything back, so the next attempt succeeds', async () => {
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
      const bookingId = await createBooking();
      const payment = await createPayment(bookingId);
      const event = succeeded(payment.providerRef);

      // Break the last step: the event and the payment are written by then.
      const update = EntityManager.prototype.update;
      const spy = vi
        .spyOn(EntityManager.prototype, 'update')
        .mockImplementation(function (this: EntityManager, target, ...rest) {
          if (target === Booking) {
            return Promise.reject(new Error('connection lost'));
          }
          return update.call(this, target, ...rest);
        });
      await webhook(event).expect(500);
      expect(spy).toHaveBeenCalledTimes(2);
      spy.mockRestore();

      expect(await countEvents()).toBe(0);
      expect(await paymentStatus(payment.id)).toBe(PaymentStatus.PENDING);
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.PENDING);

      const retry = await webhook(event).expect(200);
      expect(retry.body).toEqual({ duplicate: false });
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.CONFIRMED);
    });

    it('does not remember an event for an unknown payment', async () => {
      const event = succeeded('fake_unknown');
      await webhook(event).expect(404);
      expect(await countEvents()).toBe(0);
    });
  });

  describe('the fake gateway', () => {
    // Without an Authorization header: a gateway does not know our users.
    const look = (providerRef: string) =>
      http().get(`/api/v1/fake-gateway/${providerRef}`);
    const finish = (
      providerRef: string,
      type: string = PaymentEventType.SUCCEEDED,
    ) => http().post(`/api/v1/fake-gateway/${providerRef}`).send({ type });

    it('shows what there is to pay', async () => {
      const payment = await createPayment(await createBooking());
      await look(payment.providerRef).expect(200, payment);
    });

    it('confirms the booking through a webhook when the customer pays', async () => {
      const bookingId = await createBooking();
      const { providerRef } = await createPayment(bookingId);
      expect((await getBooking(bookingId)).paymentStatus).toBe('PENDING');

      const res = await finish(providerRef).expect(200);

      expect(res.body.status).toBe('SUCCEEDED');
      expect(await countEvents()).toBe(1);
      expect(await getBooking(bookingId)).toMatchObject({
        status: 'CONFIRMED',
        paymentStatus: 'SUCCEEDED',
      });
    });

    it('lets the customer try again after a failed payment', async () => {
      const bookingId = await createBooking();
      const first = await createPayment(bookingId);

      const res = await finish(first.providerRef, PaymentEventType.FAILED);

      expect(res.body.status).toBe('FAILED');
      expect(await getBooking(bookingId)).toMatchObject({
        status: 'PENDING',
        paymentStatus: 'FAILED',
      });
      const second = await createPayment(bookingId);
      await finish(second.providerRef).expect(200);
      expect(await getBooking(bookingId)).toMatchObject({
        status: 'CONFIRMED',
        paymentStatus: 'SUCCEEDED',
      });
      // Two payments, and still one booking in the lists.
      const mine = await http()
        .get('/api/v1/bookings/me')
        .set('Authorization', user.auth)
        .expect(200);
      expect(mine.body.data).toHaveLength(1);
      expect(mine.body.meta.total).toBe(1);
    });

    it('says that the money must go back when the booking has expired', async () => {
      const bookingId = await createBooking();
      const { providerRef } = await createPayment(bookingId);
      await makeOverdue(bookingId);
      await bookings.expire(bookingId);

      const res = await finish(providerRef).expect(200);

      expect(res.body.status).toBe('REFUND_REQUIRED');
      expect(await getBooking(bookingId)).toMatchObject({
        status: 'EXPIRED',
        paymentStatus: 'REFUND_REQUIRED',
      });
    });

    it('takes the money once, however often it is pressed', async () => {
      const bookingId = await createBooking();
      const payment = await createPayment(bookingId);

      const presses = await Promise.all(
        Array.from({ length: 5 }, () => finish(payment.providerRef)),
      );
      const late = await finish(payment.providerRef, PaymentEventType.FAILED);

      for (const { status } of presses) {
        expect([200, 409]).toContain(status);
      }
      expect(late.status).toBe(409);
      expect(late.body.code).toBe('PAYMENT_ALREADY_FINISHED');
      expect(await paymentStatus(payment.id)).toBe(PaymentStatus.SUCCEEDED);
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.CONFIRMED);
    });

    it('answers 502 when the webhook fails, and pressing again works', async () => {
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
      const { providerRef } = await createPayment(await createBooking());
      const broken = vi
        .spyOn(PaymentsService.prototype, 'handleWebhook')
        .mockRejectedValue(new Error('connection lost'));

      const res = await finish(providerRef).expect(502);

      expect(res.body.code).toBe('WEBHOOK_FAILED');
      expect(broken).toHaveBeenCalledTimes(1);
      broken.mockRestore();
      expect((await finish(providerRef).expect(200)).body.status).toBe(
        'SUCCEEDED',
      );
    });

    it('answers 502 when the webhook cannot be sent, and logs the reason', async () => {
      const log = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => {});
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(
        new TypeError('fetch failed', { cause: new Error('ECONNREFUSED') }),
      );
      const { providerRef } = await createPayment(await createBooking());

      const res = await finish(providerRef).expect(502);

      expect(res.body.code).toBe('WEBHOOK_FAILED');
      expect(log).toHaveBeenCalledWith(expect.stringContaining('ECONNREFUSED'));
    });

    it('sends the webhook to this app, whatever the Host header says', async () => {
      const { providerRef } = await createPayment(await createBooking());

      const res = await finish(providerRef).set('Host', '127.0.0.2:9');

      expect(res.body.status).toBe('SUCCEEDED');
    });

    it('answers 404 to an unknown payment and 400 to nonsense', async () => {
      const unknown = `fake_${randomUUID()}`;
      await look(unknown).expect(404);
      await finish(unknown).expect(404);
      await look('fake_1').expect(400);
      await look('%00').expect(400); // PostgreSQL would refuse this character
      const { providerRef } = await createPayment(await createBooking());
      await finish(providerRef, 'payment.maybe').expect(400);
    });
  });

  describe('cancelling', () => {
    it('marks a succeeded payment for refund', async () => {
      const bookingId = await createBooking();
      const payment = await createPayment(bookingId);
      await webhook(succeeded(payment.providerRef)).expect(200);

      const res = await cancel(bookingId).expect(200);

      expect(res.body.paymentStatus).toBe('REFUND_REQUIRED');
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.CANCELLED);
      expect(await paymentStatus(payment.id)).toBe(
        PaymentStatus.REFUND_REQUIRED,
      );
    });

    it('applies the 2 hour rule when a confirmation lands just before', async () => {
      const bookingId = await createBooking();
      await db.query(
        "UPDATE bookings SET start_at = now() + interval '1 hour' WHERE id = $1",
        [bookingId],
      );

      // Another transaction has confirmed the booking but not committed yet.
      const runner = db.createQueryRunner();
      await runner.startTransaction();
      await runner.manager.update(
        Booking,
        { id: bookingId },
        { status: BookingStatus.CONFIRMED },
      );
      const cancelling = cancel(bookingId).then((res) => res);
      await someoneIsBlocked();
      await runner.commitTransaction();
      await runner.release();

      const res = await cancelling;
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('CANCELLATION_TOO_LATE');
      expect(await bookingStatus(bookingId)).toBe(BookingStatus.CONFIRMED);
    });
  });

  it('sees a cancellation that commits while the webhook is waiting', async () => {
    const bookingId = await createBooking();
    const payment = await createPayment(bookingId);
    await confirm(bookingId).expect(200);

    const runner = db.createQueryRunner();
    await runner.startTransaction();
    await runner.manager.update(
      Booking,
      { id: bookingId },
      { status: BookingStatus.CANCELLED },
    );
    const paying = webhook(succeeded(payment.providerRef)).then((res) => res);
    await someoneIsBlocked();
    await runner.commitTransaction();
    await runner.release();

    expect((await paying).status).toBe(200);
    expect(await paymentStatus(payment.id)).toBe(PaymentStatus.REFUND_REQUIRED);
  });

  it('stays consistent when payment, cancel and expiry collide', async () => {
    for (let round = 0; round < 15; round++) {
      const bookingId = await createBooking();
      const payment = await createPayment(bookingId);
      await makeOverdue(bookingId);

      const [paid] = await Promise.all([
        webhook(succeeded(payment.providerRef)),
        bookings.expire(bookingId),
        // Without cancel in every other round, so expiry meets payment alone.
        round % 2 === 0 ? cancel(bookingId) : undefined,
      ]);
      expect(paid.status).toBe(200);

      // Kept the money exactly when the booking is confirmed.
      const status = await bookingStatus(bookingId);
      expect(status).not.toBe(BookingStatus.PENDING);
      expect(await paymentStatus(payment.id)).toBe(
        status === BookingStatus.CONFIRMED
          ? PaymentStatus.SUCCEEDED
          : PaymentStatus.REFUND_REQUIRED,
      );
      // Free the slot for the next round.
      await db.getRepository(Payment).delete({ bookingId });
      await db.getRepository(Booking).delete({ id: bookingId });
    }
  });
});
