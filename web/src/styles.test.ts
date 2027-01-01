import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// What every stylesheet takes from base.css instead of setting itself.
const root = import.meta.dirname;
const sheets = [
  "signin.css",
  ...readdirSync(join(root, "styles"), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".css") && f !== "base.css")
    .map((f) => join("styles", f)),
];
const css = (sheet: string) => readFileSync(join(root, sheet), "utf8");

describe("type scale", () => {
  it.each(sheets)("%s sets font sizes only through the scale's tokens", (sheet) => {
    const literal = css(sheet).match(/font(?:-size)?:[^;]*\d(?:px|rem|em)\b[^;]*;/g) ?? [];
    expect(literal.filter((d) => !d.includes("clamp("))).toEqual([]);
  });
});

describe("code as typed", () => {
  it.each(sheets)("%s keeps ligatures off where a code font shorthand resets them", (sheet) => {
    const rules = css(sheet).match(/[^{}]*\{[^{}]*\bfont:[^;]*var\(--mono\)[^{}]*\}/g) ?? [];
    expect(rules.filter((r) => !r.includes("font-variant-ligatures: none"))).toEqual([]);
  });
});

describe("focus ring", () => {
  it.each([...sheets, join("styles", "base.css")])(
    "%s draws focus outlines in the focus colour",
    (sheet) => {
      const outlines = css(sheet).match(/outline:\s*\d[^;]*;/g) ?? [];
      expect(outlines.filter((o) => !o.includes("var(--focus)"))).toEqual([]);
    },
  );
});

describe("ring room", () => {
  it.each(sheets)("%s leaves a box room for focus rings only through --ring-room", (sheet) => {
    const literal = css(sheet).match(/margin:\s*-[1-4]px;/g) ?? [];
    expect(literal).toEqual([]);
  });
});

describe("colour", () => {
  it.each(sheets)("%s takes its colours from base.css's tokens", (sheet) => {
    const literal =
      css(sheet).match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/gi) ?? [];
    expect(literal).toEqual([]);
  });
});

