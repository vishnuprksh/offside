"use client";

import { useEffect, useMemo, useState } from "react";
import type { PlayerRow, PredictionRow } from "@/lib/db";

/*
## Objective
Show official gameweek net transfers alongside player performance and predictions.

## Changelog
| # | date       | details | reasoning | reference |
|---|------------|---------|-----------|-----------|
| 1 | 2026-10-09 | Added unofficial injury status and type to the player table. | Make scraped player availability information visible in the market view. | User request |
| 2 | 2026-10-09 | Added sortable gameweek net transfers column. | Make official FPL transfer momentum visible in the player market. | User request |
| 3 | 2026-12-04 | Replaced win chance with predicted points on upcoming fixtures in the player history popup. | Show the model's future scores for each player instead of team win probability. | User request |
| 4 | 2026-12-31 | Ranked the market on the next three gameweeks' average forecast instead of the next gameweek alone, and showed the three gameweeks beside it. | One gameweek's forecast is a thin basis for picking a player; the user asked for the next three gameweeks and their average. | Next 3 GW average |

## Results/Takeaways
The existing /api/data response supplies net event transfers without another data request.
*/

type SortKey = "web_name" | "total_points" | "form" | "price" | "net_transfers_event" | "next3_avg_points";

type MatchRow = {
  fixture_id: number;
  gameweek: number | null;
  kickoff_time: string | null;
  opponent_team: number | null;
  opponent_name: string | null;
  was_home: boolean;
  fixture_difficulty: number | null;
  total_points: number | null;
  minutes: number | null;
  goals_scored: number | null;
  assists: number | null;
  bonus: number | null;
  clean_sheets: number | null;
  prob_win?: number | null;
};

type PlayerHistory = { last4: MatchRow[]; next4: MatchRow[] };

