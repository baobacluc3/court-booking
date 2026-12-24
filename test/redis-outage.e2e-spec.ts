import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import type { CourtResponseDto } from '../src/courts/dto/court-response.dto.js';
import { Role } from '../src/users/role.enum.js';
import { createUser } from './utils/create-user.js';

/** A TCP proxy in front of Redis, so a test can cut the connection for real. */
async function startRedisProxy(host: string, port: number) {
  const sockets = new Set<Socket>();
  const server = createServer((client) => {
    const redis = connect(port, host);
    for (const socket of [client, redis]) {
      sockets.add(socket);
      socket.on('error', () => socket.destroy());
    }
    client.pipe(redis).pipe(client);
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  return {
    port: (server.address() as AddressInfo).port,
    cut: () => {
      server.close();
      sockets.forEach((socket) => socket.destroy());
    },
  };
}

describe('Redis goes away while the app is running', () => {
  let app: INestApplication<App>;
  let proxy: Awaited<ReturnType<typeof startRedisProxy>>;

  beforeAll(async () => {
    const url = new URL(process.env.REDIS_URL ?? '');
    proxy = await startRedisProxy(url.hostname, Number(url.port || 6379));
    url.hostname = '127.0.0.1';
    url.port = String(proxy.port);
    process.env.REDIS_URL = url.href;
    // AppModule reads the environment when it is imported, so import it now.
    const { createTestApp } = await import('./utils/create-test-app.js');
    app = await createTestApp();
    // Connection errors are expected here.
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  afterAll(() => {
    vi.restoreAllMocks();
    proxy.cut();
  });

  it('still takes bookings, and still shuts down', async () => {
    await app.get(DataSource).query('TRUNCATE users CASCADE');
    const owner = await createUser(app, Role.OWNER);
    const court = await request(app.getHttpServer())
      .post('/api/v1/courts')
      .set('Authorization', owner.auth)
      .send({
        name: 'Sân A',
        sport: 'BADMINTON',
        district: 'Bình Thạnh',
        address: '12 Điện Biên Phủ',
        pricePerHour: 100_000,
        openTime: '00:00',
        closeTime: '24:00',
      })
      .expect(201);
    // The worker must be connected first: losing Redis later is the hard case.
    const { BookingExpiryProcessor } =
      await import('../src/bookings/booking-expiry.processor.js');
    await app
      .get(BookingExpiryProcessor, { strict: false })
      .worker.waitUntilReady();

    proxy.cut();

    // 03:00 UTC is 10:00 in Vietnam.
    const start = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    start.setUTCHours(3, 0, 0, 0);
    await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('Authorization', owner.auth)
      .send({
        courtId: (court.body as CourtResponseDto).id,
        startAt: start.toISOString(),
        endAt: new Date(start.getTime() + 60 * 60 * 1000).toISOString(),
      })
      .timeout(2000)
      .expect(201);

    const closingAt = Date.now();
    await app.close();
    expect(Date.now() - closingAt).toBeLessThan(9000);
  }, 20_000);
});
