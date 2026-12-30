import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthCheckService, type HealthCheckResult } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator.js';
import type { AppConfig } from '../config/app.config.js';
import { DatabaseHealthIndicator } from './database-health.indicator.js';

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
}

// Public, unversioned probes outside /api and excluded from throttling.
@ApiTags('health')
@Public()
@SkipThrottle()
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly configService: ConfigService<{ app: AppConfig }, true>,
    private readonly healthCheckService: HealthCheckService,
    private readonly databaseHealthIndicator: DatabaseHealthIndicator,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Service health check' })
  @ApiOkResponse({
    description: 'Service is healthy.',
    schema: {
      example: {
        status: 'ok',
        service: 'user-service',
        timestamp: '2026-12-30T11:25:00.000Z',
      },
    },
  })
  check(): HealthResponse {
    const { serviceName } = this.configService.get('app', { infer: true });

    return {
      status: 'ok',
      service: serviceName,
      timestamp: new Date().toISOString(),
    };
  }

  @Get('live')
  @ApiOperation({ summary: 'Liveness probe (no external dependencies)' })
  @ApiOkResponse({ description: 'Process is alive.' })
  live(): Promise<HealthCheckResult> {
    return this.healthCheckService.check([]);
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe (includes PostgreSQL SELECT 1)' })
  @ApiOkResponse({ description: 'Service and database are ready.' })
  @ApiServiceUnavailableResponse({ description: 'Database is unavailable.' })
  ready(): Promise<HealthCheckResult> {
    return this.healthCheckService.check([
      () => this.databaseHealthIndicator.check(),
    ]);
  }
}
