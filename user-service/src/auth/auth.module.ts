import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { JwtVerifierService } from './jwt-verifier.service.js';
import { RolesGuard } from './roles.guard.js';

@Module({
  providers: [
    JwtVerifierService,
    // Order matters: authenticate first, then authorize by @Roles().
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [JwtVerifierService],
})
export class AuthModule {}
