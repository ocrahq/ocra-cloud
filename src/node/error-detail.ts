import { redact } from "@open-cr-agent/cloud-contract";
import { errorName } from "../log.js";

// What a log on this machine says about an error, so a failure can be traced
// from the log alone: its name, its message and its cause's, redacted and cut
// short, and the top frames of its stack as file:line with no directory, so
// no local path (which names the machine's user) is written.

const MESSAGE_CHARS = 300;
const FRAMES = 4;

type Detail = { error: string; message: string | null; cause: string | null; at: string | null };

const text = (s: string) => redact(s.replace(/\s+/g, " ").trim()).text.slice(0, MESSAGE_CHARS);

function describeCause(c: unknown): string | null {
  if (c === undefined || c === null) return null;
  if (!(c instanceof Error)) return text(String(c));
  const code = "code" in c && typeof c.code === "string" ? ` ${c.code}` : "";
  return text(`${c.name}${code}: ${c.message}`);
}

/** The top stack frames, each as `function (file:line:col)` with the file's directory dropped. */
function frames(stack: string | undefined): string | null {
  if (!stack) return null;
  const at = stack
    .split("\n")
    .filter((line) => line.trimStart().startsWith("at "))
    .slice(0, FRAMES)
    .map((line) =>
      line
        .trim()
        .slice(3)
        .replace(/(?:file:\/\/)?(?:[A-Za-z]:)?[^\s()]*[/\\]([^/\\\s()]+:\d+:\d+)/g, "$1"),
    );
  return at.length > 0 ? text(at.join(" < ")) : null;
}

export function errorDetail(e: unknown): Detail {
  if (!(e instanceof Error)) return { error: errorName(e), message: null, cause: null, at: null };
  return {
    error: e.name,
    message: e.message ? text(e.message) : null,
    cause: describeCause(e.cause),
    at: frames(e.stack),
  };
}
