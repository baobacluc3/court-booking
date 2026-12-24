import { registerDecorator, type ValidationOptions } from 'class-validator';
import { isValidDateKey } from '../time/vietnam-time.js';

/** A real calendar date written as YYYY-MM-DD. */
export function IsDateKey(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string): void => {
    registerDecorator({
      name: 'isDateKey',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown): boolean =>
          typeof value === 'string' && isValidDateKey(value),
        defaultMessage: (): string =>
          `${propertyName} must be a real calendar date in YYYY-MM-DD format`,
      },
    });
  };
}
