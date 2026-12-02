import { NextRequest, NextResponse } from "next/server";
import { fetchFplJson } from "@/lib/fpl";
import { loadFplBench, FPLBENCH_URL } from "@/lib/fplbench";

/*
## Objective
Serve one payload that compares Offside's weekly Best 11 against the sources tracked by FPL Bench.

## Changelog
| # | date | details | reasoning | reference |
|---|---|---|---|---|
| 1 | 2026-12-02 | Created /api/benchmark. | Web page and Android app read the same comparison. | Benchmark page |

## Results/Takeaways
Points: Offside's saved weekly Best 11 actual totals (XI + captain doubled) next to FPL Bench's
"Free Hit squad" points. Only gameweeks completed by Offside AND scored by FPL Bench are compared.
Error (RMSE): Offside has per-player predictions only for the current gameweek, so its RMSE appears
once that gameweek finishes (players owned by 1%+ of managers, like FPL Bench).
*/
export const dynamic = "force-dynamic";

type Row = { slug: string; name: string; url: string | null; offside: boolean; points: Record<string, number>; total: number; gameweeks: number };

export async function GET(req: NextRequest) {
  try {
    const origin = new URL(req.url).origin;
    const [{ data, live }, bestRes] = await Promise.all([loadFplBench(), fetch(`${origin}/api/best-eleven`, { cache: "no-store" })]);
    const best = await bestRes.json();
    const offsidePoints: Record<string, number> = {};
    for (const r of best.rows ?? []) if (r.actual_total != null && r.status === "past") offsidePoints[String(r.gameweek)] = Number(r.actual_total);

    const scored = new Set<string>();
    for (const byGw of Object.values(data.points)) for (const [gw, pts] of Object.entries(byGw)) if (pts != null) scored.add(gw);
    const gameweeks = [...scored].filter((gw) => offsidePoints[gw] != null).map(Number).sort((a, b) => a - b);

    const rows: Row[] = [];
    for (const provider of data.providers) {
      const byGw = data.points[provider.slug];
      if (!byGw) continue;
      const points: Record<string, number> = {};
      for (const gw of gameweeks) if (byGw[String(gw)] != null) points[gw] = byGw[String(gw)] as number;
      const count = Object.keys(points).length;
      if (!count) continue;
      rows.push({ slug: provider.slug, name: provider.name, url: provider.url, offside: false, points, total: Object.values(points).reduce((a, b) => a + b, 0), gameweeks: count });
    }
    rows.push({ slug: "offside", name: "Offside", url: null, offside: true, points: Object.fromEntries(gameweeks.map((gw) => [gw, offsidePoints[String(gw)]])), total: gameweeks.reduce((a, gw) => a + offsidePoints[String(gw)], 0), gameweeks: gameweeks.length });
    const leaderboard = rows.filter((r) => r.gameweeks === gameweeks.length).sort((a, b) => b.total - a.total);
    const partial = rows.filter((r) => r.gameweeks !== gameweeks.length).sort((a, b) => b.total / b.gameweeks - a.total / a.gameweeks);

    const errors = data.providers.flatMap((p) => {
      const values = Object.values(data.metrics[p.slug] ?? {}).map((m) => m.rmse).filter((v): v is number => typeof v === "number");
      if (!values.length) return [];
      return [{ slug: p.slug, name: p.name, offside: false, rmse: values.reduce((a, b) => a + b, 0) / values.length, gameweeks: values.length }];
    });
    let offsideError: { rmse: number; gameweeks: number[] } | null = null;
    try {
      const [resRes, bootstrap] = await Promise.all([fetch(`${origin}/api/residuals`, { cache: "no-store" }), fetchFplJson("bootstrap-static/")]);
      const residuals = (await resRes.json()).rows ?? [];
      const owned = new Set<number>((bootstrap.elements ?? []).filter((e: any) => Number(e.selected_by_percent) >= 1).map((e: any) => Number(e.id)));
      const finished = new Set<number>((bootstrap.events ?? []).filter((e: any) => e.finished).map((e: any) => Number(e.id)));
      const perGw = new Map<number, number[]>();
      for (const r of residuals) {
        if (!finished.has(Number(r.gameweek)) || !owned.has(Number(r.player_id))) continue;
        const list = perGw.get(Number(r.gameweek)) ?? [];
        list.push(Number(r.residual) ** 2);
        perGw.set(Number(r.gameweek), list);
      }
      const rmses = [...perGw.entries()].map(([gw, sq]) => ({ gw, rmse: Math.sqrt(sq.reduce((a, b) => a + b, 0) / sq.length) }));
      if (rmses.length) offsideError = { rmse: rmses.reduce((a, b) => a + b.rmse, 0) / rmses.length, gameweeks: rmses.map((r) => r.gw).sort((a, b) => a - b) };
    } catch (error) {
      console.error("Offside RMSE unavailable", error);
    }
    if (offsideError) errors.push({ slug: "offside", name: "Offside", offside: true, rmse: offsideError.rmse, gameweeks: offsideError.gameweeks.length });
    errors.sort((a, b) => a.rmse - b.rmse);

    return NextResponse.json({
      source: { name: "FPL Bench", url: FPLBENCH_URL, fetched_at: data.fetched_at, live },
      gameweeks, leaderboard, partial, errors,
      offside_error_gameweeks: offsideError?.gameweeks ?? [],
    }, { headers: { "Cache-Control": "s-maxage=1800, stale-while-revalidate=3600" } });
  } catch (error) {
    console.error("Benchmark failed", error);
    return NextResponse.json({ error: "Unable to load the benchmark. Please try again." }, { status: 500 });
  }
}
