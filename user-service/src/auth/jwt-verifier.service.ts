import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { AppConfig } from '../config/app.config.js';
import type { AuthenticatedUser } from './authenticated-user.interface.js';

const KEYCLOAK_ALGORITHMS = ['RS256'] as const;

@Injectable()
export class JwtVerifierService {
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;
  private readonly issuer: string;
  private readonly audience: string;

  constructor(configService: ConfigService<{ app: AppConfig }, true>) {
    const { keycloakIssuer, keycloakAudience } = configService.get('app', {
      infer: true,
    });

    this.issuer = keycloakIssuer;
    this.audience = keycloakAudience;
    // Remote JWKS resolver caches keys and refreshes them on rotation.
    this.jwks = createRemoteJWKSet(
      new URL(`${this.issuer}/protocol/openid-connect/certs`),
    );
  }

  async verify(token: string): Promise<AuthenticatedUser> {
    const { payload } = await jwtVerify(token, this.jwks, {
      issuer: this.issuer,
      audience: this.audience,
      algorithms: [...KEYCLOAK_ALGORITHMS],
      requiredClaims: ['exp', 'sub', 'iss', 'aud'],
    });

    if (typeof payload.sub !== 'string' || payload.sub === '') {
      throw new Error('Token is missing the sub claim.');
    }

    const realmAccess = payload.realm_access as { roles?: unknown } | undefined;
    const roles = Array.isArray(realmAccess?.roles)
      ? realmAccess.roles.filter(
          (role): role is string => typeof role === 'string',
        )
      : [];

    return {
      sub: payload.sub,
      username:
        typeof payload.preferred_username === 'string'
          ? payload.preferred_username
          : undefined,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      roles,
    };
  }
}
