// `bun run stats`: prints the PRD's five bet lines for the last 21 days, read from the events in
// DATA_DIR/app.db. With no database yet it prints the same lines with zeros and `-`.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { listEvents, openDb } from "../src/server/db";
import { formatStats } from "../src/server/stats";

const path = join(process.env.DATA_DIR ?? "data", "app.db");
let events: ReturnType<typeof listEvents> = [];
if (existsSync(path)) {
  const db = openDb(path);
  events = listEvents(db);
  db.close();
}
console.log(formatStats(events, new Date()).join("\n"));
