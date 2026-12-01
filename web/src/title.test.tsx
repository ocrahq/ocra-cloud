import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { setRouteTitle, usePageTitle } from "./title.js";

afterEach(() => {
  cleanup();
  setRouteTitle(undefined);
});

function Page(props: { name: string | undefined }) {
  usePageTitle(props.name);
  return null;
}

it("keeps the page's own name when the shell names the route after it", () => {
  const { unmount } = render(<Page name="Review of acme/pay #4" />);
  setRouteTitle(undefined);
  expect(document.title).toBe("Review of acme/pay #4 · ocra Cloud");
  unmount();
  setRouteTitle("Reviews");
  expect(document.title).toBe("Reviews · ocra Cloud");
});
