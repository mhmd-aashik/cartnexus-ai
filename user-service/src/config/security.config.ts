import type { HelmetOptions } from 'helmet';
import type { NodeEnv } from './env.validation.js';

// Request body limit applied to JSON and urlencoded parsers.
export const REQUEST_BODY_LIMIT = '10kb';

// Swagger UI needs relaxed CSP during development; production keeps Helmet defaults.
export function createHelmetOptions(nodeEnv: NodeEnv): HelmetOptions {
  return {
    contentSecurityPolicy: nodeEnv === 'development' ? false : undefined,
  };
}
