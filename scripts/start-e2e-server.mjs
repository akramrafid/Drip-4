import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const port = process.env.E2E_PORT || "3100";
const dbPath =
  process.env.E2E_DATABASE_PATH || path.join(os.tmpdir(), `drip4-e2e-${port}.db`);
const uploadDir =
  process.env.E2E_UPLOAD_DIR || path.join(os.tmpdir(), `drip4-e2e-uploads-${port}`);

// Start from a clean temporary SQLite file and uploads dir on every E2E run — never touch ./data.
for (const suffix of ["", "-wal", "-shm"]) {
  const candidate = `${dbPath}${suffix}`;
  if (fs.existsSync(candidate)) {
    fs.rmSync(candidate, { force: true });
  }
}
if (fs.existsSync(uploadDir)) {
  fs.rmSync(uploadDir, { recursive: true, force: true });
}
fs.mkdirSync(uploadDir, { recursive: true });

const e2eOwnerEmail = process.env.E2E_OWNER_EMAIL || "admin@drip4.store";
const e2eOwnerPassword = process.env.E2E_OWNER_PASSWORD || "E2eTestOwner!2026";

const childEnv = {
  ...process.env,
  NODE_ENV: "production",
  APP_ENV: "test",
  DATABASE_PATH: dbPath,
  UPLOAD_DIR: uploadDir,
  NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${port}`,
  AUTH_SECRET:
    process.env.AUTH_SECRET || "e2e-test-only-auth-secret-do-not-use-in-prod-0001",
};

const tsxCli = path.resolve(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");

// 1. Seed catalog/settings (must create NO default owner on its own)
const seedRun = spawnSync(process.execPath, [tsxCli, "db/seed.ts"], {
  env: childEnv,
  stdio: "inherit",
});
if (seedRun.status !== 0) {
  console.error("Failed to seed temporary E2E database.");
  process.exit(seedRun.status ?? 1);
}

// 2. Create E2E staff owner via the supported admin:create CLI
const ownerRun = spawnSync(
  process.execPath,
  [
    tsxCli,
    "scripts/admin-create.ts",
    "--email",
    e2eOwnerEmail,
    "--password",
    e2eOwnerPassword,
    "--no-force-change",
  ],
  {
    env: childEnv,
    stdio: "inherit",
  },
);
if (ownerRun.status !== 0) {
  console.error("Failed to create E2E owner account.");
  process.exit(ownerRun.status ?? 1);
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
