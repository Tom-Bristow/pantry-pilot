import { useEffect, useState } from "react";

type Planning = { startedAt: string | null };

// Times a planning session from "Start planning" to "List done". The server owns the session:
// the screen shows what each reply says. Pressing "Start planning" again restarts the session.
export function PlanningTimer() {
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function call(path: string, method: "GET" | "POST"): Promise<boolean> {
    try {
      const res = await fetch(path, { method });
      const body = (await res.json().catch(() => ({}))) as Planning & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status}).`);
      setStartedAt(body.startedAt);
      setError(null);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
  }

  useEffect(() => {
    void call("/api/planning", "GET");
  }, []);

  return (
    <section aria-label="Planning timer" style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" }}>
      <button
        type="button"
        onClick={async () => {
          setSaved(false);
          await call("/api/planning/start", "POST");
        }}
      >
        Start planning
      </button>
      <button
        type="button"
        disabled={startedAt === null}
        onClick={async () => setSaved(await call("/api/planning/finish", "POST"))}
      >
        List done
      </button>
      {startedAt && (
        <span>Planning since {new Date(startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
      )}
      {saved && <span>Session saved.</span>}
      {error && <span role="alert" style={{ color: "#b00020" }}>{error}</span>}
    </section>
  );
}
