import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const port = process.env.E2E_PORT || "3100";
const dbPath =
  process.env.E2E_DATABASE_PATH || path.join(os.tmpdir(), `drip4-e2e-${port}.db`);

// Start from a clean temporary SQLite file on every E2E run — never touch ./data/drip4.db.
for (const suffix of ["", "-wal", "-shm"]) {
  const candidate = `${dbPath}${suffix}`;
  if (fs.existsSync(candidate)) {
    fs.rmSync(candidate, { force: true });
  }
}

const childEnv = {
  ...process.env,
  NODE_ENV: "production",
  DATABASE_PATH: dbPath,
  NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${port}`,
  AUTH_SECRET:
    process.env.AUTH_SECRET || "e2e-test-only-auth-secret-do-not-use-in-prod-0001",
};

const tsxCli = path.resolve(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
const seedRun = spawnSync(process.execPath, [tsxCli, "db/seed.ts"], {
  env: childEnv,
  stdio: "inherit",
});
if (seedRun.status !== 0) {
  console.error("Failed to seed temporary E2E database.");
  process.exit(seedRun.status ?? 1);
}

const nextBin = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");
const server = spawn(process.execPath, [nextBin, "start", "-H", "127.0.0.1", "-p", port], {
  env: childEnv,
  stdio: "inherit",
});

const shutdown = (signal) => {
  if (!server.killed) server.kill(signal);
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

server.on("exit", (code) => {
  process.exit(code ?? 0);
});
