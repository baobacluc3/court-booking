import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import type { AccessTokenPayload } from '../../src/common/guards/jwt-auth.guard.js';
import type { Role } from '../../src/users/role.enum.js';
import { User } from '../../src/users/user.entity.js';

export interface TestUser {
  id: string;
  /** Value for the Authorization header. */
  auth: string;
}

/** Adds a user straight to the database and signs a token, without logging in. */
export async function createUser(
  app: INestApplication,
  role: Role,
): Promise<TestUser> {
  const { manager } = app.get(DataSource);
  const user = await manager.save(
    manager.create(User, {
      email: `${randomUUID()}@example.com`,
      passwordHash: 'unused',
      fullName: `Test ${role}`,
      role,
    }),
  );
  const payload: AccessTokenPayload = { sub: user.id, role };
  const token = app.get(JwtService, { strict: false }).sign(payload);
  return { id: user.id, auth: `Bearer ${token}` };
}