describe("colour in components", () => {
  const sources = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
    (f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f),
  );
  it("no component or inline style names a colour itself", () => {
    const literal =
      /(?:["'`\s:]#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\()|\b(?:bg|text|border|ring|fill|stroke)-(?:red|green|blue|amber|yellow|orange|gray|zinc|neutral|slate|stone|emerald|sky|violet|purple|pink)-\d/i;
    expect(sources.filter((f) => literal.test(readFileSync(join(root, f), "utf8")))).toEqual([]);
  });
});

describe("motion", () => {
  // The skeleton and the chat caret loop or wait on purpose (DESIGN.md, Motion); the sign-in page has its own look.
  const paced = (declaration: string) => /infinite|skeleton-in/.test(declaration);
  it.each(sheets.filter((sheet) => sheet !== "signin.css"))(
    "%s times its transitions and animations with the duration tokens",
    (sheet) => {
      const timed = css(sheet).match(/(?:transition|animation)[a-z-]*:[^;]+;/g) ?? [];
      expect(timed.filter((d) => /\b[\d.]+m?s\b/.test(d) && !paced(d))).toEqual([]);
    },
  );
});

describe("icons", () => {
  const sources = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) =>
    /\.tsx?$/.test(f),
  );
  it("imports Lucide icons one by one, never the whole set", () => {
    const barrel = sources.filter((f) =>
      /^import (?!type )[^;]*from "lucide-react";/m.test(readFileSync(join(root, f), "utf8")),
    );
    expect(barrel).toEqual([]);
  });
  const pages = sources.filter((f) => !f.startsWith("components/ui/") && !/\.test\.tsx?$/.test(f));
  it("leaves the line's weight to the stylesheet", () => {
    const weighted = pages.filter((f) =>
      /strokeWidth=\{/.test(readFileSync(join(root, f), "utf8")),
    );
    expect(weighted).toEqual([]);
  });
  it("draws Lucide icons at 12, 14, 16 or 20 px", () => {
    const odd = pages.flatMap((f) => {
      const source = readFileSync(join(root, f), "utf8");
      const names = [...source.matchAll(/^import (\w+) from "lucide-react\/icons\//gm)].map(
        (m) => m[1],
      );
      const drawn = new RegExp(
        `<(?:${[...names, "\\w*Glyph", "Icon", "NavIcon"].join("|")})\\b[^>]*\\bsize=\\{(\\d+)\\}`,
        "g",
      );
      return [...source.matchAll(drawn)]
        .filter((m) => !["12", "14", "16", "20"].includes(m[1] as string))
        .map((m) => `${f}: ${m[0]}`);
    });
    expect(odd).toEqual([]);
  });
});

describe("radii", () => {
  // Round ends (99px, 50%) and a hairline's 1 or 2 px are shapes, not steps of the scale;
  // a component's own variable may choose among the tokens when it falls back to one.
  const allowed = /^(?:var\(--r-[a-z]+\)|0|50%|99px|[12]px|inherit)$/;
  it.each(sheets.filter((sheet) => sheet !== "signin.css"))(
    "%s takes its corners from the radius tokens",
    (sheet) => {
      const corners = css(sheet).match(/border(?:-[a-z]+)*-radius:[^;]+;/g) ?? [];
      const off = corners.filter(
        (d) =>
          !d
            .replace(/^[^:]+:\s*|;$/g, "")
            .replace(/calc\([^;]*\)/g, "0")
            .replace(/var\(--[a-z-]+,\s*(var\(--r-[a-z]+\))\)/g, "$1")
            .split(/\s+/)
            .every((v) => allowed.test(v)),
      );
      expect(off).toEqual([]);
    },
  );
});

describe("buttons and standings", () => {
  const sources = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
    (f) => /\.tsx$/.test(f) && !/\.test\.tsx$/.test(f),
  );
  it("rotates only the chevron inside a summary", () => {
    const rotated = sources.filter((f) =>
      /<summary\b[^>]*className="(?:[^"]*\s)?fold(?:\s|")/.test(
        readFileSync(join(root, f), "utf8"),
      ),
    );
    expect(rotated).toEqual([]);
  });
  it("draws every button flat: no shadow, no inset highlight", () => {
    const button = readFileSync(join(root, "components/ui/button.tsx"), "utf8");
    expect(button.match(/\S*shadow\S*/g) ?? []).toEqual([]);
  });
  it("fills a filled button to its outer edge, so it is as large as an outline one", () => {
    const button = readFileSync(join(root, "components/ui/button.tsx"), "utf8");
    const filled = button.match(/"[^"]*\bbg-(?:primary|destructive|\(--go\))(?=\s)[^"]*"/g) ?? [];
    expect(filled).toHaveLength(3);
    for (const classes of filled) {
      expect(classes).toContain("border-transparent");
      expect(classes).not.toContain("bg-clip-padding");
    }
  });
  it("never puts a filled badge inside a button", () => {
    const inside = sources.filter((f) =>
      (readFileSync(join(root, f), "utf8").match(/<Button\b[\s\S]*?<\/Button>/g) ?? []).some((b) =>
        /className=[{"`][^>]*\bbadge\b/.test(b),
      ),
    );
    expect(inside).toEqual([]);
  });
});

