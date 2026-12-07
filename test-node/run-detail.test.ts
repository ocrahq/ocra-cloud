import { describe, expect, it } from "vitest";
import { spawnExec } from "../src/node/checkout.js";

const node = (script: string, stderr?: true) =>
  spawnExec(process.execPath, ["-e", script], {
    cwd: process.cwd(),
    env: { PATH: process.env.PATH ?? "" },
    signal: AbortSignal.timeout(10_000),
    ...(stderr ? { stderr } : {}),
  });

describe("a command's stderr", () => {
  it("is read only when asked for, and then only its end", async () => {
    const script = `process.stderr.write("a".repeat(10000) + "\\nlast line\\n"); process.exit(4)`;
    expect(await node(script)).toEqual({ code: 4 });
    const ran = await node(script, true);
    expect(ran.code).toBe(4);
    expect(ran.stderr?.length).toBe(4096);
    expect(ran.stderr?.endsWith("last line\n")).toBe(true);
  });
});
