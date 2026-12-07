import { AccountModule } from '@/api/account/account.module';
import { SessionEntity } from '@/api/account/entities/session.entity';
import { UserEntity } from '@/api/account/entities/user.entity';
import { AppThrottlerGuard } from '@/common/guards/throttler.guard';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [
    AccountModule,
    TypeOrmModule.forFeature([UserEntity, SessionEntity]),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }]),
    JwtModule.register({}),
  ],
  controllers: [AuthController],
  providers: [AuthService, AppThrottlerGuard],
})
export class AuthModule {}
