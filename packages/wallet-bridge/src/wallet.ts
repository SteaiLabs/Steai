import {
  Asset,
  BASE_FEE,
  Keypair,
  Operation,
  rpc,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { join } from "node:path";
import { TESTNET } from "./config.js";
import { atomicToDecimal } from "./limits.js";
import { atomicWriteFile, BridgeError, readSafeFile } from "./safe-files.js";

function parseSecret(value: string): Keypair {
  try {
    return Keypair.fromSecret(value.trim());
  } catch {
    // SDK exceptions are intentionally discarded; never echo imported content.
    throw new BridgeError(
      "Invalid secret file: expected one Stellar secret seed.",
    );
  }
}

/** Caller holds the init lock. Existing keys are never overwritten, even on failed setup. */
export async function loadOrCreateWallet(
  home: string,
  importFile?: string,
  expectedAddress?: string,
): Promise<Keypair> {
  const path = join(home, "wallet.key");
  const stored = await readSafeFile(path, true, 128);
  let imported: Keypair | undefined;
  if (importFile) {
    const text = await readSafeFile(importFile, true, 128);
    if (text === undefined) throw new BridgeError("Import file not found.");
    imported = parseSecret(text);
  }
  if (stored === undefined && expectedAddress && !imported) {
    throw new BridgeError(
      "Initialized wallet key is missing; restore the matching private key, not a new wallet.",
    );
  }
  const key =
    stored === undefined ? (imported ?? Keypair.random()) : parseSecret(stored);
  if (
    (imported && key.publicKey() !== imported.publicKey()) ||
    (expectedAddress && key.publicKey() !== expectedAddress)
  ) {
    throw new BridgeError(
      "Refusing to replace a different initialized wallet.",
    );
  }
  if (stored === undefined)
    await atomicWriteFile(path, key.secret() + "\n", undefined);
  return key;
}

export type WalletRpc = Pick<
  rpc.Server,
  | "getNetwork"
  | "getLedgerEntries"
  | "getAccount"
  | "sendTransaction"
  | "getTransaction"
>;
export type WalletNetworkDependencies = {
  rpc?: WalletRpc;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
};
export type WalletSetupResult = {
  address: string;
  trustlineTransaction?: string;
};

function defaultRpc(): rpc.Server {
  const server = new rpc.Server(TESTNET.rpcUrl, { timeout: 15_000 });
  server.httpClient.defaults.maxRedirects = 0;
  return server;
}

/** Public, read-only classic USDC trustline lookup through pinned Testnet RPC. */
export async function readUsdcBalance(
  address: string,
  server: Pick<WalletRpc, "getNetwork" | "getLedgerEntries"> = defaultRpc(),
): Promise<string> {
  try {
    if ((await server.getNetwork()).passphrase !== TESTNET.networkPassphrase)
      throw new BridgeError("RPC network is not Stellar Testnet.");
    const key = Keypair.fromPublicKey(address);
    const trustKey = xdr.LedgerKey.trustline(
      new xdr.LedgerKeyTrustLine({
        accountId: key.xdrAccountId(),
        asset: new Asset(
          TESTNET.usdcCode,
          TESTNET.usdcIssuer,
        ).toTrustLineXdrObject(),
      }),
    );
    const line = (await server.getLedgerEntries(trustKey)).entries[0]?.val;
    if (!line) return "0.0000000";
    if (line.type !== "trustline")
      throw new BridgeError("Invalid USDC trustline response.");
    return atomicToDecimal(BigInt(line.value.balance.toString()));
  } catch (error) {
    if (error instanceof BridgeError) throw error;
    throw new BridgeError("Unable to read Testnet USDC balance.");
  }
}

export type WalletBalances = { xlm: string; usdc: string };

/** Total balances, not spendable balances: XLM includes the account's minimum reserve. */
export async function readWalletBalances(
  address: string,
  server: Pick<WalletRpc, "getNetwork" | "getLedgerEntries"> = defaultRpc(),
): Promise<WalletBalances> {
  try {
    // Includes the network check; no funding, signing or secret-key read.
    const usdc = await readUsdcBalance(address, server);
    const accountKey = xdr.LedgerKey.account(
      new xdr.LedgerKeyAccount({
        accountId: Keypair.fromPublicKey(address).xdrAccountId(),
      }),
    );
    const account = (await server.getLedgerEntries(accountKey)).entries[0]?.val;
    if (account && account.type !== "account")
      throw new BridgeError("Invalid XLM account response.");
    return {
      usdc,
      xlm: account
        ? atomicToDecimal(BigInt(account.value.balance.toString()))
        : "0.0000000",
    };
  } catch (error) {
    if (error instanceof BridgeError) throw error;
    throw new BridgeError("Unable to read Testnet wallet balances.");
  }
}

/** Fixed testnet only; all network and timing dependencies can be replaced in tests. */
export async function ensureTestnetWallet(
  key: Keypair,
  dependencies: WalletNetworkDependencies = {},
): Promise<WalletSetupResult> {
  const server = dependencies.rpc ?? defaultRpc();
  const request = dependencies.fetch ?? fetch;
  const sleep =
    dependencies.sleep ??
    ((ms) => new Promise<void>((done) => setTimeout(done, ms)));
  try {
    if ((await server.getNetwork()).passphrase !== TESTNET.networkPassphrase) {
      throw new BridgeError(
        "RPC network is not Stellar Testnet; refusing to fund or sign.",
      );
    }
    const address = key.publicKey();
    const accountKey = xdr.LedgerKey.account(
      new xdr.LedgerKeyAccount({ accountId: key.xdrAccountId() }),
    );
    // RPC failures are not evidence of absence. Friendbot runs only on an empty successful read.
    if (!(await server.getLedgerEntries(accountKey)).entries.length) {
      const response = await request(
        `${TESTNET.friendbotUrl}?addr=${address}`,
        {
          redirect: "error",
          signal: AbortSignal.timeout(45_000),
        },
      );
      await response.body?.cancel();
      if (!response.ok)
        throw new BridgeError(
          "Friendbot funding failed; retry init with the SAME saved wallet.",
        );
      let funded = false;
      for (let attempt = 0; attempt < 12; attempt++) {
        if ((await server.getLedgerEntries(accountKey)).entries.length) {
          funded = true;
          break;
        }
        await sleep(2000);
      }
      if (!funded)
        throw new BridgeError(
          "Account funding not observed yet; retry init with the SAME saved wallet.",
        );
    }

    const asset = new Asset(TESTNET.usdcCode, TESTNET.usdcIssuer);
    if (
      asset.contractId(TESTNET.networkPassphrase) !== TESTNET.usdcContractId
    ) {
      throw new BridgeError("Pinned USDC contract mismatch; refusing to sign.");
    }
    const trustKey = xdr.LedgerKey.trustline(
      new xdr.LedgerKeyTrustLine({
        accountId: key.xdrAccountId(),
        asset: asset.toTrustLineXdrObject(),
      }),
    );
    let line = (await server.getLedgerEntries(trustKey)).entries[0]?.val;
    let trustlineTransaction: string | undefined;
    if (!line) {
      const transaction = new TransactionBuilder(
        await server.getAccount(address),
        {
          fee: BASE_FEE,
          networkPassphrase: TESTNET.networkPassphrase,
        },
      )
        .addOperation(Operation.changeTrust({ asset }))
        .setTimeout(180)
        .build();
      transaction.sign(key);
      const hash = Buffer.from(transaction.hash()).toString("hex");
      const submitted = await server.sendTransaction(transaction);
      if (!["PENDING", "DUPLICATE"].includes(submitted.status)) {
        throw new BridgeError(
          "Trustline submission was not accepted; retry init with the SAME saved wallet.",
        );
      }
      let confirmed = false;
      for (let attempt = 0; attempt < 30; attempt++) {
        const result = await server.getTransaction(hash);
        if (result.status === "FAILED")
          throw new BridgeError("USDC trustline transaction failed.");
        if (result.status === "SUCCESS") {
          confirmed = true;
          break;
        }
        await sleep(2000);
      }
      if (!confirmed)
        throw new BridgeError(
          "Trustline outcome is still pending; retry init with the SAME saved wallet.",
        );
      trustlineTransaction = hash;
      line = (await server.getLedgerEntries(trustKey)).entries[0]?.val;
    }
    if (
      line?.type !== "trustline" ||
      (line.value.flags & xdr.TrustLineFlags.authorizedFlag.value) === 0 ||
      BigInt(line.value.limit.toString()) <= 0n
    ) {
      throw new BridgeError(
        "USDC trustline is missing, unauthorized or has a zero limit.",
      );
    }
    return {
      address,
      ...(trustlineTransaction ? { trustlineTransaction } : {}),
    };
  } catch (error) {
    if (error instanceof BridgeError) throw error;
    throw new BridgeError(
      "Testnet RPC/setup failed; retry init with the SAME saved wallet. No key was replaced.",
    );
  }
}
