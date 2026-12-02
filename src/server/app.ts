import { Hono } from "hono";
import type { Database } from "bun:sqlite";
import { countEvents, listEvents, recordEvent } from "./db";
import { planningSessions } from "./stats";

// The API. Every route the UI calls lives under /api. /health answers once the app can serve.
export function createApp(db: Database): Hono {
  const app = new Hono();
  app.get("/health", (c) => c.text("ok"));
  app.get("/api/events/count", (c) => c.json(countEvents(db)));

  // Planning sessions are derived from planning_started / planning_finished events, never stored apart.
  const planning = () => ({ startedAt: planningSessions(listEvents(db)).openSince?.toISOString() ?? null });
  app.get("/api/planning", (c) => c.json(planning()));
  app.post("/api/planning/start", (c) => {
    recordEvent(db, "planning_started");
    return c.json(planning());
  });
  app.post("/api/planning/finish", (c) => {
    if (planning().startedAt === null) return c.json({ error: "Press Start planning first." }, 409);
    recordEvent(db, "planning_finished");
    return c.json(planning());
  });
  return app;
}
