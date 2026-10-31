import {
  Asset,
  BASE_FEE,
  Keypair,
  Operation,
  TransactionBuilder,
  rpc,
} from '@stellar/stellar-sdk';

const rpcUrl = required('STELLAR_RPC_URL');
const networkPassphrase = required('STELLAR_NETWORK_PASSPHRASE');
const friendbotUrl = process.env.STELLAR_FRIENDBOT_URL;
const usdcCode = process.env.STELLAR_USDC_CODE ?? 'USDC';
const usdcIssuer = required('STELLAR_USDC_ISSUER');
const server = new rpc.Server(rpcUrl);

async function main(): Promise<void> {
  const treasury = keypair('TREASURY_SECRET_KEY');
  const payer = keypair('PAYER_SECRET_KEY');
  const provider = keypair('PROVIDER_PAYOUT_SECRET_KEY');
  const accounts = [treasury, payer, provider];

  if (friendbotUrl) {
    for (const account of accounts) {
      await fundIfNeeded(account.publicKey());
    }
  } else {
    console.warn(
      'STELLAR_FRIENDBOT_URL is not set; skipping friendbot funding.',
    );
  }

  const usdc = new Asset(usdcCode, usdcIssuer);
  for (const account of accounts) {
    await ensureTrustline(account, usdc);
  }

  const signingSecret =
    process.env.GATEWAY_SIGNING_SECRET ?? Keypair.random().secret();
  const signingPublicKey = Keypair.fromSecret(signingSecret).publicKey();

  console.log(
    '\nCopy these values into backend/.env.local (never commit them):',
  );
  console.log(`GATEWAY_TREASURY_ADDRESS=${treasury.publicKey()}`);
  console.log(`TREASURY_SECRET_KEY=${treasury.secret()}`);
  console.log(`PAYER_SECRET_KEY=${payer.secret()}`);
  console.log(`PROVIDER_PAYOUT_ADDRESS=${provider.publicKey()}`);
  console.log(`PROVIDER_PAYOUT_SECRET_KEY=${provider.secret()}`);
  console.log(`GATEWAY_SIGNING_SECRET=${signingSecret}`);
  console.log(`GATEWAY_SIGNING_PUBLIC_KEY=${signingPublicKey}`);
  console.log(
    '\nFund the payer with testnet USDC at: https://faucet.circle.com/',
  );
  console.log(`Payer address: ${payer.publicKey()}`);
}

async function fundIfNeeded(address: string): Promise<void> {
  try {
    await server.getAccount(address);
    console.log(`Account already exists: ${address}`);
    return;
  } catch {
    // Friendbot funding below creates the account.
  }

  const response = await fetch(
    `${friendbotUrl}?addr=${encodeURIComponent(address)}`,
  );
  if (!response.ok) {
    throw new Error(`Friendbot failed for ${address}: HTTP ${response.status}`);
  }
  console.log(`Funded ${address} with XLM via friendbot.`);
}

async function ensureTrustline(account: Keypair, asset: Asset): Promise<void> {
  const accountResponse = await server.getAccount(account.publicKey());
  const transaction = new TransactionBuilder(accountResponse, {
    fee: BASE_FEE,
    networkPassphrase,
  })
    .addOperation(Operation.changeTrust({ asset }))
    .setTimeout(300)
    .build();
  transaction.sign(account);
  const result = await server.sendTransaction(transaction);
  if (result.status === 'ERROR') {
    console.warn(
      `Trustline submission was rejected for ${account.publicKey()}; it may already exist.`,
    );
    return;
  }
  console.log(
    `Submitted USDC trustline for ${account.publicKey()}: ${result.hash}`,
  );
}

function keypair(secretEnv: string): Keypair {
  const configured = process.env[secretEnv];
  if (configured) {
    return Keypair.fromSecret(configured);
  }
  return Keypair.random();
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
