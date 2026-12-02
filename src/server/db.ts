import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Ingredient } from "./grocery";

// Every event the app records, named once. The server writes them and `bun run stats` reads them,
// so both import this list instead of typing the strings. Add your product's events here.
export const EVENT_TYPES = ["opened"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

// One SQLite file holds the app's data. Tables are created here, and schema changes
// are additive: add a table or a column, never drop or rename one.
export function openDb(path: string): Database {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path, { create: true });
  db.exec("PRAGMA journal_mode = WAL;");
  // Foreign keys are off per connection unless asked for; deleting a recipe relies on the cascade.
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(`CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    at TEXT NOT NULL
  );`);
  db.exec(`CREATE TABLE IF NOT EXISTS recipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`);
  db.exec(`CREATE TABLE IF NOT EXISTS ingredients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    quantity REAL,
    unit TEXT NOT NULL DEFAULT ''
  );`);
  db.exec(`CREATE TABLE IF NOT EXISTS plan_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE
  );`);
  return db;
}

export type Recipe = { id: number; name: string; ingredients: Ingredient[] };
export type PlanEntry = { id: number; weekday: number; recipeId: number };

/** Every recipe by name, each with its ingredients in the order they were typed. */
export function listRecipes(db: Database): Recipe[] {
  const recipes = db.query("SELECT id, name FROM recipes ORDER BY name COLLATE NOCASE, id").all() as Omit<Recipe, "ingredients">[];
  const rows = db
    .query("SELECT recipe_id AS recipeId, name, quantity, unit FROM ingredients ORDER BY recipe_id, position")
    .all() as (Ingredient & { recipeId: number })[];
  return recipes.map((r) => ({
    ...r,
    ingredients: rows.filter((row) => row.recipeId === r.id).map(({ name, quantity, unit }) => ({ name, quantity, unit })),
  }));
}

export function addRecipe(db: Database, recipe: { name: string; ingredients: Ingredient[] }, at = new Date()): number {
  return db.transaction(() => {
    const { id } = db
      .query("INSERT INTO recipes (name, created_at) VALUES (?, ?) RETURNING id")
      .get(recipe.name, at.toISOString()) as { id: number };
    const insert = db.query("INSERT INTO ingredients (recipe_id, position, name, quantity, unit) VALUES (?, ?, ?, ?, ?)");
    recipe.ingredients.forEach((x, position) => insert.run(id, position, x.name, x.quantity, x.unit));
    return id;
  })();
}

/** Deletes the recipe with its ingredients and plan entries. False when there was no such recipe. */
export function deleteRecipe(db: Database, id: number): boolean {
  return db.query("DELETE FROM recipes WHERE id = ?").run(id).changes > 0;
}

export function listPlan(db: Database): PlanEntry[] {
  return db.query("SELECT id, weekday, recipe_id AS recipeId FROM plan_entries ORDER BY weekday, id").all() as PlanEntry[];
}

/** Puts a recipe on a weekday. Returns the entry's id, or null when there is no such recipe. */
export function addPlanEntry(db: Database, weekday: number, recipeId: number): number | null {
  const row = db
    .query("INSERT INTO plan_entries (weekday, recipe_id) SELECT ?, id FROM recipes WHERE id = ? RETURNING id")
    .get(weekday, recipeId) as { id: number } | null;
  return row?.id ?? null;
}

export function deletePlanEntry(db: Database, id: number): boolean {
  return db.query("DELETE FROM plan_entries WHERE id = ?").run(id).changes > 0;
}

export function recordEvent(db: Database, type: EventType, at = new Date()): void {
  db.query("INSERT INTO events (type, at) VALUES (?, ?)").run(type, at.toISOString());
}

/** How many events of each type were recorded. Types with none still appear, with 0. */
export function countEvents(db: Database): Record<EventType, number> {
  const counts = Object.fromEntries(EVENT_TYPES.map((t) => [t, 0])) as Record<EventType, number>;
  const rows = db.query("SELECT type, COUNT(*) AS n FROM events GROUP BY type").all() as { type: string; n: number }[];
  for (const row of rows) {
    if ((EVENT_TYPES as readonly string[]).includes(row.type)) counts[row.type as EventType] = row.n;
  }
  return counts;
}
