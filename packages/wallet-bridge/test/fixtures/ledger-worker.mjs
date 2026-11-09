import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { SpendLedger, SPEND_LOCK_FILE } from "../../dist/spend-ledger.js";
import { withFileLock } from "../../dist/safe-files.js";

const [home, mode = "reserve"] = process.argv.slice(2);
if (mode === "lock") {
  await withFileLock(join(home, SPEND_LOCK_FILE), async () => {
    console.log("locked");
    await sleep(60_000);
  });
} else {
  const ledger = new SpendLedger(
    home,
    () => new Date("2026-11-05T12:00:00.000Z"),
  );
  let finished = false;
  for (let attempt = 0; attempt < 200; attempt++) {
    try {
      const row = await ledger.reserve({
        serviceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        serviceSlug: "echo",
        category: "test",
        price: "0.3",
        input: { message: "test" },
      });
      if (mode === "crash") {
        await ledger.beginSigning(row.id);
        console.log("reserved-before-crash");
        process.kill(process.pid, "SIGKILL");
      }
      console.log("reserved");
      finished = true;
      break;
    } catch (error) {
      if (error.message.startsWith("Operation locked;")) {
        await sleep(10);
        continue;
      }
      if (error.reason === "daily_budget") {
        console.log("budget-blocked");
        finished = true;
        break;
      }
      console.error("Unexpected ledger failure");
      process.exitCode = 1;
      finished = true;
      break;
    }
  }
  if (!finished) process.exitCode = 1;
}
