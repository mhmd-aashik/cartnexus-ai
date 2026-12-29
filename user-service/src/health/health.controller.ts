import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/app.config.js';

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
}

// Infrastructure health endpoint. It is intentionally separate from versioned
// business APIs: load balancers, container health checks and Kong have to know
// whether the process is alive without depending on /api/v1/ contracts, and this
// route stays stable across API versions.
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly configService: ConfigService<{ app: AppConfig }, true>,
  ) {}

  @Get()
  check(): HealthResponse {
    const { serviceName } = this.configService.get('app', { infer: true });

    return {
      status: 'ok',
      service: serviceName,
      timestamp: new Date().toISOString(),
    };
  }
}
