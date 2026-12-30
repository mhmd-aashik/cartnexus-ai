import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { runWithCorrelationId } from './correlation-id.context.js';

export const CORRELATION_ID_HEADER = 'x-correlation-id';
const SAFE_CORRELATION_ID = /^[A-Za-z0-9._:-]{1,128}$/;

export interface CorrelationRequest {
  headers: IncomingHttpHeaders;
  correlationId?: string;
}

// Shared by the middleware and pino-http genReqId so only one ID is ever created.
export function resolveCorrelationId(req: CorrelationRequest): string {
  if (req.correlationId) {
    return req.correlationId;
  }

  const incoming = req.headers[CORRELATION_ID_HEADER];
  const candidate = Array.isArray(incoming) ? incoming[0] : incoming;
  const correlationId =
    candidate && SAFE_CORRELATION_ID.test(candidate) ? candidate : randomUUID();

  req.correlationId = correlationId;
  return correlationId;
}

type RequestWithCorrelation = Request & { correlationId?: string };

@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: RequestWithCorrelation, res: Response, next: NextFunction): void {
    const correlationId = resolveCorrelationId(req);

    res.setHeader('X-Correlation-Id', correlationId);
    // Keep the store active for the rest of the request (controllers/services/repos).
    runWithCorrelationId(correlationId, () => next());
  }
}
