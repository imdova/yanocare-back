import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiException,
  apiErrorBody,
  apiErrors,
  type ApiErrorCode,
} from './api-error.js';

const codeByStatus: Partial<Record<number, ApiErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: 'validation_failed',
  [HttpStatus.NOT_FOUND]: 'not_found',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'file_too_large',
  [HttpStatus.TOO_MANY_REQUESTS]: 'too_many_requests',
};

/** Gives every failure the same body, and never leaks internal details to the client. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof ApiException) {
      response.status(exception.getStatus()).json(exception.getResponse());
      return;
    }

    const code = this.codeFor(exception);
    if (code === 'internal_error') {
      this.logger.error(
        'Unexpected error',
        exception instanceof Error ? exception.stack : String(exception),
      );
    }
    response
      .status(apiErrors[code].status)
      .json(apiErrorBody(code, this.fieldsOf(exception)));
  }

  private codeFor(exception: unknown): ApiErrorCode {
    if (!(exception instanceof HttpException)) return 'internal_error';
    return codeByStatus[exception.getStatus()] ?? 'internal_error';
  }

  /** Validation messages look like "mobile: Invalid input". Only the field name is public. */
  private fieldsOf(exception: unknown): string[] {
    if (!(exception instanceof HttpException)) return [];
    const body = exception.getResponse();
    if (typeof body === 'string' || !('message' in body)) return [];
    const messages = body.message;
    if (!Array.isArray(messages)) return [];
    const fields = messages
      .map((message) => /^([\w.]+):/.exec(String(message))?.[1])
      .filter((field): field is string => Boolean(field));
    return [...new Set(fields)];
  }
}
