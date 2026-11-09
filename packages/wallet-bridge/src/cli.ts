#!/usr/bin/env node
import { Keypair } from "@stellar/stellar-sdk";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcpServer } from "./mcp-server.js";
import { existsSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import {
  clientPaths,
  commandRuntime,
  configureClients,
  createClientEntry,
  type ClientChoice,
  type ClientPaths,
  type CommandRuntime,
} from "./client-config.js";
import {
  loadConfig,
  makeConfig,
  resolveSteaiHome,
  saveInitialConfig,
  type InitConfigOptions,
} from "./config.js";
import { VERSION } from "./index.js";
import { SpendLedger } from "./spend-ledger.js";
import type { SpendingLimits } from "./limits.js";
import { BridgeError, ensurePrivateHome, withFileLock } from "./safe-files.js";
import {
  ensureTestnetWallet,
  loadOrCreateWallet,
  readWalletBalances,
  type WalletBalances,
  type WalletSetupResult,
} from "./wallet.js";

const HELP = `STEAI wallet bridge ${VERSION} — Stellar Testnet only
Usage: steai-wallet-bridge [serve]
       steai-wallet-bridge init [options]
       steai-wallet-bridge status
       steai-wallet-bridge limits [--max-per-call USDC] [--daily-budget USDC] [--categories a,b]
       steai-wallet-bridge --help | --version

  --gateway URL                 HTTPS, or loopback HTTP (default http://localhost:3000)
  --client print|claude|cursor|all  Default print; writes client files only with explicit opt-in
  --import-secret-file PATH      Owned, non-symlink 0600 file containing one seed; never printed
  --max-per-call USDC            Default 0.10 (at most seven decimal places)
  --daily-budget USDC            Default 1.00
  --categories a,b               Empty means all categories

STEAI_HOME is an absolute private directory (default ~/.steai, mode 0700).
Secrets are accepted only from a private file, never from an argument or environment variable.
Repeated init preserves the wallet and existing policy. Friendbot funds missing accounts only.
Circle testnet USDC funding remains manual: https://faucet.circle.com/
With no arguments or serve, runs the local stdio MCP server (stdout is protocol only).
status prints public XLM/USDC balances, UTC spending, limits and pending reservation IDs.
limits requires at least one option; unspecified policy and all spending history are preserved.
Prices and limits are fee-inclusive USDC. Empty --categories '' allows all categories.
Pending/unknown charges remain reserved: recover by reservationId, NEVER start a new call.

Examples:
  steai-wallet-bridge init --client print --max-per-call 0.05 --daily-budget 0.50
  steai-wallet-bridge status
  steai-wallet-bridge limits --daily-budget 0.25
  steai-wallet-bridge limits --categories text,image`;

type InitOptions = InitConfigOptions & {
  client: ClientChoice;
  importFile?: string;
};
export type CliDependencies = {
  home?: string;
  paths?: ClientPaths;
  runtime?: CommandRuntime;
  setupWallet?: (key: Keypair) => Promise<WalletSetupResult>;
  readBalances?: (address: string) => Promise<WalletBalances>;
  stdout?: (message: string) => void;
  stderr?: (message: string) => void;
};

function parseInit(args: string[]): InitOptions {
  try {
    const parsed = parseArgs({
      args,
      strict: true,
      allowPositionals: false,
      tokens: true,
      options: {
        gateway: { type: "string" },
        client: { type: "string" },
        "import-secret-file": { type: "string" },
        "max-per-call": { type: "string" },
        "daily-budget": { type: "string" },
        categories: { type: "string" },
      },
    });
    const names = parsed.tokens
      .filter((token) => token.kind === "option")
      .map((token) => token.name);
    if (new Set(names).size !== names.length) throw new Error();
    const { values } = parsed;
    const client = values.client ?? "print";
    if (!["print", "claude", "cursor", "all"].includes(client))
      throw new Error();
    if (values["import-secret-file"] === "") throw new Error();
    return {
      client: client as ClientChoice,
      gatewayUrl: values.gateway,
      maxPerCall: values["max-per-call"],
      dailyBudget: values["daily-budget"],
      allowedCategories:
        values.categories === undefined
          ? undefined
          : values.categories === ""
            ? []
            : values.categories.split(",").map((v) => v.trim()),
      importFile:
        values["import-secret-file"] === undefined
          ? undefined
          : resolve(values["import-secret-file"]),
    };
  } catch {
    // parseArgs errors contain argv values, which may accidentally contain a secret.
    throw new BridgeError(
      "Invalid init arguments; use --help. Never pass a secret seed on the command line.",
    );
  }
}

function parseLimits(args: string[]): Partial<SpendingLimits> {
  try {
    const parsed = parseArgs({
      args,
      strict: true,
      allowPositionals: false,
      tokens: true,
      options: {
        "max-per-call": { type: "string" },
        "daily-budget": { type: "string" },
        categories: { type: "string" },
      },
    });
    const names = parsed.tokens
      .filter((token) => token.kind === "option")
      .map((token) => token.name);
    if (!names.length || new Set(names).size !== names.length)
      throw new Error();
    const values = parsed.values;
    return {
      ...(values["max-per-call"] === undefined
        ? {}
        : { maxPerCall: values["max-per-call"] }),
      ...(values["daily-budget"] === undefined
        ? {}
        : { dailyBudget: values["daily-budget"] }),
      ...(values.categories === undefined
        ? {}
        : {
            allowedCategories:
              values.categories === ""
                ? []
                : values.categories.split(",").map((value) => value.trim()),
          }),
    };
  } catch {
    throw new BridgeError(
      "Invalid limits arguments; use --help. Only max-per-call, daily-budget and categories are accepted.",
    );
  }
}

export async function runCli(
  args: string[],
  dependencies: CliDependencies = {},
): Promise<number> {
  const output = dependencies.stdout ?? console.log;
  const errorOutput = dependencies.stderr ?? console.error;
  try {
    if (
      (args.length === 1 && ["--help", "-h"].includes(args[0])) ||
      (args.length === 2 &&
        ["init", "status", "limits", "serve"].includes(args[0]) &&
        args[1] === "--help")
    ) {
      output(HELP);
      return 0;
    }
    if (args.length === 1 && args[0] === "--version") {
      output(VERSION);
      return 0;
    }
    if (!args.length || (args.length === 1 && args[0] === "serve")) {
      const server = createMcpServer(resolveSteaiHome(dependencies.home));
      await server.connect(new StdioServerTransport());
      return 0;
    }
    if (args[0] === "status" || args[0] === "limits") {
      const patch =
        args[0] === "limits" ? parseLimits(args.slice(1)) : undefined;
      if (args[0] === "status" && args.length !== 1)
        throw new BridgeError("status accepts no arguments; use --help.");
      const home = resolveSteaiHome(dependencies.home);
      const config = await loadConfig(home);
      if (!config)
        throw new BridgeError("Bridge is not initialized; run init first.");
      const ledger = new SpendLedger(home);
      if (patch) {
        await ledger.updateLimits(patch);
        output(
          "Spending limits updated; existing reservations and history preserved.",
        );
        output(JSON.stringify(await ledger.summary(), null, 2));
      } else {
        const summary = await ledger.summary();
        const pendingReservationIds = (await ledger.listPending()).map(
          (row) => row.id,
        );
        const balances = await (
          dependencies.readBalances ?? readWalletBalances
        )(config.address);
        output(
          JSON.stringify(
            {
              address: config.address,
              network: config.network,
              balances,
              summary,
              pendingReservationIds,
            },
            null,
            2,
          ),
        );
        if (pendingReservationIds.length)
          output(
            "Recover pending calls with call_service {reservationId,input?}. NEVER retry with a new call. Unknown charges remain reserved.",
          );
      }
      return 0;
    }
    if (args[0] !== "init")
      throw new BridgeError("Unknown command; use --help.");
    const options = parseInit(args.slice(1));
    // Validate policy and URL before creating any files. This address is only for validation.
    makeConfig(Keypair.random().publicKey(), options);
    const home = resolveSteaiHome(dependencies.home);
    const entry = createClientEntry(
      home,
      dependencies.runtime ?? commandRuntime(fileURLToPath(import.meta.url)),
    );
    await ensurePrivateHome(home);
    await withFileLock(join(home, ".init.lock"), async () => {
      const existing = await loadConfig(home);
      if (
        existing &&
        !isDeepStrictEqual(
          existing,
          makeConfig(existing.address, options, existing),
        )
      ) {
        throw new BridgeError(
          "Already initialized with different configuration; init will not reset existing policy.",
        );
      }
      const key = await loadOrCreateWallet(
        home,
        options.importFile,
        existing?.address,
      );
      if (!existing)
        await saveInitialConfig(home, makeConfig(key.publicKey(), options));
      await new SpendLedger(home).initialize();
      // Key, config and budget identity are durable BEFORE any network request. Failed setup is resumable.
      const result = await (dependencies.setupWallet ?? ensureTestnetWallet)(
        key,
      );
      await configureClients(
        options.client,
        entry,
        dependencies.paths ?? clientPaths(),
      );
      output(
        `Testnet wallet: ${result.address}\nUSDC trustline ready. Fund USDC manually: https://faucet.circle.com/`,
      );
      if (result.trustlineTransaction)
        output(
          `Trustline: https://stellar.expert/explorer/testnet/tx/${result.trustlineTransaction}`,
        );
      if (options.client === "print") {
        output("Client configuration (not installed):");
        output(JSON.stringify({ mcpServers: { steai: entry } }, null, 2));
      } else {
        output(
          "Selected client configuration preserved/installed. Restart the client to connect.",
        );
      }
    });
    return 0;
  } catch (error) {
    errorOutput(
      error instanceof BridgeError
        ? error.message
        : "Bridge operation failed safely. Check file permissions and use the SAME STEAI_HOME. Recover pending reservations rather than starting new calls.",
    );
    return 1;
  }
}

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url
) {
  process.exitCode = await runCli(process.argv.slice(2));
}
