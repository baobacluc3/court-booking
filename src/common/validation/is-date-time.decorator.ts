import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsDate, isISO8601 } from 'class-validator';

// The offset is required: without it, the time would depend on the server.
const DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/** Turns text like 2026-12-25T10:00:00+07:00 into a Date. */
export const IsDateTime = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' &&
      DATE_TIME.test(value) &&
      // Refuses 30 February. `new Date()` would turn it into 2 March.
      isISO8601(value, { strict: true })
        ? new Date(value)
        : value,
    ),
    IsDate({
      message:
        '$property must be a date and time with an offset, like 2026-12-25T10:00:00+07:00',
    }),
  );
