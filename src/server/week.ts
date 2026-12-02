// The days of the plan, named once. A weekday is stored and sent as its index here (0 = Monday).
// No imports, so the web bundle can import it too.
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export function isWeekday(n: unknown): n is number {
  return Number.isInteger(n) && (n as number) >= 0 && (n as number) < WEEKDAYS.length;
}
