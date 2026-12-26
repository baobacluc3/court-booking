import {
  Body,
  Controller,
  Cookies,
  HttpCode,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../common/decorators/public.decorator.js';
import { UserResponseDto } from '../users/dto/user-response.dto.js';
import { AuthService } from './auth.service.js';
import { ClientIpThrottlerGuard } from './client-ip-throttler.guard.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import {
  clearTokenCookies,
  REFRESH_TOKEN_COOKIE,
  setTokenCookies,
} from './token-cookies.js';

/** Both tokens travel in httpOnly cookies, never in a response body. */
@ApiTags('auth')
@Public()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @UseGuards(ClientIpThrottlerGuard)
  @ApiCreatedResponse({ type: UserResponseDto })
  async register(@Body() dto: RegisterDto): Promise<UserResponseDto> {
    return UserResponseDto.from(await this.auth.register(dto));
  }

  @Post('login')
  @HttpCode(204)
  @UseGuards(ClientIpThrottlerGuard)
  @ApiNoContentResponse({ description: 'Sets the cookies of the login' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    setTokenCookies(res, await this.auth.login(dto));
  }

  @Post('refresh')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Replaces both cookies' })
  async refresh(
    @Cookies(REFRESH_TOKEN_COOKIE) token: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    // A failed refresh leaves the cookies alone. Its answer may arrive late and
    // would delete the cookies of a login that was made meanwhile.
    setTokenCookies(res, await this.auth.refresh(token ?? ''));
  }

  @Post('logout')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Removes both cookies' })
  async logout(
    @Cookies(REFRESH_TOKEN_COOKIE) token: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(token ?? '');
    clearTokenCookies(res);
  }
}
