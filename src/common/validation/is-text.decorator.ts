import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';

/** Trimmed, non-empty text of at most `max` characters. */
export const IsText = (max: number) =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
    IsString(),
    Length(1, max),
    // PostgreSQL text cannot hold the NUL character.
    Matches(/^\P{Cc}*$/u, {
      message: '$property must not contain control characters',
    }),
  );
