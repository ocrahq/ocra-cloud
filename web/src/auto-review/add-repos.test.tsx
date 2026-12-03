import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CodePlatformKind } from "../../../src/shared/index.js";
import { clearCache } from "../cache.js";
import { AddRepos } from "./add-repos.js";
import { AutoEnroll, GroupEnroll } from "./auto-enroll.js";
import { type Enrolled, EnrollResults } from "./enroll-results.js";

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await clearCache();
});

const github = (n: number) => ({
  platform: "github" as const,
  repositories: Array.from({ length: n }, (_, i) => ({ fullName: `acme/r${i + 1}` })),
});
const gitlab = {
  platform: "gitlab" as const,
  repositories: Array.from({ length: 12 }, (_, i) => ({ fullName: `pay/sub/p${i + 1}` })),
};
const press = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole("button", { name })));

/** The page's part: the picker, and what became of the repositories once it closes. */
function Adding(props: { platforms: CodePlatformKind[]; onClose?: () => void }) {
  const [results, setResults] = useState<Enrolled[] | null>(null);
  return (
    <>
      <AddRepos
        platforms={props.platforms}
        enrolled={[]}
        onClose={props.onClose ?? (() => {})}
        onEnrolled={setResults}
        onTyped={() => {}}
      />
      {results && <EnrollResults results={results} onDone={() => setResults(null)} />}
    </>
  );
}

const stub = (listed: unknown[], bulk: (body: { fullNames: string[] }) => Response) => {
  const sent: { platform: string; fullNames: string[]; automatic: boolean }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/platforms/repos") return Response.json({ platforms: listed });
      const body = JSON.parse(String(init?.body));
      sent.push(body);
      return bulk(body);
    }),
  );
  return sent;
};

describe("adding repositories from the picker", () => {
  it("sends a large choice in parts and says what became of each repository", async () => {
    const sent = stub([github(23)], (body) =>
      Response.json({
        results: body.fullNames.map((fullName: string) =>
          fullName === "acme/r2"
            ? { fullName, outcome: "refused", reason: "taken" }
            : { fullName, outcome: fullName === "acme/r3" ? "already" : "enrolled", repo: {} },
        ),
      }),
    );
    const closed = vi.fn();
    render(<Adding platforms={["github"]} onClose={closed} />);
    await screen.findByRole("checkbox", { name: "acme/r1" });
    await press("Select all 23");
    fireEvent.click(screen.getByRole("switch", { name: "Review automatically" }));
    await press("Add 23 repositories");
    expect(sent.map((s) => s.fullNames.length)).toEqual([20, 3]);
    expect(sent.every((s) => s.automatic)).toBe(true);
    const said = screen.getByRole("status").textContent;
    expect(said).toContain("Added 21 repositories; 1 already under review; 1 not added.");
    expect(said).toContain("acme/r2: another account reviews it");
    expect(closed).toHaveBeenCalledOnce();
  });

  it("shows what was added before a later part failed, and stays open", async () => {
    let calls = 0;
    stub([github(21)], (body) => {
      calls += 1;
      if (calls === 2) return Response.json({ error: "github_user" }, { status: 502 });
      return Response.json({
        results: body.fullNames.map((fullName) => ({ fullName, outcome: "enrolled", repo: {} })),
      });
    });
    render(<Adding platforms={["github"]} />);
    await screen.findByRole("checkbox", { name: "acme/r1" });
    await press("Select all 21");
    await press("Add 21 repositories");
    expect(screen.getByRole("status").textContent).toContain("Added 20 repositories.");
    expect(screen.getByRole("alert").textContent).toMatch(/^Could not add them all: /);
  });

  it("sends GitLab's ten at a time, and shows once the secret of a hook to add by hand", async () => {
    const sent = stub([gitlab], (body) =>
      Response.json({
        results: body.fullNames.map((fullName) => ({
          fullName,
          outcome: "enrolled",
          repo: {},
          webhook:
            fullName === "pay/sub/p2"
              ? {
                  url: "https://ocra.example.com/api/auto-review/webhooks/gitlab",
                  secret: "ocra_hook_p2",
                  managed: false,
                  problem: "the token may not add webhooks",
                }
              : { url: "https://ocra.example.com/api/auto-review/webhooks/gitlab", managed: true },
        })),
      }),
    );
    render(<Adding platforms={["gitlab"]} />);
    await screen.findByRole("checkbox", { name: "pay/sub/p1" });
    await press("Select all 12");
    await press("Add 12 repositories");
    expect(sent.map((s) => [s.platform, s.fullNames.length])).toEqual([
      ["gitlab", 10],
      ["gitlab", 2],
    ]);
    const byHand = screen.getByRole("region", { name: "Webhooks to add by hand" });
    expect(byHand.textContent).toContain("could not add the webhook of 1 project itself");
    expect(byHand.textContent).toContain("pay/sub/p2: the token may not add webhooks");
    expect(byHand.textContent).toContain("ocra_hook_p2");
    expect(byHand.textContent).not.toContain("pay/sub/p1:");
  });
});

