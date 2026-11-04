import {
  Account,
  Address,
  Asset,
  authorizeEntry,
  BASE_FEE,
  Contract,
  Keypair,
  nativeToScVal,
  Networks,
  Operation,
  rpc,
  StrKey,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';
import type { PaymentPayload } from '@x402/core/types';

// Ephemeral keys only; no real credentials or chain submissions.
export const payerKey = Keypair.random();
export const treasuryKey = Keypair.random();
export const otherKey = Keypair.random();
export const asset = new Asset('USDC', otherKey.publicKey());
export const contractId = asset.contractId(Networks.TESTNET);

export async function paymentFixture(
  options: {
    nonce?: bigint;
    amount?: bigint;
    payTo?: string;
    contractId?: string;
    payer?: Keypair;
    credentialPayer?: string;
    signatureNetwork?: string;
    v2?: boolean;
    operationAmount?: bigint;
    subInvocation?: boolean;
    expirationLedger?: number;
  } = {},
) {
  const payer = options.payer ?? payerKey;
  const expirationLedger = options.expirationLedger ?? 200;
  const args = [
    new Address(payer.publicKey()).toScVal(),
    new Address(options.payTo ?? treasuryKey.publicKey()).toScVal(),
    nativeToScVal(options.amount ?? 110000n, { type: 'i128' }),
  ];
  const invocation = new xdr.InvokeContractArgs({
    contractAddress: new Address(
      options.contractId ?? contractId,
    ).toScAddress(),
    functionName: 'transfer',
    args,
  });
  const root = new xdr.SorobanAuthorizedInvocation({
    function:
      xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        invocation,
      ),
    subInvocations: [],
  });
  const credentials = new xdr.SorobanAddressCredentials({
    address: new Address(
      options.credentialPayer ?? payer.publicKey(),
    ).toScAddress(),
    nonce: xdr.Int64(options.nonce ?? 123n),
    signatureExpirationLedger: 0,
    signature: xdr.ScVal.scvVoid(),
  });
  const unsigned = new xdr.SorobanAuthorizationEntry({
    credentials: options.v2
      ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(credentials)
      : xdr.SorobanCredentials.sorobanCredentialsAddress(credentials),
    rootInvocation: options.subInvocation
      ? new xdr.SorobanAuthorizedInvocation({
          function: root.function,
          subInvocations: [root],
        })
      : root,
  });
  const signed = await authorizeEntry(
    unsigned,
    payer,
    expirationLedger,
    options.signatureNetwork ?? Networks.TESTNET,
  );
  const func = xdr.HostFunction.hostFunctionTypeInvokeContract(
    options.operationAmount === undefined
      ? invocation
      : new xdr.InvokeContractArgs({
          contractAddress: invocation.contractAddress,
          functionName: 'transfer',
          args: [
            args[0],
            args[1],
            nativeToScVal(options.operationAmount, { type: 'i128' }),
          ],
        }),
  );
  const tx = new TransactionBuilder(new Account(otherKey.publicKey(), '10'), {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.invokeHostFunction({ func, auth: [signed] }))
    .setTimeout(300)
    .build();
  const topics = [
    xdr.ScVal.scvSymbol('transfer'),
    args[0],
    args[1],
    xdr.ScVal.scvString('USDC'),
  ];
  const event = new xdr.ContractEvent({
    ext: xdr.ExtensionPoint.v0(),
    contractId: new xdr.ContractId(
      StrKey.decodeContract(options.contractId ?? contractId),
    ),
    type: xdr.ContractEventType.contract,
    body: xdr.ContractEventBody.v0(
      new xdr.ContractEventV0({ topics, data: args[2] }),
    ),
  });
  const closeTime = Math.floor(Date.now() / 1000);
  const transaction: rpc.Api.GetSuccessfulTransactionResponse = {
    status: rpc.Api.GetTransactionStatus.SUCCESS,
    txHash: Buffer.from(tx.hash()).toString('hex'),
    ledger: 150,
    latestLedger: 201,
    oldestLedger: 1,
    latestLedgerCloseTime: closeTime,
    oldestLedgerCloseTime: closeTime - 1000,
    createdAt: closeTime - 20,
    applicationOrder: 1,
    feeBump: false,
    envelopeXdr: tx.toEnvelope(),
    resultXdr: new xdr.TransactionResult({
      feeCharged: xdr.Int64(100n),
      result: xdr.TransactionResultResult.txSuccess([]),
      ext: xdr.TransactionResultExt.v0(),
    }),
    resultMetaXdr: xdr.TransactionMeta.v4(
      new xdr.TransactionMetaV4({
        ext: xdr.ExtensionPoint.v0(),
        txChangesBefore: [],
        txChangesAfter: [],
        operations: [
          new xdr.OperationMetaV2({
            ext: xdr.ExtensionPoint.v0(),
            changes: [],
            events: [event],
          }),
        ],
        sorobanMeta: null,
        events: [],
        diagnosticEvents: [],
      }),
    ),
    events: { transactionEventsXdr: [], contractEventsXdr: [[event]] },
  };
  const rpcEvent: rpc.Api.EventResponse = {
    id: eventCursor(150),
    ledger: 150,
    ledgerClosedAt: new Date((closeTime - 20) * 1000).toISOString(),
    transactionIndex: 1,
    operationIndex: 1,
    type: 'contract',
    contractId: new Contract(options.contractId ?? contractId),
    topic: topics,
    value: args[2],
    txHash: transaction.txHash,
  };
  const payload: PaymentPayload = {
    x402Version: 2,
    accepted: {
      scheme: 'exact',
      network: 'stellar:testnet',
      asset: options.contractId ?? contractId,
      amount: String(options.amount ?? 110000n),
      payTo: options.payTo ?? treasuryKey.publicKey(),
      maxTimeoutSeconds: 120,
      extra: {},
    },
    payload: { transaction: tx.toXDR() },
  };
  return { tx, signed, payload, transaction, rpcEvent, event };
}

export function eventCursor(ledger: number, end = false): string {
  const toid = (BigInt(ledger) << 32n) | (end ? 4294967295n : 4097n);
  return `${String(toid).padStart(19, '0')}-${end ? '4294967295' : '0000000000'}`;
}
