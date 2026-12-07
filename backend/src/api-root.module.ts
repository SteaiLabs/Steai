import { Module } from '@nestjs/common';
import { createApiModules } from './utils/modules-set';

/** Root of the HTTP process started by `src/main.ts`. */
@Module({ imports: createApiModules() })
export class ApiRootModule {}
