import { UserEntity } from '@/api/account/entities/user.entity';
import { Uuid } from '@/common/types/common.type';
import { SYSTEM_USER_ID } from '@/constants/app.constant';
import { UserRole } from '@/constants/role.constant';
import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

const ADMIN_USER_ID = '00000000-0000-7000-8000-000000000000' as Uuid;

/**
 * Creates the operator account for SEED_ADMIN_WALLET_ADDRESS when it does not
 * exist yet. Existing wallets are left untouched (their role is not raised).
 */
export class AdminUserSeeder implements Seeder {
  track = false;

  public async run(dataSource: DataSource): Promise<void> {
    const walletAddress = process.env.SEED_ADMIN_WALLET_ADDRESS;
    if (!walletAddress) {
      return;
    }

    const users = dataSource.getRepository(UserEntity);
    if (await users.existsBy({ walletAddress })) {
      return;
    }

    await users.insert(
      new UserEntity({
        id: ADMIN_USER_ID,
        username: 'admin',
        walletAddress,
        role: UserRole.ADMIN,
        createdBy: SYSTEM_USER_ID,
        updatedBy: SYSTEM_USER_ID,
      }),
    );
  }
}
