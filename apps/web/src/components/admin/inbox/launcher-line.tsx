import { TriangleAlert } from "lucide-react";
import { getLauncherView } from "./launcher-data";

/** SPEC024 / RF4 — When the launcher (not the ingest itself) last asked for each run. */
export async function LauncherLine() {
  const { readable, states } = await getLauncherView();
  if (!readable) {
    return (
      <p className="flex items-start gap-2 text-sm">
        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
        {states[0]}
      </p>
    );
  }
  return (
    // No separator character: each entry wraps as a whole and nothing is left hanging at the end of a line.
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <span className="font-medium text-foreground">Lanzador de ingestas:</span>{" "}
      {states.map((state) => (
        <span key={state}>{state} </span>
      ))}
    </p>
  );
}
