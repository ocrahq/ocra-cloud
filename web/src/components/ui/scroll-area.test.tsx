import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { ScrollArea } from "./scroll-area.js";

// The console is served with style-src 'self' (headers.test.ts): a <style>
// element a component adds is refused, with an error in the browser's console.

it("adds no style element of its own, and the stylesheet hides the native scrollbar instead", () => {
  const { container } = render(<ScrollArea>rows</ScrollArea>);
  expect(document.querySelectorAll("style")).toHaveLength(0);
  expect(container.querySelector(".base-ui-disable-scrollbar")).not.toBeNull();
  const coss = readFileSync("web/src/styles/coss.css", "utf8");
  expect(coss).toContain(".base-ui-disable-scrollbar::-webkit-scrollbar");
});
