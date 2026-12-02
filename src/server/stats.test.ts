import { expect, test } from "bun:test";
import type { EventType } from "./db";
import { formatStats, planningSessions } from "./stats";

const now = new Date("2026-12-06T20:00:00Z");
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
const daysAgo = (d: number) => minutesAgo(d * 24 * 60);
const ev = (type: EventType, at: Date) => ({ type, at });

test("no data prints the five lines with zeros and -", () => {
  expect(formatStats([], now)).toEqual([
    "Pantry Pilot stats (last 21 days)",
    "planning sessions finished: 0",
    "median planning minutes: -",
    "thrown out per week, oldest first: 0, 0, 0",
    "weeks with a pantry update: 0 of 3",
  ]);
});

const planningCases: { name: string; events: ReturnType<typeof ev>[]; finished: number; median: string }[] = [
  {
    name: "one finished session",
    events: [ev("planning_started", minutesAgo(30)), ev("planning_finished", minutesAgo(18))],
    finished: 1,
    median: "12.0",
  },
  {
    name: "a second start restarts the session",
    events: [
      ev("planning_started", minutesAgo(60)),
      ev("planning_started", minutesAgo(20)),
      ev("planning_finished", minutesAgo(5)),
    ],
    finished: 1,
    median: "15.0",
  },
  { name: "a finish with no start", events: [ev("planning_finished", minutesAgo(5))], finished: 0, median: "-" },
  { name: "an unfinished session", events: [ev("planning_started", minutesAgo(5))], finished: 0, median: "-" },
  {
    name: "a session finished 22 days ago",
    events: [ev("planning_started", daysAgo(22.01)), ev("planning_finished", daysAgo(22))],
    finished: 0,
    median: "-",
  },
  {
    name: "two sessions take the mean of the middle two",
    events: [
      ev("planning_started", daysAgo(8)),
      ev("planning_finished", minutesAgo(8 * 24 * 60 - 10)),
      ev("planning_started", minutesAgo(30)),
      ev("planning_finished", minutesAgo(15)),
    ],
    finished: 2,
    median: "12.5",
  },
];

for (const c of planningCases) {
  test(`planning: ${c.name}`, () => {
    const lines = formatStats(c.events, now);
    expect(lines[1]).toBe(`planning sessions finished: ${c.finished}`);
    expect(lines[2]).toBe(`median planning minutes: ${c.median}`);
  });
}

test("an unfinished session stays open", () => {
  expect(planningSessions([ev("planning_started", minutesAgo(5))]).openSince).toEqual(minutesAgo(5));
  expect(
    planningSessions([ev("planning_started", minutesAgo(5)), ev("planning_finished", minutesAgo(1))]).openSince,
  ).toBeNull();
});

test("thrown-out items and pantry updates land in their week, oldest first", () => {
  const lines = formatStats(
    [
      ev("item_thrown_out", daysAgo(30)), // before the window
      ev("item_thrown_out", daysAgo(20)),
      ev("item_thrown_out", daysAgo(15)),
      ev("pantry_updated", daysAgo(15)),
      ev("item_thrown_out", daysAgo(1)),
      ev("item_thrown_out", daysAgo(0.5)),
      ev("item_thrown_out", daysAgo(0)),
      ev("pantry_updated", daysAgo(2)),
      ev("pantry_updated", daysAgo(3)),
    ],
    now,
  );
  expect(lines[3]).toBe("thrown out per week, oldest first: 2, 0, 3");
  expect(lines[4]).toBe("weeks with a pantry update: 2 of 3");
});