describe("control heights", () => {
  // The sign-in page stands alone, with larger controls of its own.
  const console = sheets.filter((sheet) => sheet !== "signin.css");
  it.each(console)("%s leaves a control's height to --ctl-h and --ctl-h-lg", (sheet) => {
    const rules =
      css(sheet)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .match(/[^{}]+\{[^{}]*\}/g) ?? [];
    const fixed = rules.filter(
      (rule) =>
        /(?:\.input|\.icon-btn|button|select)[^,{]*\{/.test(rule) &&
        /(?:^|[\s;{])(?:min-)?height:\s*\d+px/.test(rule),
    );
    expect(fixed.map((rule) => rule.trim().split("{")[0]?.trim())).toEqual([]);
  });
});

describe("spacing scale", () => {
  const scale = new Set([0, 0.5, 1, 2, 4, 6, 8, 12, 16, 24, 32, 48, 64]);
  // A margin under 8px is an optical nudge (a dot centred on a line of text), not a step of the layout.
  const offScale = (property: string, px: number) =>
    !scale.has(px) && !(property.startsWith("margin") && px < 8);
  it.each(sheets.filter((sheet) => sheet !== "signin.css"))(
    "%s sets paddings, gaps and margins on the scale",
    (sheet) => {
      const declarations =
        css(sheet)
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .match(/(?<![a-z-])(?:padding|margin|gap|row-gap|column-gap)[a-z-]*:[^;{}]+;/g) ?? [];
      const off = declarations.filter((declaration) => {
        const property = declaration.split(":")[0] ?? "";
        const lengths = declaration.replace(/var\([^)]*\)/g, "").match(/\d*\.?\d+(?=px)/g) ?? [];
        return lengths.some((px) => offScale(property, Number(px)));
      });
      expect(off).toEqual([]);
    },
  );
});

describe("pull request overview", () => {
  const pull = css(join("styles", "pull.css"));
  it("keeps one right-hand column down the page: the status rail, then the conversation", () => {
    const side = pull.match(/grid-template-columns: [^;]*var\(--pull-side\);/g) ?? [];
    expect(side).toHaveLength(2);
    expect(pull.match(/\.pull-overview \{[^}]*\}/)?.[0]).toContain("column-gap: 24px;");
    expect(css(join("styles", "pages", "pull-diff.css"))).toMatch(/\.pull-frame \{[^}]*gap: 24px;/);
  });
  it("lets the rail scroll with the page, never inside itself", () => {
    const rail = [pull, css(join("styles", "pull-rail.css"))].join("\n");
    expect(rail.match(/\.pull-rail[^{]*\{[^}]*(?:overflow|contain)[^}]*\}/g) ?? []).toEqual([]);
  });
});

describe("phone rail", () => {
  it("keeps the buttons that fill the side rail at their own width in the row", () => {
    const ship = css(join("styles", "ship.css"));
    const rule =
      ship.match(
        /max-width: 760px\) \{\s*\.rail :is\(([^)]*)\) \{\s*flex: none;\s*width: auto;/,
      )?.[1] ?? "";
    const filling = ship.match(/\n([^\n{]+) \{[^}]*width: 100%;/g) ?? [];
    const railButtons = filling
      .map((r) => r.trim().split(" {")[0] ?? "")
      .filter((s) => s === ".mode-switch" || s === "button.rail-link");
    expect(railButtons).toHaveLength(2);
    for (const selector of railButtons) expect(rule).toContain(selector);
  });
});

describe("model picker focus rings", () => {
  it("keeps --focus rings visible on focused model rows and search input", () => {
    const modelField = css(join("styles", "pages", "model-field.css"));
    const rowFocus = modelField.match(/\.model-row:focus-visible\s*\{[^}]*\}/)?.[0] ?? "";
    expect(rowFocus).toContain("var(--focus)");
    expect(rowFocus).not.toContain("outline: none");
    const searchFocus =
      modelField.match(/\.model-pop-search:has\(input:focus-visible\)\s*\{[^}]*\}/)?.[0] ?? "";
    expect(searchFocus).toContain("var(--focus)");
  });
});

describe("glide reduced motion", () => {
  it("preserves default glide motion and disables active glide transitions under prefers-reduced-motion", () => {
    const motion = css(join("styles", "motion.css")).replace(/\/\*[\s\S]*?\*\//g, "");
    const active = motion.match(/\.glide\[data-glide="on"\]::before\s*\{[^}]*\}/)?.[0] ?? "";
    expect(active).toContain("transform var(--d-settle) var(--e-settle)");
    expect(active).toContain("width var(--d-settle) var(--e-settle)");
    expect(active).toContain("height var(--d-settle) var(--e-settle)");
    expect(active).toContain("opacity var(--d-fast) var(--e-std)");

    const reducedBlocks = [
      ...motion.matchAll(
        /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g,
      ),
    ].map((m) => m[1] ?? "");
    const noneSelectors = reducedBlocks.flatMap((block) =>
      [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter((m) => /\btransition\s*:\s*none\b/.test(m[2] ?? ""))
        .flatMap((m) => (m[1] ?? "").split(",").map((s) => s.trim())),
    );
    expect(noneSelectors).toContain(".glide::before");
    expect(noneSelectors).toContain('.glide[data-glide="on"]::before');

    const activeIndex = motion.indexOf('.glide[data-glide="on"]::before');
    const reducedIndex = motion.lastIndexOf("@media (prefers-reduced-motion: reduce)");
    expect(reducedIndex).toBeGreaterThan(activeIndex);
  });
});
