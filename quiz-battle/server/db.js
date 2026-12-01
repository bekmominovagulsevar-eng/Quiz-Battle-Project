import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, "..", "data");
const dbFile = path.join(dataDir, "db.json");
fs.mkdirSync(dataDir, { recursive: true });

const initial = { users: [], quizzes: [] };
if (!fs.existsSync(dbFile)) fs.writeFileSync(dbFile, JSON.stringify(initial, null, 2));

export function readDb() {
  try { return JSON.parse(fs.readFileSync(dbFile, "utf8")); }
  catch { return structuredClone(initial); }
}
export function writeDb(db) {
  fs.writeFileSync(dbFile, JSON.stringify(db, null, 2));
}