describe("enrolling a GitLab group's new projects", () => {
  it("reads the groups, switches one on at its own address and words it for projects", async () => {
    const sent: { url: string; body: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method !== "PUT") {
          return Response.json({
            groups: [{ id: "42", fullPath: "pay/sub", enabled: false, automatic: false }],
            more: true,
          });
        }
        sent.push({ url, body: JSON.parse(String(init.body)) });
        return Response.json({ id: "42", fullPath: "pay/sub", enabled: true, automatic: false });
      }),
    );
    render(<GroupEnroll />);
    const toggle = await screen.findByRole("switch", { name: "Enroll new projects of pay/sub" });
    await act(async () => void fireEvent.click(toggle));
    expect(sent).toEqual([
      {
        url: "/api/auto-review/gitlab/groups/42/auto-enroll",
        body: { enabled: true, automatic: false },
      },
    ]);
    expect(screen.getByLabelText(/Also review each merge request/)).toBeTruthy();
    const card = screen.getByRole("region", { name: "New GitLab projects" });
    expect(card.textContent).toContain("looks once a day");
    expect(card.textContent).toContain("GitLab lists more groups than are shown here.");
  });

  it("shows nothing when the account has no GitLab link", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "github_user" }, { status: 400 })),
    );
    const { container } = render(<GroupEnroll />);
    await act(async () => {});
    expect(container.textContent).toBe("");
  });
});

describe("enrolling an installation's new repositories", () => {
  const stub = (put: () => Response) => {
    const sent: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method !== "PUT") {
          return Response.json({
            installations: [{ id: "7", owner: "acme", enabled: false, automatic: false }],
            more: false,
          });
        }
        sent.push(JSON.parse(String(init.body)));
        return put();
      }),
    );
    return sent;
  };

  it("switches it on, then offers to review them automatically", async () => {
    const sent = stub(() =>
      Response.json({ id: "7", owner: "acme", enabled: true, automatic: false }),
    );
    render(<AutoEnroll />);
    const toggle = await screen.findByRole("switch", { name: "Enroll new repositories of acme" });
    expect(screen.queryByLabelText(/Also review/)).toBeNull();
    await act(async () => void fireEvent.click(toggle));
    expect(sent).toEqual([{ enabled: true, automatic: false }]);
    expect(screen.getByLabelText(/Also review each pull request/)).toBeTruthy();
  });

  it("says another account enrolls them, and stays off", async () => {
    stub(() =>
      Response.json(
        {
          error: "invalid_body",
          issues: [
            {
              path: ["enabled"],
              message: "another account enrolls this installation's repositories",
            },
          ],
        },
        { status: 400 },
      ),
    );
    render(<AutoEnroll />);
    const toggle = await screen.findByRole("switch", { name: "Enroll new repositories of acme" });
    await act(async () => void fireEvent.click(toggle));
    expect(screen.getByRole("alert").textContent).toBe(
      "Could not change it: another account enrolls this installation's repositories.",
    );
    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });
});
