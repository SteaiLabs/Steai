import type { PaymentAuth } from './payment-auth';

export type ScanCoverage = {
  startLedger: number;
  targetLedger: number;
  scannedThroughLedger: number;
  oldestLedger?: number;
  latestLedger?: number;
  latestLedgerCloseTime?: string;
  cursor?: string;
  pages: number;
  complete: boolean;
  reason?: string;
};

/** Sensitive storage-only RPC evidence. Never expose signed envelopes in public DTOs. */
export type TransferProof = {
  version: 1;
  network: 'stellar:testnet';
  auth: PaymentAuth;
  txHash: string;
  ledger: number;
  closedAt: number;
  operationIndex: number;
  envelopeXdr: string;
  resultXdr: string;
  resultMetaXdr: string;
  eventXdr: string;
  observedAt: string;
};

/** Persist only after findTransfer returns absent with complete retained coverage. */
export type TransferAbsenceProof = {
  version: 1;
  kind: 'transfer_absence';
  auth: PaymentAuth;
  coverage: ScanCoverage;
  observedAt: string;
};

export type TransferSearchResult =
  | { outcome: 'matched'; proof: TransferProof; coverage: ScanCoverage }
  | { outcome: 'absent' | 'unknown'; coverage: ScanCoverage };

export type PayoutOperation = { destination: string; amount: string };
export type BuiltPayout = {
  envelopeXdr: string;
  txHash: string;
  startLedger: number;
  maxTime: string;
  opCount: number;
  totalAmount: string;
};
export type TransactionProof = {
  version: 1;
  network: 'stellar:testnet';
  txHash: string;
  ledger: number;
  envelopeXdr: string;
  resultXdr: string;
  resultMetaXdr: string;
};
export type PayoutObservation =
  | { outcome: 'confirmed' | 'failed'; proof: TransactionProof }
  | { outcome: 'absent' | 'unknown'; coverage: ScanCoverage };
