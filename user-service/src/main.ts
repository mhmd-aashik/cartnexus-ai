import { RequestMethod, ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import type { AppConfig } from './config/app.config.js';
import { setupSwagger } from './config/swagger.config.js';

// Independent NestJS service with its own build and lifecycle; Keycloak owns authentication.

async function bootstrap(): Promise<void> {
  // Buffer startup logs until Pino replaces Nest's default logger.
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  // Port comes from validated config (PORT env, default 4001).
  const configService = app.get(ConfigService<{ app: AppConfig }, true>);
  const { port, nodeEnv } = configService.get('app', { infer: true });

  // Business routes live under /api/v1/; health stays unversioned for probes.
  app.setGlobalPrefix('api', {
    exclude: [{ path: 'health', method: RequestMethod.GET }],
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
