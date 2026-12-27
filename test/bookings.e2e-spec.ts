import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import {
  parseClockToMinutes,
  startOfVietnamDay,
  toVietnamParts,
} from '../src/common/time/vietnam-time.js';
import type {
  BookingListDto,
  BookingResponseDto,
} from '../src/bookings/dto/booking-response.dto.js';
import type { CourtResponseDto } from '../src/courts/dto/court-response.dto.js';
import { Role } from '../src/users/role.enum.js';
import { createTestApp } from './utils/create-test-app.js';
import { authFor, createUser, type TestUser } from './utils/create-user.js';

type BookingBody = Omit<BookingResponseDto, never>;
type CourtBody = Omit<CourtResponseDto, never>;

const COURT = {
  name: 'Sân A',
  sport: 'BADMINTON',
  district: 'Bình Thạnh',
  address: '12 Điện Biên Phủ',
  pricePerHour: 100_000,
  openTime: '06:00',
  closeTime: '22:00',
};

/** The Asia/Ho_Chi_Minh calendar date `days` days from the real now. */
function futureDateKey(days: number): string {
  return toVietnamParts(new Date(Date.now() + days * 24 * 60 * 60 * 1000))
    .dateKey;
}

/** A window on a fixed future local day, so tests do not depend on wall time. */
function slot(
  days: number,
  start: string,
  end: string,
): { startAt: string; endAt: string } {
  const dayStart = startOfVietnamDay(futureDateKey(days));
  return {
    startAt: new Date(
      dayStart.getTime() + parseClockToMinutes(start) * 60_000,
    ).toISOString(),
    endAt: new Date(
      dayStart.getTime() + parseClockToMinutes(end) * 60_000,
    ).toISOString(),
  };
}

