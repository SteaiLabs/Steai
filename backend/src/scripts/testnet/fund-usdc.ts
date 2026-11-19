import {
  BASE_FEE,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';

import { atomicToDecimal, decimalToAtomic } from '@/utils/stellar-amount';
import {
  check,
  env,
  observationServices,
  parseOptions,
  safeError,
  ScriptError,
  sleep,
  transactionLink,
  trustlineKey,
} from './live-script-utils';

export const MAX_FUND_ATOMIC = 50_000_000n; // 5 USDC

const HELP = `Usage: testnet:fund-usdc --to G... --amount 1.5
Sends Stellar TESTNET USDC from the configured funded payer (PAYER_SECRET_KEY) to a
beta tester or smoke-test wallet. At most 5 USDC per run. The recipient must already
exist and hold an authorized USDC trustline (the wallet bridge init creates both).
Prints the Stellar Expert link. Not a faucet service: run it manually and sparingly.`;

export function parseFundArgs(args: string[]) {
  const { options, positional } = parseOptions(
    args,
    ['--to', '--amount'],
    ['--help'],
  );
  check(!positional.length, 'Unexpected positional argument; use --help');
  if (options['--help']) return { help: true as const };
  const to = options['--to'];
  check(
    to && StrKey.isValidEd25519PublicKey(to),
    '--to must be a Stellar public key (G...)',
  );
  let atomic: bigint;
  try {
    atomic = BigInt(decimalToAtomic(options['--amount'] ?? ''));
  } catch {
    throw new ScriptError('--amount must be a decimal USDC amount');
  }
  check(
    atomic > 0n && atomic <= MAX_FUND_ATOMIC,
    '--amount must be greater than 0 and at most 5 USDC',
  );
  return { help: false as const, to, atomic };
}

function trustlineState(entry: xdr.LedgerEntryData | undefined) {
  if (entry?.type !== 'trustline') return undefined;
  return {
    balance: BigInt(entry.value.balance.toString()),
    authorized:
      (entry.value.flags & xdr.TrustLineFlags.authorizedFlag.value) !== 0,
  };
}

export async function main(args = process.argv.slice(2)): Promise<void> {
  const options = parseFundArgs(args);
  if (options.help) {
    console.log(HELP);
    return;
  }
  const { stellar } = observationServices();
  const payer = Keypair.fromSecret(env('PAYER_SECRET_KEY'));
  check(options.to !== payer.publicKey(), 'Recipient is the payer itself');

  const [payerLine, recipientLine] = await Promise.all(
    [payer.publicKey(), options.to].map(async (address) =>
      trustlineState(
        (
          await stellar.rpc.getLedgerEntries(
            trustlineKey(address, stellar.usdcAsset),
          )
        ).entries[0]?.val,
      ),
    ),
  );
  check(
    recipientLine?.authorized,
    'Recipient has no authorized USDC trustline; run the wallet bridge init (or add USDC in Freighter) first',
  );
  check(
    payerLine && payerLine.balance >= options.atomic,
    'Payer USDC balance is insufficient; top it up at https://faucet.circle.com/',
  );

  const amount = atomicToDecimal(options.atomic.toString());
  const transaction = new TransactionBuilder(
    await stellar.rpc.getAccount(payer.publicKey()),
    { fee: BASE_FEE, networkPassphrase: Networks.TESTNET },
  )
    .addOperation(
      Operation.payment({
        destination: options.to,
        asset: stellar.usdcAsset,
        amount,
      }),
    )
    .setTimeout(120)
    .build();
  transaction.sign(payer);
  const hash = Buffer.from(transaction.hash()).toString('hex');
  const submitted = await stellar.rpc.sendTransaction(transaction);
  check(
    ['PENDING', 'DUPLICATE'].includes(submitted.status),
    'Payment submission was not accepted',
  );
  for (let attempt = 0; attempt < 30; attempt++) {
    const result = await stellar.rpc.getTransaction(hash);
    check(result.status !== 'FAILED', 'Payment transaction failed');
    if (result.status === 'SUCCESS') {
      console.log(
        `Sent ${amount} USDC to ${options.to}: ${transactionLink(hash)}`,
      );
      return;
    }
    await sleep(2000);
  }
  throw new ScriptError(
    `Payment not confirmed yet; check before retrying: ${transactionLink(hash)}`,
  );
}

if (require.main === module)
  void main().catch((error: unknown) => {
    console.error(safeError(error));
    process.exitCode = 1;
  });
