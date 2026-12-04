import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SignIn } from "./signin.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("says early access once, and lists only the two points about keys and code", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = String(input);
      if (url.endsWith("/auth/methods"))
        return Response.json({ methods: [{ id: "github", name: "GitHub" }] });
      if (url.endsWith("/setup")) return Response.json({ error: "not_found" }, { status: 404 });
      return Response.json({ providers: [] });
    }),
  );
  const { container } = render(<SignIn />);
  await screen.findByRole("link", { name: /Continue with GitHub/ });
  expect(container.textContent?.match(/early access/gi)).toHaveLength(1);
  expect(container.querySelectorAll(".si-points li")).toHaveLength(2);
});
