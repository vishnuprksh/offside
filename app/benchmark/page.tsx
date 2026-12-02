"use client";

import { useEffect, useState } from "react";

type Row = { slug: string; name: string; offside: boolean; points: Record<string, number>; total: number; gameweeks: number };
type ErrRow = { slug: string; name: string; offside: boolean; rmse: number; gameweeks: number };
type Payload = { source: { url: string; fetched_at: string; live: boolean }; gameweeks: number[]; leaderboard: Row[]; partial: Row[]; errors: ErrRow[]; offside_error_gameweeks: number[] };

/*
## Objective
Show how Offside's weekly Best 11 compares with the prediction sources benchmarked by FPL Bench.

## Changelog
| # | date | details | reasoning | reference |
|---|---|---|---|---|
| 1 | 2026-12-02 | Added the Benchmark page. | See how Offside performs against other models. | /api/benchmark |

## Results/Takeaways
Leaderboard = points of each source's "Free Hit" squad; error table = RMSE of predicted vs actual player points.
*/
export default function BenchmarkPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/benchmark").then((r) => r.json()).then((j) => (j.error ? setError(j.error) : setData(j))).catch(() => setError("Unable to load the benchmark."));
  }, []);
  const offsideRank = data ? data.leaderboard.findIndex((r) => r.offside) + 1 : 0;
  const best = data?.leaderboard[0];
  const offside = data?.leaderboard.find((r) => r.offside);
  return <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
    <header className="relative mb-7 overflow-hidden rounded-3xl border border-[var(--border)] bg-gradient-to-br from-[#172b22] via-[#10233a] to-[#0b1425] p-6 shadow-2xl sm:p-9">
      <p className="mb-2 text-xs font-bold uppercase tracking-[0.24em] text-[var(--accent)]">Model room</p>
      <h1 className="text-4xl font-black tracking-tight sm:text-6xl">Bench<span className="text-[var(--accent)]">mark</span></h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--muted)] sm:text-base">How Offside&apos;s weekly Best 11 compares with the FPL prediction sources tracked by FPL Bench: the points each source&apos;s squad scored, and how far its player predictions were from reality.</p>
    </header>
    {!data && !error && <div className="card p-8 text-center text-[var(--muted)]">Loading benchmark...</div>}
    {error && <div className="card p-8 text-center text-rose-300">{error}</div>}
    {data && <>
      <section className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--muted)]">Offside rank</p><b className="mt-2 block text-3xl text-[var(--accent)]">{offsideRank} <span className="text-base text-[var(--muted)]">of {data.leaderboard.length}</span></b><span className="text-xs text-[var(--muted)]">by points over GW{data.gameweeks[0]}-{data.gameweeks[data.gameweeks.length - 1]}</span></div>
        <div className="card p-4"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--muted)]">Offside points</p><b className="mt-2 block text-3xl">{offside?.total ?? "-"}</b><span className="text-xs text-[var(--muted)]">{best ? `leader ${best.name}: ${best.total}` : ""}</span></div>
        <div className="card p-4"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--muted)]">Gap to leader</p><b className="mt-2 block text-3xl text-rose-300">{best && offside ? offside.total - best.total : "-"}</b><span className="text-xs text-[var(--muted)]">points over {data.gameweeks.length} gameweeks</span></div>
      </section>
      <section className="card mb-6 overflow-hidden"><div className="border-b border-[var(--border)] p-4 sm:p-6"><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--accent2)]">Leaderboard</p><h2 className="mt-1 text-2xl font-black">Points from the predicted squad</h2><p className="mt-1 text-sm text-[var(--muted)]">Each source&apos;s predictions pick a 15-player squad (£100m, max 3 per club, captain doubled), scored with real FPL points.</p></div>
        <div className="data-shell border-0"><table className="w-full text-sm"><thead><tr><th className="p-3 text-left">#</th><th className="p-3 text-left">Source</th>{data.gameweeks.slice(-3).map((gw) => <th key={gw} className="p-3 text-right">GW{gw}</th>)}<th className="p-3 text-right">Total</th></tr></thead><tbody>
          {data.leaderboard.map((r, i) => <tr key={r.slug} className={r.offside ? "bg-[var(--accent)]/10 font-bold" : ""}><td className="p-3">{i + 1}</td><td className="p-3">{r.name}</td>{data.gameweeks.slice(-3).map((gw) => <td key={gw} className="p-3 text-right tabular-nums">{r.points[gw] ?? "-"}</td>)}<td className="p-3 text-right tabular-nums">{r.total}</td></tr>)}
        </tbody></table></div>
        {data.partial.length > 0 && <p className="border-t border-[var(--border)] p-4 text-xs text-[var(--muted)]">Not ranked (joined FPL Bench part-way): {data.partial.map((r) => `${r.name} (${r.gameweeks} GWs)`).join(", ")}.</p>}
      </section>
      <section className="card mb-6 overflow-hidden"><div className="border-b border-[var(--border)] p-4 sm:p-6"><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--accent2)]">Accuracy</p><h2 className="mt-1 text-2xl font-black">Prediction error (RMSE)</h2><p className="mt-1 text-sm text-[var(--muted)]">Average over gameweeks of the root mean squared error of predicted vs actual player points. Lower is better.</p></div>
        <div className="data-shell border-0"><table className="w-full text-sm"><thead><tr><th className="p-3 text-left">#</th><th className="p-3 text-left">Source</th><th className="p-3 text-right">RMSE</th><th className="p-3 text-right">GWs</th></tr></thead><tbody>
          {data.errors.map((r, i) => <tr key={r.slug} className={r.offside ? "bg-[var(--accent)]/10 font-bold" : ""}><td className="p-3">{i + 1}</td><td className="p-3">{r.name}</td><td className="p-3 text-right tabular-nums">{r.rmse.toFixed(3)}</td><td className="p-3 text-right tabular-nums">{r.gameweeks}</td></tr>)}
        </tbody></table></div>
        {data.offside_error_gameweeks.length === 0 && <p className="border-t border-[var(--border)] p-4 text-xs text-[var(--muted)]">Offside is not in this table yet: it only keeps player predictions for the current gameweek, so its error appears once that gameweek finishes.</p>}
      </section>
      <p className="mb-8 text-xs leading-5 text-[var(--muted)]">Other sources&apos; results come from <a className="text-[var(--accent)] hover:underline" href={data.source.url}>FPL Bench</a> (updated {new Date(data.source.fetched_at).toLocaleDateString()}{data.source.live ? "" : ", saved copy"}). Offside points are the saved weekly Best 11 (starting XI plus captain doubled, no auto-substitutions), so the comparison is close but not identical to FPL Bench&apos;s scoring.</p>
    </>}
  </main>;
}
