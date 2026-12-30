import { RequestMethod, ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { CorrelationIdMiddleware } from './common/correlation-id/correlation-id.middleware.js';
import type { AppConfig } from './config/app.config.js';
import { validateEnv } from './config/env.validation.js';
import {
  createHelmetOptions,
  REQUEST_BODY_LIMIT,
} from './config/security.config.js';
import { setupSwagger } from './config/swagger.config.js';
import {
  createHttpTracingMiddleware,
  initializeTracing,
} from './telemetry/tracing.js';

// Independent NestJS service with its own build and lifecycle; Keycloak owns authentication.

async function bootstrap(): Promise<void> {
  // Start OpenTelemetry before Nest bootstrap so spans cover the whole request lifecycle.
  initializeTracing(validateEnv(process.env).TELEMETRY_ENABLED);

  // Buffer startup logs until Pino replaces Nest's default logger.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));

  // Port comes from validated config (PORT env, default 4001).
  const configService = app.get(ConfigService<{ app: AppConfig }, true>);
  const { port, nodeEnv } = configService.get('app', { infer: true });

  // Correlation ID first: covers body-limit errors, pino-http logs, guards and routes.
  const correlationMiddleware = new CorrelationIdMiddleware();
  app.use((req: Request, res: Response, next: NextFunction) =>
    correlationMiddleware.use(req, res, next),
  );

  // HTTP span wraps the rest of the request; no-op when telemetry is disabled.
  app.use(createHttpTracingMiddleware());

  // Security headers (CSP relaxed in dev for Swagger) and small request body limit.
  app.use(helmet(createHelmetOptions(nodeEnv)));
  app.useBodyParser('json', { limit: REQUEST_BODY_LIMIT });
  app.useBodyParser('urlencoded', {
    limit: REQUEST_BODY_LIMIT,
    extended: true,
  });

  // Business routes live under /api/v1/; health probes stay unversioned and unprefixed.
  app.setGlobalPrefix('api', {
    exclude: [
      { path: 'health', method: RequestMethod.GET },
      { path: 'health/live', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
    ],
  });
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // Validate and transform request payloads; unknown fields are rejected.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Swagger UI/JSON are registered only when NODE_ENV=development.
  setupSwagger(app, nodeEnv);

  // Drain in-flight requests and close resources on SIGTERM/SIGINT.
  app.enableShutdownHooks();

  await app.listen(port);
}

await bootstrap();
