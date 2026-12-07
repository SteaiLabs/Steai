import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';

import { AuthService } from '@/api/auth/auth.service';
import { Uuid } from '@/common/types';

import { ApiRootModule } from '../../api-root.module';
import { closeScriptApp, getScriptLogLevel } from '../script-utils';

const USAGE = 'Usage: pnpm --filter @steai/backend jwt:generate <user-id>';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Prints an access token for an existing user. Local debugging only. */
async function main(): Promise<void> {
  const [userId] = process.argv.slice(2);

  if (!userId || !UUID_PATTERN.test(userId)) {
    console.error(userId ? `Not a UUID: ${userId}` : 'Missing user id.');
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.create(ApiRootModule, {
    logger: getScriptLogLevel(),
  });

  try {
    const { accessToken } = await app
      .get(AuthService)
      .getUserJwt(userId as Uuid);
    console.log(accessToken);
  } catch (error) {
    console.error('Could not issue an access token:', error);
    process.exitCode = 1;
  } finally {
    await closeScriptApp(app);
  }
}

void main();
