import { Hono } from "hono";
import type { Database } from "bun:sqlite";
import {
  addPlanEntry,
  addRecipe,
  countEvents,
  deletePlanEntry,
  deleteRecipe,
  listPlan,
  listRecipes,
  type PlanEntry,
  type Recipe,
} from "./db";
import { buildGroceryList, type GroceryLine, type Ingredient } from "./grocery";
import { isWeekday } from "./week";

/** Everything the screen shows. Every change route answers with it, so the UI never keeps its own copy. */
export type State = { recipes: Recipe[]; plan: PlanEntry[]; grocery: GroceryLine[] };

export function getState(db: Database): State {
  const recipes = listRecipes(db);
  const plan = listPlan(db);
  const byId = new Map(recipes.map((r) => [r.id, r]));
  return { recipes, plan, grocery: buildGroceryList(plan.map((e) => byId.get(e.recipeId)!)) };
}

// The API. Every route the UI calls lives under /api. /health answers once the app can serve.
export function createApp(db: Database): Hono {
  const app = new Hono();
  app.get("/health", (c) => c.text("ok"));
  app.get("/api/events/count", (c) => c.json(countEvents(db)));

  app.get("/api/state", (c) => c.json(getState(db)));

  app.post("/api/recipes", async (c) => {
    const parsed = parseRecipe(await c.req.json().catch(() => null));
    if ("error" in parsed) return c.json({ error: parsed.error }, 400);
    addRecipe(db, parsed);
    return c.json(getState(db), 201);
  });

  app.delete("/api/recipes/:id", (c) => {
    if (!deleteRecipe(db, Number(c.req.param("id")))) return c.json({ error: "That recipe no longer exists." }, 404);
    return c.json(getState(db));
  });

  app.post("/api/plan", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { weekday?: unknown; recipeId?: unknown } | null;
    if (!isWeekday(body?.weekday)) return c.json({ error: "Pick a day from Monday to Sunday." }, 400);
    if (!Number.isInteger(body?.recipeId) || addPlanEntry(db, body!.weekday as number, body!.recipeId as number) === null) {
      return c.json({ error: "That recipe no longer exists." }, 400);
    }
    return c.json(getState(db), 201);
  });

  app.delete("/api/plan/:id", (c) => {
    if (!deletePlanEntry(db, Number(c.req.param("id")))) return c.json({ error: "That plan entry no longer exists." }, 404);
    return c.json(getState(db));
  });

  return app;
}

// Trims what was typed and checks it. Fully blank ingredient rows are dropped: the form always has a spare one.
function parseRecipe(body: unknown): { name: string; ingredients: Ingredient[] } | { error: string } {
  const b = body as { name?: unknown; ingredients?: unknown } | null;
  const name = typeof b?.name === "string" ? b.name.trim() : "";
  if (!name) return { error: "Give the recipe a name." };
  if (!Array.isArray(b?.ingredients)) return { error: "Ingredients must be a list." };
  const ingredients: Ingredient[] = [];
  for (const raw of b.ingredients as { name?: unknown; quantity?: unknown; unit?: unknown }[]) {
    const ingredientName = typeof raw?.name === "string" ? raw.name.trim() : "";
    const unit = typeof raw?.unit === "string" ? raw.unit.trim() : "";
    const quantity = raw?.quantity ?? null;
    if (!ingredientName && !unit && quantity === null) continue;
    if (!ingredientName) return { error: "Every ingredient needs a name." };
    if (quantity !== null && !(typeof quantity === "number" && Number.isFinite(quantity) && quantity > 0)) {
      return { error: `The quantity for ${ingredientName} must be a number above 0, or left empty.` };
    }
    ingredients.push({ name: ingredientName, quantity, unit });
  }
  return { name, ingredients };
}
