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
    sqlite.pragma("busy_timeout = 5000");
  }
  const db = drizzle(sqlite, { schema });
  return { sqlite, db, dbPath };
}

export function runMigrations(db: AppDb): void {
  const migrationsFolder = path.resolve(process.cwd(), "db", "migrations");
  if (fs.existsSync(migrationsFolder)) {
    migrate(db, { migrationsFolder });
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
  runMigrations(holder.db);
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
