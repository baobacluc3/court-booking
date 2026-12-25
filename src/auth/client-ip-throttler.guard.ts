import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import type { EnvironmentVariables } from '../config/env.validation.js';

/**
 * Counts requests per client IP, also behind a proxy. There, every connection
 * comes from the proxy, which puts the real client IP in a header.
 */
@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  @Inject(ConfigService)
  private readonly config: ConfigService<EnvironmentVariables, true>;

  protected override getTracker(req: Request): Promise<string> {
    // Unset means no proxy: the header would come from the client, so ignore it.
    const header = this.config.get('CLIENT_IP_HEADER', { infer: true });
    const ip = (header && req.get(header)) || req.ip;
    return super.getTracker({ ip });
  }
}
