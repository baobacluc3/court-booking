import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, type EntityManager } from 'typeorm';
import { BookingStatus } from '../src/bookings/booking-status.enum.js';
import { Booking } from '../src/bookings/booking.entity.js';
import type { AvailabilityDto } from '../src/bookings/dto/availability.dto.js';
import { Court } from '../src/courts/court.entity.js';
import { Sport } from '../src/courts/sport.enum.js';
import { Role } from '../src/users/role.enum.js';
import { createTestApp } from './utils/create-test-app.js';
import { createUser, type TestUser } from './utils/create-user.js';

/** The plain fields of an entity, all optional. */
type Fields<T> = Partial<Omit<T, never>>;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** A day in Vietnam time, as YYYY-MM-DD. */
const dayFromNow = (days: number) =>
  new Date(Date.now() + days * DAY + 7 * HOUR).toISOString().slice(0, 10);

describe('Bookings', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let admin: TestUser;
  let owner: TestUser;
  let otherOwner: TestUser;
  let userA: TestUser;
  let userB: TestUser;
  let court: Court;
  let day: string;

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
    owner = await createUser(app, Role.OWNER);
    otherOwner = await createUser(app, Role.OWNER);
    userA = await createUser(app, Role.USER);
    userB = await createUser(app, Role.USER);
    court = await addCourt();
    day = dayFromNow(2);
  });

  const addCourt = (change: Fields<Court> = {}): Promise<Court> =>
    db.manager.save(
      db.manager.create(Court, {
        ownerId: owner.id,
        name: 'Sân A',
        sport: Sport.BADMINTON,
        district: 'Bình Thạnh',
        address: '12 Điện Biên Phủ',
        pricePerHour: 100_000,
        openTime: '06:00',
        closeTime: '22:00',
        ...change,
      }),
    );
  /** Straight to the database: any status, any time. */
  const addBooking = (
    change: Fields<Booking> = {},
    manager: EntityManager = db.manager,
  ): Promise<Booking> =>
    manager.save(
      manager.create(Booking, {
        courtId: court.id,
        userId: userA.id,
        ...times('10:00', '11:00'),
        totalPrice: 100_000,
        ...change,
      }),
    );

  const at = (time: string) => new Date(`${day}T${time}:00+07:00`);
  const times = (start: string, end: string) => ({
    startAt: at(start),
    endAt: at(end),
  });
  /** The same, as it looks in JSON. */
  const slot = (start: string, end: string) => ({
    startAt: at(start).toISOString(),
    endAt: at(end).toISOString(),
  });

  const http = () => request(app.getHttpServer());
  const book = (by: TestUser, start: string, end: string, change = {}) =>
    http()
      .post('/api/v1/bookings')
      .set('Authorization', by.auth)
      .send({ courtId: court.id, ...slot(start, end), ...change });
  const get = (by: TestUser, path: string) =>
    http().get(`/api/v1/${path}`).set('Authorization', by.auth);
  const cancel = (by: TestUser, id: string) =>
    http().post(`/api/v1/bookings/${id}/cancel`).set('Authorization', by.auth);
  const statusOf = async (id: string) =>
    (await db.manager.findOneByOrFail(Booking, { id })).status;

  /**
   * Makes a change without committing it, sends a request that runs into it,
   * and commits once the request is waiting. This gives the same race each time.
   */
  const sendDuringTransaction = async (
    change: (manager: EntityManager) => Promise<unknown>,
    send: () => request.Test,
  ): Promise<request.Response> => {
    const runner = db.createQueryRunner();
    await runner.startTransaction();
    try {
      await change(runner.manager);
      const response = send().then((res) => res);
      await vi.waitFor(
        async () => {
          const waiting = await db.query<unknown[]>(
            `SELECT 1 FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'`,
          );
          expect(waiting).toHaveLength(1);
        },
        { timeout: 3000 },
      );
      await runner.commitTransaction();
      return await response;
    } finally {
      if (runner.isTransactionActive) {
        await runner.rollbackTransaction();
      }
      await runner.release();
    }
  };

  describe('POST /bookings', () => {
    it('creates a PENDING booking priced by the server', async () => {
      const res = await book(userA, '10:00', '11:30').expect(201);

      expect(res.body).toEqual({
        id: expect.any(String),
        courtId: court.id,
        userId: userA.id,
        ...slot('10:00', '11:30'),
        status: 'PENDING',
        totalPrice: 150_000,
        createdAt: expect.any(String),
      });
      const [stored] = await db.manager.find(Booking);
      expect(stored).toMatchObject({ id: res.body.id, expiresAt: null });
    });

    it('keeps the price when the court gets more expensive', async () => {
      const { body } = await book(userA, '10:00', '11:00').expect(201);
      await db.manager.update(Court, court.id, { pricePerHour: 999_000 });

      const res = await get(userA, `bookings/${body.id}`).expect(200);
      expect(res.body.totalPrice).toBe(100_000);
    });

    it('gives a slot to 1 of 20 requests that come at once', async () => {
      // Opens every connection of the pool first. With only one open, the
      // requests would run one after another and could not collide.
      await Promise.all(
        Array.from({ length: 10 }, () => db.query('SELECT pg_sleep(0.05)')),
      );
      const responses = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          book(i % 2 ? userA : userB, '10:00', '11:00'),
        ),
      );

      const created = responses.filter((res) => res.status === 201);
      const refused = responses.filter(
        (res) => res.status === 409 && res.body.code === 'SLOT_TAKEN',
      );
      expect(created).toHaveLength(1);
      expect(refused).toHaveLength(19);
      expect(await db.manager.count(Booking)).toBe(1);
    });

    it('sees a booking that is not committed yet', async () => {
      const res = await sendDuringTransaction(
        (manager) => addBooking({}, manager),
        () => book(userB, '10:30', '11:30'),
      );

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SLOT_TAKEN');
      expect(await db.manager.count(Booking)).toBe(1);
    });

    it('accepts bookings that touch and refuses one that overlaps', async () => {
      await book(userA, '10:00', '11:00').expect(201);
      await book(userB, '11:00', '12:00').expect(201);

      const res = await book(userB, '10:30', '11:30').expect(409);
      expect(res.body).toEqual({
        code: 'SLOT_TAKEN',
        message: expect.any(String),
        details: [],
      });
    });

    it.each([
      ['the same time', '10:00', '12:00'],
      ['a time inside it', '10:30', '11:30'],
      ['a time around it', '09:00', '13:00'],
    ])('refuses %s', async (_name, start, end) => {
      await book(userA, '10:00', '12:00').expect(201);
      await book(userB, start, end).expect(409);
    });

    it('allows the same time on another court', async () => {
      const other = await addCourt();
      await book(userA, '10:00', '11:00').expect(201);
      await book(userA, '10:00', '11:00', { courtId: other.id }).expect(201);
    });

    it.each([
      [BookingStatus.PENDING, 409],
      [BookingStatus.CONFIRMED, 409],
      [BookingStatus.CANCELLED, 201],
      [BookingStatus.EXPIRED, 201],
    ])('with a %s booking in the slot answers %i', async (status, expected) => {
      await addBooking({ status });
      await book(userB, '10:00', '11:00').expect(expected);
    });

    it.each([
      ['NOT_ON_HALF_HOUR', '10:15', '11:15'],
      ['INVALID_DURATION', '10:00', '10:30'],
      ['OUTSIDE_OPENING_HOURS', '21:30', '22:30'],
    ])('answers 400 %s', async (code, start, end) => {
      const res = await book(userA, start, end).expect(400);
      expect(res.body.code).toBe(code);
    });

    it('answers 400 for a day in the past or too far ahead', async () => {
      day = dayFromNow(-1);
      const past = await book(userA, '10:00', '11:00').expect(400);
      expect(past.body.code).toBe('START_NOT_IN_FUTURE');

      day = dayFromNow(32);
      const far = await book(userA, '10:00', '11:00').expect(400);
      expect(far.body.code).toBe('TOO_FAR_AHEAD');
    });

    it.each([
      ['no offset', { startAt: '2027-03-11T10:00:00' }],
      ['a day that does not exist', { startAt: '2027-02-30T10:00:00+07:00' }],
      ['only a date', { startAt: '2027-03-11' }],
      ['a number', { startAt: 1_800_000_000_000 }],
      ['no end', { endAt: undefined }],
      ['a price', { totalPrice: 1 }],
      ['a status', { status: 'CONFIRMED' }],
      ['another user', { userId: randomUUID() }],
      ['a bad court id', { courtId: 'x' }],
    ])('answers 400 VALIDATION_ERROR for %s', async (_name, change) => {
      const res = await book(userA, '10:00', '11:00', change).expect(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('answers 404 for a hidden or unknown court, 401 without a token', async () => {
      const hidden = await addCourt({ isActive: false });
      for (const courtId of [hidden.id, randomUUID()]) {
        const res = await book(userA, '10:00', '11:00', { courtId });
        expect(res.status).toBe(404);
        expect(res.body.code).toBe('COURT_NOT_FOUND');
      }
      await http().post('/api/v1/bookings').send({}).expect(401);
    });
  });

  describe('POST /bookings/:id/cancel', () => {
    it('cancels a PENDING booking and frees the slot', async () => {
      const { body } = await book(userA, '10:00', '11:00').expect(201);
      const res = await cancel(userA, body.id).expect(200);

      expect(res.body).toEqual({ ...body, status: 'CANCELLED' });
      expect(await statusOf(body.id)).toBe('CANCELLED');
      await book(userB, '10:00', '11:00').expect(201);
    });

    it('answers 403 to everyone but the user who booked', async () => {
      const { id } = await addBooking();
      for (const other of [userB, owner, admin]) {
        const res = await cancel(other, id).expect(403);
        expect(res.body.code).toBe('NOT_BOOKING_OWNER');
      }
      expect(await statusOf(id)).toBe('PENDING');
    });

    it('cancels a CONFIRMED booking only 2 hours or more before', async () => {
      const startingIn = (ms: number) => ({
        status: BookingStatus.CONFIRMED,
        startAt: new Date(Date.now() + ms),
        endAt: new Date(Date.now() + ms + HOUR),
      });
      const soon = await addBooking(startingIn(1.9 * HOUR));
      const later = await addBooking(startingIn(3 * HOUR));

      const res = await cancel(userA, soon.id).expect(409);
      expect(res.body.code).toBe('TOO_LATE_TO_CANCEL');
      expect(await statusOf(soon.id)).toBe('CONFIRMED');
      await cancel(userA, later.id).expect(200);
    });

    it.each([BookingStatus.CANCELLED, BookingStatus.EXPIRED])(
      'answers 409 for a booking that is %s',
      async (status) => {
        const { id } = await addBooking({ status });
        const res = await cancel(userA, id).expect(409);

        expect(res.body.code).toBe('BOOKING_NOT_CANCELLABLE');
        expect(await statusOf(id)).toBe(status);
      },
    );

    it('does not overwrite a status that changes meanwhile', async () => {
      const { id } = await addBooking();
      // The request reads PENDING, then its UPDATE waits for this one.
      const res = await sendDuringTransaction(
        (manager) =>
          manager.update(Booking, id, { status: BookingStatus.EXPIRED }),
        () => cancel(userA, id),
      );

      expect(res.status).toBe(409);
      expect(await statusOf(id)).toBe('EXPIRED');
    });

    it('answers 404 for an unknown booking, 401 without a token', async () => {
      await cancel(userA, randomUUID()).expect(404);
      await http().post(`/api/v1/bookings/${randomUUID()}/cancel`).expect(401);
    });
  });

  describe('GET /bookings/:id', () => {
    it('shows it to the booker, the owner of the court and ADMIN', async () => {
      const { body } = await book(userA, '10:00', '11:00').expect(201);
      for (const viewer of [userA, owner, admin]) {
        await get(viewer, `bookings/${body.id}`).expect(200, body);
      }
    });

    it('answers 403 to another user and another owner', async () => {
      const { id } = await addBooking();
      for (const other of [userB, otherOwner]) {
        const res = await get(other, `bookings/${id}`).expect(403);
        expect(res.body.code).toBe('BOOKING_NOT_VISIBLE');
      }
    });

    it('answers 404, 400 and 401 for bad requests', async () => {
      await get(userA, `bookings/${randomUUID()}`).expect(404);
      await get(userA, 'bookings/not-a-uuid').expect(400);
      await http().get(`/api/v1/bookings/${randomUUID()}`).expect(401);
    });
  });

  describe('GET /bookings/me', () => {
    it('lists only my bookings, latest start first, in pages', async () => {
      await book(userA, '08:00', '09:00').expect(201);
      await book(userA, '10:00', '11:00').expect(201);
      await book(userB, '12:00', '13:00').expect(201);

      const all = await get(userA, 'bookings/me').expect(200);
      expect(all.body.meta).toEqual({ page: 1, limit: 20, total: 2 });
      expect(all.body.data).toMatchObject([
        slot('10:00', '11:00'),
        slot('08:00', '09:00'),
      ]);

      const second = await get(userA, 'bookings/me?limit=1&page=2').expect(200);
      expect(second.body.data).toEqual([all.body.data[1]]);
    });

    it('answers 400 for limit=1000 and 401 without a token', async () => {
      await get(userA, 'bookings/me?limit=1000').expect(400);
      await http().get('/api/v1/bookings/me').expect(401);
    });
  });

  describe('GET /courts/:id/bookings', () => {
    it('shows the owner and ADMIN who booked, without the email', async () => {
      const { body } = await book(userA, '10:00', '11:00').expect(201);
      const other = await addCourt();
      await addBooking({ courtId: other.id });

      for (const viewer of [owner, admin]) {
        const res = await get(viewer, `courts/${court.id}/bookings`);
        expect(res.status).toBe(200);
        expect(res.body).toEqual({
          data: [{ ...body, customerName: 'Test USER' }],
          meta: { page: 1, limit: 20, total: 1 },
        });
      }
    });

    it('answers 403 to USER and to the owner of another court', async () => {
      await get(userA, `courts/${court.id}/bookings`).expect(403);
      const res = await get(otherOwner, `courts/${court.id}/bookings`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NOT_COURT_OWNER');
    });

    it('answers 404 for an unknown court, 401 without a token', async () => {
      await get(owner, `courts/${randomUUID()}/bookings`).expect(404);
      await http().get(`/api/v1/courts/${court.id}/bookings`).expect(401);
    });
  });

  describe('GET /courts/:id/availability', () => {
    const availability = (date: string, id = court.id) =>
      http().get(`/api/v1/courts/${id}/availability`).query({ date });
    const slots = async (date = day) =>
      ((await availability(date).expect(200)).body as AvailabilityDto).slots;

    it('returns the whole day when nothing is booked, without a token', async () => {
      await availability(day).expect(200, {
        date: day,
        slots: [slot('06:00', '22:00')],
      });
    });

    it('leaves out active bookings and gaps under 1 hour', async () => {
      await addBooking(times('10:00', '11:00'));
      await addBooking({
        ...times('11:30', '13:00'),
        status: BookingStatus.CONFIRMED,
      });
      await addBooking({
        ...times('15:00', '16:00'),
        status: BookingStatus.CANCELLED,
      });
      const other = await addCourt();
      await addBooking({ ...times('18:00', '19:00'), courtId: other.id });

      expect(await slots()).toEqual([
        slot('06:00', '10:00'),
        slot('13:00', '22:00'),
      ]);
    });

    it('returns only times that POST /bookings accepts', async () => {
      await addBooking(times('08:00', '20:00'));
      const free = await slots();

      expect(free).toHaveLength(2);
      for (const time of free) {
        await book(userA, '10:00', '11:00', time).expect(201);
      }
      expect(await slots()).toEqual([]);
    });

    it('returns no slots for a day that is over or too far ahead', async () => {
      expect(await slots(dayFromNow(-1))).toEqual([]);
      expect(await slots(dayFromNow(32))).toEqual([]);
    });

    it.each([undefined, '', 'tomorrow', '2027-02-30', '2027-3-1'])(
      'answers 400 for the date %j',
      async (date) => {
        await http()
          .get(`/api/v1/courts/${court.id}/availability`)
          .query({ date })
          .expect(400);
      },
    );

    it('answers 404 for a hidden court', async () => {
      const hidden = await addCourt({ isActive: false });
      await availability(day, hidden.id).expect(404);
    });
  });
});
