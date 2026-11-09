import { randomBytes, randomUUID } from "node:crypto";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  parseConfig,
  resolveSteaiHome,
  TESTNET,
  type BridgeConfig,
} from "./config.js";
import {
  assertSpendingAllowed,
  atomicToDecimal,
  decimalToAtomic,
  MAX_ATOMIC_AMOUNT,
  normalizeCategory,
  normalizedCategories,
  type SpendingLimits,
} from "./limits.js";
import { fingerprintBody } from "./request-fingerprint.js";
import {
  atomicWriteFile,
  BridgeError,
  ensurePrivateHome,
  readSafeFile,
  withFileLock,
} from "./safe-files.js";

export const SPEND_LOCK_FILE = ".spend-ledger.lock";
export const SPEND_LEDGER_FILE = "spend-ledger.json";
export const MAX_RESERVATIONS = 500;
const MAX_LEDGER_BYTES = 1_048_576;
const invalid = () =>
  new BridgeError(
    "Invalid or inconsistent spend ledger; restore trusted state. Never reset it to an empty budget.",
  );
const uuid = z.string().uuid();
const requestIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const timestamp = z
  .string()
  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
  .refine(
    (v) => Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v,
  );
const atomic = z
  .string()
  .max(19)
  .regex(/^(0|[1-9]\d*)$/)
  .refine((v) => /^\d{1,19}$/.test(v) && BigInt(v) <= MAX_ATOMIC_AMOUNT);
const bindingSchema = z
  .object({
    payer: z.string().length(56),
    gatewayUrl: z.string().max(2048),
    network: z.literal(TESTNET.network),
    asset: z.literal(TESTNET.usdcContractId),
  })
  .strict();
