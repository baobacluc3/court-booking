import { Transform } from 'class-transformer';

/** Trims and lowercases, so An@Example.com and an@example.com are one account. */
export const NormalizeEmail = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );
