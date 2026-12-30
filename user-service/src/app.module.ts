import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { AuthModule } from './auth/auth.module.js';
import { CorrelationIdMiddleware } from './common/correlation-id/correlation-id.middleware.js';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter.js';
import type { AppConfig } from './config/app.config.js';
import appConfig from './config/app.config.js';
import { validateEnv } from './config/env.validation.js';
import { createLoggerParams } from './config/logger.config.js';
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
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<{ app: AppConfig }, true>) =>
        createLoggerParams(configService),
    }),
    AuthModule,
    DatabaseModule,
    HealthModule,
    UsersModule,
  ],
  providers: [
    // Single global error handler: standardized responses + one server-side error log.
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Runs before guards so auth/RBAC error responses also carry the correlation ID.
    consumer.apply(CorrelationIdMiddleware).forRoutes('{*splat}');
  }
}
