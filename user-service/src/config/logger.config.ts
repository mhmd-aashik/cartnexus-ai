import type { IncomingMessage } from 'node:http';
import type { ConfigService } from '@nestjs/config';
import type { Params } from 'nestjs-pino';
import { stdTimeFunctions } from 'pino';
import type { Options } from 'pino-http';
import { getCorrelationId } from '../common/correlation-id/correlation-id.context.js';
import {
  resolveCorrelationId,
  type CorrelationRequest,
} from '../common/correlation-id/correlation-id.middleware.js';
import type { AppConfig } from './app.config.js';

const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'authorization',
  '*.authorization',
  'cookie',
  '*.cookie',
  'password',
  '*.password',
  '*.*.password',
  'token',
  '*.token',
  '*.*.token',
  'accessToken',
  '*.accessToken',
  'refreshToken',
  '*.refreshToken',
  'keycloakId',
  '*.keycloakId',
  'email',
  '*.email',
  'phone',
  '*.phone',
  'firstName',
  '*.firstName',
  'lastName',
  '*.lastName',
];

// Remove query strings and UUID segments so URLs never leak sensitive values.
function sanitizePath(url: string): string {
  const [path] = url.split(/[?#]/);
  return path.replace(
    /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi,
    '/:id',
  );
}

type RequestWithCorrelation = IncomingMessage & { correlationId?: string };

export function createLoggerParams(
  configService: ConfigService<{ app: AppConfig }, true>,
): Params {
  const { serviceName, logLevel } = configService.get('app', { infer: true });

  const pinoHttp: Options = {
    level: logLevel,
    base: { service: serviceName },
    timestamp: stdTimeFunctions.isoTime,
    formatters: {
      level: (label) => ({ level: label }),
    },
    // Reuse the correlation ID from the middleware; never generate a second request ID.
    genReqId: (req) =>
      resolveCorrelationId(req as unknown as CorrelationRequest),
    // Correlate application logs emitted during a request via AsyncLocalStorage.
    mixin: () => {
      const correlationId = getCorrelationId();
      return correlationId ? { correlationId } : {};
    },
    // Ensure the HTTP request log carries the correlation ID too.
    customProps: (req) => {
      const correlationId = (req as RequestWithCorrelation).correlationId;
      return correlationId ? { correlationId } : {};
    },
    redact: {
      paths: REDACT_PATHS,
      censor: '[REDACTED]',
    },
    // Bodies and headers are never logged; only method, sanitized path, status.
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          path: sanitizePath(req.url ?? ''),
        };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
    },
    customLogLevel: (_req, res, error) => {
      if (error || res.statusCode >= 500) {
        return 'error';
      }
      if (res.statusCode >= 400) {
        return 'warn';
      }
      return 'info';
    },
  };

  return { pinoHttp };
}
