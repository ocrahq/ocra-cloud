import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SignIn } from "./signin.js";

// The sign-in screen offers the ways this deployment signs people in, so a
// self-hosted server with only its company's SSO shows no GitHub button.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("offers to retry a failed read of the sign-in methods", async () => {
  const methods = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error: "internal" }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ methods: [{ id: "oidc", name: "Example SSO" }] }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) =>
      String(input).endsWith("/auth/methods") ? methods() : Response.json({ providers: [] }),
    ),
  );
  render(<SignIn />);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Could not load sign-in methods",
  );
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("link", { name: /Continue with Example SSO/ })).toBeTruthy();
  expect(methods).toHaveBeenCalledTimes(2);
});

it("offers only the deployment's own sign-in, and comes back to the page", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) =>
      String(input).endsWith("/auth/methods")
        ? Response.json({ methods: [{ id: "oidc", name: "Example SSO" }] })
        : Response.json({ providers: [] }),
    ),
  );
  render(<SignIn next="/device?code=BCDF-GHJK" />);
  const link = await screen.findByRole("link", { name: /Continue with Example SSO/ });
  expect(link.getAttribute("href")).toBe("/api/auth/oidc/login?next=%2Fdevice%3Fcode%3DBCDF-GHJK");
  expect(screen.queryByRole("link", { name: /GitHub/ })).toBeNull();
});
