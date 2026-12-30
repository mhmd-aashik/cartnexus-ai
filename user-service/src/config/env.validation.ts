// Validates and normalizes env at startup; invalid values abort the process before it listens.

export const NODE_ENV_VALUES = ['development', 'production', 'test'] as const;
export type NodeEnv = (typeof NODE_ENV_VALUES)[number];

export const LOG_LEVELS = [
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface EnvironmentVariables {
  NODE_ENV: NodeEnv;
  PORT: number;
  SERVICE_NAME: string;
  DATABASE_URL: string;
  KEYCLOAK_ISSUER: string;
  KEYCLOAK_AUDIENCE: string;
  KEYCLOAK_JWKS_URL?: string;
  LOG_LEVEL: LogLevel;
  THROTTLE_LIMIT: number;
  THROTTLE_TTL_SECONDS: number;
  TELEMETRY_ENABLED: boolean;
}

const DEFAULT_NODE_ENV: NodeEnv = 'development';
const DEFAULT_PORT = 4001;
const DEFAULT_SERVICE_NAME = 'user-service';
const DEFAULT_LOG_LEVEL: LogLevel = 'info';
const DEFAULT_THROTTLE_LIMIT = 100;
const DEFAULT_THROTTLE_TTL_SECONDS = 60;
const DEFAULT_TELEMETRY_ENABLED = false;

function formatValue(value: unknown): string {
  return typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
    ? String(value)
    : typeof value;
}

function parseNodeEnv(value: unknown): NodeEnv {
  if (value === undefined) {
    return DEFAULT_NODE_ENV;
  }

  if (
    typeof value !== 'string' ||
    !NODE_ENV_VALUES.includes(value as NodeEnv)
  ) {
    throw new Error(
      `Invalid NODE_ENV "${formatValue(value)}". Expected one of: ${NODE_ENV_VALUES.join(', ')}.`,
    );
  }

  return value as NodeEnv;
}

function parsePort(value: unknown): number {
  if (value === undefined) {
    return DEFAULT_PORT;
  }

  const text =
    typeof value === 'number'
      ? String(value)
      : typeof value === 'string'
        ? value.trim()
        : '';

  // Digits only: reject "4001abc", "12.5", "-1".
  if (!/^\d+$/.test(text)) {
    throw new Error(
      `Invalid PORT "${formatValue(value)}". Expected an integer between 1 and 65535.`,
    );
  }

  const port = Number(text);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(
      `Invalid PORT "${formatValue(value)}". Expected an integer between 1 and 65535.`,
    );
  }

  return port;
}

function parseServiceName(value: unknown): string {
  if (value === undefined) {
    return DEFAULT_SERVICE_NAME;
  }

  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Invalid SERVICE_NAME. Expected a non-empty string.');
  }

  return value.trim();
}

function parseDatabaseUrl(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Invalid DATABASE_URL. Expected a postgresql:// URL.');
  }

  const text = value.trim();
  let url: URL;

  try {
    url = new URL(text);
  } catch {
    throw new Error(
      'Invalid DATABASE_URL. Expected a valid postgresql:// URL.',
    );
  }

  if (
    (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') ||
    url.hostname === '' ||
    url.pathname.length <= 1
  ) {
    throw new Error(
      'Invalid DATABASE_URL. Expected a postgresql:// URL with host and database name.',
    );
  }

  return text;
}

function parseKeycloakIssuer(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Invalid KEYCLOAK_ISSUER. Expected an http(s) URL.');
  }

  const text = value.trim();
  let url: URL;

  try {
    url = new URL(text);
  } catch {
    throw new Error('Invalid KEYCLOAK_ISSUER. Expected a valid URL.');
  }

  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.hostname === ''
  ) {
    throw new Error('Invalid KEYCLOAK_ISSUER. Expected an http(s) URL.');
  }

  return text.replace(/\/+$/, '');
}

function parseKeycloakAudience(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Invalid KEYCLOAK_AUDIENCE. Expected a non-empty string.');
  }

  return value.trim();
}

function parseOptionalHttpUrl(
  name: string,
  value: unknown,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Invalid ${name}. Expected an http(s) URL.`);
  }

  const text = value.trim();
  let url: URL;

  try {
    url = new URL(text);
  } catch {
    throw new Error(`Invalid ${name}. Expected a valid URL.`);
  }

  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.hostname === ''
  ) {
    throw new Error(`Invalid ${name}. Expected an http(s) URL.`);
  }

  return text;
}

function parseLogLevel(value: unknown): LogLevel {
  if (value === undefined) {
    return DEFAULT_LOG_LEVEL;
  }

  if (typeof value !== 'string' || !LOG_LEVELS.includes(value as LogLevel)) {
    throw new Error(
      `Invalid LOG_LEVEL "${formatValue(value)}". Expected one of: ${LOG_LEVELS.join(', ')}.`,
    );
  }

  return value as LogLevel;
}

function parsePositiveInteger(
  name: string,
  value: unknown,
  fallback: number,
): number {
  if (value === undefined) {
    return fallback;
  }

  const text =
    typeof value === 'number'
      ? String(value)
      : typeof value === 'string'
        ? value.trim()
        : '';

  if (!/^\d+$/.test(text)) {
    throw new Error(
      `Invalid ${name} "${formatValue(value)}". Expected a positive integer.`,
    );
  }

  const parsed = Number(text);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(
      `Invalid ${name} "${formatValue(value)}". Expected a positive integer.`,
    );
  }

  return parsed;
}

function parseBoolean(
  name: string,
  value: unknown,
  fallback: boolean,
): boolean {
  if (value === undefined) {
    return fallback;
  }

  if (value === true || value === 'true') {
    return true;
  }

  if (value === false || value === 'false') {
    return false;
  }

  throw new Error(
    `Invalid ${name} "${formatValue(value)}". Expected "true" or "false".`,
  );
}

export function validateEnv(
  raw: Record<string, unknown>,
): EnvironmentVariables {
  return {
    NODE_ENV: parseNodeEnv(raw.NODE_ENV),
    PORT: parsePort(raw.PORT),
    SERVICE_NAME: parseServiceName(raw.SERVICE_NAME),
    DATABASE_URL: parseDatabaseUrl(raw.DATABASE_URL),
    KEYCLOAK_ISSUER: parseKeycloakIssuer(raw.KEYCLOAK_ISSUER),
    KEYCLOAK_AUDIENCE: parseKeycloakAudience(raw.KEYCLOAK_AUDIENCE),
    KEYCLOAK_JWKS_URL: parseOptionalHttpUrl(
      'KEYCLOAK_JWKS_URL',
      raw.KEYCLOAK_JWKS_URL,
    ),
    LOG_LEVEL: parseLogLevel(raw.LOG_LEVEL),
    THROTTLE_LIMIT: parsePositiveInteger(
      'THROTTLE_LIMIT',
      raw.THROTTLE_LIMIT,
      DEFAULT_THROTTLE_LIMIT,
    ),
    THROTTLE_TTL_SECONDS: parsePositiveInteger(
      'THROTTLE_TTL_SECONDS',
      raw.THROTTLE_TTL_SECONDS,
      DEFAULT_THROTTLE_TTL_SECONDS,
    ),
    TELEMETRY_ENABLED: parseBoolean(
      'TELEMETRY_ENABLED',
      raw.TELEMETRY_ENABLED,
      DEFAULT_TELEMETRY_ENABLED,
    ),
  };
}
