import { Injectable } from '@nestjs/common';
import { count, desc, eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service.js';
import {
  users,
  type NewUser,
  type User,
} from '../database/schema/users.schema.js';
import { traceOperation } from '../telemetry/tracing.js';
import type {
  PaginatedUsers,
  PaginationParams,
  UpdateUserInput,
  UserRepository,
} from './user.repository.js';

@Injectable()
export class DrizzleUserRepository implements UserRepository {
  constructor(private readonly database: DatabaseService) {}

  async create(input: NewUser): Promise<User> {
    return traceOperation('UserRepository.create', async () => {
      const [user] = await this.database.db
        .insert(users)
        .values(input)
        .returning();

      if (!user) {
        throw new Error('Failed to create user');
      }

      return user;
    });
  }

  async findById(id: string): Promise<User | null> {
    return traceOperation('UserRepository.findById', async () => {
      const [user] = await this.database.db
        .select()
        .from(users)
        .where(eq(users.id, id))
        .limit(1);

      return user ?? null;
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return traceOperation('UserRepository.findByEmail', async () => {
      const [user] = await this.database.db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      return user ?? null;
    });
  }

  async findByKeycloakId(keycloakId: string): Promise<User | null> {
    return traceOperation('UserRepository.findByKeycloakId', async () => {
      const [user] = await this.database.db
        .select()
        .from(users)
        .where(eq(users.keycloakId, keycloakId))
        .limit(1);

      return user ?? null;
    });
  }

  async findAll(pagination: PaginationParams): Promise<PaginatedUsers> {
    return traceOperation('UserRepository.findAll', async () => {
      const { page, pageSize } = pagination;
      const offset = (page - 1) * pageSize;

      const [items, totals] = await Promise.all([
        this.database.db
          .select()
          .from(users)
          .orderBy(desc(users.createdAt))
          .limit(pageSize)
          .offset(offset),
        this.database.db.select({ total: count() }).from(users),
      ]);

      return { items, total: totals[0]?.total ?? 0, page, pageSize };
    });
  }

  async update(id: string, input: UpdateUserInput): Promise<User | null> {
    return traceOperation('UserRepository.update', async () => {
      const [user] = await this.database.db
        .update(users)
        .set({ ...input, updatedAt: new Date() })
        .where(eq(users.id, id))
        .returning();

      return user ?? null;
    });
  }

  async delete(id: string): Promise<boolean> {
    return traceOperation('UserRepository.delete', async () => {
      const deleted = await this.database.db
        .delete(users)
        .where(eq(users.id, id))
        .returning({ id: users.id });

      return deleted.length > 0;
    });
  }
}
