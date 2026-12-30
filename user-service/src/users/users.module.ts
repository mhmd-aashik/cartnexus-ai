import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { DrizzleUserRepository } from './drizzle-user.repository.js';
import { USER_REPOSITORY } from './user.repository.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [DatabaseModule],
  providers: [
    { provide: USER_REPOSITORY, useClass: DrizzleUserRepository },
    UsersService,
  ],
  exports: [USER_REPOSITORY, UsersService],
})
export class UsersModule {}
