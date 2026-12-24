import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplication } from '@nestjs/common';
import { type Job, Queue, QueueEvents } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import {
  BOOKING_EXPIRY_QUEUE,
  EXPIRE_BOOKING_JOB,
  SWEEP_INTERVAL_MS,
  SWEEP_OVERDUE_JOB,
} from '../src/bookings/booking-expiry.queue.js';
import { PENDING_TTL_MS } from '../src/bookings/booking-rules.js';
import { BookingStatus } from '../src/bookings/booking-status.enum.js';
import { Booking } from '../src/bookings/booking.entity.js';
import { BookingsService } from '../src/bookings/bookings.service.js';
import type { BookingResponseDto } from '../src/bookings/dto/booking-response.dto.js';
import {
  startOfVietnamDay,
  toVietnamParts,
} from '../src/common/time/vietnam-time.js';
import type { CourtResponseDto } from '../src/courts/dto/court-response.dto.js';
import { Role } from '../src/users/role.enum.js';
import { createTestApp } from './utils/create-test-app.js';
import { createUser, type TestUser } from './utils/create-user.js';

const HOUR_MS = 60 * 60 * 1000;

/** A one-hour window five days from now, starting at `hour` Vietnam time. */
function slot(hour: number): { startAt: string; endAt: string } {
  const { dateKey } = toVietnamParts(new Date(Date.now() + 5 * 24 * HOUR_MS));
  const start = startOfVietnamDay(dateKey).getTime() + hour * HOUR_MS;
  return {
    startAt: new Date(start).toISOString(),
    endAt: new Date(start + HOUR_MS).toISOString(),
  };
}

