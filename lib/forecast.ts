import type { GwPrediction } from "./db";

/*
## Objective
Define the next few gameweeks of forecast scores once, for the Players market and the /api/data payload.

## Changelog
| # | date       | details | reasoning | reference |
|---|------------|---------|-----------|-----------|
| 1 | 2026-12-31 | Added the forecast window and its average, measured from the fixture calendar's next gameweek. | The market ranked players on a single gameweek's forecast; the user asked for the next three gameweeks and their average. | User request |

## Results/Takeaways
The window starts at the calendar's next gameweek rather than at whichever prediction rows happen to be stored first, so a finished gameweek can never enter the average. The average is null, not zero, when nothing in the window carries a forecast: a missing forecast is not a blank gameweek.
*/

export const FORECAST_WINDOW_GAMEWEEKS = 3;

export type ForecastWindowEntry = { gw: number; pred_points: number | null };

/** The next `count` gameweeks from `nextGameweek`, ascending, with the forecast stored for each. */
export function forecastWindow(
  gwPredictions: GwPrediction[] | null | undefined,
  nextGameweek: number | null,
  count: number = FORECAST_WINDOW_GAMEWEEKS
): ForecastWindowEntry[] {
  if (nextGameweek == null || !Array.isArray(gwPredictions) || count < 1) return [];
  return gwPredictions
    .filter((forecast) => Number(forecast.gw) >= nextGameweek)
    .sort((a, b) => Number(a.gw) - Number(b.gw))
    .slice(0, count)
    .map((forecast) => ({ gw: Number(forecast.gw), pred_points: forecast.pred_points ?? null }));
}

/** Mean of the window's forecast scores, over the gameweeks that have one. */
export function averagePredictedPoints(entries: ForecastWindowEntry[]): number | null {
  const scores = entries
    .map((entry) => entry.pred_points)
    .filter((points): points is number => typeof points === "number" && Number.isFinite(points));
  if (!scores.length) return null;
  return scores.reduce((sum, points) => sum + points, 0) / scores.length;
}
