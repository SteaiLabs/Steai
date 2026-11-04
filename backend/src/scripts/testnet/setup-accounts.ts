import {
  BASE_FEE,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';

import {
  check,
  newPrivateFile,
  observationServices,
  optionalEnv,
  parseOptions,
  safeError,
  sleep,
  transactionLink,
  trustlineKey,
} from './live-script-utils';

const HELP = `Usage: testnet:setup-accounts [--second-provider] [--secrets-file /absolute/private/new.env]
Preserves configured wallets. Missing keys require an explicit NEW secrets file outside
this repository (mode 0600, never overwritten). Load that file on subsequent runs.
Creates XLM accounts via testnet Friendbot if needed, then confirms USDC trustlines.
Does not buy or transfer USDC; fund the payer separately at https://faucet.circle.com/.`;

export function parseSetupArgs(args: string[]) {
  const { options, positional } = parseOptions(
    args,
    ['--secrets-file'],
    ['--second-provider', '--help'],
  );
  check(!positional.length, 'Unexpected positional argument; use --help');
  return {
    help: !!options['--help'],
    secondProvider: !!options['--second-provider'],
    file: options['--secrets-file'],
  };
}

export async function main(args = process.argv.slice(2)): Promise<void> {
  const options = parseSetupArgs(args);
  if (options.help) {
    console.log(HELP);
    return;
  }
  const { stellar, ledger } = observationServices();
  const names = [
    'TREASURY_SECRET_KEY',
    'PAYER_SECRET_KEY',
    'PROVIDER_PAYOUT_SECRET_KEY',
    ...(options.secondProvider ? ['PROVIDER2_PAYOUT_SECRET_KEY'] : []),
    'GATEWAY_SIGNING_SECRET',
  ];
  const generated: string[] = [];
  const keys = new Map(
    names.map((name) => {
      const configured = optionalEnv(name);
      check(
        configured || options.file,
        'Missing keys require --secrets-file (no secrets are printed)',
      );
      const key = configured
        ? Keypair.fromSecret(configured)
        : Keypair.random();
      if (!configured) generated.push(`${name}=${key.secret()}`);
      return [name, key] as const;
    }),
  );
  const publicNames = {
    TREASURY_SECRET_KEY: 'GATEWAY_TREASURY_ADDRESS',
    PAYER_SECRET_KEY: 'PAYER_ADDRESS',
    PROVIDER_PAYOUT_SECRET_KEY: 'PROVIDER_PAYOUT_ADDRESS',
    PROVIDER2_PAYOUT_SECRET_KEY: 'PROVIDER2_PAYOUT_ADDRESS',
    GATEWAY_SIGNING_SECRET: 'GATEWAY_SIGNING_PUBLIC_KEY',
  };
  for (const [name, key] of keys) {
    const publicName: string = publicNames[name];
    const configured = optionalEnv(publicName);
    check(
      !configured || configured === key.publicKey(),
      'Configured public address does not match its secret; no wallet was replaced',
    );
    if (!optionalEnv(name)) generated.push(`${publicName}=${key.publicKey()}`);
  }
  check(
    new Set([...keys.values()].map((key) => key.publicKey())).size ===
      keys.size,
    'Use distinct account and signing keys',
  );
  // Persist BEFORE any network action so a failed setup never loses a generated key.
  if (options.file) {
    const handle = await newPrivateFile(options.file);
    try {
      await handle.writeFile(
        '# Local testnet secrets. Never commit. Existing configured keys are not copied.\n' +
          generated.join('\n') +
          '\n',
      );
      await handle.sync();
    } finally {
      await handle.close();
    }
    console.log('New private configuration file saved (mode 0600).');
  }
  await ledger.getLatestLedger(); // also asserts actual RPC network + freshness
  const friendbot = optionalEnv('STELLAR_FRIENDBOT_URL');
  if (friendbot)
    check(
      new URL(friendbot).origin === 'https://friendbot.stellar.org',
      'Only the official testnet Friendbot is allowed',
    );
  for (const [name, key] of keys) {
    if (name === 'GATEWAY_SIGNING_SECRET') continue;
    const address = key.publicKey();
    const accountKey = xdr.LedgerKey.account(
      new xdr.LedgerKeyAccount({ accountId: key.xdrAccountId() }),
    );
    const existing = await stellar.rpc.getLedgerEntries(accountKey);
    if (existing.entries.length === 0) {
      check(
        friendbot,
        'Account is missing and STELLAR_FRIENDBOT_URL is not configured',
      );
      const response = await fetch(`${friendbot}?addr=${address}`, {
        redirect: 'error',
        signal: AbortSignal.timeout(45_000),
      });
      check(
        response.ok,
        'Friendbot funding failed; keys remain in the selected private file',
      );
      await response.body?.cancel();
    }
    let accountReady = false;
    for (let attempt = 0; attempt < 12; attempt++) {
      if ((await stellar.rpc.getLedgerEntries(accountKey)).entries.length) {
        accountReady = true;
        break;
      }
      await sleep(2000);
    }
    check(
      accountReady,
      'Account funding not yet observed; rerun with the SAME saved keys',
    );
    const trustKey = trustlineKey(address, stellar.usdcAsset);
    if (!(await stellar.rpc.getLedgerEntries(trustKey)).entries.length) {
      const transaction = new TransactionBuilder(
        await stellar.rpc.getAccount(address),
        {
          fee: BASE_FEE,
          networkPassphrase: Networks.TESTNET,
        },
      )
        .addOperation(Operation.changeTrust({ asset: stellar.usdcAsset }))
        .setTimeout(180)
        .build();
      transaction.sign(key);
      const submitted = await stellar.rpc.sendTransaction(transaction);
      check(
        ['PENDING', 'DUPLICATE'].includes(submitted.status),
        'Trustline submission not accepted; no success asserted',
      );
      let confirmed = false;
      for (let attempt = 0; attempt < 30; attempt++) {
        const result = await stellar.rpc.getTransaction(
          Buffer.from(transaction.hash()).toString('hex'),
        );
        check(result.status !== 'FAILED', 'Trustline transaction failed');
        if (result.status === 'SUCCESS') {
          confirmed = true;
          break;
        }
        await sleep(2000);
      }
      check(
        confirmed,
        'Trustline confirmation deadline exceeded; rerun with the SAME saved keys',
      );
      console.log(
        `Trustline confirmed: ${transactionLink(Buffer.from(transaction.hash()).toString('hex'))}`,
      );
    }
    const line = (await stellar.rpc.getLedgerEntries(trustKey)).entries[0]?.val;
    check(
      line?.type === 'trustline' &&
        (line.value.flags & xdr.TrustLineFlags.authorizedFlag.value) !== 0,
      'USDC trustline is missing or unauthorized',
    );
    console.log(`${publicNames[name]}=${address} (USDC trustline ready)`);
  }
  console.log(
    `GATEWAY_SIGNING_PUBLIC_KEY=${keys.get('GATEWAY_SIGNING_SECRET')!.publicKey()}`,
  );
  console.log('Payer USDC faucet: https://faucet.circle.com/');
}

if (require.main === module)
  void main().catch((error: unknown) => {
    console.error(safeError(error));
    process.exitCode = 1;
  });
