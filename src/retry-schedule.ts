/**
 * How a durable job's failed attempts are spaced: the wait after the first,
 * the second and so on. A job gets one attempt more than it has waits.
 */
export function retrySchedule(waitsMs: readonly number[]) {
  return {
    /** Attempts in all, the first included. */
    maxAttempts: waitsMs.length + 1,
    /** When the next attempt is due after `attempts` were made; null once they are spent. */
    retryAt(attempts: number, now: Date): Date | null {
      const wait = waitsMs[attempts - 1];
      return wait === undefined ? null : new Date(now.getTime() + wait);
    },
  };
}
