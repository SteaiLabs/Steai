import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Address,
  BASE_FEE,
  Keypair,
  Memo,
  Networks,
  Operation,
  rpc,
  scValToNative,
  StrKey,
  Transaction,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';

import type { PayoutConfig } from '@/api/payout/config/payout.config';
import type { AllConfigType } from '@/config/config.type';
import { atomicToDecimal, decimalToAtomic } from '@/utils/stellar-amount';
import {
  decodeEnvelope,
  extractTransferAuth,
  samePaymentAuth,
  type PaymentAuth,
} from './payment-auth';
import { StellarService } from './stellar.service';
import type {
  BuiltPayout,
  PayoutObservation,
  PayoutOperation,
  ScanCoverage,
  TransactionProof,
  TransferProof,
  TransferSearchResult,
} from './usdc-ledger.types';

const MAX_RPC_AGE_SECONDS = 120;
const PAGE_LIMIT = 1000;

@Injectable()
export class UsdcLedgerService {
  private readonly payout: PayoutConfig;
  private readonly treasury: string | undefined;

  constructor(
    private readonly stellar: StellarService,
    config: ConfigService<AllConfigType>,
  ) {
    this.payout = config.getOrThrow('payout', { infer: true });
    this.treasury = config.get('x402.gatewayTreasuryAddress', { infer: true });
  }

  /** No cache: callers persist sequence before submitting any payment. */
  async getLatestLedger(): Promise<rpc.Api.GetLatestLedgerResponse> {
    await this.assertNetwork();
    const latest = await this.stellar.rpc.getLatestLedger();
    if (!fresh(latest.closeTime)) throw new Error('RPC ledger is stale');
    return latest;
  }

