import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { Role } from '../src/users/role.enum.js';
import { User } from '../src/users/user.entity.js';
import { createTestApp } from './utils/create-test-app.js';
import { createUser, type TestUser } from './utils/create-user.js';

describe('PATCH /users/:id/role', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let admin: TestUser;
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
    user = await createUser(app, Role.USER);
  });

  const changeRole = (by: TestUser, id: string, body: object) =>
    request(app.getHttpServer())
      .patch(`/api/v1/users/${id}/role`)
      .set('Authorization', by.auth)
      .send(body);
  const roleOf = async (id: string) =>
    (await db.manager.findOneByOrFail(User, { id })).role;

  it('lets ADMIN change the role of a user', async () => {
    const res = await changeRole(admin, user.id, { role: 'OWNER' }).expect(200);

    expect(res.body).toMatchObject({ id: user.id, role: 'OWNER' });
    expect(res.body).not.toHaveProperty('passwordHash');
    expect(await roleOf(user.id)).toBe('OWNER');
  });

  it.each([Role.USER, Role.OWNER])('answers 403 to %s', async (role) => {
    const caller = await createUser(app, role);

    await changeRole(caller, user.id, { role: 'OWNER' }).expect(403);
    await changeRole(caller, caller.id, { role: 'ADMIN' }).expect(403);
    expect(await roleOf(user.id)).toBe('USER');
    expect(await roleOf(caller.id)).toBe(role);
  });

  it('does not let ADMIN change their own role', async () => {
    const res = await changeRole(admin, admin.id, { role: 'USER' }).expect(403);

    expect(res.body.code).toBe('CANNOT_CHANGE_OWN_ROLE');
    expect(await roleOf(admin.id)).toBe('ADMIN');
  });

  it('answers 401, 400 and 404 for bad requests', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${user.id}/role`)
      .send({ role: 'OWNER' })
      .expect(401);
    await changeRole(admin, user.id, { role: 'KING' }).expect(400);
    await changeRole(admin, 'not-a-uuid', { role: 'USER' }).expect(400);
    await changeRole(admin, randomUUID(), { role: 'USER' }).expect(404);
  });
});
