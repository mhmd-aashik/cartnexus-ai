import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NodeEnv } from './env.validation.js';

// Serves /docs and /docs-json in development only; Bearer JWT scheme documents Keycloak tokens.
export function setupSwagger(app: INestApplication, nodeEnv: NodeEnv): void {
  if (nodeEnv !== 'development') {
    return;
  }

  const config = new DocumentBuilder()
    .setTitle('FreshCart User Service')
    .setDescription(
      'Customer profile API. /health is public; /users requires a Keycloak bearer token (customer or admin role; admin only for listing and deletion).',
    )
    .setVersion('1.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'Keycloak access token for audience user-service.',
    })
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: '/docs-json',
  });
}
