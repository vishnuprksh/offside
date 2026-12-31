import { Pool } from "pg";
import { forecastForGameweek } from "./fpl";
import { averagePredictedPoints, forecastWindow, type ForecastWindowEntry } from "./forecast";

/*
## Objective
Define shared database row types consumed by the app.

## Changelog
| # | date       | details | reasoning | reference |
|---|------------|---------|-----------|-----------|
| 1 | 2026-10-09 | Added unofficial injury status and type to prediction rows. | Preserve the new database fields in the shared data path. | User request |
| 2 | 2026-10-09 | Added optional official event net transfers to player rows. | Type the value added by the existing /api/data bootstrap enrichment. | User request |
| 3 | 2026-12-22 | Took each player's next gameweek from the fixture calendar table instead of the first stored prediction row. | The first stored row was a finished gameweek, so Next GW showed that gameweek's forecast as the next one. | Next GW fix |
| 4 | 2026-12-31 | Added the next three gameweeks' forecasts and their average to every prediction row. | The market read one gameweek only; the user asked for the next three gameweeks and the average of their predictions. | Next 3 GW average |

## Results/Takeaways
PlayerRow types database player fields; official API enrichments are optional until returned by /api/data.
*/

declare global {
  // eslint-disable-next-line no-var
  var _fplPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!global._fplPool) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL is not set");
    global._fplPool = new Pool({
      connectionString: databaseUrl,
      ssl: { rejectUnauthorized: false },
      max: 5,
    });
  }
  return global._fplPool;
}

export type PlayerRow = {
  player_id: number;
  web_name: string;
  first_name: string;
  second_name: string;
  element_type: number;
  position: string;
  price: number;
  team_id: number;
  status: string;
  news: string;
  chance_of_playing_next_round: number | null;
  injury_percent: number | null;
  net_transfers_event?: number | null;
  total_points: number;
  form: number;
  points_per_game: number;
  selected_by_percent: number;
  team_name: string;
  team_short_name: string;
};

export type GwPrediction = { gw: number; prob_gt_5: number | null; pred_points: number | null };

export type PredictionRow = {
  player_id: number;
  player_name: string;
  position: string;
  price: number;
  team_name: string;
  gw_predictions: GwPrediction[];
  next_gw: number | null;
  next_gw_points: number | null;
  /** The next gameweeks' forecasts, ascending from the calendar's next gameweek. */
  next3: ForecastWindowEntry[];
  /** Mean of the forecast scores in next3; null when none of them carries a forecast. */
  next3_avg_points: number | null;
  unofficial_injury_status: string | null;
  unofficial_injury_type: string | null;
};

export type ResidualRow = {
  player_id: number;
  player_name: string;
  gameweek: number;
  actual_points: number;
  predicted_points: number;
  residual: number;
};

export type FixtureDifficultyRow = {
  fixture_id: number;
  event: number | null;
  kickoff_time: string | null;
  team_h_name: string;
  team_a_name: string;
  prob_home_win: number | null;
  prob_draw: number | null;
  prob_away_win: number | null;
  prob_home_clean: number | null;
  prob_away_clean: number | null;
  lambda_home: number | null;
  lambda_away: number | null;
  home_score: number | null;
  away_score: number | null;
  finished: boolean;
};

export type PlayerMatchRow = {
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
  ict_index: number | null;
  expected_goals: number | null;
  expected_assists: number | null;
  prob_win: number | null; // player's team win probability
  opponent: string | null;
  home_team_name: string | null;
  away_team_name: string | null;
  prob_home_win: number | null;
  prob_draw: number | null;
  prob_away_win: number | null;
  prob_home_clean: number | null;
  prob_away_clean: number | null;
  lambda_home: number | null;
  lambda_away: number | null;
  home_score: number | null;
  away_score: number | null;
  finished: boolean;
};

