import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { isReadOnlyServerlessRuntime, resolveDatabasePath } from "./index";

export async function backupDatabase(
  outputDir = isReadOnlyServerlessRuntime()
    ? path.join(os.tmpdir(), "drip4", "backups")
    : path.resolve(process.cwd(), "backups"),
): Promise<string> {
  const dbPath = resolveDatabasePath();
  if (dbPath === ":memory:" || !fs.existsSync(dbPath)) {
    throw new Error(`Cannot back up database: file not found at ${dbPath}`);
  }
  fs.mkdirSync(outputDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = path.join(outputDir, `drip4-${stamp}.db`);
  const sqlite = new Database(dbPath, { readonly: true });
  try {
    await sqlite.backup(target);
  } finally {
    sqlite.close();
  }
  return target;
}

if (require.main === module) {
  backupDatabase()
    .then((file) => {
      console.log(`Database backup created: ${file}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
