import 'dotenv/config';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as path from 'node:path';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useStaticAssets(path.resolve(__dirname, '../../web/dist'));

  app.enableCors({
    origin: true,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'x-user-role', 'x-user-name', 'x-user-region'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const config = new DocumentBuilder()
    .setTitle('GridOblige API — Utilities Contract Obligation Tracker')
    .setDescription(
      'APP-009 Hackathon Prototype: Role-aware API with deterministic workflow transitions, explainable DS risk scoring, grounded AI extraction, Bronze->Silver->Gold ETL, append-only audit trail, and BI metrics.',
    )
    .setVersion('1.0.0')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  const port = Number(process.env.PORT || 8000);
  await app.listen(port);
  console.log(`GridOblige NestJS API running on http://localhost:${port}`);
  console.log(`Swagger OpenAPI docs available at http://localhost:${port}/docs`);
}
bootstrap();