const evidenceSchema = z.discriminatedUnion("charged", [
  z
    .object({
      source: z.literal("gateway"),
      conclusive: z.literal(true),
      requestId: requestIdSchema,
      charged: z.literal(true),
      transactionHash: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .strict(),
  z
    .object({
      source: z.literal("gateway"),
      conclusive: z.literal(true),
      requestId: requestIdSchema,
      charged: z.literal(false),
    })
    .strict(),
]);
const unsentSchema = z
  .object({
    source: z.literal("unsent"),
    confirmedNeverSignedOrSent: z.literal(true),
  })
  .strict();
const recordSchema = z
  .object({
    id: uuid,
    idempotencyKey: uuid,
    resultToken: z
      .string()
      .regex(/^[A-Za-z0-9_-]{43}$/)
      .refine((v) => Buffer.from(v, "base64url").toString("base64url") === v),
    serviceId: uuid,
    serviceSlug: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[^\x00-\x1f\x7f]+$/),
    category: z.string().max(50),
    amountAtomic: atomic.refine((v) => v !== "0"),
    maxPriceAtomic: atomic.optional(),
    bodyFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    state: z.enum(["reserved", "unknown", "charged", "not_charged"]),
    createdAt: timestamp,
    updatedAt: timestamp,
    signingStartedAt: timestamp.optional(),
    resolvedAt: timestamp.optional(),
    requestId: requestIdSchema.optional(),
    resolution: z.union([evidenceSchema, unsentSchema]).optional(),
  })
  .strict();
const ledgerSchema = z
  .object({
    version: z.literal(1),
    id: uuid,
    binding: bindingSchema,
    createdAt: timestamp,
    observedAt: timestamp,
    reservations: z.array(recordSchema).max(MAX_RESERVATIONS),
  })
  .strict();
type State = z.infer<typeof ledgerSchema>;
type RecordEntry = z.infer<typeof recordSchema>;
export type GatewayEvidence = z.infer<typeof evidenceSchema>;
export type Reservation = RecordEntry & { binding: State["binding"] };
export type ReserveInput = {
  serviceId: string;
  serviceSlug: string;
  category: string;
  price: string;
  input: unknown;
  maxPrice?: string;
};

function binding(config: BridgeConfig): State["binding"] {
  return {
    payer: config.address,
    gatewayUrl: config.gatewayUrl,
    network: config.network,
    asset: config.usdcContractId,
  };
}
function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw invalid();
  }
}
function parseState(value: unknown, config: BridgeConfig): State {
  const parsed = ledgerSchema.safeParse(value);
  if (!parsed.success) throw invalid();
  const state = parsed.data;
  if (
    state.id !== config.spendLedgerId ||
    !isDeepStrictEqual(state.binding, binding(config)) ||
    state.createdAt > state.observedAt
  )
    throw invalid();
  const ids = new Set<string>(),
    keys = new Set<string>(),
    tokens = new Set<string>(),
    requests = new Set<string>();
  for (const row of state.reservations) {
    if (
      ids.has(row.id) ||
      keys.has(row.idempotencyKey) ||
      tokens.has(row.resultToken) ||
      (row.requestId && requests.has(row.requestId)) ||
      row.createdAt < state.createdAt ||
      row.updatedAt < row.createdAt ||
      row.updatedAt > state.observedAt ||
      row.category !== normalizeCategory(row.category) ||
      (row.signingStartedAt &&
        (row.signingStartedAt < row.createdAt ||
          row.signingStartedAt > row.updatedAt)) ||
      (row.resolvedAt &&
        (row.resolvedAt < (row.signingStartedAt ?? row.createdAt) ||
          row.resolvedAt > row.updatedAt)) ||
      (row.requestId && !row.signingStartedAt)
    )
      throw invalid();
    ids.add(row.id);
    keys.add(row.idempotencyKey);
    tokens.add(row.resultToken);
    if (row.requestId) requests.add(row.requestId);
    if (row.state === "reserved" || row.state === "unknown") {
      if (
        row.resolution ||
        row.resolvedAt ||
        (row.state === "unknown" && !row.signingStartedAt)
      )
        throw invalid();
    } else {
      if (!row.resolution || !row.resolvedAt) throw invalid();
      if (row.resolution.source === "unsent") {
        if (
          row.state !== "not_charged" ||
          row.signingStartedAt ||
          row.requestId
        )
          throw invalid();
      } else if (
        !row.signingStartedAt ||
        row.resolution.requestId !== row.requestId ||
        row.resolution.charged !== (row.state === "charged")
      )
        throw invalid();
    }
  }
  return state;
}
function encode(state: State, config: BridgeConfig): string {
  const text = JSON.stringify(parseState(state, config)) + "\n";
  if (Buffer.byteLength(text) > MAX_LEDGER_BYTES) throw invalid();
  return text;
}
function totals(state: State, now: string) {
  let confirmedTodayAtomic = 0n,
    reservedAtomic = 0n;
  for (const row of state.reservations) {
    if (row.state === "reserved" || row.state === "unknown")
      reservedAtomic += BigInt(row.amountAtomic);
    else if (
      row.state === "charged" &&
      row.resolvedAt!.slice(0, 10) === now.slice(0, 10)
    )
      confirmedTodayAtomic += BigInt(row.amountAtomic);
  }
  return { confirmedTodayAtomic, reservedAtomic };
}
function lookup(state: State, id: string): RecordEntry {
  if (!uuid.safeParse(id).success)
    throw new BridgeError("Invalid reservation ID.");
  const row = state.reservations.find((row) => row.id === id);
  if (!row) throw new BridgeError("Reservation not found.");
  return row;
}
function snapshot(state: State, row: RecordEntry): Reservation {
  return structuredClone({ ...row, binding: state.binding });
}
function attachRequest(row: RecordEntry, requestId: string): void {
  if (
    !requestIdSchema.safeParse(requestId).success ||
    !row.signingStartedAt ||
    (row.requestId && row.requestId !== requestId)
  ) {
    throw new BridgeError("Request identity conflicts with this reservation.");
  }
  row.requestId = requestId;
}

/** Private recovery API: returned reservations contain capabilities. Never serialize them to MCP/logs. */
export class SpendLedger {
  readonly home: string;
  constructor(
    home: string,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.home = resolveSteaiHome(home);
  }

  private time(): string {
    const result = this.now();
    if (!(result instanceof Date) || !Number.isFinite(result.getTime()))
      throw new BridgeError("Invalid ledger clock.");
    const time = result.toISOString();
    if (!timestamp.safeParse(time).success)
      throw new BridgeError("Invalid ledger clock.");
    return time;
  }
  private async locked<T>(
    run: (config: BridgeConfig, originalConfig: string) => Promise<T>,
  ): Promise<T> {
    await ensurePrivateHome(this.home);
    return withFileLock(join(this.home, SPEND_LOCK_FILE), async () => {
      const text = await readSafeFile(join(this.home, "config.json"));
      if (text === undefined)
        throw new BridgeError(
          "Bridge configuration missing; no budget state was reset.",
        );
      return run(parseConfig(json(text)), text);
    });
  }
  private async state<T>(
    run: (state: State, config: BridgeConfig, now: string) => T,
  ): Promise<T> {
    return this.locked(async (config) => {
      const path = join(this.home, SPEND_LEDGER_FILE);
      const text = await readSafeFile(path, true, MAX_LEDGER_BYTES);
      if (!config.spendLedgerId || text === undefined)
        throw new BridgeError(
          "Spend ledger is uninitialized or missing. Run init only for a new ledger; restore missing initialized state.",
        );
      const state = parseState(json(text), config);
      const now = this.time();
      if (now < state.observedAt)
        throw new BridgeError("Clock moved backwards; spending is blocked.");
      const before = JSON.stringify(state);
      const result = run(state, config, now);
      if (JSON.stringify(state) !== before) {
        state.observedAt = now;
        await atomicWriteFile(path, encode(state, config), text);
      }
      return result;
    });
  }

