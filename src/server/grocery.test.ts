import { expect, test } from "bun:test";
import { buildGroceryList, type GroceryLine, type Ingredient } from "./grocery";

const i = (name: string, quantity: number | null, unit = ""): Ingredient => ({ name, quantity, unit });

const cases: { name: string; planned: Ingredient[][]; list: GroceryLine[] }[] = [
  { name: "an empty plan gives an empty list", planned: [], list: [] },
  {
    name: "the same name ignoring case and spaces, same unit: one summed line",
    planned: [[i("Onion", 200, "g")], [i(" onion ", 100, "g")]],
    list: [i("Onion", 300, "g")],
  },
  {
    name: "a different unit stays its own line",
    planned: [[i("rice", 500, "g")], [i("rice", 1, "cup")]],
    list: [i("rice", 1, "cup"), i("rice", 500, "g")],
  },
  {
    name: "units match ignoring case and spaces",
    planned: [[i("flour", 100, "G")], [i("flour", 50, " g ")]],
    list: [i("flour", 150, "G")],
  },
  {
    name: "a recipe planned twice counts twice",
    planned: [[i("pasta", 250, "g")], [i("pasta", 250, "g")]],
    list: [i("pasta", 500, "g")],
  },
  {
    name: "a line with no quantity stays beside the summed line",
    planned: [[i("salt", 5, "g")], [i("salt", null, "g")], [i("salt", 2, "g")], [i("Salt", null, "g")]],
    list: [i("salt", 7, "g"), i("salt", null, "g")],
  },
  {
    name: "an empty unit is a unit of its own",
    planned: [[i("eggs", 2)], [i("eggs", 1, "dozen")], [i("eggs", 3)]],
    list: [i("eggs", 5), i("eggs", 1, "dozen")],
  },
  {
    name: "decimals sum cleanly",
    planned: [[i("milk", 0.1, "l")], [i("milk", 0.2, "l")]],
    list: [i("milk", 0.3, "l")],
  },
];

const key = (x: Ingredient) => `${x.name.trim().toLowerCase()}|${x.unit.trim().toLowerCase()}|${x.quantity === null}`;

for (const c of cases) {
  test(c.name, () => {
    const list = buildGroceryList(c.planned.map((ingredients) => ({ ingredients })));
    expect(list).toEqual(c.list);
    // Nothing is dropped: every input ingredient has a line.
    expect(new Set(list.map(key))).toEqual(new Set(c.planned.flat().map(key)));
  });
}
