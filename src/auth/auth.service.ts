import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { argon2id, hash, verify } from 'argon2';
import { type EntityManager, IsNull, MoreThan, Repository } from 'typeorm';
import type { AccessTokenPayload } from '../common/guards/jwt-auth.guard.js';
import { User } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { TokenPairDto } from './dto/token-pair.dto.js';
import { RefreshToken } from './refresh-token.entity.js';

const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  /** Verified when the email is unknown, so that login takes as long either way. */
  private readonly dummyHash = hash(randomBytes(16), { type: argon2id });

  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    @InjectRepository(RefreshToken)
    private readonly refreshTokens: Repository<RefreshToken>,
  ) {}

  async register(dto: RegisterDto): Promise<User> {
    return this.users.create({
      email: dto.email,
      fullName: dto.fullName,
      passwordHash: await hash(dto.password, { type: argon2id }),
    });
  }

  async login(dto: LoginDto): Promise<TokenPairDto> {
    const user = await this.users.findByEmail(dto.email);
    const passwordHash = user?.passwordHash ?? (await this.dummyHash);
    const passwordMatches = await verify(passwordHash, dto.password);

    if (!user || !passwordMatches) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect',
      });
    }
    return this.issueTokens(this.refreshTokens.manager, user, randomUUID());
  }

  /** Swaps a refresh token for a new pair. Each token works once. */
  async refresh(refreshToken: string): Promise<TokenPairDto> {
    const tokens = await this.withLockedToken(
      refreshToken,
      async (manager, stored, user) => {
        const { affected } = await manager.update(
          RefreshToken,
          {
            id: stored.id,
            revokedAt: IsNull(),
            expiresAt: MoreThan(new Date()),
          },
          { revokedAt: new Date() },
        );
        if (affected === 1) {
          return this.issueTokens(manager, user, stored.familyId);
        }
        // Used before, so someone else may hold a copy: end the whole login.
        await this.revokeFamily(manager, stored.familyId);
        return null;
      },
    );

    // Thrown after the transaction: inside it, the revocation would roll back.
    if (!tokens) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token is invalid or expired',
      });
    }
    return tokens;
  }

  /** Ends the login this token belongs to. An unknown token is not an error. */
  async logout(refreshToken: string): Promise<void> {
    await this.withLockedToken(refreshToken, (manager, stored) =>
      this.revokeFamily(manager, stored.familyId),
    );
  }

  /**
   * Runs `work` in a transaction that holds a lock on the token's user.
   * Refresh and logout of one user therefore run one after another. Without the
   * lock, revoking a family could miss a token that is being added right then.
   */
  private withLockedToken<T>(
    refreshToken: string,
    work: (
      manager: EntityManager,
      stored: RefreshToken,
      user: User,
    ) => Promise<T>,
  ): Promise<T | null> {
    return this.refreshTokens.manager.transaction(async (manager) => {
      const stored = await manager.findOneBy(RefreshToken, {
        tokenHash: this.hashToken(refreshToken),
      });
      if (!stored) {
        return null;
      }
      const user = await manager.findOneOrFail(User, {
        where: { id: stored.userId },
        lock: { mode: 'pessimistic_write' },
      });
      return work(manager, stored, user);
    });
  }

  private async issueTokens(
    manager: EntityManager,
    user: User,
    familyId: string,
  ): Promise<TokenPairDto> {
    const refreshToken = randomBytes(32).toString('base64url');
    await manager.insert(RefreshToken, {
      userId: user.id,
      familyId,
      tokenHash: this.hashToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    });

    const payload: AccessTokenPayload = { sub: user.id, role: user.role };
    return { accessToken: await this.jwt.signAsync(payload), refreshToken };
  }

  private async revokeFamily(
    manager: EntityManager,
    familyId: string,
  ): Promise<void> {
    await manager.update(
      RefreshToken,
      { familyId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
