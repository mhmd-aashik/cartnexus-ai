import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { AppConfig } from '../config/app.config.js';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: Pool;
  readonly db: NodePgDatabase;

  constructor(configService: ConfigService<{ app: AppConfig }, true>) {
    const { databaseUrl } = configService.get('app', { infer: true });
    this.pool = new Pool({
      connectionString: databaseUrl,
      connectionTimeoutMillis: 5000,
    });
    // Idle-client errors (e.g. DB restart) must not crash the process; readiness reports them.
    this.pool.on('error', (error: Error) => {
      this.logger.warn(`Database pool error: ${error.message}`);
    });
    this.db = drizzle(this.pool);
  }

  // Fail startup early if user_db is unreachable.
  async onModuleInit(): Promise<void> {
    try {
      await this.checkConnection();
      this.logger.log('Database connection established');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      this.logger.error(`Database connection failed: ${message}`);
      throw new Error(`Database connection failed: ${message}`);
    }
  }

  async checkConnection(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
