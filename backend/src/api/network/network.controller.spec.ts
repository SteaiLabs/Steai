import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { Asset } from '@stellar/stellar-sdk';

import { JwtPayloadType } from '@/api/auth/types/jwt-payload.type';
import { AppThrottlerGuard } from '@/common/guards/throttler.guard';
import { StellarNetwork } from '@/infra/stellar/config/stellar-config.type';
import { StellarService } from '@/infra/stellar/stellar.service';
import { NetworkAccountService } from './network-account.service';
import { NetworkTransactionService } from './network-transaction.service';
import { NetworkController } from './network.controller';

const walletAddress =
  'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const userToken = {
  id: 'user-id',
} as JwtPayloadType;

describe('NetworkController', () => {
  let controller: NetworkController;
  let networkAccountService: {
    getAccountStatus: jest.Mock;
  };
  let networkTransactionService: {
    buildUsdcTrustlineTx: jest.Mock;
    fundWithFriendbot: jest.Mock;
    submitSignedTx: jest.Mock;
  };
  let userRepository: {
    findOneOrFail: jest.Mock;
  };

  beforeEach(async () => {
    networkAccountService = {
      getAccountStatus: jest.fn(),
    };
    networkTransactionService = {
      buildUsdcTrustlineTx: jest.fn(),
      fundWithFriendbot: jest.fn(),
      submitSignedTx: jest.fn(),
    };
    userRepository = {
      findOneOrFail: jest.fn().mockResolvedValue({ walletAddress }),
    };

    const stellarService = {
      network: StellarNetwork.TESTNET,
      networkPassphrase: 'Test SDF Network ; September 2015',
      friendbotUrl: 'https://friendbot.stellar.org',
      usdcAsset: new Asset(
        'USDC',
        'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
      ),
      usdcContractId: 'CUSDC',
    } as unknown as StellarService;
    const configService = {
      getOrThrow: jest
        .fn()
        .mockReturnValue('https://stellar.expert/explorer/testnet'),
    } as unknown as ConfigService;

    const module: TestingModule = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }])],
      controllers: [NetworkController],
      providers: [
        { provide: AppThrottlerGuard, useValue: { canActivate: () => true } },
        { provide: StellarService, useValue: stellarService },
        { provide: NetworkAccountService, useValue: networkAccountService },
        {
          provide: NetworkTransactionService,
          useValue: networkTransactionService,
        },
        { provide: ConfigService, useValue: configService },
        { provide: 'UserEntityRepository', useValue: userRepository },
      ],
    })
      .overrideProvider('UserEntityRepository')
      .useValue(userRepository)
      .compile();

    controller = new NetworkController(
      stellarService,
      networkAccountService as unknown as NetworkAccountService,
      networkTransactionService as unknown as NetworkTransactionService,
      configService,
      userRepository as never,
    );

    expect(module).toBeDefined();
  });

  it('returns the configured network and USDC metadata', () => {
    expect(controller.getNetwork()).toEqual({
      network: StellarNetwork.TESTNET,
      networkPassphrase: 'Test SDF Network ; September 2015',
      explorerUrl: 'https://stellar.expert/explorer/testnet',
      usdc: {
        code: 'USDC',
        issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
        contractId: 'CUSDC',
        decimals: 7,
      },
      friendbotEnabled: true,
    });
  });

  it('delegates account status lookup', async () => {
    const status = { address: walletAddress, exists: false };
    networkAccountService.getAccountStatus.mockResolvedValue(status);

    await expect(
      controller.getAccountStatus({ address: walletAddress }),
    ).resolves.toBe(status);
    expect(networkAccountService.getAccountStatus).toHaveBeenCalledWith(
      walletAddress,
    );
  });

  it('resolves the current wallet from the authenticated user', async () => {
    networkTransactionService.buildUsdcTrustlineTx.mockResolvedValue(
      'unsigned-xdr',
    );
    networkTransactionService.fundWithFriendbot.mockResolvedValue({
      txHash: 'friendbot-hash',
    });
    networkTransactionService.submitSignedTx.mockResolvedValue({
      hash: 'tx-hash',
      status: 'SUCCESS',
      explorerUrl: 'https://stellar.expert/tx/tx-hash',
    });

    await expect(controller.fundAccount(userToken)).resolves.toEqual({
      txHash: 'friendbot-hash',
    });
    await expect(controller.buildUsdcTrustline(userToken)).resolves.toEqual({
      transaction: 'unsigned-xdr',
      networkPassphrase: 'Test SDF Network ; September 2015',
    });
    await expect(
      controller.submitTransaction({ transaction: 'signed-xdr' }, userToken),
    ).resolves.toEqual({
      hash: 'tx-hash',
      status: 'SUCCESS',
      explorerUrl: 'https://stellar.expert/tx/tx-hash',
    });

    expect(userRepository.findOneOrFail).toHaveBeenCalledTimes(3);
    expect(networkTransactionService.fundWithFriendbot).toHaveBeenCalledWith(
      walletAddress,
    );
    expect(networkTransactionService.buildUsdcTrustlineTx).toHaveBeenCalledWith(
      walletAddress,
    );
    expect(networkTransactionService.submitSignedTx).toHaveBeenCalledWith(
      'signed-xdr',
      walletAddress,
    );
  });
});
