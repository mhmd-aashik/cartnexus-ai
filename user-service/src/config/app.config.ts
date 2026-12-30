import { registerAs } from '@nestjs/config';
import { validateEnv, type LogLevel, type NodeEnv } from './env.validation.js';

// Typed `app` config; consumers read it via ConfigService instead of process.env.
export interface AppConfig {
  nodeEnv: NodeEnv;
  port: number;
  serviceName: string;
  databaseUrl: string;
  keycloakIssuer: string;
  keycloakAudience: string;
  keycloakJwksUrl: string;
  logLevel: LogLevel;
  throttleLimit: number;
  throttleTtlSeconds: number;
  telemetryEnabled: boolean;
}

export default registerAs('app', (): AppConfig => {
  const env = validateEnv(process.env);

  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    serviceName: env.SERVICE_NAME,
    databaseUrl: env.DATABASE_URL,
    keycloakIssuer: env.KEYCLOAK_ISSUER,
    keycloakAudience: env.KEYCLOAK_AUDIENCE,
    // Canonical issuer stays for `iss` checks; separate JWKS URL for container networks.
    keycloakJwksUrl:
      env.KEYCLOAK_JWKS_URL ??
      `${env.KEYCLOAK_ISSUER}/protocol/openid-connect/certs`,
    logLevel: env.LOG_LEVEL,
    throttleLimit: env.THROTTLE_LIMIT,
    throttleTtlSeconds: env.THROTTLE_TTL_SECONDS,
    telemetryEnabled: env.TELEMETRY_ENABLED,
  };
});
