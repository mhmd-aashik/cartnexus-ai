import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module.js';
import appConfig from './config/app.config.js';
import { validateEnv } from './config/env.validation.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { UsersModule } from './users/users.module.js';

// Each service owns its config; ConfigModule validates and caches env vars and fails
// startup on invalid values. Docker/Kubernetes inject env vars; `.env` is local-only.
@Module({
  imports: [
    ConfigModule.forRoot({
      // Available to every module without re-importing ConfigModule.
      isGlobal: true,
      // Process and cache env values once.
      cache: true,
      // Fail startup on invalid variables.
      validate: validateEnv,
      // Typed `app` config namespace.
      load: [appConfig],
    }),
    AuthModule,
    DatabaseModule,
    HealthModule,
    UsersModule,
  ],
})
export class AppModule {}
