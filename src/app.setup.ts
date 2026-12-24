import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

/** HTTP setup shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): void {
  app.use(helmet());
  app.setGlobalPrefix('api/v1');

  const config = new DocumentBuilder()
    .setTitle('Court Booking API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, () =>
    SwaggerModule.createDocument(app, config),
  );
}
