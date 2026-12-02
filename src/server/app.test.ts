import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Database } from "bun:sqlite";
import { createApp } from "./app";
import { openDb, recordEvent } from "./db";

let dir: string;
let db: Database;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-test-"));
  db = openDb(join(dir, "app.db"));
});

afterEach(() => {
  db.close(); // close before deleting: Windows refuses to delete an open file
  rmSync(dir, { recursive: true, force: true });
});

test("health answers ok", async () => {
  const res = await createApp(db).request("/health");
  expect(res.status).toBe(200);
  expect(await res.text()).toBe("ok");
});

test("events are counted by type, with zeros for types not seen", async () => {
  const zeros = { planning_started: 0, planning_finished: 0, pantry_updated: 0, item_thrown_out: 0 };
  expect(await (await createApp(db).request("/api/events/count")).json()).toEqual(zeros);
  recordEvent(db, "planning_started");
  recordEvent(db, "planning_started");
  expect(await (await createApp(db).request("/api/events/count")).json()).toEqual({ ...zeros, planning_started: 2 });
});

test("a planning session opens on start, closes on finish, and can't finish twice", async () => {
  const app = createApp(db);
  expect(await (await app.request("/api/planning")).json()).toEqual({ startedAt: null });
  const started = (await (await app.request("/api/planning/start", { method: "POST" })).json()) as { startedAt: unknown };
  expect(typeof started.startedAt).toBe("string");
  expect(await (await app.request("/api/planning")).json()).toEqual(started);
  expect(await (await app.request("/api/planning/finish", { method: "POST" })).json()).toEqual({ startedAt: null });
  const again = await app.request("/api/planning/finish", { method: "POST" });
  expect(again.status).toBe(409);
  expect(await again.json()).toEqual({ error: "Press Start planning first." });
});

function runStats(dataDir: string): string[] {
  const p = Bun.spawnSync(["bun", "scripts/stats.ts"], { env: { ...process.env, DATA_DIR: dataDir }, stdout: "pipe" });
  return p.stdout.toString().trim().split(/\r?\n/);
}

test("stats prints the five lines with zeros and - when there is no database at all", () => {
  const empty = mkdtempSync(join(tmpdir(), "stats-test-"));
  try {
    expect(runStats(empty)).toEqual([
      "Pantry Pilot stats (last 21 days)",
      "planning sessions finished: 0",
      "median planning minutes: -",
      "thrown out per week, oldest first: 0, 0, 0",
      "weeks with a pantry update: 0 of 3",
    ]);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

test("Start planning then List done shows one finished session in stats", async () => {
  const app = createApp(db);
  expect((await app.request("/api/planning/start", { method: "POST" })).status).toBe(200);
  expect((await app.request("/api/planning/finish", { method: "POST" })).status).toBe(200);
  db.close(); // the script opens the same file; afterEach closes again, which is a no-op
  expect(runStats(dir)).toContain("planning sessions finished: 1");
});
