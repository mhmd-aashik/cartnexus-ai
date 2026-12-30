import {
  context,
  propagation,
  SpanKind,
  SpanStatusCode,
  trace,
  type Span,
} from '@opentelemetry/api';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { NodeSDK } from '@opentelemetry/sdk-node';
import {
  ConsoleSpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-node';
import type { NextFunction, Request, Response } from 'express';

const SERVICE_NAME = 'user-service';

let sdk: NodeSDK | undefined;
let tracingEnabled = false;

export function isTracingEnabled(): boolean {
  return tracingEnabled;
}

export function initializeTracing(enabled: boolean): void {
  if (!enabled || sdk) {
    return;
  }

  sdk = new NodeSDK({
    resource: resourceFromAttributes({ 'service.name': SERVICE_NAME }),
    // Console exporter is for local development; a collector will replace it later.
    spanProcessors: [new SimpleSpanProcessor(new ConsoleSpanExporter())],
  });
  sdk.start();
  tracingEnabled = true;
}

export async function shutdownTracing(): Promise<void> {
  if (!sdk) {
    return;
  }

  try {
    await sdk.shutdown();
  } finally {
    sdk = undefined;
    tracingEnabled = false;
  }
}

function sanitizePath(path: string): string {
  return path
    .split(/[?#]/)[0]
    .replace(
      /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi,
      '/:id',
    );
}

function recordSanitizedException(span: Span, error: unknown): void {
  const type = error instanceof Error && error.name ? error.name : 'Error';
  span.addEvent('exception', {
    'exception.type': type,
    // Never record raw messages/stacks: they may hold tokens, PII or SQL params.
    'exception.message': 'Redacted error',
  });
}

export function recordSanitizedExceptionOnActiveSpan(error: unknown): void {
  const span = trace.getActiveSpan();
  if (span) {
    recordSanitizedException(span, error);
  }
}

// Manual HTTP instrumentation: extracts W3C traceparent and creates a SERVER span.
export function createHttpTracingMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!tracingEnabled) {
      next();
      return;
    }

    const tracer = trace.getTracer(SERVICE_NAME);
    const parentContext = propagation.extract(context.active(), req.headers);
    const path = sanitizePath(req.path);
    const span = tracer.startSpan(
      `HTTP ${req.method} ${path}`,
      {
        kind: SpanKind.SERVER,
        attributes: {
          'http.request.method': req.method,
          'url.path': path,
          'operation.name': `HTTP ${req.method} ${path}`,
        },
      },
      parentContext,
    );
    const startedAt = performance.now();
    let ended = false;

    const finish = (): void => {
      if (ended) {
        return;
      }
      ended = true;
      const durationMs =
        Math.round((performance.now() - startedAt) * 100) / 100;
      span.setAttribute('http.response.status_code', res.statusCode);
      span.setAttribute('duration_ms', durationMs);
      if (res.statusCode >= 500) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: `HTTP ${res.statusCode}`,
        });
      }
      span.end();
    };

    res.once('finish', finish);
    res.once('close', finish);

    context.with(trace.setSpan(parentContext, span), () => next());
  };
}

// Child span helper for service/repository operations; never records inputs/outputs.
export async function traceOperation<T>(
  operationName: string,
  fn: () => Promise<T>,
): Promise<T> {
  if (!tracingEnabled) {
    return fn();
  }

  const tracer = trace.getTracer(SERVICE_NAME);
  return tracer.startActiveSpan(
    operationName,
    { attributes: { 'operation.name': operationName } },
    async (span) => {
      try {
        const result = await fn();
        span.setStatus({ code: SpanStatusCode.OK });
        return result;
      } catch (error) {
        recordSanitizedException(span, error);
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error instanceof Error && error.name ? error.name : 'Error',
        });
        throw error;
      } finally {
        span.end();
      }
    },
  );
}
