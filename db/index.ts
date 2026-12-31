import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema";

export type AppDb = BetterSQLite3Database<typeof schema>;

interface DbHolder {
  sqlite: Database.Database;
  db: AppDb;
  dbPath: string;
  requestedPath: string;
}

const globalForDb = globalThis as unknown as {
  __drip4Db?: DbHolder;
};

export function isReadOnlyServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.NETLIFY,
  );
}

function getServerlessFallbackDir(...segments: string[]): string {
  return path.join(os.tmpdir(), "drip4", ...segments);
}

export function resolveDatabasePath(): string {
  const raw = process.env.DATABASE_PATH?.trim();
  if (raw === ":memory:") return ":memory:";

  if (raw) {
    if (path.isAbsolute(raw)) return raw;
    if (isReadOnlyServerlessRuntime()) {
      return path.resolve(getServerlessFallbackDir(), raw);
    }
    return path.resolve(/* turbopackIgnore: true */ process.cwd(), raw);
  }

  if (isReadOnlyServerlessRuntime()) {
    return getServerlessFallbackDir("data", "drip4.db");
  }

  return path.resolve(/* turbopackIgnore: true */ process.cwd(), "./data/drip4.db");
}

function ensureWritableDbPath(dbPath: string): string {
  if (dbPath === ":memory:") return dbPath;
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    return dbPath;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "EROFS" || code === "EACCES" || code === "EPERM") {
      const fallbackPath = getServerlessFallbackDir("data", path.basename(dbPath) || "drip4.db");
      fs.mkdirSync(path.dirname(fallbackPath), { recursive: true });
      return fallbackPath;
    }
    throw err;
  }
}

export function createDatabaseConnection(dbPath: string): DbHolder {
  const effectivePath = ensureWritableDbPath(dbPath);
  const sqlite = new Database(effectivePath);
  sqlite.pragma("foreign_keys = ON");
  if (effectivePath !== ":memory:") {
    // SQLite answers "database is locked" when two processes switch a new file to WAL at the same moment.
    oneProcessAtATime(effectivePath, () => sqlite.pragma("journal_mode = WAL"));
    sqlite.pragma("busy_timeout = 15000");
  }
  const db = drizzle(sqlite, { schema });
  return { sqlite, db, dbPath: effectivePath, requestedPath: dbPath };
}

function acquireMigrationLock(lockPath: string): number {
  const deadline = Date.now() + 20_000;
  while (true) {
    try {
      return fs.openSync(lockPath, "wx");
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== "EEXIST") throw err;
      try {
        const stat = fs.statSync(lockPath);
        if (Date.now() - stat.mtimeMs > 30_000) {
          fs.unlinkSync(lockPath);
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for SQLite migration lock: ${lockPath}`);
      }
      // Brief synchronous pause without busy-spinning CPU
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}

export function runMigrations(db: AppDb, dbPath?: string): void {
  const migrationsFolder = path.resolve(process.cwd(), "db", "migrations");
  if (!fs.existsSync(migrationsFolder)) return;

  if (!dbPath || dbPath === ":memory:") {
    migrate(db, { migrationsFolder });
    return;
  }

  oneProcessAtATime(dbPath, () => migrate(db, { migrationsFolder }));
}

function oneProcessAtATime(dbPath: string, work: () => void): void {
  const lockPath = `${dbPath}.migrate.lock`;
  const fd = acquireMigrationLock(lockPath);
  try {
    work();
  } finally {
    try {
      fs.closeSync(fd);
    } catch {
      // ignore
    }
    try {
      fs.unlinkSync(lockPath);
    } catch {
      // ignore
    }
  }
}

export function getDbHolder(): DbHolder {
  const targetPath = resolveDatabasePath();
  if (
    globalForDb.__drip4Db &&
    (globalForDb.__drip4Db.dbPath === targetPath ||
      globalForDb.__drip4Db.requestedPath === targetPath)
  ) {
    return globalForDb.__drip4Db;
  }
  if (globalForDb.__drip4Db) {
    try {
      globalForDb.__drip4Db.sqlite.close();
    } catch {
      // ignore close errors during path switch
    }
  }
  const holder = createDatabaseConnection(targetPath);
  runMigrations(holder.db, holder.dbPath);
  globalForDb.__drip4Db = holder;
  return holder;
}

export function getDb(): AppDb {
  return getDbHolder().db;
}

export function getSqlite(): Database.Database {
  return getDbHolder().sqlite;
}

export function closeDbForTests(): void {
  if (globalForDb.__drip4Db) {
    try {
      globalForDb.__drip4Db.sqlite.close();
    } catch {
      // ignore
    }
    delete globalForDb.__drip4Db;
  }
}
