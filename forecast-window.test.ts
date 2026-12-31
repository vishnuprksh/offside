import assert from "node:assert/strict";
import test from "node:test";
import { averagePredictedPoints, forecastWindow } from "./lib/forecast";
import { buildPredictionRow } from "./lib/db";

// Shaped like the rows fpl.predictions carries: the finished gameweek still stored first, then every
// remaining gameweek of the season.
const storedForecasts = [
  { gw: 18, pred_points: 7.1, prob_gt_5: null },
  { gw: 19, pred_points: 4.51, prob_gt_5: null },
  { gw: 20, pred_points: 3.78, prob_gt_5: null },
  { gw: 21, pred_points: 4.35, prob_gt_5: null },
  { gw: 22, pred_points: 3.82, prob_gt_5: null },
];

const row = (gwPredictions: { gw: number; pred_points: number | null }[]) => ({
  player_id: 1,
  player_name: "David Raya Martín",
  position: "GKP",
  price: 6.2,
  team_name: "Arsenal",
  gw_predictions: gwPredictions,
  unofficial_injury_status: null,
  unofficial_injury_type: null,
});

test("the window starts at the calendar's next gameweek, never at the first stored row", () => {
  const window = forecastWindow(storedForecasts as any, 19);
  assert.deepEqual(window.map((entry) => entry.gw), [19, 20, 21]);
});

test("the window is three gameweeks of scores in ascending order", () => {
  const prediction = buildPredictionRow(row(storedForecasts), 19);
  assert.deepEqual(prediction.next3, [
    { gw: 19, pred_points: 4.51 },
    { gw: 20, pred_points: 3.78 },
    { gw: 21, pred_points: 4.35 },
  ]);
  assert.equal(prediction.next3_avg_points, (4.51 + 3.78 + 4.35) / 3);
});

test("a gameweek without a forecast is left out of the average instead of counted as zero", () => {
  const withGap = [
    { gw: 19, pred_points: 4.5, prob_gt_5: null },
    { gw: 20, pred_points: null, prob_gt_5: null },
    { gw: 21, pred_points: 3.5, prob_gt_5: null },
  ];
  assert.equal(averagePredictedPoints(forecastWindow(withGap as any, 19)), 4);
});

test("no known next gameweek means no window and no average, not the first three stored rows", () => {
  const prediction = buildPredictionRow(row(storedForecasts), null);
  assert.deepEqual(prediction.next3, []);
  assert.equal(prediction.next3_avg_points, null);
});

test("a short season tail averages what exists rather than dividing by three", () => {
  const prediction = buildPredictionRow(row([{ gw: 38, pred_points: 3.6, prob_gt_5: null }]), 38);
  assert.deepEqual(prediction.next3, [{ gw: 38, pred_points: 3.6 }]);
  assert.equal(prediction.next3_avg_points, 3.6);
});
