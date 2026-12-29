// TypeScript-based environment validation for the User Service.
//
// Invalid configuration must stop the process during startup instead of letting
// the app run with a bad port or unknown environment. Without this check a bad
// PORT would only surface later as an opaque listen error, and a typo in NODE_ENV
// would silently select the wrong behaviour.
//
// The function is pure: it takes a raw env object and returns a normalized, typed
// result, so it can be reused by ConfigModule's `validate` hook and by app.config.ts.

export const NODE_ENV_VALUES = ['development', 'production', 'test'] as const;
export type NodeEnv = (typeof NODE_ENV_VALUES)[number];

export interface EnvironmentVariables {
  NODE_ENV: NodeEnv;
  PORT: number;
  SERVICE_NAME: string;
}

const DEFAULT_NODE_ENV: NodeEnv = 'development';
const DEFAULT_PORT = 4001;
const DEFAULT_SERVICE_NAME = 'user-service';

// Render any raw value safely in error messages without relying on the default
// Object-to-string conversion.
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

  // Only plain digits are accepted so values like "4001abc", "12.5" or "-1"
  // are rejected rather than silently coerced by Number().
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

export function validateEnv(
  raw: Record<string, unknown>,
): EnvironmentVariables {
  return {
    NODE_ENV: parseNodeEnv(raw.NODE_ENV),
    PORT: parsePort(raw.PORT),
    SERVICE_NAME: parseServiceName(raw.SERVICE_NAME),
  };
}
