import assert from "node:assert/strict";
import { test } from "node:test";
import { Account, Asset, Keypair, Networks } from "@stellar/stellar-sdk";
import { TESTNET } from "../dist/config.js";
import { ensureTestnetWallet } from "../dist/wallet.js";

const key = Keypair.random();
const readyLine = {
  type: "trustline",
  value: { flags: 1, limit: "9223372036854775807" },
};
function fixture(options = {}) {
  const state = {
    funded: options.funded ?? true,
    trusted: options.trusted ?? true,
    submitted: [],
    polls: [],
    fundingCalls: 0,
    sleeps: 0,
  };
  const deps = {
    rpc: {
      getNetwork: async () => ({
        passphrase: options.passphrase ?? Networks.TESTNET,
      }),
      getLedgerEntries: async (ledgerKey) => {
        if (options.rpcFailure) throw new Error(key.secret());
        if (ledgerKey.type === "account")
          return {
            entries: state.funded ? [{ val: { type: "account" } }] : [],
          };
        assert.equal(ledgerKey.type, "trustline");
        assert.deepEqual(
          ledgerKey.value.asset.toXDR(),
          new Asset(TESTNET.usdcCode, TESTNET.usdcIssuer)
            .toTrustLineXdrObject()
            .toXDR(),
        );
        return {
          entries: state.trusted ? [{ val: options.line ?? readyLine }] : [],
        };
      },
      getAccount: async (address) => new Account(address, "1234"),
      sendTransaction: async (transaction) => {
        state.submitted.push(transaction);
        return {
          status: options.sendStatus ?? "PENDING",
          hash: "untrusted-rpc-hash",
        };
      },
      getTransaction: async (hash) => {
        state.polls.push(hash);
        const status =
          options.txStatus ??
          (state.polls.length === 1 ? "NOT_FOUND" : "SUCCESS");
        if (status === "SUCCESS")
          state.trusted = options.hideTrustline ? false : true;
        return { status };
      },
    },
    fetch: async (url, init) => {
      state.fundingCalls++;
      assert.equal(url, `${TESTNET.friendbotUrl}?addr=${key.publicKey()}`);
      assert.equal(init.redirect, "error");
      assert.ok(init.signal instanceof AbortSignal);
      if (options.fetchFailure) throw new Error(key.secret());
      state.funded = !options.fundingInvisible;
      return new Response("", { status: options.friendbotStatus ?? 200 });
    },
    sleep: async () => {
      state.sleeps++;
    },
  };
  return { deps, state };
}

test("pins official testnet USDC and never funds/signs for an existing ready wallet", async () => {
  const { deps, state } = fixture();
  assert.equal(
    new Asset(TESTNET.usdcCode, TESTNET.usdcIssuer).contractId(
      Networks.TESTNET,
    ),
    TESTNET.usdcContractId,
  );
  assert.deepEqual(await ensureTestnetWallet(key, deps), {
    address: key.publicKey(),
  });
  assert.equal(state.fundingCalls, 0);
  assert.equal(state.submitted.length, 0);
});

test("missing account: Friendbot then RPC trustline, locally derived hash and confirmation", async () => {
  const { deps, state } = fixture({ funded: false, trusted: false });
  const result = await ensureTestnetWallet(key, deps);
  assert.equal(state.fundingCalls, 1);
  assert.equal(state.submitted.length, 1);
  const tx = state.submitted[0];
  assert.equal(tx.source, key.publicKey());
  assert.equal(tx.operations.length, 1);
  assert.equal(tx.operations[0].type, "changeTrust");
  assert.equal(tx.operations[0].line.getIssuer(), TESTNET.usdcIssuer);
  assert.equal(tx.networkPassphrase, Networks.TESTNET);
  assert.equal(tx.signatures.length, 1);
  assert.ok(key.verify(tx.hash(), tx.signatures[0].signature));
  const hash = Buffer.from(tx.hash()).toString("hex");
  assert.deepEqual(state.polls, [hash, hash]);
  assert.equal(result.trustlineTransaction, hash);
  // Re-init uses chain state, not a local "funded" boolean or a fresh account.
  await ensureTestnetWallet(key, deps);
  assert.equal(state.fundingCalls, 1);
  assert.equal(state.submitted.length, 1);
});

test("existing account without trustline is not funded again", async () => {
  const { deps, state } = fixture({ trusted: false, sendStatus: "DUPLICATE" });
  await ensureTestnetWallet(key, deps);
  assert.equal(state.fundingCalls, 0);
  assert.equal(state.submitted.length, 1);
});

for (const options of [{ passphrase: Networks.PUBLIC }, { rpcFailure: true }]) {
  test(`no funding/signing on ${options.rpcFailure ? "RPC uncertainty" : "wrong network"}`, async () => {
    const { deps, state } = fixture({
      funded: false,
      trusted: false,
      ...options,
    });
    await assert.rejects(
      ensureTestnetWallet(key, deps),
      (error) => !error.message.includes(key.secret()),
    );
    assert.equal(state.fundingCalls, 0);
    assert.equal(state.submitted.length, 0);
  });
}

for (const options of [
  { friendbotStatus: 503 },
  { fetchFailure: true },
  { fundingInvisible: true },
]) {
  test(`Friendbot failure/absence never asserts readiness: ${Object.keys(options)[0]}`, async () => {
    const { deps, state } = fixture({
      funded: false,
      trusted: false,
      ...options,
    });
    await assert.rejects(
      ensureTestnetWallet(key, deps),
      (error) => !error.message.includes(key.secret()),
    );
    assert.equal(state.fundingCalls, 1);
    assert.equal(state.submitted.length, 0);
    assert.ok(state.sleeps <= 12);
  });
}

for (const options of [
  { sendStatus: "ERROR" },
  { sendStatus: "TRY_AGAIN_LATER" },
  { txStatus: "FAILED" },
  { txStatus: "NOT_FOUND" },
  { hideTrustline: true },
]) {
  test(`trustline failures/pending/absence never assert readiness: ${JSON.stringify(options)}`, async () => {
    const { deps, state } = fixture({ trusted: false, ...options });
    await assert.rejects(ensureTestnetWallet(key, deps));
    assert.equal(state.submitted.length, 1);
    assert.ok(state.polls.length <= 30);
  });
}

for (const line of [
  { type: "account", value: {} },
  { type: "trustline", value: { flags: 0, limit: "100" } },
  { type: "trustline", value: { flags: 1, limit: "0" } },
]) {
  test(`unusable trustline rejected: ${JSON.stringify(line)}`, async () => {
    const { deps, state } = fixture({ line });
    await assert.rejects(ensureTestnetWallet(key, deps), /trustline/);
    assert.equal(state.submitted.length, 0);
  });
}
