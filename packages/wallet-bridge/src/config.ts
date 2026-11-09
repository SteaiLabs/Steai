import { Networks, StrKey } from "@stellar/stellar-sdk";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { z } from "zod";
import { atomicWriteFile, BridgeError, readSafeFile } from "./safe-files.js";

// Never derived from a gateway response or overridden by environment variables.
export const TESTNET = Object.freeze({
  network: "stellar:testnet" as const,
  networkPassphrase: Networks.TESTNET,
  rpcUrl: "https://soroban-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  usdcCode: "USDC",
  usdcIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  usdcContractId: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
});

export function normalizeGateway(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BridgeError(
      "Gateway must be an absolute HTTPS URL (HTTP only on loopback).",
    );
  }
  const loopback =
    url.hostname === "localhost" ||
    url.hostname === "[::1]" ||
    /^127\.\d+\.\d+\.\d+$/.test(url.hostname);
  if (
    !/^https?:\/\//.test(value) ||
    value !== value.trim() ||
    /[\s\\]/.test(value) ||
    (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
    url.username ||
    url.password ||
    /^https?:\/\/[^/]*@/.test(value) ||
    value.includes("?") ||
    value.includes("#")
  ) {
    throw new BridgeError(
      "Gateway requires HTTPS (loopback HTTP allowed), without credentials, query or fragment.",
    );
  }
  return url.href.replace(/\/+$/, "");
}

const amount = z
  .string()
  .max(24)
  .regex(/^(0|[1-9]\d*)(\.\d{1,7})?$/)
  .refine((value) => {
    if (value.length > 24 || !/^(0|[1-9]\d*)(\.\d{1,7})?$/.test(value))
      return false;
    const [whole, fraction = ""] = value.split(".");
    return (
      BigInt(whole + fraction.padEnd(7, "0")) <= 9_223_372_036_854_775_807n
    );
  });
const limitsSchema = z
  .object({
    maxPerCall: amount,
    dailyBudget: amount,
    allowedCategories: z
      .array(
        z
          .string()
          .min(1)
          .max(50)
          .refine((v) => v === v.trim() && !/[\x00-\x1f\x7f]/.test(v)),
      )
      .max(100),
  })
  .strict();

const configSchema = z
  .object({
    version: z.literal(1),
    address: z.string().refine(StrKey.isValidEd25519PublicKey),
    gatewayUrl: z.string(),
    network: z.literal(TESTNET.network),
    rpcUrl: z.literal(TESTNET.rpcUrl),
    usdcIssuer: z.literal(TESTNET.usdcIssuer),
    usdcContractId: z.literal(TESTNET.usdcContractId),
    limits: limitsSchema,
    // A missing ledger after this pin is written must never initialize an empty budget.
    spendLedgerId: z.string().uuid().optional(),
  })
  .strict();

export type BridgeConfig = z.infer<typeof configSchema>;
export type InitConfigOptions = {
  gatewayUrl?: string;
  maxPerCall?: string;
  dailyBudget?: string;
  allowedCategories?: string[];
};

export function resolveSteaiHome(
  value = process.env.STEAI_HOME,
  userHome = homedir(),
): string {
  if (value !== undefined && (!value || !isAbsolute(value))) {
    throw new BridgeError("STEAI_HOME must be an absolute directory path.");
  }
  return resolve(value ?? join(userHome, ".steai"));
}

export function parseConfig(value: unknown): BridgeConfig {
  const parsed = configSchema.safeParse(value);
  if (!parsed.success)
    throw new BridgeError(
      "Invalid bridge configuration; check pinned testnet settings and decimal limits.",
    );
  return {
    ...parsed.data,
    gatewayUrl: normalizeGateway(parsed.data.gatewayUrl),
  };
}

export function makeConfig(
  address: string,
  options: InitConfigOptions = {},
  existing?: BridgeConfig,
): BridgeConfig {
  return parseConfig({
    version: 1,
    address,
    gatewayUrl:
      options.gatewayUrl ?? existing?.gatewayUrl ?? "http://localhost:3000",
    network: TESTNET.network,
    rpcUrl: TESTNET.rpcUrl,
    usdcIssuer: TESTNET.usdcIssuer,
    usdcContractId: TESTNET.usdcContractId,
    ...(existing?.spendLedgerId
      ? { spendLedgerId: existing.spendLedgerId }
      : {}),
    limits: {
      maxPerCall: options.maxPerCall ?? existing?.limits.maxPerCall ?? "0.10",
      dailyBudget:
        options.dailyBudget ?? existing?.limits.dailyBudget ?? "1.00",
      allowedCategories:
        options.allowedCategories ?? existing?.limits.allowedCategories ?? [],
    },
  });
}

export async function loadConfig(
  home: string,
): Promise<BridgeConfig | undefined> {
  const text = await readSafeFile(join(home, "config.json"));
  if (text === undefined) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new BridgeError("Invalid bridge configuration JSON.");
  }
  return parseConfig(value);
}

/** Init only creates configuration; existing policy must not be silently reset. */
export async function saveInitialConfig(
  home: string,
  config: BridgeConfig,
): Promise<void> {
  await atomicWriteFile(
    join(home, "config.json"),
    JSON.stringify(parseConfig(config), null, 2) + "\n",
    undefined,
  );
}
