import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AuthModule } from './auth/auth.module.js';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter.js';
import type { AppConfig } from './config/app.config.js';
import appConfig from './config/app.config.js';
import { validateEnv } from './config/env.validation.js';
import { createLoggerParams } from './config/logger.config.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { TracingShutdownService } from './telemetry/tracing-shutdown.service.js';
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
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<{ app: AppConfig }, true>) =>
        createLoggerParams(configService),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<{ app: AppConfig }, true>) => {
        const { throttleLimit, throttleTtlSeconds } = configService.get('app', {
          infer: true,
        });
        return {
          throttlers: [
            { limit: throttleLimit, ttl: throttleTtlSeconds * 1000 },
          ],
          errorMessage: 'Too many requests. Please try again later.',
        };
      },
    }),
    AuthModule,
    DatabaseModule,
    HealthModule,
    UsersModule,
  ],
  providers: [
    // Single global error handler: standardized responses + one server-side error log.
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    // Per-IP in-memory rate limiting (uses req.ip; never trusts X-Forwarded-For).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Flush OpenTelemetry spans when Nest shuts down gracefully.
    TracingShutdownService,
  ],
})
export class AppModule {}
