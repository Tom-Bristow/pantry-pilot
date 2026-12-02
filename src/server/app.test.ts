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
  expect(await (await createApp(db).request("/api/events/count")).json()).toEqual({ opened: 0 });
  recordEvent(db, "opened");
  recordEvent(db, "opened");
  expect(await (await createApp(db).request("/api/events/count")).json()).toEqual({ opened: 2 });
});

async function call(method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await createApp(db).request(path, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}

async function addRecipe(name: string, ingredients: { name: string; quantity: number | null; unit: string }[]): Promise<number> {
  const { status, json } = await call("POST", "/api/recipes", { name, ingredients });
  expect(status).toBe(201);
  return json.recipes.find((r: { name: string }) => r.name === name).id;
}

const plan = (weekday: number, recipeId: number) => call("POST", "/api/plan", { weekday, recipeId });

test("an added recipe comes back in the state, trimmed, without the blank spare row", async () => {
  const { json } = await call("POST", "/api/recipes", {
    name: " Soup ",
    ingredients: [
      { name: " leek ", quantity: 2, unit: "" },
      { name: "", quantity: null, unit: "" },
    ],
  });
  expect(json).toEqual({
    recipes: [{ id: expect.any(Number), name: "Soup", ingredients: [{ name: "leek", quantity: 2, unit: "" }] }],
    plan: [],
    grocery: [],
  });
  expect((await call("GET", "/api/state")).json).toEqual(json);
});

test("an invalid recipe is refused and nothing is stored", async () => {
  for (const body of [
    { name: " ", ingredients: [] },
    { name: "Stew", ingredients: [{ name: "", quantity: 1, unit: "g" }] },
    { name: "Stew", ingredients: [{ name: "beef", quantity: 0, unit: "g" }] },
    { name: "Stew", ingredients: [{ name: "beef", quantity: "lots", unit: "g" }] },
  ]) {
    const { status, json } = await call("POST", "/api/recipes", body);
    expect(status).toBe(400);
    expect(json.error).toBeString();
  }
  expect((await call("GET", "/api/state")).json.recipes).toEqual([]);
});

test("the planned week gives one combined list, a different unit on its own line", async () => {
  const curry = await addRecipe("Curry", [{ name: "Onion", quantity: 200, unit: "g" }, { name: "rice", quantity: 300, unit: "g" }]);
  const soup = await addRecipe("Soup", [{ name: " onion ", quantity: 100, unit: "g" }, { name: "rice", quantity: 1, unit: "cup" }]);
  await plan(0, curry);
  await plan(0, soup); // any number per day
  const { status, json } = await plan(2, curry);
  expect(status).toBe(201);
  expect(json.plan.map((e: { weekday: number }) => e.weekday)).toEqual([0, 0, 2]);
  expect(json.grocery).toEqual([
    { name: "Onion", quantity: 500, unit: "g" },
    { name: "rice", quantity: 1, unit: "cup" },
    { name: "rice", quantity: 600, unit: "g" },
  ]);
});

test("removing a plan entry updates the list", async () => {
  const curry = await addRecipe("Curry", [{ name: "onion", quantity: 200, unit: "g" }]);
  await plan(0, curry);
  const entry = (await plan(1, curry)).json.plan[1].id;
  const { status, json } = await call("DELETE", `/api/plan/${entry}`);
  expect(status).toBe(200);
  expect(json.grocery).toEqual([{ name: "onion", quantity: 200, unit: "g" }]);
  expect((await call("DELETE", `/api/plan/${entry}`)).status).toBe(404);
});

test("removing a recipe removes its plan entries and its list lines", async () => {
  const curry = await addRecipe("Curry", [{ name: "onion", quantity: 200, unit: "g" }]);
  const toast = await addRecipe("Toast", [{ name: "bread", quantity: 2, unit: "slices" }]);
  await plan(0, curry);
  await plan(1, toast);
  const { status, json } = await call("DELETE", `/api/recipes/${curry}`);
  expect(status).toBe(200);
  expect(json.recipes.map((r: { name: string }) => r.name)).toEqual(["Toast"]);
  expect(json.plan).toEqual([{ id: expect.any(Number), weekday: 1, recipeId: toast }]);
  expect(json.grocery).toEqual([{ name: "bread", quantity: 2, unit: "slices" }]);
  expect((await call("DELETE", `/api/recipes/${curry}`)).status).toBe(404);
});

test("a bad weekday or an unknown recipe can't be planned", async () => {
  const curry = await addRecipe("Curry", []);
  expect((await plan(7, curry)).status).toBe(400);
  expect((await plan(-1, curry)).status).toBe(400);
  expect((await plan(0, curry + 1)).status).toBe(400);
  expect((await call("GET", "/api/state")).json.plan).toEqual([]);
});

test("recipes, the plan and the list survive a restart", async () => {
  const curry = await addRecipe("Curry", [{ name: "onion", quantity: 200, unit: "g" }]);
  await plan(3, curry);
  const before = (await call("GET", "/api/state")).json;
  db.close();
  db = openDb(join(dir, "app.db")); // afterEach closes this one
  expect((await call("GET", "/api/state")).json).toEqual(before);
});

test("stats prints the same format with no database at all", () => {
  const empty = mkdtempSync(join(tmpdir(), "stats-test-"));
  try {
    const p = Bun.spawnSync(["bun", "scripts/stats.ts"], { env: { ...process.env, DATA_DIR: empty }, stdout: "pipe" });
    expect(p.stdout.toString().trim()).toBe("opened 0");
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});
