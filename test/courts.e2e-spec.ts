import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import type {
  CourtListDto,
  CourtResponseDto,
} from '../src/courts/dto/court-response.dto.js';
import { Role } from '../src/users/role.enum.js';
import { createTestApp } from './utils/create-test-app.js';
import { createUser, type TestUser } from './utils/create-user.js';

/** The JSON of a CourtResponseDto. */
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

describe('Courts', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let admin: TestUser;
  let ownerA: TestUser;
  let ownerB: TestUser;
  let user: TestUser;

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
  });

  const http = () => request(app.getHttpServer());
  const post = (by: TestUser, body: object) =>
    http().post('/api/v1/courts').set('Authorization', by.auth).send(body);
  const patch = (by: TestUser, id: string, body: object) =>
    http()
      .patch(`/api/v1/courts/${id}`)
      .set('Authorization', by.auth)
      .send(body);
  const remove = (by: TestUser, id: string) =>
    http().delete(`/api/v1/courts/${id}`).set('Authorization', by.auth);
  const get = (id: string) => http().get(`/api/v1/courts/${id}`);
  const list = (query: object = {}) =>
    http().get('/api/v1/courts').query(query);

  const create = async (change: object = {}): Promise<CourtBody> =>
    (await post(ownerA, { ...COURT, ...change }).expect(201)).body as CourtBody;
  const names = async (query: object = {}): Promise<string[]> =>
    ((await list(query).expect(200)).body as CourtListDto).data.map(
      (court) => court.name,
    );

  describe('POST /courts', () => {
    it.each([Role.OWNER, Role.ADMIN])(
      'lets %s create a court they own',
      async (role) => {
        const caller = await createUser(app, role);
        const res = await post(caller, COURT).expect(201);

        expect(res.body).toEqual({
          ...COURT,
          id: expect.any(String),
          ownerId: caller.id,
          isActive: true,
          createdAt: expect.any(String),
        });
        await get(res.body.id).expect(200, res.body);
      },
    );

    it('answers 403 to USER and 401 without a token', async () => {
      await post(user, COURT).expect(403);
      await http().post('/api/v1/courts').send(COURT).expect(401);
      expect(await names()).toEqual([]);
    });

    it('accepts a court that closes at midnight', async () => {
      expect((await create({ closeTime: '24:00' })).closeTime).toBe('24:00');
    });

    it.each([
      ['a price of 0', { pricePerHour: 0 }],
      ['a price with decimals', { pricePerHour: 1000.5 }],
      ['a price sent as text', { pricePerHour: '100000' }],
      ['an unknown sport', { sport: 'CHESS' }],
      ['a blank name', { name: ' ' }],
      ['an opening time off the half hour', { openTime: '06:15' }],
      ['an opening time of 24:00', { openTime: '24:00' }],
      ['a closing time past 24:00', { closeTime: '24:30' }],
      ['closing before opening', { openTime: '10:00', closeTime: '09:00' }],
      ['closing when opening', { openTime: '10:00', closeTime: '10:00' }],
      ['an ownerId', { ownerId: randomUUID() }],
    ])('answers 400 for %s', async (_name, change) => {
      await post(ownerA, { ...COURT, ...change }).expect(400);
    });
  });

  describe('PATCH /courts/:id', () => {
    it('changes only the fields sent', async () => {
      const court = await create();
      const res = await patch(ownerA, court.id, { pricePerHour: 150_000 });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ...court, pricePerHour: 150_000 });
      await patch(ownerA, court.id, {}).expect(200, res.body);
    });

    it('answers 403 when OWNER B or USER edits the court of OWNER A', async () => {
      const court = await create();

      const res = await patch(ownerB, court.id, { name: 'Hacked' }).expect(403);
      expect(res.body.code).toBe('NOT_COURT_OWNER');
      await patch(user, court.id, { name: 'Hacked' }).expect(403);
      await get(court.id).expect(200, court);
    });

    it('lets ADMIN edit any court without becoming its owner', async () => {
      const court = await create();
      const res = await patch(admin, court.id, { name: 'Tên mới' }).expect(200);

      expect(res.body).toEqual({ ...court, name: 'Tên mới' });
    });

    it('checks a new closing time against the stored opening time', async () => {
      const court = await create({ openTime: '10:00' });
      const res = await patch(ownerA, court.id, { closeTime: '09:00' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_OPENING_HOURS');
      await get(court.id).expect(200, court);
    });

    it.each([{ name: null }, { isActive: null }, { ownerId: randomUUID() }])(
      'answers 400 for %j',
      async (body) => {
        const court = await create();
        await patch(ownerA, court.id, body).expect(400);
      },
    );

    it('answers 404 for an unknown court and 400 for a bad id', async () => {
      await patch(ownerA, randomUUID(), { name: 'X' }).expect(404);
      await patch(ownerA, 'not-a-uuid', { name: 'X' }).expect(400);
    });
  });

  describe('DELETE /courts/:id', () => {
    it('hides the court from the public but keeps the row', async () => {
      const court = await create();
      await remove(ownerA, court.id).expect(204);

      expect((await list().expect(200)).body).toMatchObject({
        data: [],
        meta: { total: 0 },
      });
      const res = await get(court.id).expect(404);
      expect(res.body.code).toBe('COURT_NOT_FOUND');
      const rows = await db.query('SELECT is_active FROM courts');
      expect(rows).toEqual([{ is_active: false }]);
    });

    it('lets the owner show it again', async () => {
      const court = await create();
      await remove(ownerA, court.id).expect(204);

      await patch(ownerA, court.id, { isActive: true }).expect(200);
      await get(court.id).expect(200, court);
    });

    it('answers 403 to others and lets ADMIN do it', async () => {
      const court = await create();
      await remove(ownerB, court.id).expect(403);
      await remove(user, court.id).expect(403);
      await get(court.id).expect(200);

      await remove(admin, court.id).expect(204);
      await get(court.id).expect(404);
    });
  });

  describe('GET /courts', () => {
    beforeEach(async () => {
      await create({ name: 'B', pricePerHour: 200_000 });
      await create({ name: 'A', pricePerHour: 100_000, sport: 'TENNIS' });
      await create({ name: 'C', pricePerHour: 300_000, district: 'Quận 1' });
    });

    it('returns the newest first, with default pagination', async () => {
      const res = await list().expect(200);

      expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 3 });
      expect(await names()).toEqual(['C', 'A', 'B']);
    });

    it.each([
      [{ sport: 'TENNIS' }, ['A']],
      [{ district: 'Quận 1' }, ['C']],
      [{ minPrice: 200_000, sort: 'name', order: 'asc' }, ['B', 'C']],
      [{ maxPrice: 200_000, sort: 'name', order: 'asc' }, ['A', 'B']],
      [{ minPrice: 200_000, maxPrice: 200_000 }, ['B']],
      [{ sport: 'TENNIS', district: 'Quận 1' }, []],
      [{ sort: 'pricePerHour', order: 'asc' }, ['A', 'B', 'C']],
      [{ sort: 'pricePerHour' }, ['C', 'B', 'A']],
    ])('%j returns %j', async (query, expected) => {
      expect(await names(query)).toEqual(expected);
    });

    it('splits the result into pages', async () => {
      const res = await list({ limit: 2, page: 2 }).expect(200);

      expect(res.body.meta).toEqual({ page: 2, limit: 2, total: 3 });
      expect(res.body.data).toHaveLength(1);
      expect(await names({ page: 9 })).toEqual([]);
    });

    it('shows each court once when the sort values are equal', async () => {
      await db.query('UPDATE courts SET price_per_hour = 1');
      const pages = [];
      for (const page of [1, 2, 3]) {
        pages.push(...(await names({ sort: 'pricePerHour', limit: 1, page })));
      }

      expect(pages.sort((a, b) => a.localeCompare(b))).toEqual(['A', 'B', 'C']);
    });

    it.each([
      { limit: 1000 },
      { limit: 0 },
      { page: 0 },
      { page: '99999999999999999999' },
      { sort: 'ownerId' },
      { order: 'random' },
      { sport: 'CHESS' },
      { minPrice: 'abc' },
      { maxPrice: 99_999_999_999 },
      { district: 'a\u0000' },
      { unknown: 1 },
    ])('answers 400 for %j', async (query) => {
      await list(query).expect(400);
    });
  });
});
