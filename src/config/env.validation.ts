import 'reflect-metadata';
import { plainToInstance, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export class EnvironmentVariables {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: 'development' | 'test' | 'production';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number;

  @Matches(/^postgres(ql)?:\/\/.+/, {
    message: 'DATABASE_URL must be a postgres:// connection string',
  })
  DATABASE_URL: string;

  @Matches(/^rediss?:\/\/.+/, {
    message: 'REDIS_URL must be a redis:// connection string',
  })
  REDIS_URL: string;

  /** Signs access tokens. Anyone who knows it can log in as any user. */
  @IsString()
  @MinLength(32)
  JWT_SECRET: string;

  /** Shared with the payment gateway. Anyone who knows it can confirm bookings. */
  @IsString()
  @MinLength(32)
  PAYMENT_WEBHOOK_SECRET: string;

  /**
   * Header in which the proxy puts the client IP, for the rate limit.
   * Set it only behind a proxy that always overwrites this header.
   */
  @IsOptional()
  @Matches(/^[a-z0-9-]+$/i, {
    message: 'CLIENT_IP_HEADER must be a header name',
  })
  CLIENT_IP_HEADER?: string;
}

/** Throws when a variable is missing or wrong, so the app does not start. */
export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const env = plainToInstance(EnvironmentVariables, config);
  const errors = validateSync(env);

  if (errors.length > 0) {
    // Only constraint messages: values may contain passwords.
    const messages = errors.flatMap((error) =>
      Object.values(error.constraints ?? {}),
    );
    throw new Error(`Invalid environment variables: ${messages.join('; ')}`);
  }
  return env;
}
