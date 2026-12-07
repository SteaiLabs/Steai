import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { WorkerRootModule } from './worker-root.module';

async function bootstrap() {
  const app = await NestFactory.create(WorkerRootModule, {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  app.flushLogs();
  app.enableShutdownHooks();

  await app.init();
}

void bootstrap();
