import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

/**
 * Options for creating the app, shared by main.ts and the e2e tests.
 * rawBody keeps the exact bytes received, to check webhook signatures.
 */
export const APP_OPTIONS = { rawBody: true };

/** HTTP setup shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): void {
  app.use(helmet());
  // Refuses a POST that a page of another origin starts in the browser of a
  // logged-in user. Requests that do not come from a browser are not affected.
  app.enableCsrfProtection();
  app.setGlobalPrefix('api/v1');

  const config = new DocumentBuilder()
    .setTitle('Court Booking API')
    .setDescription(
      'Call POST /auth/login first. The browser keeps the login in cookies, so the other requests work without the Authorize button.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, () =>
    SwaggerModule.createDocument(app, config),
  );
}
