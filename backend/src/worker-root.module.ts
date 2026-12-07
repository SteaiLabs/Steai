import { Module } from '@nestjs/common';
import { createBackgroundModules } from './utils/modules-set';

/** Root of the queue worker started by `src/background.ts`. */
@Module({ imports: createBackgroundModules() })
export class WorkerRootModule {}
