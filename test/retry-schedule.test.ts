import { describe, expect, it } from "vitest";
import { retrySchedule } from "../src/retry-schedule.js";

describe("a durable job's retry schedule", () => {
  const now = new Date("2026-11-30T00:00:00Z");
  const schedule = retrySchedule([60_000, 5 * 60_000]);

  it("allows one attempt more than it has waits", () => {
    expect(schedule.maxAttempts).toBe(3);
    expect(retrySchedule([]).maxAttempts).toBe(1);
  });

  it("waits longer after each failed attempt, then gives up", () => {
    expect(schedule.retryAt(1, now)).toEqual(new Date("2026-11-30T00:01:00Z"));
    expect(schedule.retryAt(2, now)).toEqual(new Date("2026-11-30T00:05:00Z"));
    expect(schedule.retryAt(3, now)).toBeNull();
    expect(schedule.retryAt(4, now)).toBeNull();
  });
});
