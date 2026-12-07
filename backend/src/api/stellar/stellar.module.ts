import { AppThrottlerGuard } from '@/common/guards/throttler.guard';
import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserEntity } from '../user/entities/user.entity';
import { StellarAccountService } from './stellar-account.service';
import { StellarTransactionService } from './stellar-transaction.service';
import { StellarController } from './stellar.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity]),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }]),
  ],
  controllers: [StellarController],
  providers: [
    AppThrottlerGuard,
    StellarAccountService,
    StellarTransactionService,
  ],
  exports: [StellarAccountService],
})
export class StellarModule {}
