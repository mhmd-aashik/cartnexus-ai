import { RequestMethod, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { AppConfig } from './config/app.config.js';

// Independent NestJS service with its own build and lifecycle; Keycloak owns authentication.

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  // Port comes from validated config (PORT env, default 4001).
  const configService = app.get(ConfigService<{ app: AppConfig }, true>);
  const { port } = configService.get('app', { infer: true });

  // Business routes live under /api/v1/; health stays unversioned for probes.
  app.setGlobalPrefix('api', {
    exclude: [{ path: 'health', method: RequestMethod.GET }],
  });
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // Drain in-flight requests and close resources on SIGTERM/SIGINT.
  app.enableShutdownHooks();

  await app.listen(port);
}

await bootstrap();
