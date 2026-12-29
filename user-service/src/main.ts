import { RequestMethod, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { AppConfig } from './config/app.config.js';

// The User Service is a completely independent NestJS application: it has its own
// package.json, lockfile, TypeScript config and build output, and it never imports
// code from another FreshCart service. That independence is what lets it be built,
// deployed, scaled and restarted on its own without coordinating a release with
// the rest of the platform.
//
// Authentication belongs to Keycloak, not to this service. Keycloak owns
// credentials, login and token issuance; the User Service will store grocery
// profile data (addresses, preferences) keyed by the Keycloak subject id and must
// never store passwords or issue tokens itself.

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  // Port comes from validated configuration (PORT env, default 4001), not from a
  // direct process.env read here, so the same validation covers startup and the
  // rest of the app.
  const configService = app.get(ConfigService<{ app: AppConfig }, true>);
  const { port } = configService.get('app', { infer: true });

  // Every business endpoint is served under /api. Versioning lives in the URI
  // (/api/v1/...) so a future breaking change can be published as /api/v2/ while
  // the existing customer and admin frontends keep working against v1.
  app.setGlobalPrefix('api', {
    // Health is infrastructure, not a business API: keep GET /health outside the
    // prefix and API versioning so probes and developers have one stable URL that
    // does not change when business APIs are versioned.
    exclude: [{ path: 'health', method: RequestMethod.GET }],
  });
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // Graceful shutdown: on SIGTERM/SIGINT Nest runs lifecycle hooks so in-flight
  // requests can finish and resources such as a future PostgreSQL pool can close
  // cleanly before the process exits.
  app.enableShutdownHooks();

  await app.listen(port);
}

await bootstrap();
