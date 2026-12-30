import { STATUS_CODES } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { getCorrelationId } from '../correlation-id/correlation-id.context.js';
import { recordSanitizedExceptionOnActiveSpan } from '../../telemetry/tracing.js';

const GENERIC_INTERNAL_MESSAGE = 'Internal server error';

interface StandardErrorResponse {
  statusCode: number;
  error: string;
  message: string | string[];
  timestamp: string;
  path: string;
  correlationId: string;
}

type RequestWithCorrelation = Request & { correlationId?: string };

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<RequestWithCorrelation>();

    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const isInternal = statusCode >= HttpStatus.INTERNAL_SERVER_ERROR;
    const httpError =
      exception instanceof HttpException ? exception.getResponse() : undefined;

    // Preserve Terminus health-check 503 payloads (status/info/error/details).
    if (isInternal && this.isHealthCheckResponse(httpError)) {
      response.status(statusCode).json(httpError);
      return;
    }

    const details =
      typeof httpError === 'object' && httpError !== null
        ? (httpError as { error?: unknown; message?: unknown })
        : undefined;

    const message = isInternal
      ? GENERIC_INTERNAL_MESSAGE
      : this.resolveMessage(httpError, exception);

    if (isInternal) {
      // Sanitized root-cause summary server-side only; never SQL/params/PII.
      recordSanitizedExceptionOnActiveSpan(exception);
      this.logger.error(
        `Unhandled exception on ${request.method} ${request.path}: ${this.summarizeException(exception)}`,
      );
    }

    const body: StandardErrorResponse = {
      statusCode,
      error: this.resolveErrorLabel(details?.error, statusCode),
      message,
      timestamp: new Date().toISOString(),
      path: request.path,
      correlationId: getCorrelationId() ?? request.correlationId ?? '',
    };

    response.status(statusCode).json(body);
  }

  private isHealthCheckResponse(
    value: string | object | undefined,
  ): value is object {
    return (
      typeof value === 'object' &&
      value !== null &&
      'status' in value &&
      'info' in value &&
      'error' in value &&
      'details' in value
    );
  }

  private resolveErrorLabel(value: unknown, statusCode: number): string {
    if (typeof value === 'string' && value.trim() !== '') {
      return value;
    }
    return STATUS_CODES[statusCode] ?? 'Error';
  }

  // Preserves Nest HttpException messages, including DTO validation arrays.
  private resolveMessage(
    httpError: string | object | undefined,
    exception: unknown,
  ): string | string[] {
    if (typeof httpError === 'string') {
      return httpError;
    }

    if (typeof httpError === 'object' && httpError !== null) {
      const { message } = httpError as { message?: unknown };
      if (typeof message === 'string') {
        return message;
      }
      if (
        Array.isArray(message) &&
        message.every((item) => typeof item === 'string')
      ) {
        return message;
      }
    }

    if (exception instanceof Error) {
      return exception.message;
    }

    return 'Request failed';
  }

  private summarizeException(exception: unknown): string {
    if (!(exception instanceof Error)) {
      return 'Unknown error';
    }

    // Drizzle wraps driver errors; prefer the underlying cause over the SQL wrapper.
    const cause = (exception as { cause?: unknown }).cause;
    const root = cause instanceof Error ? cause : exception;
    const codeValue = (root as { code?: unknown }).code;
    const code = typeof codeValue === 'string' ? ` [${codeValue}]` : '';
    return `${root.name}${code}: ${root.message}`;
  }
}