  /** Pin FIRST, then create once. Crash between writes fails closed; init never repairs by resetting. */
  async initialize(): Promise<void> {
    await this.locked(async (config, originalConfig) => {
      const path = join(this.home, SPEND_LEDGER_FILE);
      const existing = await readSafeFile(path, true, MAX_LEDGER_BYTES);
      if (config.spendLedgerId) {
        if (existing === undefined)
          throw new BridgeError(
            "Initialized spend ledger missing; restore trusted state, do not reset the budget.",
          );
        parseState(json(existing), config);
        return;
      }
      if (existing !== undefined)
        throw new BridgeError(
          "Unbound spend ledger exists; refusing to replace it.",
        );
      const now = this.time();
      const initialized = { ...config, spendLedgerId: randomUUID() };
      const state: State = {
        version: 1,
        id: initialized.spendLedgerId,
        binding: binding(config),
        createdAt: now,
        observedAt: now,
        reservations: [],
      };
      const initialState = encode(state, initialized);
      await atomicWriteFile(
        join(this.home, "config.json"),
        JSON.stringify(initialized, null, 2) + "\n",
        originalConfig,
      );
      await atomicWriteFile(path, initialState, undefined);
    });
  }

  /** Resolve only after the reservation has been synced; caller must beginSigning before any authorization. */
  async reserve(input: ReserveInput): Promise<Reservation> {
    const amountAtomic = decimalToAtomic(input.price);
    const maxPriceAtomic =
      input.maxPrice === undefined
        ? undefined
        : decimalToAtomic(input.maxPrice, true);
    const bodyFingerprint = fingerprintBody(input.input);
    const category = normalizeCategory(input.category);
    const { serviceId, serviceSlug } = input;
    return this.state((state, config, now) => {
      if (state.reservations.length >= MAX_RESERVATIONS)
        throw new BridgeError(
          "Spend ledger is full; reservations cannot be discarded automatically.",
        );
      assertSpendingAllowed(
        config.limits,
        { amountAtomic, category, maxPriceAtomic },
        totals(state, now),
      );
      const row: RecordEntry = {
        id: randomUUID(),
        idempotencyKey: randomUUID(),
        resultToken: randomBytes(32).toString("base64url"),
        serviceId,
        serviceSlug,
        category,
        amountAtomic: amountAtomic.toString(),
        ...(maxPriceAtomic === undefined
          ? {}
          : { maxPriceAtomic: maxPriceAtomic.toString() }),
        bodyFingerprint,
        state: "reserved",
        createdAt: now,
        updatedAt: now,
      };
      if (!recordSchema.safeParse(row).success)
        throw new BridgeError("Invalid reservation details.");
      state.reservations.push(row);
      return snapshot(state, row);
    });
  }

  /** Durable point of no return BEFORE signing/sending, even if a crash follows immediately. */
  async beginSigning(id: string): Promise<Reservation> {
    return this.state((state, config, now) => {
      const row = lookup(state, id);
      if (row.state !== "reserved" || row.signingStartedAt)
        throw new BridgeError(
          "Authorization already started or reservation resolved; recover instead of signing again.",
        );
      const balances = totals(state, now);
      balances.reservedAtomic -= BigInt(row.amountAtomic);
      assertSpendingAllowed(
        config.limits,
        {
          amountAtomic: BigInt(row.amountAtomic),
          category: row.category,
          ...(row.maxPriceAtomic === undefined
            ? {}
            : { maxPriceAtomic: BigInt(row.maxPriceAtomic) }),
        },
        balances,
      );
      row.signingStartedAt = now;
      row.updatedAt = now;
      return snapshot(state, row);
    });
  }