  /** Complete paginated search. Even EMPTY pages can cover only 10,000 ledgers.
   * Completion comes from the RPC cursor high-water mark, never page length.
   * Source: stellar-rpc get_events.go and go-stellar-sdk/protocols/rpc/cursor.go.
   */
  async findTransfer(
    auth: PaymentAuth,
    startLedger: number,
    maxPages = 100,
  ): Promise<TransferSearchResult> {
    const coverage: ScanCoverage = {
      startLedger,
      targetLedger: auth.expirationLedger,
      scannedThroughLedger: startLedger - 1,
      pages: 0,
      complete: false,
    };
    const unknown = (reason: string): TransferSearchResult => ({
      outcome: 'unknown',
      coverage: { ...coverage, complete: false, reason },
    });
    try {
      this.assertExpectedAuth(auth);
      if (
        !Number.isSafeInteger(startLedger) ||
        startLedger < 1 ||
        startLedger > auth.expirationLedger ||
        !Number.isSafeInteger(maxPages) ||
        maxPages < 1
      )
        return unknown('invalid_range');
      await this.assertNetwork();
      const health = await this.stellar.rpc.getHealth();
      const target = health.latestLedger;
      coverage.targetLedger = Math.min(target, auth.expirationLedger);
      if (health.status !== 'healthy' || health.oldestLedger > startLedger)
        return unknown('outside_retention');
      let previousCursor = cursorPosition(startLedger, 0n, 0n) - 1n;
      let previousLatest = target;
      let previousClose = 0;
      let unresolvedCandidate = false;
      for (let page = 0; page < maxPages; page++) {
        const filters = [{ contractIds: [this.stellar.usdcContractId] }];
        const response = await this.stellar.rpc.getEvents(
          coverage.cursor
            ? { filters, cursor: coverage.cursor, limit: PAGE_LIMIT }
            : {
                filters,
                startLedger,
                endLedger: coverage.targetLedger + 1,
                limit: PAGE_LIMIT,
              },
        );
        coverage.pages++;
        coverage.oldestLedger = response.oldestLedger;
        coverage.latestLedger = response.latestLedger;
        coverage.latestLedgerCloseTime = response.latestLedgerCloseTime;
        if (
          !validRetention(
            response.oldestLedger,
            response.latestLedger,
            startLedger,
          ) ||
          response.latestLedger < previousLatest ||
          !fresh(response.latestLedgerCloseTime) ||
          Number(response.latestLedgerCloseTime) < previousClose
        )
          return unknown('stale_or_inconsistent_rpc');
        previousLatest = response.latestLedger;
        previousClose = Number(response.latestLedgerCloseTime);
        const cursor = parseEventCursor(response.cursor);
        if (
          !cursor ||
          cursor.position <= previousCursor ||
          cursor.ledger > response.latestLedger
        )
          return unknown('incomplete_cursor');
        let eventPosition = previousCursor;
        for (const event of response.events) {
          const position = parseEventCursor(event.id);
          if (
            !position ||
            position.position <= eventPosition ||
            position.position > cursor.position ||
            position.ledger !== event.ledger ||
            event.ledger < startLedger
          )
            return unknown('inconsistent_events');
          eventPosition = position.position;
          if (event.ledger > coverage.targetLedger) break;
          if (
            !this.matchesTransfer(
              event.contractId?.contractId(),
              event.topic,
              event.value,
              auth,
            )
          )
            continue;
          const transaction = await this.stellar.rpc.getTransaction(
            event.txHash,
          );
          // An event with unavailable tx/auth cannot be dismissed as a non-payment.
          if (
            transaction.status !== rpc.Api.GetTransactionStatus.SUCCESS ||
            transaction.ledger !== event.ledger ||
            transaction.txHash !== event.txHash
          ) {
            unresolvedCandidate = true;
            continue;
          }
          const envelope = TransactionBuilder.fromXDR(
            transaction.envelopeXdr.toXdr('base64'),
            this.stellar.networkPassphrase,
          );
          if (Buffer.from(envelope.hash()).toString('hex') !== event.txHash)
            return unknown('envelope_hash_mismatch');
          // RPC event operationIndex differs for legacy Soroban metadata (0).
          // Bind against the actual envelope and per-operation result metadata.
          const proof = this.proveTransfer(transaction, auth);
          if (proof) return { outcome: 'matched', proof, coverage };
          // Same-value transfers with another nonce are irrelevant; a missing or
          // unsupported envelope remains unknown rather than proving absence.
          try {
            const candidateTx = decodeEnvelope(
              transaction.envelopeXdr,
              this.stellar.networkPassphrase,
            );
            if (candidateTx.operations.length !== 1)
              throw new Error('Ambiguous envelope');
            const candidate = extractTransferAuth(
              candidateTx,
              this.stellar.usdcContractId,
              this.stellar.networkPassphrase,
            );
            if (
              !this.proveTransfer(transaction, candidate) ||
              candidate.payer !== auth.payer ||
              candidate.payTo !== auth.payTo ||
              candidate.amount !== auth.amount ||
              candidate.nonce === auth.nonce
            )
              unresolvedCandidate = true;
          } catch {
            unresolvedCandidate = true;
          }
        }
        coverage.cursor = response.cursor;
        coverage.scannedThroughLedger = Math.min(
          cursor.completeThrough,
          coverage.targetLedger,
        );
        previousCursor = cursor.position;
        if (coverage.scannedThroughLedger >= coverage.targetLedger) {
          const endHealth = await this.stellar.rpc.getHealth();
          if (
            endHealth.status !== 'healthy' ||
            endHealth.oldestLedger > startLedger ||
            endHealth.latestLedger < response.latestLedger
          )
            return unknown('retention_changed');
          coverage.complete = true;
          if (unresolvedCandidate) return unknown('unresolved_candidate');
          if (
            response.latestLedger <= auth.expirationLedger ||
            coverage.targetLedger < auth.expirationLedger
          )
            return unknown('authorization_still_live');
          return { outcome: 'absent', coverage };
        }
      }
      return unknown('page_limit');
    } catch {
      return unknown('rpc_or_validation_error');
    }
  }

