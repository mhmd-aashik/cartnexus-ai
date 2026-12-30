import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { JwtVerifierService } from './jwt-verifier.service.js';

@Module({
  providers: [
    JwtVerifierService,
    // Global guard: every route requires a bearer token unless marked @Public().
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
  exports: [JwtVerifierService],
})
export class AuthModule {}