  async attachRequestId(id: string, requestId: string): Promise<void> {
    await this.state((state, _config, now) => {
      const row = lookup(state, id);
      attachRequest(row, requestId);
      row.updatedAt = now;
    });
  }
  async markUnknown(id: string, requestId?: string): Promise<void> {
    await this.state((state, _config, now) => {
      const row = lookup(state, id);
      if (!row.signingStartedAt || !["reserved", "unknown"].includes(row.state))
        throw new BridgeError("Cannot mark this reservation unknown.");
      if (requestId !== undefined) attachRequest(row, requestId);
      row.state = "unknown";
      row.updatedAt = now;
    });
  }
  /** Caller must obtain this evidence from the bound gateway's authoritative outcome, never provider JSON/timeouts/404s. */
  async recordGatewayOutcome(
    id: string,
    evidence: GatewayEvidence,
  ): Promise<void> {
    const checked = evidenceSchema.safeParse(evidence);
    if (!checked.success)
      throw new BridgeError("Conclusive gateway outcome evidence is required.");
    await this.state((state, _config, now) => {
      const row = lookup(state, id);
      if (row.resolution) {
        if (!isDeepStrictEqual(row.resolution, checked.data))
          throw new BridgeError(
            "Conflicting terminal outcome; reservation is unchanged.",
          );
        return;
      }
      attachRequest(row, checked.data.requestId);
      row.resolution = checked.data;
      row.state = checked.data.charged ? "charged" : "not_charged";
      row.resolvedAt = now;
      row.updatedAt = now;
    });
  }
  async releaseUnsent(
    id: string,
    confirmation: { confirmedNeverSignedOrSent: true },
  ): Promise<void> {
    if (
      !z
        .object({ confirmedNeverSignedOrSent: z.literal(true) })
        .strict()
        .safeParse(confirmation).success
    ) {
      throw new BridgeError(
        "Explicit never-signed-or-sent confirmation is required.",
      );
    }
    const checked = unsentSchema.safeParse({
      ...confirmation,
      source: "unsent",
    });
    if (!checked.success)
      throw new BridgeError(
        "Explicit never-signed-or-sent confirmation is required.",
      );
    await this.state((state, _config, now) => {
      const row = lookup(state, id);
      if (row.resolution && isDeepStrictEqual(row.resolution, checked.data))
        return;
      if (row.state !== "reserved" || row.signingStartedAt || row.requestId)
        throw new BridgeError(
          "Reservation may have been authorized; unsent release is forbidden.",
        );
      row.state = "not_charged";
      row.resolution = checked.data;
      row.resolvedAt = now;
      row.updatedAt = now;
    });
  }
  async getReservation(id: string): Promise<Reservation> {
    return this.state((state) => snapshot(state, lookup(state, id)));
  }
  async listPending(): Promise<Reservation[]> {
    return this.state((state) =>
      state.reservations
        .filter((row) => row.state === "reserved" || row.state === "unknown")
        .map((row) => snapshot(state, row)),
    );
  }
  /** Public-safe projection: no tokens, idempotency keys, request bodies, fingerprints or raw records. */
  async summary() {
    return this.state((state, config, now) => {
      const balance = totals(state, now);
      const committed = balance.confirmedTodayAtomic + balance.reservedAtomic;
      const cap = decimalToAtomic(config.limits.dailyBudget, true);
      return {
        dayUtc: now.slice(0, 10),
        confirmedToday: atomicToDecimal(balance.confirmedTodayAtomic),
        reserved: atomicToDecimal(balance.reservedAtomic),
        committed: atomicToDecimal(committed),
        remaining: atomicToDecimal(cap > committed ? cap - committed : 0n),
        pendingCount: state.reservations.filter((row) =>
          ["reserved", "unknown"].includes(row.state),
        ).length,
        maxPerCall: atomicToDecimal(
          decimalToAtomic(config.limits.maxPerCall, true),
        ),
        dailyBudget: atomicToDecimal(cap),
        allowedCategories: normalizedCategories(
          config.limits.allowedCategories,
        ),
      };
    });
  }

  /** Merge policy under the spending lock; unspecified fields and ledger identity are preserved. */
  async updateLimits(limits: Partial<SpendingLimits>): Promise<void> {
    await this.locked(async (config, original) => {
      const updated = parseConfig({
        ...config,
        limits: { ...config.limits, ...limits },
      });
      const text = await readSafeFile(join(this.home, SPEND_LEDGER_FILE));
      if (!config.spendLedgerId || text === undefined)
        throw new BridgeError(
          "Spend ledger is uninitialized or missing; policy was not changed.",
        );
      parseState(json(text), config);
      updated.limits.allowedCategories = normalizedCategories(
        updated.limits.allowedCategories,
      );
      await atomicWriteFile(
        join(this.home, "config.json"),
        JSON.stringify(updated, null, 2) + "\n",
        original,
      );
    });
  }
}
