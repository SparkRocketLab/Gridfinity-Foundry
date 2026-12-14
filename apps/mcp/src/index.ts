#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "./server.js";
import { resolveLauncher, runSetup } from "./setup.js";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] !== "setup") {
    await startServer();
    return;
  }
  const dryRun = args.includes("--dry-run");
  const unknown = args.slice(1).filter((arg) => arg !== "--dry-run");
  if (unknown.length > 0) {
    console.error(`Unknown argument ${unknown[0]}`);
    process.exit(1);
  }
  const launcher = resolveLauncher({
    bundledCommand: process.env.GRIDFINITY_FOUNDRY_MCP_BIN,
    execPath: process.execPath,
    scriptPath: path.resolve(fileURLToPath(import.meta.url)),
  });
  const report = await runSetup({ ...launcher, dryRun });
  process.stdout.write(report);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
});
