import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

export interface ErrorBody {
  code: string;
  message: string;
  details: unknown[];
}

/** Turns every error into { code, message, details }. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      response.status(status).json(this.fromHttpException(exception, status));
      return;
    }

    // Unknown error: log it, but send nothing about it to the client.
    // Only message and stack: a database error also carries query parameters.
    const error =
      exception instanceof Error ? exception : new Error(String(exception));
    this.logger.error(error.message, error.stack);
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
      details: [],
    } satisfies ErrorBody);
  }

  private fromHttpException(
    exception: HttpException,
    status: number,
  ): ErrorBody {
    const raw = exception.getResponse();
    const body = (typeof raw === 'string' ? { message: raw } : raw) as {
      code?: string;
      message?: string | string[];
      details?: unknown;
    };

    // ValidationPipe puts the list of failed rules in `message`.
    if (Array.isArray(body.message)) {
      return {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: body.message,
      };
    }

    return {
      // Business errors pass their own code, for example SLOT_TAKEN.
      code: body.code ?? HttpStatus[status] ?? 'ERROR',
      message: body.message ?? exception.message,
      details: Array.isArray(body.details) ? body.details : [],
    };
  }
}
