import {
  Address,
  buildAuthorizationEntryPreimage,
  FeeBumpTransaction,
  hash,
  Keypair,
  Networks,
  scValToNative,
  StrKey,
  Transaction,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';
import { createHash, timingSafeEqual } from 'node:crypto';

export type PaymentAuth = {
  network: 'stellar:testnet';
  payer: string;
  nonce: string;
  expirationLedger: number;
  amount: string;
  payTo: string;
  contractId: string;
  paymentHash: string;
  signedAuthDigest: string;
};

export function decodeEnvelope(
  envelope: string | xdr.TransactionEnvelope,
  passphrase: string,
): Transaction {
  const tx = TransactionBuilder.fromXDR(
    typeof envelope === 'string' ? envelope : envelope.toXdr('base64'),
    passphrase,
  );
  return tx instanceof FeeBumpTransaction ? tx.innerTransaction : tx;
}

/** Strict exact-scheme support: one SAC transfer, one signed G-account auth.
 * This is structural + cryptographic validation, not a substitute for facilitator
 * account/threshold/nonce validation. Unsupported smart-wallet/delegate auth fails closed.
 */
export function extractTransferAuth(
  tx: Transaction,
  contractId: string,
  passphrase: string,
  operationIndex = 0,
): PaymentAuth {
  if (passphrase !== Networks.TESTNET)
    throw new Error('Payments are testnet-only');
  const op = tx.operations[operationIndex];
  if (
    op?.type !== 'invokeHostFunction' ||
    op.func.type !== 'hostFunctionTypeInvokeContract' ||
    op.auth?.length !== 1
  ) {
    throw new Error('Expected one signed SAC transfer authorization');
  }
  const invocation = op.func.value;
  const auth = op.auth[0];
  const root = auth.rootInvocation;
  if (
    root.function.type !== 'sorobanAuthorizedFunctionTypeContractFn' ||
    root.subInvocations.length !== 0 ||
    !root.function.value.equals(invocation) ||
    Address.fromScAddress(invocation.contractAddress).toString() !==
      contractId ||
    invocation.functionName.toString() !== 'transfer' ||
    invocation.args.length !== 3
  ) {
    throw new Error(
      'Authorization must exactly match configured SAC transfer invocation',
    );
  }
  const [from, to, amountValue] = invocation.args;
  if (
    from.type !== 'scvAddress' ||
    to.type !== 'scvAddress' ||
    amountValue.type !== 'scvI128'
  ) {
    throw new Error('Invalid SAC transfer arguments');
  }
  const payer = Address.fromScVal(from).toString();
  const payTo = Address.fromScVal(to).toString();
  const amount = scValToNative(amountValue) as bigint;
  const credentials = auth.credentials;
  if (
    (credentials.type !== 'sorobanCredentialsAddress' &&
      credentials.type !== 'sorobanCredentialsAddressV2') ||
    !StrKey.isValidEd25519PublicKey(payer) ||
    amount <= 0n ||
    amount > 9223372036854775807n
  ) {
    throw new Error('Unsupported payment credentials or amount');
  }
  const addressAuth = credentials.value;
  if (
    Address.fromScAddress(addressAuth.address).toString() !== payer ||
    addressAuth.signatureExpirationLedger <= 0
  ) {
    throw new Error('Payment payer does not match authorization credentials');
  }
  const signatures: unknown = scValToNative(addressAuth.signature);
  if (!Array.isArray(signatures) || signatures.length !== 1)
    throw new Error('Expected one account signature');
  const signature = signatures[0] as Record<string, unknown>;
  if (
    !(signature?.public_key instanceof Uint8Array) ||
    !(signature?.signature instanceof Uint8Array) ||
    StrKey.encodeEd25519PublicKey(signature.public_key) !== payer ||
    !Keypair.fromPublicKey(payer).verify(
      hash(
        buildAuthorizationEntryPreimage(
          auth,
          addressAuth.signatureExpirationLedger,
          passphrase,
        ).toXdr(),
      ),
      signature.signature,
    )
  ) {
    throw new Error('Invalid payment authorization signature');
  }
  const nonce = addressAuth.nonce.toString();
  return {
    network: 'stellar:testnet',
    payer,
    nonce,
    expirationLedger: addressAuth.signatureExpirationLedger,
    amount: amount.toString(),
    payTo,
    contractId,
    paymentHash: createHash('sha256')
      .update(JSON.stringify(['stellar:testnet', payer, nonce]))
      .digest('hex'),
    signedAuthDigest: createHash('sha256')
      .update(hash(passphrase))
      .update(auth.toXdr())
      .digest('hex'),
  };
}

/** Exact-auth correlation ONLY. Signed auth is public on-chain, so even a match
 * MUST NOT authorize cached provider bodies. Use an independent result capability.
 */
export function ownsPaymentAuth(
  storedDigest: string | null | undefined,
  auth: PaymentAuth,
): boolean {
  if (
    !storedDigest ||
    !/^[a-f0-9]{64}$/.test(storedDigest) ||
    !/^[a-f0-9]{64}$/.test(auth.signedAuthDigest)
  )
    return false;
  return timingSafeEqual(
    Buffer.from(storedDigest, 'hex'),
    Buffer.from(auth.signedAuthDigest, 'hex'),
  );
}

export function samePaymentAuth(
  actual: PaymentAuth,
  expected: PaymentAuth,
): boolean {
  return (
    actual.network === expected.network &&
    actual.payer === expected.payer &&
    actual.nonce === expected.nonce &&
    actual.expirationLedger === expected.expirationLedger &&
    actual.amount === expected.amount &&
    actual.payTo === expected.payTo &&
    actual.contractId === expected.contractId &&
    actual.paymentHash === expected.paymentHash &&
    ownsPaymentAuth(expected.signedAuthDigest, actual)
  );
}
