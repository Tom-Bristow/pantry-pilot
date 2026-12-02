// The grocery list rules, in one pure function: no database, no I/O.
// No imports, so the web bundle can import its types.

export type Ingredient = { name: string; quantity: number | null; unit: string };
export type GroceryLine = { name: string; quantity: number | null; unit: string };

/**
 * One line per ingredient across every planned recipe (a recipe planned twice counts twice).
 * Lines match by name and unit, each trimmed and lowercased; matching lines with a quantity are summed.
 * Nothing is dropped: a different unit is its own line, and a line with no quantity can't be summed,
 * so it stays beside the summed one.
 */
export function buildGroceryList(planned: { ingredients: Ingredient[] }[]): GroceryLine[] {
  const lines = new Map<string, GroceryLine>();
  for (const recipe of planned) {
    for (const ingredient of recipe.ingredients) {
      const name = ingredient.name.trim();
      const unit = ingredient.unit.trim();
      const counted = ingredient.quantity !== null;
      const key = [name.toLowerCase(), unit.toLowerCase(), counted].join("\u0000");
      const line = lines.get(key);
      if (!line) lines.set(key, { name, quantity: ingredient.quantity, unit });
      else if (line.quantity !== null && ingredient.quantity !== null) {
        // Round so floating-point noise doesn't show (0.1 + 0.2 reads 0.3).
        line.quantity = Math.round((line.quantity + ingredient.quantity) * 1000) / 1000;
      }
    }
  }
  return [...lines.values()].sort(
    (a, b) =>
      a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
      a.unit.toLowerCase().localeCompare(b.unit.toLowerCase()) ||
      Number(a.quantity === null) - Number(b.quantity === null),
  );
}
