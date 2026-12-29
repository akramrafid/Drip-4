import fs from "node:fs";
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
}

const globalForDb = globalThis as unknown as {
  __drip4Db?: DbHolder;
};

export function resolveDatabasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim() || "./data/drip4.db";
  if (configured === ":memory:") return ":memory:";
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(/* turbopackIgnore: true */ process.cwd(), configured);
}

export function createDatabaseConnection(dbPath: string): DbHolder {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const sqlite = new Database(dbPath);
  sqlite.pragma("foreign_keys = ON");
  if (dbPath !== ":memory:") {
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("busy_timeout = 15000");
  }
  const db = drizzle(sqlite, { schema });
  return { sqlite, db, dbPath };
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

  const lockPath = `${dbPath}.migrate.lock`;
  const fd = acquireMigrationLock(lockPath);
  try {
    migrate(db, { migrationsFolder });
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
  if (globalForDb.__drip4Db && globalForDb.__drip4Db.dbPath === targetPath) {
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
  runMigrations(holder.db, targetPath);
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