function formatMatchDate(value: string | null) {
  if (!value) return "Date TBC";
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function FixtureCards({
  rows,
  upcoming,
  teamName,
  forecastByGw,
}: {
  rows: MatchRow[];
  upcoming?: boolean;
  teamName: string;
  forecastByGw?: Map<number, number | null>;
}) {
  if (!rows.length) return <p className="text-sm text-[var(--muted)] py-6 text-center">No {upcoming ? "upcoming" : "historic"} matches found.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {rows.map((match) => {
        const opponent = match.opponent_name ?? `Team ${match.opponent_team ?? "—"}`;
        const predictedPoints = match.gameweek == null ? null : forecastByGw?.get(match.gameweek) ?? null;

        return (
          <article key={match.fixture_id} className="rounded-xl border border-[var(--border)] bg-[#0d1526]/70 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">GW {match.gameweek ?? "—"} · {formatMatchDate(match.kickoff_time)}</p>
                <p className="mt-2 font-bold">{teamName} <span className="font-medium text-[var(--muted)]">{match.was_home ? "vs" : "@"}</span> {opponent}</p>
                <p className="mt-1 text-xs text-[var(--muted)]">{match.was_home ? "Home" : "Away"}</p>
              </div>
              <div className="text-right">
                <p className={`text-2xl font-extrabold ${upcoming ? "text-[var(--accent)]" : ""}`}>
                  {upcoming ? (predictedPoints == null ? "—" : predictedPoints.toFixed(2)) : match.total_points ?? 0}
                </p>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">{upcoming ? "Predicted points" : "Points"}</p>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

const POS_COLORS: Record<string, string> = {
  GKP: "bg-amber-500/20 text-amber-300",
  DEF: "bg-sky-500/20 text-sky-300",
  MID: "bg-emerald-500/20 text-emerald-300",
  FWD: "bg-rose-500/20 text-rose-300",
};

function PosBadge({ pos }: { pos: string }) {
  return <span className={`badge ${POS_COLORS[pos] ?? "bg-slate-500/20 text-slate-300"}`}>{pos}</span>;
}

function PlayerHistoryModal({ player, prediction, onClose }: { player: PlayerRow; prediction?: PredictionRow; onClose: () => void }) {
  const [history, setHistory] = useState<PlayerHistory | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const forecastByGw = useMemo(
    () => new Map<number, number | null>((prediction?.gw_predictions ?? []).map((forecast) => [forecast.gw, forecast.pred_points])),
    [prediction]
  );

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/fixtures?playerId=${player.player_id}`)
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Unable to load historic data");
        return body;
      })
      .then((body) => { if (!cancelled) setHistory({ last4: body.last4 ?? [], next4: body.next4 ?? [] }); })
      .catch((reason: Error) => { if (!cancelled) setLoadError(reason.message); });
    return () => { cancelled = true; };
  }, [player.player_id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="player-history-title" onClick={onClose}>
      <section className="card w-full max-w-5xl max-h-[90vh] overflow-y-auto p-5 sm:p-6" onClick={(event) => event.stopPropagation()}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--accent)]">Player history</p>
            <h2 id="player-history-title" className="mt-1 text-2xl font-extrabold">{player.web_name}</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">{player.first_name} {player.second_name} · {player.team_name} · {player.position}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm text-[var(--muted)] hover:text-[var(--text)]" aria-label="Close historic data">Close</button>
        </div>
        {loadError && <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">{loadError}</p>}
        {!history && !loadError && <p className="py-10 text-center text-sm text-[var(--muted)]">Loading historic data…</p>}
        {history && <div className="grid gap-5 lg:grid-cols-2">
          <section className="h-[65vh] overflow-y-auto rounded-xl border border-[var(--border)] bg-[#0d1526]/70 p-3 sm:p-4"><div className="mb-3 flex items-center justify-between"><h3 className="font-bold">Last 4 matches</h3><span className="text-xs text-[var(--muted)]">points scored</span></div><FixtureCards rows={history.last4} teamName={player.team_name} /></section>
          <section className="h-[65vh] overflow-y-auto rounded-xl border border-[var(--border)] bg-[#0d1526]/70 p-3 sm:p-4"><div className="mb-3 flex items-start justify-between"><h3 className="font-bold">Next 4 fixtures</h3><div className="text-right"><span className="text-xs text-[var(--muted)]">predicted points</span>{prediction?.next3_avg_points != null && <div className="text-[11px] font-semibold text-[var(--accent)]">3-GW avg {prediction.next3_avg_points.toFixed(2)}</div>}</div></div><FixtureCards rows={history.next4} upcoming teamName={player.team_name} forecastByGw={forecastByGw} /></section>
        </div>}
      </section>
    </div>
  );
}

export default function PlayersPage() {
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [predictions, setPredictions] = useState<PredictionRow[]>([]);
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState("ALL");
  const [sortKey, setSortKey] = useState<SortKey>("total_points");
  const [descending, setDescending] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [historyPlayer, setHistoryPlayer] = useState<PlayerRow | null>(null);

  useEffect(() => {
    fetch("/api/data")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Unable to load players");
        setPlayers(data.players);
        setPredictions(data.predictions);
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoading(false));
  }, []);

  const predictionById = useMemo(
    () => new Map(predictions.map((prediction) => [prediction.player_id, prediction])),
    [predictions]
  );

  // Every player is scored on the same gameweeks, so the first row names the window for the footnote.
  const forecastWindowLabel = useMemo(() => {
    const window = predictions[0]?.next3 ?? [];
    return window.length ? window.map((forecast) => `GW${forecast.gw}`).join(", ") : null;
  }, [predictions]);

  const visiblePlayers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return players
      .filter((player) => {
        const matchesPosition = position === "ALL" || player.position === position;
        const matchesQuery = !normalizedQuery || [player.web_name, player.first_name, player.second_name, player.team_name]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
        return matchesPosition && matchesQuery;
      })
      .sort((a, b) => {
        const aPrediction = predictionById.get(a.player_id)?.next3_avg_points ?? -1;
        const bPrediction = predictionById.get(b.player_id)?.next3_avg_points ?? -1;
        const aValue = sortKey === "next3_avg_points" ? aPrediction : a[sortKey];
        const bValue = sortKey === "next3_avg_points" ? bPrediction : b[sortKey];
        const comparison = typeof aValue === "string" && typeof bValue === "string"
          ? aValue.localeCompare(bValue)
          : Number(aValue) - Number(bValue);
        return descending ? -comparison : comparison;
      });
  }, [players, predictionById, position, query, sortKey, descending]);

  const changeSort = (nextKey: SortKey) => {
    if (sortKey === nextKey) setDescending((current) => !current);
    else {
      setSortKey(nextKey);
      setDescending(true);
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-4 py-10">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">
            Player <span className="text-[var(--accent)]">Market</span>
          </h1>
          <p className="text-[var(--muted)] mt-1">All FPL players, current performance and model predictions</p>
        </div>
        <div className="text-sm text-[var(--muted)]">
          Showing <strong className="text-[var(--text)]">{visiblePlayers.length}</strong> of {players.length} players
        </div>
      </header>

      <section className="card p-5 mb-6">
        <div className="flex flex-wrap gap-3 items-end">
          <label className="flex-1 min-w-[240px]">
            <span className="block text-xs uppercase tracking-wide text-[var(--muted)] mb-1">Search</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Player or club"
              className="w-full bg-[#0d1526] border border-[var(--border)] rounded-lg px-3 py-2 outline-none focus:border-[var(--accent)]"
            />
          </label>
          <label className="w-40">
            <span className="block text-xs uppercase tracking-wide text-[var(--muted)] mb-1">Position</span>
            <select
              value={position}
              onChange={(event) => setPosition(event.target.value)}
              className="w-full bg-[#0d1526] border border-[var(--border)] rounded-lg px-3 py-2 outline-none focus:border-[var(--accent)]"
            >
              <option value="ALL">All positions</option>
              <option value="GKP">Goalkeepers</option>
              <option value="DEF">Defenders</option>
              <option value="MID">Midfielders</option>
              <option value="FWD">Forwards</option>
            </select>
          </label>
        </div>
      </section>

      {loading && <p className="text-[var(--muted)]">Loading players...</p>}
      {error && <p className="text-rose-400">{error}</p>}
      {!loading && !error && (
        <section className="card p-5 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data">
              <thead>
                <tr>
                  <th>#</th><th>Player</th><th>Pos</th><th>Club</th><th>Status</th><th>Details</th><th>risk</th>
                  <th><button onClick={() => changeSort("price")} className="hover:text-[var(--accent)]">Price</button></th>
                  <th><button onClick={() => changeSort("total_points")} className="hover:text-[var(--accent)]">Total</button></th>
                  <th><button onClick={() => changeSort("form")} className="hover:text-[var(--accent)]">Form</button></th>
                  <th>PPG</th><th>Own %</th>
                  <th><button onClick={() => changeSort("net_transfers_event")} className="hover:text-[var(--accent)]">Net transfers (GW)</button></th>
                  <th title="Average of the model's forecast score for the next three gameweeks. A ranking score, not expected FPL points."><button onClick={() => changeSort("next3_avg_points")} className="hover:text-[var(--accent)]">Next 3 GW</button></th>
                </tr>
              </thead>
              <tbody>
                {visiblePlayers.map((player, index) => {
                  const prediction = predictionById.get(player.player_id);
                  return (
                    <tr
                      key={player.player_id}
                      tabIndex={0}
                      role="button"
                      aria-label={`View history and fixtures for ${player.web_name}`}
                      aria-haspopup="dialog"
                      onClick={() => setHistoryPlayer(player)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setHistoryPlayer(player);
                        }
                      }}
                      className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
                    >
                      <td className="text-[var(--muted)]">{index + 1}</td>
                      <td>
                        <button
                          type="button"
                          onClick={(event) => { event.stopPropagation(); setHistoryPlayer(player); }}
                          className="text-left font-semibold hover:text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded"
                          aria-label={`View historic data for ${player.web_name}`}
                        >{player.web_name}</button>
                        <div className="text-xs text-[var(--muted)]">{player.first_name} {player.second_name}</div>
                      </td>
                      <td><PosBadge pos={player.position} /></td>
                      <td className="text-[var(--muted)]">{player.team_name}</td>
                      <td><span className={player.status === "a" ? "text-emerald-400" : "text-rose-400"}>{player.status === "a" ? "Available" : player.status}</span></td>
                      <td>
                        {prediction?.unofficial_injury_status || prediction?.unofficial_injury_type ? (
                          <span className="text-amber-300" title={[prediction.unofficial_injury_status, prediction.unofficial_injury_type].filter(Boolean).join(" · ")}>
                            {[prediction.unofficial_injury_status, prediction.unofficial_injury_type].filter(Boolean).join(" · ")}
                          </span>
                        ) : <span className="text-[var(--muted)]">—</span>}
                      </td>
                      <td className={player.injury_percent == null ? "text-[var(--muted)]" : player.injury_percent >= 50 ? "text-rose-400" : player.injury_percent > 0 ? "text-amber-300" : "text-emerald-400"}>
                        {player.injury_percent == null ? "—" : `${player.injury_percent}%`}
                      </td>
                      <td>£{player.price.toFixed(1)}m</td>
                      <td>{player.total_points}</td>
                      <td>{player.form.toFixed(1)}</td>
                      <td>{player.points_per_game.toFixed(1)}</td>
                      <td>{player.selected_by_percent.toFixed(1)}%</td>
                      <td className={player.net_transfers_event == null ? "text-[var(--muted)]" : player.net_transfers_event > 0 ? "text-emerald-400" : player.net_transfers_event < 0 ? "text-rose-400" : "text-[var(--muted)]"}>
                        {player.net_transfers_event == null ? "—" : player.net_transfers_event.toLocaleString()}
                      </td>
                      <td>
                        <div className="font-semibold text-[var(--accent)]">{prediction?.next3_avg_points != null ? prediction.next3_avg_points.toFixed(2) : "N/A"}</div>
                        {prediction?.next3?.length ? (
                          <div className="mt-1 flex gap-2 text-[10px] font-medium leading-none text-[var(--muted)]">
                            {prediction.next3.map((forecast) => (
                              <span key={forecast.gw} title={`GW${forecast.gw} forecast score`}>
                                {forecast.gw}
                                <span className="ml-1 text-[var(--text)]">{forecast.pred_points == null ? "—" : forecast.pred_points.toFixed(2)}</span>
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
            <strong className="text-[var(--text)]">Next 3 GW</strong> is the average of the model forecast score for {forecastWindowLabel ?? "the next three gameweeks"}.
            It is a ranking score, not expected FPL points: use it to order players, not as points you expect over three gameweeks.
          </p>
        </section>
      )}

      {historyPlayer && (
        <PlayerHistoryModal
          player={historyPlayer}
          prediction={predictionById.get(historyPlayer.player_id)}
          onClose={() => setHistoryPlayer(null)}
        />
      )}

      <footer className="text-center text-xs text-[var(--muted)] py-6">
        Data: official FPL API + fpl schema (players, predictions, teams)
      </footer>
    </main>
  );
}
