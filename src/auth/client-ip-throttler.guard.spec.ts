import {
  Controller,
  Get,
  type INestApplication,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { ClientIpThrottlerGuard } from './client-ip-throttler.guard.js';

@Controller()
@UseGuards(ClientIpThrottlerGuard)
class LimitedController {
  @Get()
  get() {
    return 'ok';
  }
}

describe('ClientIpThrottlerGuard', () => {
  let app: INestApplication<App>;

  /** An app that allows one request per client. */
  async function start(clientIpHeader?: string) {
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1 }])],
      controllers: [LimitedController],
      providers: [
        {
          provide: ConfigService,
          useValue: new ConfigService({ CLIENT_IP_HEADER: clientIpHeader }),
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  }

  afterEach(() => app.close());

  const getFrom = (ip: string) =>
    request(app.getHttpServer()).get('/').set('X-Real-IP', ip);

  it('counts each client separately when the header is configured', async () => {
    await start('x-real-ip');

    await getFrom('203.0.113.1').expect(200);
    await getFrom('203.0.113.2').expect(200);
    await getFrom('203.0.113.1').expect(429);
  });

  it('ignores the header when it is not configured', async () => {
    await start();

    await getFrom('203.0.113.1').expect(200);
    await getFrom('203.0.113.2').expect(429);
  });

  it('falls back to the connection when the header is missing', async () => {
    await start('x-real-ip');

    await request(app.getHttpServer()).get('/').expect(200);
    await request(app.getHttpServer()).get('/').expect(429);
  });
});
