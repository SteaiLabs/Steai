import { MODULE_METADATA } from '@nestjs/common/constants';

import { AppThrottlerGuard } from '@/common/guards/throttler.guard';
import { NetworkAccountService } from './network-account.service';
import { NetworkTransactionService } from './network-transaction.service';
import { NetworkController } from './network.controller';
import { NetworkModule } from './network.module';

describe('NetworkModule', () => {
  it('registers the Stellar API controller and services', () => {
    expect(
      Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, NetworkModule),
    ).toEqual([NetworkController]);
    expect(
      Reflect.getMetadata(MODULE_METADATA.PROVIDERS, NetworkModule),
    ).toEqual(
      expect.arrayContaining([
        AppThrottlerGuard,
        NetworkAccountService,
        NetworkTransactionService,
      ]),
    );
  });
});
