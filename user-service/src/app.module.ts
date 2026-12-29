import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import appConfig from './config/app.config.js';
import { validateEnv } from './config/env.validation.js';
import { HealthModule } from './health/health.module.js';

// Each FreshCart microservice owns its own configuration because each service is
// an independent application: it has its own environment, defaults and deployment
// lifecycle. A shared configuration module would couple deployments so that
// changing one service's variables could affect another.
//
// Configuration is centralized here rather than read with scattered process.env
// lookups: ConfigModule loads the .env file once, validates it, caches it, and
// makes typed values available through DI. Scattered lookups are unvalidated,
// untestable, hard to discover, and impossible to type-check.
//
// Any invalid value throws while the module is initialized, so the process exits
// during startup and never serves traffic with a broken port or unknown NODE_ENV.
//
// Docker and Kubernetes inject these values as environment variables (Compose
// `environment:`, Kubernetes `env:`/ConfigMaps). Because the app reads them via
// ConfigModule with built-in defaults, the same image runs unchanged in every
// environment; `.env` files are for local development only and are never committed.
@Module({
  imports: [
    ConfigModule.forRoot({
      // Global: every feature module can inject ConfigService without importing
      // ConfigModule again.
      isGlobal: true,
      // Cache parsed/validated values instead of re-reading the environment on
      // every ConfigService.get call.
      cache: true,
      // Fail fast during startup if any supported variable is invalid.
      validate: validateEnv,
      // Typed application configuration under the `app` namespace.
      load: [appConfig],
    }),
    HealthModule,
  ],
})
export class AppModule {}