describe('Booking expiry', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let queue: Queue;
  let events: QueueEvents;
  let owner: TestUser;
  let user: TestUser;
  let courtId: string;

  beforeEach(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    queue = app.get<Queue>(getQueueToken(BOOKING_EXPIRY_QUEUE), {
      strict: false,
    });
    events = new QueueEvents(BOOKING_EXPIRY_QUEUE, {
      connection: { url: process.env.REDIS_URL },
    });
    await events.waitUntilReady();

    await db.query('TRUNCATE users CASCADE');
    owner = await createUser(app, Role.OWNER);
    user = await createUser(app, Role.USER);
    const res = await http()
      .post('/api/v1/courts')
      .set('Authorization', owner.auth)
      .send({
        name: 'Sân A',
        sport: 'BADMINTON',
        district: 'Bình Thạnh',
        address: '12 Điện Biên Phủ',
        pricePerHour: 100_000,
        openTime: '06:00',
        closeTime: '22:00',
      })
      .expect(201);
    courtId = (res.body as CourtResponseDto).id;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await events.close();
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const book = (hour = 10) =>
    http()
      .post('/api/v1/bookings')
      .set('Authorization', user.auth)
      .send({ courtId, ...slot(hour) });
  const createBooking = async (hour?: number): Promise<string> =>
    ((await book(hour).expect(201)).body as BookingResponseDto).id;
  const confirm = (id: string) =>
    http()
      .post(`/api/v1/bookings/${id}/confirm`)
      .set('Authorization', owner.auth);
  const cancel = (id: string) =>
    http()
      .post(`/api/v1/bookings/${id}/cancel`)
      .set('Authorization', user.auth);

  const find = (id: string) =>
    db.getRepository(Booking).findOneByOrFail({ id });
  const statusOf = async (id: string) => (await find(id)).status;
  /** Moves expires_at into the past instead of waiting ten minutes. */
  const makeOverdue = (id: string) =>
    db
      .getRepository(Booking)
      .update({ id }, { expiresAt: new Date(Date.now() - 1000) });

  const expiryJob = (id: string): Promise<Job> =>
    vi.waitFor(async () => {
      const job = (await queue.getJob(id)) as Job | undefined;
      if (!job) {
        throw new Error('expiry job not added yet');
      }
      return job;
    });
  /** Adds a job for the real worker and waits. Rejects when the job fails. */
  const runJob = async (name: string, data: object = {}) => {
    const job = await queue.add(name, data);
    await job.waitUntilFinished(events, 10_000);
  };
  const runExpireJob = (bookingId: string) =>
    runJob(EXPIRE_BOOKING_JOB, { bookingId });

  describe('creating a booking', () => {
    it('sets expires_at to ten minutes ahead and adds a delayed job', async () => {
      const before = Date.now();
      const id = await createBooking();
      const after = Date.now();

      const expiresAt = (await find(id)).expiresAt?.getTime();
      expect(expiresAt).toBeGreaterThanOrEqual(before + PENDING_TTL_MS);
      expect(expiresAt).toBeLessThanOrEqual(after + PENDING_TTL_MS);

      const job = await expiryJob(id);
      expect(job.name).toBe(EXPIRE_BOOKING_JOB);
      expect(await job.getState()).toBe('delayed');
      expect(job.opts.attempts).toBeGreaterThan(1);
      expect(job.opts.backoff).toMatchObject({ type: 'exponential' });
      // Due when expires_at is due, give or take the time spent adding it.
      const dueAt = job.timestamp + (job.opts.delay ?? 0);
      expect(Math.abs(dueAt - (expiresAt ?? 0))).toBeLessThan(1000);
    });

    it.each([
      ['fails', () => Promise.reject(new Error('Redis is down'))],
      ['never answers', () => new Promise<never>(() => {})],
    ])('still answers 201 when adding the job %s', async (_name, add) => {
      const spy = vi.spyOn(queue, 'add').mockImplementation(add);
      const id = await createBooking();
      expect(spy).toHaveBeenCalledOnce();
      spy.mockRestore();

      // No job exists for it, so only the sweep can expire it.
      expect(await queue.getJob(id)).toBeUndefined();
      await makeOverdue(id);
      await runJob(SWEEP_OVERDUE_JOB);
      expect(await statusOf(id)).toBe(BookingStatus.EXPIRED);
    });
  });

  describe('the expire job', () => {
    it('expires an overdue booking and frees its slot', async () => {
      const id = await createBooking();
      await makeOverdue(id);
      await book().expect(409);

      const job = await expiryJob(id);
      const finished = job.waitUntilFinished(events, 10_000);
      await job.promote();
      await finished;

      expect(await statusOf(id)).toBe(BookingStatus.EXPIRED);
      await book().expect(201);
    });

    it('can run twice, even after the slot was booked again', async () => {
      const id = await createBooking();
      await makeOverdue(id);
      await runExpireJob(id);
      const afterFirst = await find(id);
      const rebookedId = await createBooking();

      await runExpireJob(id);

      expect(await find(id)).toEqual(afterFirst);
      expect(afterFirst.status).toBe(BookingStatus.EXPIRED);
      expect(await statusOf(rebookedId)).toBe(BookingStatus.PENDING);
    });

    it('does nothing before expires_at', async () => {
      const id = await createBooking();
      await runExpireJob(id);
      expect(await statusOf(id)).toBe(BookingStatus.PENDING);
    });
  });

  it('neither job touches a CONFIRMED or CANCELLED booking', async () => {
    const confirmedId = await createBooking(10);
    const cancelledId = await createBooking(12);
    await confirm(confirmedId).expect(200);
    await cancel(cancelledId).expect(200);
    await makeOverdue(confirmedId);
    await makeOverdue(cancelledId);

    await runExpireJob(confirmedId);
    await runExpireJob(cancelledId);
    await runJob(SWEEP_OVERDUE_JOB);

    expect(await statusOf(confirmedId)).toBe(BookingStatus.CONFIRMED);
    expect(await statusOf(cancelledId)).toBe(BookingStatus.CANCELLED);
  });

  describe('the sweep', () => {
    it('expires overdue bookings only', async () => {
      const overdueA = await createBooking(8);
      const overdueB = await createBooking(10);
      const notDue = await createBooking(12);
      const neverExpires = await createBooking(14);
      await makeOverdue(overdueA);
      await makeOverdue(overdueB);
      await db
        .getRepository(Booking)
        .update({ id: neverExpires }, { expiresAt: null });

      await runJob(SWEEP_OVERDUE_JOB);

      expect(await statusOf(overdueA)).toBe(BookingStatus.EXPIRED);
      expect(await statusOf(overdueB)).toBe(BookingStatus.EXPIRED);
      expect(await statusOf(notDue)).toBe(BookingStatus.PENDING);
      expect(await statusOf(neverExpires)).toBe(BookingStatus.PENDING);
    });

    it('is scheduled every minute, once', async () => {
      await vi.waitFor(async () => {
        const schedulers = await queue.getJobSchedulers();
        expect(schedulers).toHaveLength(1);
        expect(schedulers[0]).toMatchObject({
          name: SWEEP_OVERDUE_JOB,
          every: SWEEP_INTERVAL_MS,
        });
      });
    });
  });

  it('lets exactly one side win when confirm, cancel and expiry collide', async () => {
    const bookings = app.get(BookingsService);

    for (let round = 0; round < 10; round++) {
      const id = await createBooking();
      await makeOverdue(id);

      const [confirmed, cancelled, expired] = await Promise.all([
        confirm(id),
        cancel(id),
        bookings.expire(id),
      ]);

      const status = await statusOf(id);
      // Cancelling a booking that was just confirmed is a legal second step.
      if (status === BookingStatus.CANCELLED) {
        expect(cancelled.status).toBe(200);
        expect(expired).toBe(false);
      } else {
        expect(cancelled.status).toBe(409);
        expect(confirmed.status).toBe(
          status === BookingStatus.CONFIRMED ? 200 : 409,
        );
        expect(expired).toBe(status === BookingStatus.EXPIRED);
      }
      // Free the slot for the next round.
      await db.getRepository(Booking).delete({ id });
    }
  });

  it('finishes the running job before the app closes', async () => {
    const id = await createBooking();
    await makeOverdue(id);
    const bookings = app.get(BookingsService);
    const expire = bookings.expire.bind(bookings);
    let started = () => {};
    const running = new Promise<void>((resolve) => (started = resolve));
    let result: boolean | undefined;
    vi.spyOn(bookings, 'expire').mockImplementation(async (bookingId) => {
      started();
      await new Promise((resolve) => setTimeout(resolve, 300));
      // Needs the database connection, so it must still be open.
      result = await expire(bookingId);
      return result;
    });

    await queue.add(EXPIRE_BOOKING_JOB, { bookingId: id });
    await running;
    await app.close();

    expect(result).toBe(true);
    expect(db.isInitialized).toBe(false);
  });
});
