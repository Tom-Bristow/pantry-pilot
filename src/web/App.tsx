import { useEffect, useState, type FormEvent } from "react";
import type { State } from "../server/app";
import type { GroceryLine } from "../server/grocery";
import { WEEKDAYS } from "../server/week";

type Row = { name: string; quantity: string; unit: string };
const emptyRow = (): Row => ({ name: "", quantity: "", unit: "" });

const css = `
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; }
  main { font-family: system-ui, sans-serif; max-width: 640px; margin: 0 auto; padding: 1rem; overflow-wrap: anywhere; }
  input, select, button { font: inherit; min-width: 0; }
  input, select { width: 100%; padding: 0.4rem; }
  button { padding: 0.4rem 0.7rem; white-space: nowrap; overflow-wrap: normal; flex-shrink: 0; }
  section { margin-bottom: 2rem; }
  ul { padding-left: 1.2rem; }
  .row { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr) auto; gap: 0.4rem; margin-bottom: 0.4rem; }
  .pick { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.4rem; }
  .item { display: flex; justify-content: space-between; align-items: baseline; gap: 0.5rem; margin-bottom: 0.3rem; }
  .actions { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  .error { color: #b00020; border: 1px solid currentColor; padding: 0.5rem; }
  .muted { color: #666; }
`;

const formatLine = (l: GroceryLine) => [l.quantity, l.unit, l.name].filter((p) => p !== null && p !== "").join(" ");

// The one screen: recipes, the week, and the grocery list built from it.
export function App() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [rows, setRows] = useState<Row[]>([emptyRow()]);

  // Every request answers with the whole state; the screen shows exactly that.
  async function send(method: string, url: string, body?: unknown): Promise<boolean> {
    try {
      const res = await fetch(url, {
        method,
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `The server answered ${res.status}.`);
        return false;
      }
      setState(data);
      setError(null);
      return true;
    } catch {
      setError("Couldn't reach the app's server. Is it running?");
      return false;
    }
  }

  useEffect(() => {
    void send("GET", "/api/state");
  }, []);

  async function saveRecipe(e: FormEvent) {
    e.preventDefault();
    const ingredients = rows.map((r) => ({
      name: r.name,
      quantity: r.quantity.trim() === "" ? null : Number(r.quantity),
      unit: r.unit,
    }));
    if (await send("POST", "/api/recipes", { name, ingredients })) {
      setName("");
      setRows([emptyRow()]);
    }
  }

  const setRow = (index: number, change: Partial<Row>) =>
    setRows((rs) => rs.map((r, i) => (i === index ? { ...r, ...change } : r)));

  if (!state) {
    return (
      <main>
        <style>{css}</style>
        <h1>Pantry Pilot</h1>
        {error ? <p className="error" role="alert">{error}</p> : <p>Loading…</p>}
      </main>
    );
  }

  const recipeName = new Map(state.recipes.map((r) => [r.id, r.name]));

  return (
    <main>
      <style>{css}</style>
      <h1>Pantry Pilot</h1>
      {error && <p className="error" role="alert">{error}</p>}

      <section>
        <h2>Recipes</h2>
        <form onSubmit={saveRecipe}>
          <label>
            Recipe name
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <p>Ingredients</p>
          {rows.map((row, index) => (
            <div className="row" key={index}>
              <input aria-label="Ingredient" placeholder="Ingredient" value={row.name} onChange={(e) => setRow(index, { name: e.target.value })} />
              <input aria-label="Quantity" placeholder="Qty" type="number" step="any" min="0" value={row.quantity} onChange={(e) => setRow(index, { quantity: e.target.value })} />
              <input aria-label="Unit" placeholder="Unit" value={row.unit} onChange={(e) => setRow(index, { unit: e.target.value })} />
              <button type="button" aria-label="Remove ingredient" onClick={() => setRows((rs) => rs.filter((_, i) => i !== index))}>
                ✕
              </button>
            </div>
          ))}
          <div className="actions">
            <button type="button" onClick={() => setRows((rs) => [...rs, emptyRow()])}>
              Add ingredient
            </button>
            <button type="submit">Save recipe</button>
          </div>
        </form>

        {state.recipes.length === 0 ? (
          <p className="muted">No recipes yet.</p>
        ) : (
          <ul>
            {state.recipes.map((r) => (
              <li key={r.id}>
                <div className="item">
                  <strong>{r.name}</strong>
                  <button
                    type="button"
                    onClick={() => {
                      const planned = state.plan.filter((e) => e.recipeId === r.id).length;
                      const also = planned ? ` It is on the plan ${planned} time(s); those go too.` : "";
                      if (window.confirm(`Remove the recipe "${r.name}"?${also}`)) void send("DELETE", `/api/recipes/${r.id}`);
                    }}
                  >
                    Remove
                  </button>
                </div>
                {r.ingredients.length > 0 && <span className="muted">{r.ingredients.map(formatLine).join(", ")}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>Week</h2>
        {WEEKDAYS.map((day, weekday) => (
          <div key={day}>
            <h3>{day}</h3>
            <ul>
              {state.plan
                .filter((e) => e.weekday === weekday)
                .map((e) => (
                  <li key={e.id} className="item">
                    <span>{recipeName.get(e.recipeId)}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Take ${recipeName.get(e.recipeId)} off ${day}?`)) void send("DELETE", `/api/plan/${e.id}`);
                      }}
                    >
                      Remove
                    </button>
                  </li>
                ))}
            </ul>
            <form
              className="pick"
              onSubmit={(e) => {
                e.preventDefault();
                const recipeId = Number(new FormData(e.currentTarget).get("recipe"));
                void send("POST", "/api/plan", { weekday, recipeId });
              }}
            >
              <select name="recipe" aria-label={`Recipe for ${day}`} disabled={state.recipes.length === 0}>
                {state.recipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <button type="submit" disabled={state.recipes.length === 0}>
                Add
              </button>
            </form>
          </div>
        ))}
      </section>

      <section>
        <h2>Grocery list</h2>
        {state.grocery.length === 0 ? (
          <p className="muted">Nothing planned yet. Put recipes on days to build the list.</p>
        ) : (
          <ul>
            {state.grocery.map((line, index) => (
              <li key={index}>{formatLine(line)}</li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
