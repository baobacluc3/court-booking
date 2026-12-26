import { Transform } from 'class-transformer';

/**
 * Trims and lowercases, so An@Example.com and an@example.com are one account.
 * Half a character (a lone surrogate) becomes U+FFFD: @IsEmail then refuses it,
 * where it would otherwise throw and the answer would be 500.
 */
export const NormalizeEmail = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value
          .trim()
          .toLowerCase()
          .replace(/\p{Surrogate}/gu, '\ufffd')
      : value,
  );
