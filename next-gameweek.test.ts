import assert from "node:assert/strict";
import test from "node:test";
import { forecastForGameweek, nextUpcomingGameweek } from "./lib/fpl";
import { buildPredictionRow, fetchNextGameweek } from "./lib/db";

// Shaped like FPL's bootstrap-static events on 2026-12-22: GW16 finished on 19-21 December and
// GW17 was the next gameweek, with a 26 December deadline.
function calendar(overrides: Record<number, Record<string, unknown>> = {}) {
  return [14, 15, 16, 17, 18, 19].map((id) => ({
    id,
    finished: id <= 16,
    is_current: false,
    is_next: id === 17,
    ...(overrides[id] ?? {}),
  }));
}

// The rows fpl.predictions held on 2026-12-22: the finished gameweek first, the next one after it.
const storedForecasts = [
  { gw: 16, pred_points: 9.85 },
  { gw: 17, pred_points: 9.33 },
  { gw: 18, pred_points: 8.4 },
];

test("the next gameweek comes from the fixture calendar, not the newest stored prediction row", () => {
  assert.equal(nextUpcomingGameweek(calendar()), 17);
});

test("a finished gameweek is never reported as the next one", () => {
  const events = calendar();
  const next = nextUpcomingGameweek(events);
  for (const event of events) {
    if (event.finished) assert.notEqual(next, event.id);
  }
});

test("the forecast used for the next gameweek is that gameweek's row, not the first stored row", () => {
  // This is the regression: ranking on gw_predictions[0] returned 9.85 (GW16) while the payload
  // called it the next gameweek's forecast.
  const forecast = forecastForGameweek(storedForecasts, nextUpcomingGameweek(calendar()));
  assert.equal(forecast?.pred_points, 9.33);
  assert.notEqual(forecast?.pred_points, storedForecasts[0].pred_points);
});

test("no forecast is invented when the next gameweek has no stored rows", () => {
  // The sync lagging behind the calendar: only finished gameweeks are stored.
  const lagging = [{ gw: 15, pred_points: 7.1 }, { gw: 16, pred_points: 9.85 }];
  assert.equal(forecastForGameweek(lagging, nextUpcomingGameweek(calendar())), null);
});

test("falls back to the gameweek in progress, then to the first unfinished one", () => {
  assert.equal(nextUpcomingGameweek(calendar({ 17: { is_next: false }, 18: { is_current: true } })), 18);
  assert.equal(nextUpcomingGameweek(calendar({ 17: { is_next: false } })), 17);
});

test("returns null once every gameweek has finished, and for an empty calendar", () => {
  assert.equal(nextUpcomingGameweek(calendar().map((event) => ({ ...event, finished: true, is_next: false }))), null);
  assert.equal(nextUpcomingGameweek([]), null);
});

// The shared data path behind the Players page "Next GW" column, the home page and suggestions.
const wirtzRow = {
  player_id: 1,
  player_name: "Wirtz",
  position: "MID",
  price: 12.5,
  team_name: "Liverpool",
  gw_predictions: JSON.stringify(storedForecasts),
  unofficial_injury_status: null,
  unofficial_injury_type: null,
};

test("a player's next_gw follows the calendar, not the first stored prediction row", () => {
  const nextGameweek = nextUpcomingGameweek(calendar());
  const row = buildPredictionRow(wirtzRow, nextGameweek);
  assert.equal(row.next_gw, 17);
  assert.equal(row.next_gw_points, 9.33);
});

test("next_gw is null, not the finished gameweek, when the calendar's gameweek has no stored forecast", () => {
  const lagging = { ...wirtzRow, gw_predictions: JSON.stringify([{ gw: 15, pred_points: 7.1 }, { gw: 16, pred_points: 9.85 }]) };
  const row = buildPredictionRow(lagging, nextUpcomingGameweek(calendar()));
  assert.equal(row.next_gw, null);
  assert.equal(row.next_gw_points, null);
});

test("next_gw is null when the calendar cannot be read", () => {
  const row = buildPredictionRow(wirtzRow, null);
  assert.equal(row.next_gw, null);
  assert.equal(row.next_gw_points, null);
});

test("the fixture calendar's next gameweek is the earliest fixture that has not kicked off", async () => {
  (globalThis as any)._fplPool = { query: async () => ({ rows: [{ next_event: "17" }] }) };
  assert.equal(await fetchNextGameweek(), 17);
});

test("no unplayed fixture means no next gameweek, not zero", async () => {
  (globalThis as any)._fplPool = { query: async () => ({ rows: [{ next_event: null }] }) };
  assert.equal(await fetchNextGameweek(), null);
});
