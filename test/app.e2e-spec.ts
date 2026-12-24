import {
  Body,
  ConflictException,
  Controller,
  Get,
  type INestApplication,
  Post,
} from '@nestjs/common';
import { IsInt } from 'class-validator';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { Public } from '../src/common/decorators/public.decorator.js';
import { createTestApp } from './utils/create-test-app.js';

class ProbeDto {
  @IsInt()
  count: number;
}

// Exists only in this test, to exercise the global pipe and filter.
@Public()
@Controller('probe')
class ProbeController {
  @Post()
  echo(@Body() dto: ProbeDto) {
    return { count: dto.count, isDto: dto instanceof ProbeDto };
  }

  @Get('conflict')
  conflict(): never {
    throw new ConflictException({ code: 'SLOT_TAKEN', message: 'Taken' });
  }

  @Get('crash')
  crash(): never {
    throw new Error('SELECT secret FROM users failed');
  }
}

describe('Global HTTP setup', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp([ProbeController]);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('passes a valid body as a DTO instance', async () => {
    await http()
      .post('/api/v1/probe')
      .send({ count: 1 })
      .expect(201, { count: 1, isDto: true });
  });

  it('rejects a wrong type with 400 VALIDATION_ERROR', async () => {
    const res = await http()
      .post('/api/v1/probe')
      .send({ count: 'one' })
      .expect(400);

    expect(res.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: ['count must be an integer number'],
    });
  });

  it('rejects a field that is not in the DTO', async () => {
    const res = await http()
      .post('/api/v1/probe')
      .send({ count: 1, role: 'ADMIN' })
      .expect(400);

    expect(res.body.details).toEqual(['property role should not exist']);
  });

  it('answers malformed JSON with 400 in the error format', async () => {
    const res = await http()
      .post('/api/v1/probe')
      .set('Content-Type', 'application/json')
      .send('{"count":')
      .expect(400);

    expect(res.body).toEqual({
      code: 'BAD_REQUEST',
      message: expect.any(String),
      details: [],
    });
  });

  it('answers an unknown route with 404 in the error format', async () => {
    const res = await http().get('/api/v1/nope').expect(404);

    expect(res.body).toEqual({
      code: 'NOT_FOUND',
      message: expect.any(String),
      details: [],
    });
  });

  it('keeps the code of a business error', async () => {
    await http()
      .get('/api/v1/probe/conflict')
      .expect(409, { code: 'SLOT_TAKEN', message: 'Taken', details: [] });
  });

  it('hides the details of an unexpected error', async () => {
    await http().get('/api/v1/probe/crash').expect(500, {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
      details: [],
    });
  });

  it('sets security headers', async () => {
    const res = await http().get('/api/v1/health').expect(200);

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('serves Swagger at /docs', async () => {
    await http().get('/docs').expect(200);
    const res = await http().get('/docs-json').expect(200);

    expect(res.body.paths).toHaveProperty('/api/v1/health');
  });
});