/** All played and remaining scheduled matches for a player in the latest season, with fixture difficulty/win probabilities. */
export async function fetchPlayerMatchDetails(playerId: number): Promise<{
  last4: PlayerMatchRow[];
  next4: PlayerMatchRow[];
}> {
  const { rows } = await getPool().query(
    `
    WITH seasons AS (
      SELECT max(season) AS season FROM fpl.player_history
    ),
    ph AS (
      SELECT ph.*
      FROM fpl.player_history ph, seasons s
      WHERE ph.player_id = $1 AND ph.season = s.season
    ),
    team AS (
      SELECT team_id FROM ph ORDER BY kickoff_time DESC NULLS LAST, fixture_id DESC LIMIT 1
    ),
    last4 AS (
      SELECT fixture_id, gameweek, kickoff_time, opponent_team, was_home,
             fixture_difficulty, total_points, minutes, goals_scored, assists, bonus,
             clean_sheets, ict_index, expected_goals, expected_assists
      FROM ph WHERE minutes IS NOT NULL AND minutes > 0
    ),
    next4 AS (
      SELECT fd.fixture_id, fd.event AS gameweek, fd.kickoff_time::text AS kickoff_time,
             CASE WHEN t.team_id = fd.team_h THEN fd.team_a ELSE fd.team_h END AS opponent_team,
             (t.team_id = fd.team_h) AS was_home,
             NULL::integer AS fixture_difficulty,
             NULL::integer AS total_points, NULL::integer AS minutes, NULL::integer AS goals_scored,
             NULL::integer AS assists, NULL::integer AS bonus, NULL::integer AS clean_sheets,
             NULL::double precision AS ict_index, NULL::double precision AS expected_goals,
             NULL::double precision AS expected_assists
      FROM fpl.fixture_difficulties fd, team t, seasons s
      WHERE fd.season = s.season AND fd.finished = false AND (fd.team_h = t.team_id OR fd.team_a = t.team_id)
    )
    SELECT 'last' AS kind, l.* FROM last4 l
    UNION ALL
    SELECT 'next' AS kind, n.* FROM next4 n
    `,
    [playerId]
  );

  // Opponent names + win probs come from fixture_difficulties
  const { rows: fdRows } = await getPool().query(
    `SELECT fixture_id, event, kickoff_time, team_h, team_a, team_h_name, team_a_name,
            lambda_home, lambda_away, prob_home_win, prob_draw, prob_away_win,
            prob_home_clean, prob_away_clean, home_score, away_score, finished
     FROM fpl.fixture_difficulties`
  );
  const fdById = new Map<number, FixtureDifficultyRow>();
  for (const r of fdRows) {
    fdById.set(Number(r.fixture_id), {
      fixture_id: Number(r.fixture_id),
      event: r.event === null ? null : Number(r.event),
      kickoff_time: r.kickoff_time ? new Date(r.kickoff_time).toISOString() : null,
      team_h_name: r.team_h_name,
      team_a_name: r.team_a_name,
      prob_home_win: numOrNull(r.prob_home_win),
      prob_draw: numOrNull(r.prob_draw),
      prob_away_win: numOrNull(r.prob_away_win),
      prob_home_clean: numOrNull(r.prob_home_clean),
      prob_away_clean: numOrNull(r.prob_away_clean),
      lambda_home: numOrNull(r.lambda_home),
      lambda_away: numOrNull(r.lambda_away),
      home_score: numOrNull(r.home_score),
      away_score: numOrNull(r.away_score),
      finished: Boolean(r.finished),
    });
  }

  const toMatch = (kind: "last" | "next", r: Record<string, unknown>): PlayerMatchRow => {
    const fd = fdById.get(Number(r.fixture_id));
    const wasHome = Boolean(r.was_home);
    const opponentName = fd ? (wasHome ? fd.team_a_name : fd.team_h_name) : null;
    const probWin = fd
      ? wasHome
        ? fd.prob_home_win
        : fd.prob_away_win
      : null;
    return {
      fixture_id: Number(r.fixture_id),
      gameweek: r.gameweek === null ? null : Number(r.gameweek),
      kickoff_time: r.kickoff_time ? new Date(r.kickoff_time as string).toISOString() : null,
      opponent_team: r.opponent_team === null ? null : Number(r.opponent_team),
      opponent_name: opponentName,
      was_home: wasHome,
      fixture_difficulty: r.fixture_difficulty === null ? null : Number(r.fixture_difficulty),
      total_points: r.total_points === null ? null : Number(r.total_points),
      minutes: r.minutes === null ? null : Number(r.minutes),
      goals_scored: r.goals_scored === null ? null : Number(r.goals_scored),
      assists: r.assists === null ? null : Number(r.assists),
      bonus: r.bonus === null ? null : Number(r.bonus),
      clean_sheets: r.clean_sheets === null ? null : Number(r.clean_sheets),
      ict_index: r.ict_index === null ? null : Number(r.ict_index),
      expected_goals: r.expected_goals === null ? null : Number(r.expected_goals),
      expected_assists: r.expected_assists === null ? null : Number(r.expected_assists),
      prob_win: probWin,
      opponent: opponentName,
      home_team_name: fd?.team_h_name ?? null,
      away_team_name: fd?.team_a_name ?? null,
      prob_home_win: fd?.prob_home_win ?? null,
      prob_draw: fd?.prob_draw ?? null,
      prob_away_win: fd?.prob_away_win ?? null,
      prob_home_clean: fd?.prob_home_clean ?? null,
      prob_away_clean: fd?.prob_away_clean ?? null,
      lambda_home: fd?.lambda_home ?? null,
      lambda_away: fd?.lambda_away ?? null,
      home_score: fd?.home_score ?? null,
      away_score: fd?.away_score ?? null,
      finished: kind === "last",
    };
  };

  const last4: PlayerMatchRow[] = [];
  const next4: PlayerMatchRow[] = [];
  for (const r of rows) {
    const kind = r.kind === "last" ? "last" : "next";
    (kind === "last" ? last4 : next4).push(toMatch(kind, r));
  }
  // The UNION ALL loses ordering; sort all matches deterministically in chronological order.
  last4.sort((a, b) => (a.kickoff_time ?? "").localeCompare(b.kickoff_time ?? "") || a.fixture_id - b.fixture_id);
  next4.sort((a, b) => (a.kickoff_time ?? "").localeCompare(b.kickoff_time ?? "") || a.fixture_id - b.fixture_id);
  return { last4, next4 };
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function fetchBestEleven(): Promise<Record<string, unknown>[]> {
  const { rows } = await getPool().query("SELECT * FROM fpl.best_eleven");
  return rows as Record<string, unknown>[];
}

export async function fetchBestElevenPage(filters: {
  limit: number;
  offset: number;
}): Promise<Record<string, unknown>[]> {
  const { rows } = await getPool().query(
    `SELECT * FROM fpl.best_eleven
     ORDER BY season DESC, gameweek DESC NULLS LAST
     LIMIT $1 OFFSET $2`,
    [filters.limit, filters.offset]
  );
  return rows;
}

export async function fetchOracleBestElevenPage(filters: {
  limit: number;
  offset: number;
}): Promise<Record<string, unknown>[]> {
  const { rows } = await getPool().query(
    `SELECT * FROM fpl.oracle_best_eleven
     LIMIT $1 OFFSET $2`,
    [filters.limit, filters.offset]
  );
  return rows;
}

export async function fetchResiduals(): Promise<ResidualRow[]> {
  const [historyResult, predictions, selectionRows] = await Promise.all([
    getPool().query(`
      SELECT player_id, gameweek, total_points
      FROM fpl.player_history
      WHERE season = (SELECT max(season) FROM fpl.player_history)
        AND gameweek IS NOT NULL
        AND total_points IS NOT NULL
    `),
    fetchPredictions(),
    fetchBestEleven(),
  ]);
  const predictionById = new Map(predictions.map((prediction) => [prediction.player_id, prediction]));
  const rows: ResidualRow[] = [];
  for (const history of historyResult.rows) {
    const playerId = Number(history.player_id);
    const gameweek = Number(history.gameweek);
    const actualPoints = Number(history.total_points);
    const forecast = predictionById.get(playerId)?.gw_predictions.find((item) => item.gw === gameweek);
    const predictedPoints = forecast?.pred_points == null ? null : Number(forecast.pred_points);
    if (!Number.isFinite(playerId) || !Number.isFinite(gameweek) || !Number.isFinite(actualPoints) || predictedPoints == null || !Number.isFinite(predictedPoints)) continue;
    rows.push({
      player_id: playerId,
      player_name: predictionById.get(playerId)?.player_name ?? `Player ${playerId}`,
      gameweek,
      actual_points: actualPoints,
      predicted_points: predictedPoints,
      residual: actualPoints - predictedPoints,
    });
  }
  if (rows.length) return rows;

  for (const selection of selectionRows) {
    const gameweek = Number(selection.gameweek);
    const squad = typeof selection.squad === "string" ? JSON.parse(selection.squad) : selection.squad;
    if (!Array.isArray(squad) || !Number.isFinite(gameweek)) continue;
    for (const player of squad) {
      const actualPoints = Number(player.actual_points);
      const predictedPoints = Number(player.pred_points);
      if (!Number.isFinite(player.player_id) || !Number.isFinite(actualPoints) || !Number.isFinite(predictedPoints)) continue;
      rows.push({
        player_id: Number(player.player_id),
        player_name: String(player.player_name ?? `Player ${player.player_id}`),
        gameweek,
        actual_points: actualPoints,
        predicted_points: predictedPoints,
        residual: actualPoints - predictedPoints,
      });
    }
  }
  return rows;
}

/**
 * The next gameweek in the fixture calendar: the earliest fixture that has not kicked off yet, from
 * fpl.fixture_difficulties in the latest season. Kickoff times are used rather than the finished flag
 * because the flag only moves when the pipeline next syncs, while a kickoff time is fixed. Returns
 * null when the calendar holds no unplayed fixture.
 */
export async function fetchNextGameweek(): Promise<number | null> {
  const { rows } = await getPool().query(
    `SELECT min(fd.event) AS next_event
       FROM fpl.fixture_difficulties fd
      WHERE fd.season = (SELECT max(season) FROM fpl.fixture_difficulties)
        AND fd.event IS NOT NULL
        AND fd.kickoff_time IS NOT NULL
        AND fd.kickoff_time > (now() at time zone 'utc')`
  );
  const value = rows[0]?.next_event;
  return value == null ? null : Number(value);
}

/**
 * Map one fpl.predictions row. next_gw points at the gameweek the fixture calendar calls next, and
 * is null when that gameweek has no stored forecast; it is never the first stored row, which is
 * whichever gameweek the sync last wrote and can already have finished.
 */
export function buildPredictionRow(row: Record<string, any>, nextGameweek: number | null): PredictionRow {
  const gw_predictions: GwPrediction[] = (typeof row.gw_predictions === "string" ? JSON.parse(row.gw_predictions) : row.gw_predictions).map(
    (forecast: { gw: number; prob_gt_5?: unknown; pred_points?: unknown }) => ({
      gw: Number(forecast.gw),
      prob_gt_5: typeof forecast.prob_gt_5 === "number" && Number.isFinite(forecast.prob_gt_5) ? forecast.prob_gt_5 : null,
      pred_points: typeof forecast.pred_points === "number" && Number.isFinite(forecast.pred_points) ? forecast.pred_points : null,
    })
  );
  const next = forecastForGameweek(gw_predictions, nextGameweek);
  const next3 = forecastWindow(gw_predictions, nextGameweek);
  return {
    player_id: Number(row.player_id),
    player_name: row.player_name,
    position: row.position,
    price: Number(row.price),
    team_name: row.team_name,
    gw_predictions,
    next_gw: next && nextGameweek != null ? nextGameweek : null,
    next_gw_points: next?.pred_points ?? null,
    next3,
    next3_avg_points: averagePredictedPoints(next3),
    unofficial_injury_status: row.unofficial_injury_status == null ? null : String(row.unofficial_injury_status),
    unofficial_injury_type: row.unofficial_injury_type == null ? null : String(row.unofficial_injury_type),
  };
}

export async function fetchPredictions(): Promise<PredictionRow[]> {
  // avg_pred_points left fpl.predictions on 2026-12-18 (main_03 sync, 9 columns), so the next
  // gameweek's forecast is read from gw_predictions rather than averaged server-side. Which gameweek
  // that is comes from the fixture calendar: on 2026-12-22 the table's first row was GW16, which had
  // finished, while the next unplayed fixture was GW17.
  const [{ rows }, nextGameweek] = await Promise.all([
    getPool().query("SELECT player_id, player_name, position, price, team_name, gw_predictions, unofficial_injury_status, unofficial_injury_type FROM fpl.predictions"),
    fetchNextGameweek(),
  ]);
  return rows.map((row) => buildPredictionRow(row, nextGameweek));
}

export async function fetchPlayers(): Promise<PlayerRow[]> {
  const { rows } = await getPool().query("SELECT * FROM fpl.players");
  return rows.map((r) => ({
    player_id: Number(r.player_id),
    web_name: r.web_name,
    first_name: r.first_name,
    second_name: r.second_name,
    element_type: Number(r.element_type),
    position: r.position,
    price: Number(r.price),
    team_id: Number(r.team_id),
    status: r.status,
    news: r.news ?? "",
    chance_of_playing_next_round: null,
    injury_percent: null,
    total_points: Number(r.total_points),
    form: Number(r.form),
    points_per_game: Number(r.points_per_game),
    selected_by_percent: Number(r.selected_by_percent),
    team_name: r.team_name,
    team_short_name: r.team_short_name,
  }));
}


export async function fetchFixtureDifficultyDetails(filters: { teamId?: number; gameweek?: number } = {}) {
  const { rows } = await getPool().query(
    `WITH seasons AS (SELECT max(season) AS season FROM fpl.fixture_difficulties)
     SELECT fd.fixture_id, fd.event AS gameweek, fd.kickoff_time::text AS kickoff_time,
            fd.team_h, fd.team_a, fd.team_h_name, fd.team_a_name,
            fd.prob_home_win, fd.prob_draw, fd.prob_away_win,
            fd.prob_home_clean, fd.prob_away_clean,
            fd.lambda_home, fd.lambda_away, fd.home_score, fd.away_score, fd.finished
     FROM fpl.fixture_difficulties fd, seasons s
     WHERE fd.season = s.season
       AND ($1::bigint IS NULL OR fd.event = $1::bigint)
       AND ($2::bigint IS NULL OR fd.team_h = $2::bigint OR fd.team_a = $2::bigint)
     ORDER BY fd.event ASC NULLS LAST, fd.kickoff_time ASC NULLS LAST, fd.fixture_id ASC`,
    [filters.gameweek ?? null, filters.teamId ?? null]
  );
  return {
    rows: rows.map((row) => ({
      fixture_id: Number(row.fixture_id),
      gameweek: row.gameweek == null ? null : Number(row.gameweek),
      kickoff_time: row.kickoff_time ?? null,
      home_team: { id: Number(row.team_h), name: row.team_h_name },
      away_team: { id: Number(row.team_a), name: row.team_a_name },
      prob_home_win: numOrNull(row.prob_home_win),
      prob_draw: numOrNull(row.prob_draw),
      prob_away_win: numOrNull(row.prob_away_win),
      prob_home_clean: numOrNull(row.prob_home_clean),
      prob_away_clean: numOrNull(row.prob_away_clean),
      expected_goals_home: numOrNull(row.lambda_home),
      expected_goals_away: numOrNull(row.lambda_away),
      home_score: numOrNull(row.home_score),
      away_score: numOrNull(row.away_score),
      finished: Boolean(row.finished),
    })),
  };
}

export async function fetchFeatureImportance(filters: {
  limit: number;
  offset: number;
}): Promise<Record<string, unknown>[]> {
  const { rows } = await getPool().query(
    `SELECT * FROM fpl.feature_importance
     LIMIT $1 OFFSET $2`,
    [filters.limit, filters.offset]
  );
  return rows;
}

export async function fetchTrainingData(filters: {
  playerId?: number;
  gameweek?: number;
  season?: string;
  isFuture?: boolean;
  limit: number;
  offset: number;
}): Promise<Record<string, unknown>[]> {
  const { rows } = await getPool().query(
    `SELECT * FROM fpl.training_data
     WHERE ($1::integer IS NULL OR player_id = $1)
       AND ($2::integer IS NULL OR gameweek = $2)
       AND ($3::text IS NULL OR season = $3)
       AND ($4::boolean IS NULL OR is_future = $4)
     ORDER BY season DESC, gameweek ASC NULLS LAST, player_id ASC NULLS LAST
     LIMIT $5 OFFSET $6`,
    [filters.playerId ?? null, filters.gameweek ?? null, filters.season ?? null, filters.isFuture ?? null, filters.limit, filters.offset]
  );
  return rows;
}