describe('Bookings', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let admin: TestUser;
  let ownerA: TestUser;
  let ownerB: TestUser;
  let user: TestUser;
  let otherUser: TestUser;
  let court: CourtBody;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await db.query('TRUNCATE users CASCADE');
    admin = await createUser(app, Role.ADMIN);
    ownerA = await createUser(app, Role.OWNER);
    ownerB = await createUser(app, Role.OWNER);
    user = await createUser(app, Role.USER);
    otherUser = await createUser(app, Role.USER);
    court = (
      await http()
        .post('/api/v1/courts')
        .set('Authorization', ownerA.auth)
        .send(COURT)
        .expect(201)
    ).body as CourtBody;
  });

  const http = () => request(app.getHttpServer());
  const book = (by: TestUser, body: object) =>
    http().post('/api/v1/bookings').set('Authorization', by.auth).send(body);
  const create = (by: TestUser, change: object = {}) =>
    book(by, { courtId: court.id, ...slot(5, '10:00', '11:00'), ...change });
  const cancel = (by: TestUser, id: string) =>
    http().post(`/api/v1/bookings/${id}/cancel`).set('Authorization', by.auth);
  const confirm = (by: TestUser, id: string) =>
    http().post(`/api/v1/bookings/${id}/confirm`).set('Authorization', by.auth);
  const getOne = (by: TestUser, id: string) =>
    http().get(`/api/v1/bookings/${id}`).set('Authorization', by.auth);
  const listOwn = (by: TestUser, query: object = {}) =>
    http()
      .get('/api/v1/bookings/me')
      .set('Authorization', by.auth)
      .query(query);
  const listForCourt = (by: TestUser, courtId: string, query: object = {}) =>
    http()
      .get(`/api/v1/courts/${courtId}/bookings`)
      .set('Authorization', by.auth)
      .query(query);
  const listPending = (by: TestUser, query: object = {}) =>
    http()
      .get('/api/v1/bookings/pending')
      .set('Authorization', by.auth)
      .query(query);
  const listUpcoming = (by: TestUser, query: object = {}) =>
    http()
      .get('/api/v1/bookings/upcoming')
      .set('Authorization', by.auth)
      .query(query);
  const availability = (courtId: string, date: string) =>
    http().get(`/api/v1/courts/${courtId}/availability`).query({ date });

  describe('POST /bookings', () => {
    it('creates a PENDING booking priced from the court rate', async () => {
      const window = slot(5, '10:00', '11:00');
      const res = await create(user, window).expect(201);

      expect(res.body).toEqual({
        id: expect.any(String),
        courtId: court.id,
        courtName: COURT.name,
        courtDistrict: COURT.district,
        courtAddress: COURT.address,
        userId: user.id,
        customerName: 'Test USER',
        startAt: window.startAt,
        endAt: window.endAt,
        status: 'PENDING',
        expiresAt: expect.any(String),
        totalPrice: 100_000,
        paymentStatus: null,
        createdAt: expect.any(String),
      });
      const { createdAt, expiresAt } = res.body as Record<string, string>;
      const heldFor = Date.parse(expiresAt) - Date.parse(createdAt);
      expect(heldFor / 60_000).toBeCloseTo(10, 1);
    });

    it('keeps the price of the day it was made', async () => {
      const booking = (await create(user).expect(201)).body as BookingBody;
      await http()
        .patch(`/api/v1/courts/${court.id}`)
        .set('Authorization', ownerA.auth)
        .send({ pricePerHour: 250_000 })
        .expect(200);

      const { body } = await getOne(user, booking.id).expect(200);
      expect(body.totalPrice).toBe(100_000);
    });

    it('answers 401 without a token', async () => {
      await http()
        .post('/api/v1/bookings')
        .send({ courtId: court.id, ...slot(5, '10:00', '11:00') })
        .expect(401);
    });

    it('answers 404 for an unknown or hidden court', async () => {
      await create(user, { courtId: randomUUID() }).expect(404);

      await http()
        .delete(`/api/v1/courts/${court.id}`)
        .set('Authorization', ownerA.auth)
        .expect(204);
      await create(user).expect(404);
    });

    it.each([
      ['off the half-hour grid', { endAt: slot(5, '10:00', '10:45').endAt }],
      ['shorter than 1 hour', slot(5, '10:00', '10:30')],
      ['longer than 4 hours', slot(5, '10:00', '15:00')],
      ['in the past', slot(-1, '10:00', '11:00')],
      ['more than 30 days ahead', slot(40, '10:00', '11:00')],
      ['starting before opening time', slot(5, '05:00', '06:00')],
      ['ending after closing time', slot(5, '21:00', '23:00')],
      ['an unknown courtId', { courtId: 'not-a-uuid' }],
    ])('answers 400 for %s', async (_name, change) => {
      await create(user, change).expect(400);
    });

    it('tags a bad window with INVALID_BOOKING_WINDOW', async () => {
      const res = await create(user, slot(5, '10:00', '10:30')).expect(400);
      expect(res.body.code).toBe('INVALID_BOOKING_WINDOW');
    });

    it('tags a window outside opening hours with OUTSIDE_OPENING_HOURS', async () => {
      const res = await create(user, slot(5, '21:00', '23:00')).expect(400);
      expect(res.body.code).toBe('OUTSIDE_OPENING_HOURS');
    });

    it('allows back-to-back bookings but rejects an overlap', async () => {
      await create(user, slot(5, '10:00', '11:00')).expect(201);
      await create(user, slot(5, '11:00', '12:00')).expect(201);

      const res = await create(user, slot(5, '10:30', '11:30')).expect(409);
      expect(res.body.code).toBe('SLOT_TAKEN');
    });

    it('allows rebooking the same slot right after cancelling', async () => {
      const window = slot(5, '10:00', '11:00');
      const booking = (await create(user, window).expect(201))
        .body as BookingBody;

      await cancel(user, booking.id).expect(200);
      await create(user, window).expect(201);
    });

    it('lets exactly one of 20 concurrent requests win the same slot', async () => {
      const window = slot(5, '14:00', '15:00');

      const responses = await Promise.all(
        Array.from({ length: 20 }, () => create(user, window)),
      );

      const statuses = responses.map((res) => res.status).sort((a, b) => a - b);
      expect(statuses).toEqual([201, ...Array.from({ length: 19 }, () => 409)]);
      expect(
        responses
          .filter((res) => res.status === 409)
          .every((res) => res.body.code === 'SLOT_TAKEN'),
      ).toBe(true);

      const [{ count }] = await db.query<[{ count: number }]>(
        'SELECT count(*)::int AS count FROM bookings',
      );
      expect(count).toBe(1);
    });
  });

  describe('GET /courts/:id/availability', () => {
    it('returns the open-close range when nothing is booked', async () => {
      const dateKey = futureDateKey(5);
      const { startAt: opensAt, endAt: closesAt } = slot(5, '06:00', '22:00');

      const res = await availability(court.id, dateKey).expect(200);

      expect(res.body).toEqual({
        date: dateKey,
        slots: [{ startAt: opensAt, endAt: closesAt }],
      });
    });

    it('excludes a booked slot from the free slots', async () => {
      const dateKey = futureDateKey(5);
      const { startAt: opensAt, endAt: closesAt } = slot(5, '06:00', '22:00');
      const window = slot(5, '10:00', '11:00');
      await create(user, window).expect(201);

      const res = await availability(court.id, dateKey).expect(200);

      expect(res.body.slots).toEqual([
        { startAt: opensAt, endAt: window.startAt },
        { startAt: window.endAt, endAt: closesAt },
      ]);
    });

    it('a cancelled booking frees the slot again', async () => {
      const dateKey = futureDateKey(5);
      const window = slot(5, '10:00', '11:00');
      const booking = (await create(user, window).expect(201))
        .body as BookingBody;
      await cancel(user, booking.id).expect(200);

      const res = await availability(court.id, dateKey).expect(200);

      expect(res.body.slots).toHaveLength(1);
    });

    it('answers 400 for a malformed or impossible date', async () => {
      await availability(court.id, '2026-02-30').expect(400);
      await availability(court.id, 'not-a-date').expect(400);
    });

    it('answers 404 for an unknown or hidden court', async () => {
      await availability(randomUUID(), futureDateKey(5)).expect(404);
    });
  });

  describe('GET /bookings/me', () => {
    it('returns only the caller’s bookings', async () => {
      const mine = (await create(user, slot(5, '10:00', '11:00')).expect(201))
        .body as BookingBody;
      await create(otherUser, slot(5, '12:00', '13:00')).expect(201);

      const res = await listOwn(user).expect(200);

      expect((res.body as BookingListDto).data.map((b) => b.id)).toEqual([
        mine.id,
      ]);
      expect((res.body as BookingListDto).meta).toEqual({
        page: 1,
        limit: 20,
        total: 1,
      });
    });
  });

  describe('GET /bookings/:id', () => {
    it('lets the booker, the court owner, and ADMIN view it', async () => {
      const booking = (
        await create(user, slot(5, '10:00', '11:00')).expect(201)
      ).body as BookingBody;

      await getOne(user, booking.id).expect(200, booking);
      await getOne(ownerA, booking.id).expect(200, booking);
      await getOne(admin, booking.id).expect(200, booking);
    });

    it('answers 403 for another user and for a different owner', async () => {
      const booking = (
        await create(user, slot(5, '10:00', '11:00')).expect(201)
      ).body as BookingBody;

      await getOne(otherUser, booking.id).expect(403);
      await getOne(ownerB, booking.id).expect(403);
    });

    it('answers 404 for an unknown booking and 400 for a bad id', async () => {
      await getOne(user, randomUUID()).expect(404);
      await getOne(user, 'not-a-uuid').expect(400);
    });
  });

  describe('POST /bookings/:id/cancel', () => {
    it('lets the booker cancel a PENDING booking', async () => {
      const booking = (
        await create(user, slot(5, '10:00', '11:00')).expect(201)
      ).body as BookingBody;

      const res = await cancel(user, booking.id).expect(200);
      expect(res.body.status).toBe('CANCELLED');
    });

    it('answers 403 for anyone else, including the court owner and ADMIN', async () => {
      const booking = (
        await create(user, slot(5, '10:00', '11:00')).expect(201)
      ).body as BookingBody;

      await cancel(otherUser, booking.id).expect(403);
      await cancel(ownerA, booking.id).expect(403);
      await cancel(admin, booking.id).expect(403);
    });

    it('answers 409 for cancelling an already-cancelled booking', async () => {
      const booking = (
        await create(user, slot(5, '10:00', '11:00')).expect(201)
      ).body as BookingBody;
      await cancel(user, booking.id).expect(200);

      const res = await cancel(user, booking.id).expect(409);
      expect(res.body.code).toBe('BOOKING_NOT_CANCELLABLE');
    });

    it('refuses to cancel a CONFIRMED booking within 2 hours of its start', async () => {
      const booking = (
        await create(user, slot(5, '10:00', '11:00')).expect(201)
      ).body as BookingBody;
      await confirm(ownerA, booking.id).expect(200);
      await db.query(
        "UPDATE bookings SET start_at = now() + interval '1 hour' WHERE id = $1",
        [booking.id],
      );

      const res = await cancel(user, booking.id).expect(409);
      expect(res.body.code).toBe('CANCELLATION_TOO_LATE');
    });
  });

  describe('POST /bookings/:id/confirm', () => {
    it('lets the court owner confirm a PENDING booking', async () => {
      const booking = (
        await create(user, slot(5, '10:00', '11:00')).expect(201)
      ).body as BookingBody;

      const res = await confirm(ownerA, booking.id).expect(200);
      expect(res.body.status).toBe('CONFIRMED');
    });

    it('lets ADMIN confirm too', async () => {
      const booking = (
        await create(user, slot(5, '10:00', '11:00')).expect(201)
      ).body as BookingBody;

      await confirm(admin, booking.id).expect(200);
    });

    it('answers 403 for the booker, a different owner, or a USER', async () => {
      const booking = (
        await create(user, slot(5, '10:00', '11:00')).expect(201)
      ).body as BookingBody;

      await confirm(user, booking.id).expect(403);
      await confirm(ownerB, booking.id).expect(403);
    });

    it('answers 403 for an owner who is only a USER now', async () => {
      const booking = (
        await create(user, slot(5, '10:00', '11:00')).expect(201)
      ).body as BookingBody;
      // What the next access token says after an ADMIN changed the role.
      const formerOwner = {
        id: ownerA.id,
        auth: authFor(app, { id: ownerA.id, role: Role.USER }),
      };

      await confirm(formerOwner, booking.id).expect(403);
      await getOne(formerOwner, booking.id).expect(403);
      expect((await getOne(user, booking.id)).body.status).toBe('PENDING');
    });

    it('answers 409 for confirming twice', async () => {
      const booking = (
        await create(user, slot(5, '10:00', '11:00')).expect(201)
      ).body as BookingBody;
      await confirm(ownerA, booking.id).expect(200);

      const res = await confirm(ownerA, booking.id).expect(409);
      expect(res.body.code).toBe('BOOKING_NOT_PENDING');
    });
  });

  describe('GET /bookings/pending', () => {
    const idsOf = (res: request.Response) =>
      (res.body as BookingListDto).data.map((booking) => booking.id);
    const bookingOf = async (by: TestUser, start: string, end: string) =>
      (await create(by, slot(5, start, end)).expect(201)).body as BookingBody;

    it('lists what waits on the courts of the owner, the next to expire first', async () => {
      const later = await bookingOf(user, '10:00', '11:00');
      const sooner = await bookingOf(otherUser, '12:00', '13:00');
      await db.query(
        "UPDATE bookings SET expires_at = now() + interval '1 minute' WHERE id = $1",
        [sooner.id],
      );
      const cancelled = await bookingOf(user, '14:00', '15:00');
      await cancel(user, cancelled.id).expect(200);
      const confirmed = await bookingOf(user, '16:00', '17:00');
      await confirm(ownerA, confirmed.id).expect(200);

      const res = await listPending(ownerA).expect(200);

      expect(idsOf(res)).toEqual([sooner.id, later.id]);
      expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 2 });
      expect(res.body.data[1]).toEqual(later);
      expect(idsOf(await listPending(ownerA, { limit: 1, page: 2 }))).toEqual([
        later.id,
      ]);
    });

    it('does not show one owner the bookings of another', async () => {
      const booking = await bookingOf(user, '10:00', '11:00');

      expect(idsOf(await listPending(ownerB).expect(200))).toEqual([]);
      expect(idsOf(await listPending(admin).expect(200))).toEqual([booking.id]);
    });

    it('still lists a booking after its court was hidden', async () => {
      const booking = await bookingOf(user, '10:00', '11:00');
      await http()
        .delete(`/api/v1/courts/${court.id}`)
        .set('Authorization', ownerA.auth)
        .expect(204);

      expect(idsOf(await listPending(ownerA))).toEqual([booking.id]);
    });

    it('answers 403 for a USER and 401 for a guest', async () => {
      await listPending(user).expect(403);
      await http().get('/api/v1/bookings/pending').expect(401);
    });
  });

  describe('GET /bookings/upcoming', () => {
    const idsOf = (res: request.Response) =>
      (res.body as BookingListDto).data.map((booking) => booking.id);
    const confirmedAt = async (start: string, end: string) => {
      const booking = (await create(user, slot(5, start, end)).expect(201))
        .body as BookingBody;
      await confirm(ownerA, booking.id).expect(200);
      return booking.id;
    };
    /** Moves a booking to these hours, counted from now. */
    const move = (id: string, from: number, to: number) =>
      db.query(
        `UPDATE bookings SET start_at = now() + $2 * interval '1 hour',
                             end_at = now() + $3 * interval '1 hour'
         WHERE id = $1`,
        [id, from, to],
      );

    it('lists the confirmed bookings of the owner, the next one first', async () => {
      const later = await confirmedAt('12:00', '13:00');
      const sooner = await confirmedAt('10:00', '11:00');
      const playing = await confirmedAt('14:00', '15:00');
      await move(playing, -0.5, 0.5);
      const over = await confirmedAt('14:00', '15:00');
      await move(over, -2, -1);
      await create(user, slot(5, '16:00', '17:00')).expect(201); // waits
      await cancel(user, await confirmedAt('18:00', '19:00')).expect(200);

      const res = await listUpcoming(ownerA).expect(200);

      expect(idsOf(res)).toEqual([playing, sooner, later]);
      expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 3 });
      expect(idsOf(await listUpcoming(ownerA, { limit: 1, page: 2 }))).toEqual([
        sooner,
      ]);
    });

    it('does not show one owner the bookings of another', async () => {
      const id = await confirmedAt('10:00', '11:00');

      expect(idsOf(await listUpcoming(ownerB).expect(200))).toEqual([]);
      expect(idsOf(await listUpcoming(admin).expect(200))).toEqual([id]);
    });

    it('answers 403 for a USER and 401 for a guest', async () => {
      await listUpcoming(user).expect(403);
      await http().get('/api/v1/bookings/upcoming').expect(401);
    });
  });

  describe('GET /courts/:id/bookings', () => {
    it('lets the owner see bookings on their court', async () => {
      const booking = (
        await create(user, slot(5, '10:00', '11:00')).expect(201)
      ).body as BookingBody;

      const res = await listForCourt(ownerA, court.id).expect(200);
      expect((res.body as BookingListDto).data.map((b) => b.id)).toEqual([
        booking.id,
      ]);
    });

    it('answers 403 for USER and a different owner, 200 for ADMIN', async () => {
      await create(user, slot(5, '10:00', '11:00')).expect(201);

      await listForCourt(user, court.id).expect(403);
      await listForCourt(ownerB, court.id).expect(403);
      await listForCourt(admin, court.id).expect(200);
    });
  });
});
