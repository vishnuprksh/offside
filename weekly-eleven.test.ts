import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { combineWeeklySelections, selectWeeklySquad15 } from "./lib/weekly-eleven";
import type { PredictionRow } from "./lib/db";

let id = 1;
function candidate(position: string, points = 5, club?: string): PredictionRow {
  const player_id = id++;
  return { player_id, player_name: `Player ${player_id}`, position, price: 5, team_name: club ?? `Club ${player_id}`, gw_predictions: [{ gw: 11, pred_points: points, prob_gt_5: null }], avg_pred_points: 999, avg_prob_gt_6: null, unofficial_injury_status: null, unofficial_injury_type: null };
}
function pool() { return [...Array.from({ length: 3 }, () => candidate("GKP")), ...Array.from({ length: 8 }, () => candidate("DEF")), ...Array.from({ length: 9 }, () => candidate("MID")), ...Array.from({ length: 5 }, () => candidate("FWD"))]; }

test("squad-15 contract: exact composition, XI shape, bench ranks, captain", () => {
  const result = selectWeeklySquad15(pool(), 11)!;
  assert.equal(result.squad.length, 15);
  for (const [position, count] of Object.entries({ GKP: 2, DEF: 5, MID: 5, FWD: 3 })) {
    assert.equal(result.squad.filter((p: any) => p.position === position).length, count);
  }
  const starters = result.squad.filter((p: any) => p.is_starting);
  const bench = result.squad.filter((p: any) => !p.is_starting);
  assert.equal(starters.length, 11);
  assert.equal(starters.filter((p: any) => p.position === "GKP").length, 1);
  const [d, m, f] = result.formation.split("-").map(Number);
  assert.equal(starters.filter((p: any) => p.position === "DEF").length, d);
  assert.equal(starters.filter((p: any) => p.position === "MID").length, m);
  assert.equal(starters.filter((p: any) => p.position === "FWD").length, f);
  assert.equal(bench.length, 4);
  assert.equal(bench.filter((p: any) => p.position === "GKP").length, 1);
  assert.equal(bench.find((p: any) => p.position === "GKP")!.bench_rank, 0);
  assert.deepEqual(bench.filter((p: any) => p.position !== "GKP").map((p: any) => p.bench_rank).sort(), [1, 2, 3]);
  for (const p of starters) assert.equal(p.bench_rank, null);
  assert.equal(result.squad.filter((p: any) => p.is_captain).length, 1);
  assert.equal(result.squad.find((p: any) => p.is_captain)!.is_starting, true);
  assert(result.squad_cost <= 100);
});

test("every legal XI formation is reachable within a forced 15", () => {
  for (const [d, m, f] of [[3,4,3],[3,5,2],[4,4,2],[4,3,3],[5,4,1],[5,3,2],[4,5,1],[5,2,3]]) {
    // Exactly 15 players at composition 2/5/5/3: the squad is forced, and the
    // XI falls to the formation matching where the points are.
    const players = [candidate("GKP"), candidate("GKP"),
      ...Array.from({ length: 5 }, (_, i) => candidate("DEF", i < d ? 10 : 1)),
      ...Array.from({ length: 5 }, (_, i) => candidate("MID", i < m ? 10 : 1)),
      ...Array.from({ length: 3 }, (_, i) => candidate("FWD", i < f ? 10 : 1))];
    assert.equal(selectWeeklySquad15(players, 11)?.formation, `${d}-${m}-${f}`);
  }
});

test("captain doubled only in the total, not the optimization", () => {
  const players = pool(); const star = candidate("FWD", 20); players.push(star);
  const result = selectWeeklySquad15(players, 11)!;
  const xi = result.squad.filter((p: any) => p.is_starting);
  assert.equal(result.squad.find((p: any) => p.is_captain)?.player_id, star.player_id);
  assert.equal(result.predicted_total, xi.reduce((s: number, p: any) => s + p.pred_points, 0) + 20);
  assert.equal(result.actual_total, null);
});

