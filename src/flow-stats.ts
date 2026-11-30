import { quantile, type Spread } from "./shared/index.js";
import { DAY } from "./time.js";

export const spread = (values: readonly number[]): Spread => {
  const sorted = [...values].sort((a, b) => a - b);
  return { median: quantile(sorted, 0.5), p90: quantile(sorted, 0.9) };
};

/** The Monday (UTC) that starts the week of t, as milliseconds. */
export function weekStart(t: number): number {
  const day = Math.floor(t / DAY) * DAY;
  return day - ((new Date(day).getUTCDay() + 6) % 7) * DAY;
}
