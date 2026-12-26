import type { IncomingHttpHeaders } from 'node:http';
import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '../../users/role.enum.js';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

export interface AccessTokenPayload {
  sub: string;
  role: Role;
}

export const ACCESS_TOKEN_COOKIE = 'access_token';

/**
 * The web app sends the token in a cookie. Scripts and tests may send it as
 * "Authorization: Bearer <token>" instead, and then the cookie is ignored.
 */
function readAccessToken(headers: IncomingHttpHeaders): string | undefined {
  if (headers.authorization !== undefined) {
    const [scheme, token] = headers.authorization.split(' ');
    return scheme === 'Bearer' ? token : undefined;
  }
  const prefix = `${ACCESS_TOKEN_COOKIE}=`;
  return headers.cookie
    ?.split('; ')
    .find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length);
}

/** Global guard: every route needs a valid access token unless it is @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = readAccessToken(request.headers);
    if (!token) {
      throw new UnauthorizedException();
    }

    try {
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
      request.user = { id: payload.sub, role: payload.role };
      return true;
    } catch {
      // Expired, wrong signature or malformed: the client gets the same answer.
      throw new UnauthorizedException();
    }
  }
}
