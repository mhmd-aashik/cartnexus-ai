import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';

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
  @Get()
  check(): HealthResponse {
    return {
      status: 'ok',
      service: 'user-service',
      timestamp: new Date().toISOString(),
    };
  }
}
