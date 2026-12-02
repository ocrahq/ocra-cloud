import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { Me } from "./api.js";
import { AccountMenu } from "./chrome.js";

afterEach(cleanup);

const me: Me = {
  login: "alice",
  githubId: null,
  githubUrl: null,
  avatarUrl: null,
  session: "web",
  since: "",
  codeGraphs: "off",
  autoReview: true,
  platforms: ["gitlab"],
};

it("marks an account without a picture, as a single sign-on one is, with its initial", () => {
  render(<AccountMenu me={me} />);
  const mark = screen.getByRole("button", { name: "Account: alice" }).querySelector(".avatar");
  expect(mark?.textContent).toBe("A");
});