  /** For fresh off-chain identity proof ONLY, after signature/facilitator validation.
   * A live auth with no nonce entry at a fresh RPC ledger is unconsumed. Once auth
   * expires nonce entries may disappear, so absence must NEVER prove unpaid then.
   */
  async isPaymentAuthUnconsumed(expected: PaymentAuth): Promise<boolean> {
    this.assertExpectedAuth(expected);
    const latest = await this.getLatestLedger();
    if (
      !Number.isSafeInteger(latest.sequence) ||
      latest.sequence <= 0 ||
      !Number.isSafeInteger(expected.expirationLedger) ||
      expected.expirationLedger <= latest.sequence
    )
      return false;
    const nonceKey = xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(expected.payer).toScAddress(),
        key: xdr.ScVal.scvLedgerKeyNonce(
          new xdr.ScNonceKey({ nonce: xdr.Int64(BigInt(expected.nonce)) }),
        ),
        durability: xdr.ContractDataDurability.temporary,
      }),
    );
    const entries = await this.stellar.rpc.getLedgerEntries(nonceKey);
    if (
      !Number.isSafeInteger(entries.latestLedger) ||
      entries.latestLedger < latest.sequence ||
      entries.latestLedger >= expected.expirationLedger
    )
      return false;
    return Array.isArray(entries.entries) && entries.entries.length === 0;
  }

  /** A settlement hash is merely a lookup hint until this returns chain evidence. */
  async getTransferProof(
    txHash: string,
    expected: PaymentAuth,
  ): Promise<TransferProof | null> {
    if (!/^[a-f0-9]{64}$/.test(txHash)) return null;
    await this.assertNetwork();
    const transaction = await this.stellar.rpc.getTransaction(txHash);
    return transaction.txHash === txHash
      ? this.proveTransfer(transaction, expected)
      : null;
  }

  /** Validates full envelope + signed credentials + successful SAC event. Nonce alone is insufficient. */
  proveTransfer(
    transaction: rpc.Api.GetTransactionResponse,
    expected: PaymentAuth,
    operationIndex?: number,
  ): TransferProof | null {
    try {
      this.assertExpectedAuth(expected);
      if (
        transaction.status !== rpc.Api.GetTransactionStatus.SUCCESS ||
        (transaction.resultXdr.result.type !== 'txSuccess' &&
          transaction.resultXdr.result.type !== 'txFeeBumpInnerSuccess')
      )
        return null;
      const outer = TransactionBuilder.fromXDR(
        transaction.envelopeXdr.toXdr('base64'),
        this.stellar.networkPassphrase,
      );
      if (Buffer.from(outer.hash()).toString('hex') !== transaction.txHash)
        return null;
      const tx = decodeEnvelope(
        transaction.envelopeXdr,
        this.stellar.networkPassphrase,
      );
      for (let index = 0; index < tx.operations.length; index++) {
        if (operationIndex !== undefined && index !== operationIndex) continue;
        let auth: PaymentAuth;
        try {
          auth = extractTransferAuth(
            tx,
            this.stellar.usdcContractId,
            this.stellar.networkPassphrase,
            index,
          );
        } catch {
          continue;
        }
        if (
          !samePaymentAuth(auth, expected) ||
          transaction.ledger > auth.expirationLedger
        )
          continue;
        const event = eventsInMeta(
          transaction.resultMetaXdr,
          index,
          tx.operations.length,
        ).find(
          (item) =>
            item.type.value !== xdr.ContractEventType.diagnostic.value &&
            this.matchesTransfer(
              item.contractId
                ? StrKey.encodeContract(item.contractId.value)
                : undefined,
              item.body.value.topics,
              item.body.value.data,
              expected,
            ),
        );
        if (!event) continue;
        return {
          version: 1,
          network: 'stellar:testnet',
          auth,
          txHash: transaction.txHash,
          ledger: transaction.ledger,
          closedAt: transaction.createdAt,
          operationIndex: index,
          envelopeXdr: transaction.envelopeXdr.toXdr('base64'),
          resultXdr: transaction.resultXdr.toXdr('base64'),
          resultMetaXdr: transaction.resultMetaXdr.toXdr('base64'),
          eventXdr: event.toXdr('base64'),
          observedAt: new Date().toISOString(),
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  /** Reuse only trusted, server-written DB evidence after RPC retention expires.
   * This validates its bindings; it is NOT an acceptance path for client-supplied proofs.
   */
  matchesStoredTransferProof(
    proof: TransferProof,
    expected: PaymentAuth,
  ): boolean {
    try {
      this.assertExpectedAuth(expected);
      if (
        proof.version !== 1 ||
        proof.network !== 'stellar:testnet' ||
        !samePaymentAuth(proof.auth, expected) ||
        !Number.isSafeInteger(proof.ledger) ||
        proof.ledger <= 0 ||
        proof.ledger > expected.expirationLedger
      )
        return false;
      const outer = TransactionBuilder.fromXDR(
        proof.envelopeXdr,
        this.stellar.networkPassphrase,
      );
      if (Buffer.from(outer.hash()).toString('hex') !== proof.txHash)
        return false;
      const result = xdr.TransactionResult.fromXdr(proof.resultXdr, 'base64');
      if (
        result.result.type !== 'txSuccess' &&
        result.result.type !== 'txFeeBumpInnerSuccess'
      )
        return false;
      const meta = xdr.TransactionMeta.fromXdr(proof.resultMetaXdr, 'base64');
      const tx = decodeEnvelope(
        proof.envelopeXdr,
        this.stellar.networkPassphrase,
      );
      const auth = extractTransferAuth(
        tx,
        this.stellar.usdcContractId,
        this.stellar.networkPassphrase,
        proof.operationIndex,
      );
      const event = xdr.ContractEvent.fromXdr(proof.eventXdr, 'base64');
      return (
        samePaymentAuth(auth, expected) &&
        eventsInMeta(meta, proof.operationIndex, tx.operations.length).some(
          (item) => item.equals(event),
        ) &&
        event.type.value !== xdr.ContractEventType.diagnostic.value &&
        this.matchesTransfer(
          event.contractId
            ? StrKey.encodeContract(event.contractId.value)
            : undefined,
          event.body.value.topics,
          event.body.value.data,
          expected,
        )
      );
    } catch {
      return false;
    }
  }

  /** Fresh, uncached classic SAC-backed trustline balance in atomic units. */
  async getTreasuryBalance(): Promise<{ amount: string; ledger: number }> {
    await this.assertNetwork();
    if (!this.treasury) throw new Error('Treasury is not configured');
    const key = xdr.LedgerKey.trustline(
      new xdr.LedgerKeyTrustLine({
        accountId: Keypair.fromPublicKey(this.treasury).xdrAccountId(),
        asset: this.stellar.usdcAsset.toTrustLineXdrObject(),
      }),
    );
    const latest = await this.getLatestLedger();
    const result = await this.stellar.rpc.getLedgerEntries(key);
    if (result.latestLedger < latest.sequence)
      throw new Error('Stale treasury balance');
    const entry = result.entries.find((item) => item.key.equals(key));
    if (
      !entry ||
      entry.val.type !== 'trustline' ||
      !(entry.val.value.flags & xdr.TrustLineFlags.authorizedFlag.value)
    )
      throw new Error('Treasury USDC trustline unavailable');
    return {
      amount: entry.val.value.balance.toString(),
      ledger: result.latestLedger,
    };
  }

  /** Build only. The caller MUST persist XDR/hash/assignments atomically before sendPayout. */
  async buildPayout(
    operations: PayoutOperation[],
    batchId: string,
  ): Promise<BuiltPayout> {
    const signer = this.requirePayoutSigner();
    const latest = await this.getLatestLedger();
    if (
      !operations.length ||
      operations.length > Math.min(100, this.payout.maxOpsPerTx) ||
      !/^[a-f0-9-]{36}$/i.test(batchId)
    )
      throw new Error('Invalid payout batch');
    const account = await this.stellar.rpc.getAccount(signer.publicKey());
    const maxTime = String(Number(latest.closeTime) + 300);
    const builder = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: this.stellar.networkPassphrase,
    })
      .addMemo(Memo.text(`steai-payout:${batchId.slice(0, 8)}`))
      .setTimebounds(0, Number(maxTime));
    let total = 0n;
    for (const operation of operations) {
      if (
        !StrKey.isValidEd25519PublicKey(operation.destination) ||
        operation.destination === this.treasury ||
        !/^[1-9]\d*$/.test(operation.amount) ||
        BigInt(operation.amount) > 9223372036854775807n
      )
        throw new Error('Invalid payout operation');
      total += BigInt(operation.amount);
      builder.addOperation(
        Operation.payment({
          destination: operation.destination,
          asset: this.stellar.usdcAsset,
          amount: atomicToDecimal(operation.amount),
        }),
      );
    }
    if (total > 9223372036854775807n)
      throw new Error('Payout total exceeds ledger storage range');
    const tx = builder.build();
    tx.sign(signer);
    return {
      envelopeXdr: tx.toXDR(),
      txHash: Buffer.from(tx.hash()).toString('hex'),
      startLedger: latest.sequence,
      maxTime,
      opCount: operations.length,
      totalAmount: total.toString(),
    };
  }

  decodePayoutOperations(envelopeXdr: string): PayoutOperation[] {
    const tx = TransactionBuilder.fromXDR(
      envelopeXdr,
      this.stellar.networkPassphrase,
    );
    if (
      !(tx instanceof Transaction) ||
      tx.source !== this.treasury ||
      !tx.operations.length ||
      tx.operations.length > 100
    )
      throw new Error('Invalid payout envelope');
    return tx.operations.map((op) => {
      if (
        op.type !== 'payment' ||
        (op.source && op.source !== this.treasury) ||
        !op.asset.equals(this.stellar.usdcAsset)
      )
        throw new Error('Invalid payout operation');
      return {
        destination: op.destination,
        amount: decimalToAtomic(op.amount),
      };
    });
  }

  async assertPayoutReady(): Promise<void> {
    this.requirePayoutSigner();
    await this.assertNetwork();
  }

  /** Bind persisted recovery bounds to the exact signed envelope before resend/release. */
  matchesPreparedPayout(
    envelopeXdr: string,
    expectedHash: string,
    maxTime: string,
    expected: PayoutOperation[],
  ): boolean {
    try {
      const signer = this.requirePayoutSigner();
      const tx = TransactionBuilder.fromXDR(
        envelopeXdr,
        this.stellar.networkPassphrase,
      );
      return (
        tx instanceof Transaction &&
        /^[1-9]\d*$/.test(maxTime) &&
        tx.timeBounds?.minTime === '0' &&
        tx.timeBounds.maxTime === maxTime &&
        Buffer.from(tx.hash()).toString('hex') === expectedHash &&
        tx.signatures.length === 1 &&
        signer.verify(tx.hash(), tx.signatures[0].signature.value) &&
        samePayoutOperations(this.decodePayoutOperations(envelopeXdr), expected)
      );
    } catch {
      return false;
    }
  }

  /** Durable, server-written confirmation; never accept client-supplied proofs. */
  matchesStoredPayoutProof(
    proof: TransactionProof,
    expectedHash: string,
    expected: PayoutOperation[],
  ): boolean {
    return this.matchesPayoutProof(proof, expectedHash, expected, true);
  }

  matchesStoredPayoutFailureProof(
    proof: TransactionProof,
    expectedHash: string,
    expected: PayoutOperation[],
  ): boolean {
    return this.matchesPayoutProof(proof, expectedHash, expected, false);
  }

  private matchesPayoutProof(
    proof: TransactionProof,
    expectedHash: string,
    expected: PayoutOperation[],
    successful: boolean,
  ): boolean {
    try {
      if (
        this.stellar.networkPassphrase !== Networks.TESTNET ||
        proof.version !== 1 ||
        proof.network !== 'stellar:testnet' ||
        proof.txHash !== expectedHash ||
        !/^[a-f0-9]{64}$/.test(expectedHash) ||
        !Number.isSafeInteger(proof.ledger) ||
        proof.ledger <= 0
      )
        return false;
      const tx = TransactionBuilder.fromXDR(
        proof.envelopeXdr,
        this.stellar.networkPassphrase,
      );
      const result = xdr.TransactionResult.fromXdr(proof.resultXdr, 'base64');
      if (
        Buffer.from(tx.hash()).toString('hex') !== expectedHash ||
        result.result.type === 'txFeeBumpInnerSuccess' ||
        result.result.type === 'txFeeBumpInnerFailed' ||
        (result.result.type === 'txSuccess') !== successful
      )
        return false;
      // The decoder enforces classic USDC, treasury source (including each
      // operation's override), payment-only operations, and the protocol limit.
      return samePayoutOperations(
        this.decodePayoutOperations(proof.envelopeXdr),
        expected,
      );
    } catch {
      return false;
    }
  }

  provePayout(
    transaction: rpc.Api.GetTransactionResponse,
    expectedHash: string,
    expected: PayoutOperation[],
  ): TransactionProof | null {
    if (transaction.status !== rpc.Api.GetTransactionStatus.SUCCESS)
      return null;
    const proof: TransactionProof = {
      version: 1,
      network: 'stellar:testnet',
      txHash: transaction.txHash,
      ledger: transaction.ledger,
      envelopeXdr: transaction.envelopeXdr.toXdr('base64'),
      resultXdr: transaction.resultXdr.toXdr('base64'),
      resultMetaXdr: transaction.resultMetaXdr.toXdr('base64'),
    };
    return this.matchesStoredPayoutProof(proof, expectedHash, expected)
      ? proof
      : null;
  }

  async sendPayout(
    envelopeXdr: string,
    expectedHash: string,
  ): Promise<rpc.Api.SendTransactionResponse> {
    const signer = this.requirePayoutSigner();
    await this.assertNetwork();
    this.decodePayoutOperations(envelopeXdr);
    const tx = TransactionBuilder.fromXDR(
      envelopeXdr,
      this.stellar.networkPassphrase,
    );
    if (
      Buffer.from(tx.hash()).toString('hex') !== expectedHash ||
      tx.signatures.length !== 1 ||
      !signer.verify(tx.hash(), tx.signatures[0].signature.value)
    )
      throw new Error('Payout hash or signature mismatch');
    return this.stellar.rpc.sendTransaction(tx);
  }

  /** One bounded poll. NOT_FOUND is conclusive only with retained lifetime coverage
   * and RPC ledger CLOSE TIME past max_time, never the local wall clock.
   */
  async observePayout(
    txHash: string,
    startLedger: number,
    maxTime: string,
  ): Promise<PayoutObservation> {
    const coverage: ScanCoverage = {
      startLedger,
      targetLedger: startLedger,
      scannedThroughLedger: startLedger - 1,
      pages: 0,
      complete: false,
    };
    const unknown = (reason: string): PayoutObservation => ({
      outcome: 'unknown',
      coverage: { ...coverage, reason },
    });
    try {
      if (
        !/^[a-f0-9]{64}$/.test(txHash) ||
        !Number.isSafeInteger(startLedger) ||
        startLedger <= 0 ||
        !/^[1-9]\d*$/.test(maxTime)
      )
        return unknown('invalid_range');
      await this.assertNetwork();
      const health = await this.stellar.rpc.getHealth();
      const tx = await this.stellar.rpc.getTransaction(txHash);
      if (tx.txHash !== txHash) return unknown('transaction_hash_mismatch');
      if (tx.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) {
        const envelope = TransactionBuilder.fromXDR(
          tx.envelopeXdr.toXdr('base64'),
          this.stellar.networkPassphrase,
        );
        if (Buffer.from(envelope.hash()).toString('hex') !== txHash)
          return unknown('envelope_hash_mismatch');
        const successfulResult =
          tx.resultXdr.result.type === 'txSuccess' ||
          tx.resultXdr.result.type === 'txFeeBumpInnerSuccess';
        if (
          successfulResult !==
          (tx.status === rpc.Api.GetTransactionStatus.SUCCESS)
        )
          return unknown('inconsistent_transaction_result');
        return {
          outcome:
            tx.status === rpc.Api.GetTransactionStatus.SUCCESS
              ? 'confirmed'
              : 'failed',
          proof: {
            version: 1,
            network: 'stellar:testnet',
            txHash,
            ledger: tx.ledger,
            envelopeXdr: tx.envelopeXdr.toXdr('base64'),
            resultXdr: tx.resultXdr.toXdr('base64'),
            resultMetaXdr: tx.resultMetaXdr.toXdr('base64'),
          },
        };
      }
      Object.assign(coverage, {
        oldestLedger: tx.oldestLedger,
        latestLedger: tx.latestLedger,
        latestLedgerCloseTime: String(tx.latestLedgerCloseTime),
        targetLedger: tx.latestLedger,
        scannedThroughLedger: tx.latestLedger,
      });
      if (
        health.status !== 'healthy' ||
        health.oldestLedger > startLedger ||
        !validRetention(tx.oldestLedger, tx.latestLedger, startLedger) ||
        tx.latestLedger < health.latestLedger ||
        !fresh(tx.latestLedgerCloseTime)
      )
        return unknown('stale_or_outside_retention');
      if (BigInt(tx.latestLedgerCloseTime) <= BigInt(maxTime))
        return unknown('timebound_still_live');
      coverage.complete = true;
      return { outcome: 'absent', coverage };
    } catch {
      return unknown('rpc_or_validation_error');
    }
  }

  private matchesTransfer(
    contractId: string | undefined,
    topics: xdr.ScVal[],
    value: xdr.ScVal,
    auth: PaymentAuth,
  ): boolean {
    if (
      contractId !== this.stellar.usdcContractId ||
      topics[0]?.type !== 'scvSymbol' ||
      topics[0].value.toString() !== 'transfer'
    )
      return false;
    // Unknown configured-SAC transfer formats invalidate absence inference.
    if (
      (topics.length !== 3 && topics.length !== 4) ||
      topics[1]?.type !== 'scvAddress' ||
      topics[2]?.type !== 'scvAddress' ||
      (value.type !== 'scvI128' && value.type !== 'scvMap')
    )
      throw new Error('Unsupported SAC transfer event');
    // Protocol 23 muxed transfers wrap the amount in { amount, to_muxed_id }.
    const amount =
      value.type === 'scvI128'
        ? value
        : value.type === 'scvMap'
          ? value.value?.find(
              (item) =>
                item.key.type === 'scvSymbol' &&
                item.key.value.toString() === 'amount',
            )?.val
          : undefined;
    if (amount?.type !== 'scvI128') throw new Error('Unsupported SAC amount');
    return (
      Address.fromScVal(topics[1]).toString() === auth.payer &&
      Address.fromScVal(topics[2]).toString() === auth.payTo &&
      String(scValToNative(amount)) === auth.amount
    );
  }

  private assertExpectedAuth(auth: PaymentAuth): void {
    if (
      auth.network !== 'stellar:testnet' ||
      auth.contractId !== this.stellar.usdcContractId ||
      auth.payTo !== this.treasury ||
      !/^[a-f0-9]{64}$/.test(auth.signedAuthDigest)
    )
      throw new Error('Invalid payment identity');
  }

  private async assertNetwork(): Promise<void> {
    if (
      this.stellar.networkPassphrase !== Networks.TESTNET ||
      this.stellar.usdcAsset.contractId(Networks.TESTNET) !==
        this.stellar.usdcContractId ||
      (await this.stellar.rpc.getNetwork()).passphrase !== Networks.TESTNET
    )
      throw new Error('RPC network or USDC SAC mismatch');
  }

  private requirePayoutSigner(): Keypair {
    if (
      !this.payout.enabled ||
      this.stellar.networkPassphrase !== Networks.TESTNET
    )
      throw new Error('Testnet payouts are not enabled');
    let signer: Keypair;
    try {
      signer = Keypair.fromSecret(this.payout.treasurySecretKey ?? '');
    } catch {
      throw new Error('Payout signing key unavailable');
    }
    if (signer.publicKey() !== this.treasury)
      throw new Error('Payout signing key mismatch');
    return signer;
  }
}

function samePayoutOperations(
  actual: PayoutOperation[],
  expected: PayoutOperation[],
): boolean {
  const key = (op: PayoutOperation) =>
    JSON.stringify([op.destination, op.amount]);
  return (
    JSON.stringify(actual.map(key).sort()) ===
    JSON.stringify(expected.map(key).sort())
  );
}

function eventsInMeta(
  meta: xdr.TransactionMeta,
  index: number,
  operationCount: number,
): xdr.ContractEvent[] {
  if (meta.type === 'v4') return meta.value.operations[index]?.events ?? [];
  if (meta.type === 'v3' && operationCount === 1 && index === 0)
    return meta.value.sorobanMeta?.events ?? [];
  return [];
}

function fresh(closeTime: string | number): boolean {
  const seconds = Number(closeTime);
  const age = Date.now() / 1000 - seconds;
  return (
    Number.isSafeInteger(seconds) && age >= -30 && age <= MAX_RPC_AGE_SECONDS
  );
}

function validRetention(
  oldest: number,
  latest: number,
  start: number,
): boolean {
  return (
    Number.isSafeInteger(oldest) &&
    Number.isSafeInteger(latest) &&
    oldest > 0 &&
    oldest <= start &&
    latest >= start
  );
}

// RPC toid = (ledger << 32) | (transaction << 12) | operation.
function cursorPosition(ledger: number, suffix: bigint, event: bigint): bigint {
  return (((BigInt(ledger) << 32n) | suffix) << 32n) | event;
}
function parseEventCursor(
  cursor: string,
): { ledger: number; position: bigint; completeThrough: number } | null {
  if (!/^\d{19}-\d{10}$/.test(cursor)) return null;
  const [toidText, eventText] = cursor.split('-');
  const toid = BigInt(toidText);
  const event = BigInt(eventText);
  const ledger = Number(toid >> 32n);
  if (ledger < 1 || ledger > 2147483647 || event > 4294967295n) return null;
  const endOfLedger =
    (toid & 4294967295n) === 4294967295n && event === 4294967295n;
  return {
    ledger,
    position: (toid << 32n) | event,
    completeThrough: endOfLedger ? ledger : ledger - 1,
  };
}
