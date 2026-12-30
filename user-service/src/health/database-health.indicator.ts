import { Injectable } from '@nestjs/common';
import {
  HealthIndicatorService,
  type HealthIndicatorResult,
} from '@nestjs/terminus';
import { DatabaseService } from '../database/database.service.js';

const DATABASE_CHECK_TIMEOUT_MS = 2000;

@Injectable()
export class DatabaseHealthIndicator {
  constructor(
    private readonly healthIndicatorService: HealthIndicatorService,
    private readonly databaseService: DatabaseService,
  ) {}

  async check(): Promise<HealthIndicatorResult<'database'>> {
    return this.healthIndicatorService
      .check('database')
      .attempt(async () => {
        try {
          await this.databaseService.checkConnection();
        } catch {
          // Sanitized message: never expose connection details or credentials.
          throw new Error('Database check failed');
        }
      })
      .withTimeout(DATABASE_CHECK_TIMEOUT_MS);
  }
}
