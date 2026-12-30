import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator.js';
import type { AppConfig } from '../config/app.config.js';

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
}

// Infrastructure probe: stable across API versions, outside the global prefix and versioning.
@ApiTags('health')
@Public()
@SkipThrottle()
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly configService: ConfigService<{ app: AppConfig }, true>,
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
}
