import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { closeDbForTests, getDb, resolveDatabasePath } from "@/db";
import { products } from "@/db/schema";
import { ensureSeededOnce } from "@/lib/domain/catalog-service";
import { getSiteUrl, validateRuntimeEnv } from "@/lib/env";
import { resolveUploadDir } from "@/lib/media/upload";

describe("Vercel / read-only serverless storage compatibility", () => {
  const savedEnv = {
    VERCEL: process.env.VERCEL,
    DATABASE_PATH: process.env.DATABASE_PATH,
    UPLOAD_DIR: process.env.UPLOAD_DIR,
    NODE_ENV: process.env.NODE_ENV,
    APP_ENV: process.env.APP_ENV,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
  };

  afterEach(() => {
    closeDbForTests();
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("redirects default and relative SQLite + upload paths to os.tmpdir() on Vercel", () => {
    process.env.VERCEL = "1";
    delete process.env.DATABASE_PATH;
    delete process.env.UPLOAD_DIR;

    const tmpRoot = path.resolve(os.tmpdir());
    expect(resolveDatabasePath().startsWith(tmpRoot)).toBe(true);
    expect(resolveUploadDir().startsWith(tmpRoot)).toBe(true);

    // Even a relative DATABASE_PATH like ./data/drip4.db stays inside writable tmpdir on Vercel
    process.env.DATABASE_PATH = "./data/drip4.db";
    expect(resolveDatabasePath().startsWith(tmpRoot)).toBe(true);
  });

  it("migrates and auto-seeds an empty ephemeral /tmp database on Vercel production cold start", () => {
    const tmpCaseDir = fs.mkdtempSync(path.join(os.tmpdir(), "drip4-vercel-test-"));
    const dbFile = path.join(tmpCaseDir, "drip4.db");
    try {
      process.env.VERCEL = "1";
      process.env.DATABASE_PATH = dbFile;
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.APP_ENV;

      ensureSeededOnce();
      const rows = getDb().select({ id: products.id }).from(products).all();
      expect(rows.length).toBeGreaterThanOrEqual(6);
    } finally {
      closeDbForTests();
      fs.rmSync(tmpCaseDir, { recursive: true, force: true });
    }
  });

  it("fills a new database once when several build workers start together", async () => {
    const tmpCaseDir = fs.mkdtempSync(path.join(os.tmpdir(), "drip4-workers-test-"));
    const worker = `
      import("./lib/domain/catalog-service.ts").then(async ({ ensureSeededOnce }) => {
        const { getDb } = await import("./db/index.ts");
        const { cmsPages, products } = await import("./db/schema.ts");
        const count = (table) => getDb().select().from(table).all().length;
        process.once("message", () => {
          ensureSeededOnce();
          process.send({ products: count(products), pages: count(cmsPages) }, () => process.exit());
        });
        process.send("ready");
      });`;
    const workers = Array.from({ length: 6 }, () =>
      spawn(process.execPath, ["--import", "tsx", "-e", worker], {
        env: { ...process.env, APP_ENV: "test", DATABASE_PATH: path.join(tmpCaseDir, "drip4.db") },
        stdio: ["ignore", "ignore", "ignore", "ipc"],
      }),
    );
    const nextWord = (child: (typeof workers)[number]) =>
      new Promise((resolve) => {
        child.once("message", resolve);
        child.once("exit", () => resolve("crashed"));
      });
    try {
      await Promise.all(workers.map(nextWord));
      const shops = workers.map(nextWord);
      for (const child of workers) child.send("go");
      expect(await Promise.all(shops)).toEqual(Array(6).fill({ products: 6, pages: 6 }));
    } finally {
      for (const child of workers) child.kill();
      await Promise.all(workers.map((child) => child.exitCode ?? new Promise((done) => child.once("close", done))));
      fs.rmSync(tmpCaseDir, { recursive: true, force: true });
    }
  });

  it("resolves VERCEL_PROJECT_PRODUCTION_URL when NEXT_PUBLIC_SITE_URL is unset", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "drip-4-eight.vercel.app";

    expect(getSiteUrl()).toBe("https://drip-4-eight.vercel.app");
    expect(() =>
      validateRuntimeEnv({
        NODE_ENV: "production",
        AUTH_SECRET: "x9K2mP7qR4vW8nZ1cB5tY0hJ6fL3dS9uA2eG",
        VERCEL_PROJECT_PRODUCTION_URL: "drip-4-eight.vercel.app",
      }),
    ).not.toThrow();
  });
});
