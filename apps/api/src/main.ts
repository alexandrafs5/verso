import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { setupApp } from './setup-app.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true, bodyParser: false });
  setupApp(app);
  // pg-boss stops cleanly on SIGTERM.
  app.enableShutdownHooks();
  const port = Number(process.env['PORT'] ?? 4000);
  await app.listen(port);
}

void bootstrap();
