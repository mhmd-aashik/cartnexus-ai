import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NodeEnv } from './env.validation.js';

// Serves /docs and /docs-json in development only; no auth scheme is advertised yet.
export function setupSwagger(app: INestApplication, nodeEnv: NodeEnv): void {
  if (nodeEnv !== 'development') {
    return;
  }

  const config = new DocumentBuilder()
    .setTitle('FreshCart User Service')
    .setDescription(
      'Customer profile API for local development. Authentication is not implemented yet.',
    )
    .setVersion('1.0')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: '/docs-json',
  });
}
