import { registerAs } from '@nestjs/config';
import { validateEnv, type NodeEnv } from './env.validation.js';

// Typed application configuration, registered under the `app` namespace.
// Access it through ConfigService (for example `configService.get('app', { infer: true })`)
// instead of reading process.env across the codebase. That keeps the shape of the
// config in one place: renaming a variable or changing its type updates one file
// and TypeScript reports every consumer that needs adjusting.
export interface AppConfig {
  nodeEnv: NodeEnv;
  port: number;
  serviceName: string;
}

export default registerAs('app', (): AppConfig => {
  const env = validateEnv(process.env);

  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    serviceName: env.SERVICE_NAME,
  };
});
