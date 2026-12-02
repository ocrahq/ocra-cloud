// The Worker logs objects, which Workers Logs indexes field by field
// (src/log.ts). Node would print the same object as `util.inspect` does, over
// several lines and not as JSON, so a log collector could not parse it and
// `grep setup_needed` lost the setup code on the line after it. Each line
// carries its time, which launchd and a plain log file do not add.

const LEVELS = ["log", "warn", "error"] as const;

const line = (value: unknown) =>
  value !== null && typeof value === "object" && !(value instanceof Error)
    ? JSON.stringify({ time: new Date().toISOString(), ...value })
    : value;

/** Makes this process print each logged object as one line of JSON. */
export function logJsonLines(target: Pick<Console, (typeof LEVELS)[number]> = console): void {
  for (const level of LEVELS) {
    const write = target[level].bind(target);
    target[level] = (...values: unknown[]) => write(...values.map(line));
  }
}
