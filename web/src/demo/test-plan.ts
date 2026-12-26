import type { ImpactSymbol, ImpactView } from "../../../src/shared/index.js";

function changed(path: string, name: string, files: string[]): ImpactSymbol {
  return {
    name,
    path,
    kind: "function",
    startLine: 10,
    endLine: 28,
    lines: [[15, 17]],
    change: "body",
    uses: files.map((file, i) => ({
      path: `test/${file}.test.ts`,
      line: 24 + i * 12,
      within: null,
      code: null,
    })),
    useCount: files.length,
    fileCount: files.length,
  };
}
const base = "b".repeat(40);
export const sampleGraph = {
  pull: { base, head: "c".repeat(40), files: 4, truncated: false, unread: 0 },
  graph: { commit: base, current: true, truncated: false, files: 122 },
  build: null,
  more: 0,
  symbols: [
    changed("src/auth/session.ts", "isExpired", ["session", "renewal"]),
    changed("src/auth/token.ts", "verifyToken", ["session", "token"]),
    changed("src/api/login.ts", "login", ["login"]),
  ],
} satisfies ImpactView;
