/*
## Objective
Read the FPL Bench (https://www.fplbench.com) published results so Offside can be
compared with other FPL prediction sources.

## Changelog
| # | date | details | reasoning | reference |
|---|---|---|---|---|
| 1 | 2026-12-02 | Added the FPL Bench reader with a bundled snapshot fallback. | FPL Bench has no data file or API; its home page embeds the leaderboard squads and metrics, so one fetch (cached 6 h) is enough. | Benchmark page |

## Results/Takeaways
One request to fplbench.com at most every 6 hours (Next fetch cache). If the page or its
embedded data changes shape, the bundled snapshot in data/fplbench.json is served instead.
*/
import snapshot from "@/data/fplbench.json";

export const FPLBENCH_URL = "https://www.fplbench.com/";

export type FplBenchProvider = { slug: string; name: string; url: string };
export type FplBenchData = {
  fetched_at: string;
  providers: FplBenchProvider[];
  /** slug -> gameweek -> points of the squad (null while the gameweek is unplayed) */
  points: Record<string, Record<string, number | null>>;
  /** slug -> gameweek -> metric name -> value */
  metrics: Record<string, Record<string, Record<string, number>>>;
};

// Reads the first complete JSON object that starts at `start` (string-aware brace matching).
function readJsonObject(text: string, start: number) {
  let depth = 0, inString = false, escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return JSON.parse(text.slice(start, i + 1));
  }
  throw new Error("Unterminated JSON object");
}

export function parseFplBenchHtml(html: string): FplBenchData {
  const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map((m) => JSON.parse(m[1]) as string);
  const stream = chunks.join("");
  const start = stream.indexOf('{"providers":[');
  if (start < 0) throw new Error("FPL Bench data block not found");
  const raw = readJsonObject(stream, start) as { providers: FplBenchProvider[]; metrics: any[]; leaderboard_squads: any[] };
  if (!Array.isArray(raw.providers) || !Array.isArray(raw.metrics) || !Array.isArray(raw.leaderboard_squads)) throw new Error("Unexpected FPL Bench data shape");
  const points: FplBenchData["points"] = {};
  for (const squad of raw.leaderboard_squads) {
    (points[squad.provider_slug] ??= {})[String(squad.gameweek)] = squad.total_points ?? null;
  }
  const metrics: FplBenchData["metrics"] = {};
  for (const row of raw.metrics) {
    ((metrics[row.provider_slug] ??= {})[String(row.gameweek)] ??= {})[row.name] = row.value;
  }
  if (!Object.keys(points).length) throw new Error("FPL Bench returned no squads");
  return { fetched_at: new Date().toISOString(), providers: raw.providers.map(({ slug, name, url }) => ({ slug, name, url })), points, metrics };
}

export async function loadFplBench(): Promise<{ data: FplBenchData; live: boolean }> {
  try {
    const res = await fetch(FPLBENCH_URL, {
      headers: { "User-Agent": "offside-benchmark/1.0 (+https://offside-fpl.vercel.app/benchmark)" },
      next: { revalidate: 21600 },
    });
    if (!res.ok) throw new Error(`FPL Bench responded ${res.status}`);
    return { data: parseFplBenchHtml(await res.text()), live: true };
  } catch (error) {
    console.error("FPL Bench fetch failed, using bundled snapshot", error);
    return { data: snapshot as FplBenchData, live: false };
  }
}