test("budget infeasible, missing values and thin pools return null", () => {
  const players = pool();
  for (const p of players) p.price = 10;
  assert.equal(selectWeeklySquad15(players, 11), null);
  assert.equal(selectWeeklySquad15(pool(), 12), null);
  assert.equal(selectWeeklySquad15([], 11), null);
  const missing = pool(); for (const p of missing) p.gw_predictions[0].pred_points = null;
  assert.equal(selectWeeklySquad15(missing, 11), null);
  const oneGk = pool().slice(1); for (const p of oneGk) if (p.position === "GKP") p.position = "DEF";
  assert.equal(selectWeeklySquad15(oneGk.filter((p) => p.position === "DEF"), 11), null);
});

test("saved history wins; completed weeks without saved rows are reported missing", () => {
  const saved = [{ season: "2026/27", gameweek: 11, squad: "saved", status: "past" }, { season: "2025/26", gameweek: 12 }];
  assert.equal(combineWeeklySelections(saved, pool(), "2026/27").rows[0].squad, "saved");
  assert.equal(combineWeeklySelections([], pool(), "2026/27", [11]).rows.length, 0);
  assert.deepEqual(combineWeeklySelections([], pool(), "2026/27", [11]).missing_saved_gameweeks, [11]);
  assert.equal(combineWeeklySelections(saved, [], "2026/27").rows.length, 1);
  assert.deepEqual(combineWeeklySelections([], [candidate("GKP")], "2026/27").unavailable_gameweeks, [11]);
});

test("squad budget is £100m: spends above £85m, never above £100m", () => {
  // 15 players at £6.5m cost £97.5m: feasible only under the £100m budget,
  // infeasible under the old £85m one (13 x 6.5 = 84.5 max).
  const players = pool();
  for (const p of players) p.price = 6.5;
  const result = selectWeeklySquad15(players, 11)!;
  assert(result, "a 97.5m squad must be selectable under the 100m budget");
  assert(result.squad_cost > 85);
  assert(result.squad_cost <= 100);
  const tooDear = pool();
  for (const p of tooDear) p.price = 7;
  assert.equal(selectWeeklySquad15(tooDear, 11), null, "15 x 7.0 = 105m exceeds the budget");
});

if (process.env.OFFSIDE_TEST_DATA) test("current production dataset: all GW11-38 plus unchanged saved weeks", () => {
  const data = JSON.parse(readFileSync("/tmp/offside-data.json", "utf8"));
  const saved = JSON.parse(readFileSync("/tmp/offside-history.json", "utf8")).rows;
  const start = Date.now();
  const result = combineWeeklySelections(saved, data.predictions, "2026/27", Array.from({ length: 10 }, (_, i) => i + 1));
  assert.equal(result.rows.length, 38); assert.equal(result.unavailable_gameweeks.length, 0);
  for (const row of result.rows.filter((r) => r.source === "predictions")) {
    const squad = row.squad as { team_name: string; player_id: number }[];
    assert.equal(squad.length, 15); assert(Number(row.squad_cost) <= 100);
    for (const player of squad) assert(squad.filter((p) => p.team_name === player.team_name).length <= 3);
  }
  for (const row of saved) assert.deepEqual(result.rows.find((r) => r.gameweek === row.gameweek), row);
  console.log(`Computed 28 live weeks in ${Date.now() - start}ms`);
});

test("legacy 11-player saved rows become pending 15-slot placeholders; real 15-player rows are kept", () => {
  const legacy = { season: "2026/27", gameweek: 14, status: "upcoming", squad: JSON.stringify(Array.from({ length: 11 }, (_, i) => ({ player_id: i }))) };
  const real = { season: "2026/27", gameweek: 15, status: "upcoming", squad: JSON.stringify(Array.from({ length: 15 }, (_, i) => ({ player_id: i }))) };
  const { rows } = combineWeeklySelections([legacy, real], [], "2026/27", []);
  const pending = rows.find((row) => row.gameweek === 14) as any;
  assert.equal(pending.pending, true);
  assert.equal(pending.squad.length, 15);
  assert.equal(pending.squad.filter((p: any) => p.is_starting).length, 11);
  assert.equal(pending.squad.filter((p: any) => !p.is_starting).length, 4);
  assert.equal(rows.find((row) => row.gameweek === 15), real);
});
