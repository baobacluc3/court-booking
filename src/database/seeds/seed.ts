import { argon2id, hash } from 'argon2';
import type { EntityManager } from 'typeorm';
import { Court } from '../../courts/court.entity.js';
import { Sport } from '../../courts/sport.enum.js';
import { Role } from '../../users/role.enum.js';
import { User } from '../../users/user.entity.js';
import dataSource from '../data-source.js';

const DEMO_USERS = [
  { email: 'owner1@example.com', fullName: 'Chủ sân 1', role: Role.OWNER },
  { email: 'owner2@example.com', fullName: 'Chủ sân 2', role: Role.OWNER },
  { email: 'user1@example.com', fullName: 'Khách 1', role: Role.USER },
  { email: 'user2@example.com', fullName: 'Khách 2', role: Role.USER },
  { email: 'user3@example.com', fullName: 'Khách 3', role: Role.USER },
];
const ADMIN = {
  email: 'admin@example.com',
  fullName: 'Quản trị viên',
  role: Role.ADMIN,
};

const SPORTS = [
  { sport: Sport.FOOTBALL, label: 'Sân bóng đá', price: 300_000 },
  { sport: Sport.BADMINTON, label: 'Sân cầu lông', price: 100_000 },
  { sport: Sport.TENNIS, label: 'Sân tennis', price: 200_000 },
  { sport: Sport.PICKLEBALL, label: 'Sân pickleball', price: 150_000 },
];
const DISTRICTS = ['Quận 1', 'Quận 7', 'Bình Thạnh', 'Gò Vấp', 'Tân Bình'];
const COURT_COUNT = 30;

function requirePassword(name: string): string {
  const password = process.env[name];
  if (!password || password.length < 8) {
    throw new Error(`${name} must be set to at least 8 characters`);
  }
  return password;
}

/** Accounts that already exist are left as they are. */
async function seedUsers(manager: EntityManager): Promise<void> {
  const options = { type: argon2id } as const;
  const adminHash = await hash(requirePassword('SEED_ADMIN_PASSWORD'), options);
  const demoHash = await hash(requirePassword('SEED_DEMO_PASSWORD'), options);

  await manager
    .createQueryBuilder()
    .insert()
    .into(User)
    .values([
      { ...ADMIN, passwordHash: adminHash },
      ...DEMO_USERS.map((user) => ({ ...user, passwordHash: demoHash })),
    ])
    .orIgnore()
    .execute();
}

/** Does nothing once there is any court. */
async function seedCourts(manager: EntityManager): Promise<void> {
  if (await manager.exists(Court)) {
    return;
  }
  const owners = [
    await manager.findOneByOrFail(User, { email: 'owner1@example.com' }),
    await manager.findOneByOrFail(User, { email: 'owner2@example.com' }),
  ];

  const courts = Array.from({ length: COURT_COUNT }, (_, i) => {
    const { sport, label, price } = SPORTS[i % SPORTS.length];
    const district = DISTRICTS[i % DISTRICTS.length];
    return {
      ownerId: owners[i % owners.length].id,
      name: `${label} ${district} ${i + 1}`,
      sport,
      district,
      address: `${i + 1} Đường Số ${(i % 9) + 1}`,
      pricePerHour: price + (i % 5) * 10_000,
      openTime: '06:00',
      closeTime: i % 3 === 0 ? '24:00' : '22:00',
    };
  });
  await manager.insert(Court, courts);
}

await dataSource.initialize();
try {
  await dataSource.transaction(async (manager) => {
    await seedUsers(manager);
    await seedCourts(manager);
  });
  const users = await dataSource.manager.count(User);
  const courts = await dataSource.manager.count(Court);
  console.log(`Seed done. The database has ${users} users, ${courts} courts.`);
} finally {
  await dataSource.destroy();
}
