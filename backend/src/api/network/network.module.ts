import { UserEntity } from '@/api/account/entities/user.entity';
import { AppThrottlerGuard } from '@/common/guards/throttler.guard';
import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NetworkAccountService } from './network-account.service';
import { NetworkTransactionService } from './network-transaction.service';
import { NetworkController } from './network.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity]),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }]),
  ],
  controllers: [NetworkController],
  providers: [
    AppThrottlerGuard,
    NetworkAccountService,
    NetworkTransactionService,
  ],
  exports: [NetworkAccountService],
})
export class NetworkModule {}
