import type { EventType } from "./db";

// The bet's numbers, read from the event log. Pure: no database, and `now` is passed in.
type Ev = { type: EventType; at: Date };

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const WINDOW_MS = 21 * DAY_MS;

/**
 * Pairs planning events into sessions. A finished session runs from a planning_started to the next
 * planning_finished. A second start replaces an open one (the earlier start was abandoned), and a
 * finish with no open start is ignored. `openSince` is the start of the session still running, if any.
 */
export function planningSessions(events: Ev[]): { finished: { start: Date; end: Date }[]; openSince: Date | null } {
  const finished: { start: Date; end: Date }[] = [];
  let open: Date | null = null;
  for (const e of events) {
    if (e.type === "planning_started") open = e.at;
    else if (e.type === "planning_finished" && open) {
      finished.push({ start: open, end: e.at });
      open = null;
    }
  }
  return { finished, openSince: open };
}

/** Which of the three rolling weeks ending at `now` holds `at`: 0 is the oldest, 2 the newest, null is outside. */
function weekOf(at: Date, now: Date): 0 | 1 | 2 | null {
  const age = now.getTime() - at.getTime();
  if (age < 0 || age > WINDOW_MS) return null;
  if (age <= WEEK_MS) return 2;
  if (age <= 2 * WEEK_MS) return 1;
  return 0;
}

/** The middle value, or the mean of the two middle values when the count is even; null when empty. */
function median(values: number[]): number | null {
  const sorted = [...values].sort((a, b) => a - b);
  const low = sorted[Math.floor((sorted.length - 1) / 2)];
  const high = sorted[Math.floor(sorted.length / 2)];
  return low === undefined || high === undefined ? null : (low + high) / 2;
}

/** The five lines `bun run stats` prints, for the 21 days ending at `now`. Events must be in time order. */
export function formatStats(events: Ev[], now: Date): string[] {
  const sessions = planningSessions(events).finished.filter((s) => weekOf(s.end, now) !== null);
  const minutes = median(sessions.map((s) => (s.end.getTime() - s.start.getTime()) / 60_000));

  const thrownOut: [number, number, number] = [0, 0, 0];
  const pantryWeeks = new Set<number>();
  for (const e of events) {
    const week = weekOf(e.at, now);
    if (week === null) continue;
    if (e.type === "item_thrown_out") thrownOut[week]++;
    if (e.type === "pantry_updated") pantryWeeks.add(week);
  }

  return [
    "Pantry Pilot stats (last 21 days)",
    `planning sessions finished: ${sessions.length}`,
    `median planning minutes: ${minutes === null ? "-" : minutes.toFixed(1)}`,
    `thrown out per week, oldest first: ${thrownOut.join(", ")}`,
    `weeks with a pantry update: ${pantryWeeks.size} of 3`,
  ];
}
