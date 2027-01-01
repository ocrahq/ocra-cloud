import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  AtRiskView,
  CycleView,
  FindingInsightsView,
  InsightsFlowView,
  InsightsImpactView,
  KnowledgeView,
  ReviewLoadView,
  ReviewTargetsView,
} from "../../../src/shared/index.js";
import { clearCache } from "../cache.js";
import { Insights } from "../pages/Insights.js";
import { AtRiskSection } from "./at-risk.js";
import { Breakdowns } from "./breakdowns.js";
import { Cycle } from "./cycle.js";
import { FlowSection } from "./flow.js";
import { ImpactSection } from "./impact.js";
import { KnowledgeSection } from "./knowledge.js";
import { ReviewLoadSection } from "./reviewers.js";

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await clearCache();
});

const LONG_REPO = "acme-enterprise-platform/global-payments-settlement-service";
const HOUR = 3_600_000;

describe("Insights narrow-viewport readability", () => {
  it("reflows KPI stats, cycle figures, paired flow bars, and stacked tables under 560px", () => {
    const css = readFileSync(join(import.meta.dirname, "../styles/pages/insights.css"), "utf8");
    const narrow = css.slice(css.indexOf("@media (max-width: 560px)"));
    expect(narrow).toContain(".stats.insights-kpis");
    expect(narrow).toContain("repeat(auto-fit, minmax(160px, 1fr))");
    expect(narrow).toContain(".cycle-figures");
    expect(narrow).toContain("grid-template-columns: minmax(0, 1fr);");
    expect(narrow).toContain("border-top: 0.5px solid var(--hair);");
    expect(narrow).toContain(".flow-rows:not(.sizes)");
    expect(narrow).toContain("grid-column: 2;");
    expect(css).toContain(".table-wrap[data-stacked] .insights-table td:first-child");
    expect(css).toContain("overflow-wrap: anywhere;");
    expect(css).toContain(".table-wrap[data-stacked] .insights-table .cell-name");
  });

  it("marks the Insights KPI grid for narrow single-column reflow", async () => {
    const zero = {
      total: 0,
      open: 0,
      fixed: 0,
      dismissed: 0,
      addressed: 0,
      merged: 0,
      accepted: 0,
      thumbsUp: 0,
      thumbsDown: 0,
      reacted: 0,
      acceptanceRate: null,
      thumbsUpRate: null,
      downvoteRate: null,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.startsWith("/api/findings/insights")) {
          return Response.json({
            days: 30,
            total: zero,
            byReviewer: [],
            bySeverity: [],
            byCategory: [],
            byVerification: [],
            byRule: [],
            otherRules: null,
            dismissReasons: [],
          } satisfies FindingInsightsView);
        }
        if (url.startsWith("/api/reviews")) {
          return Response.json({
            days: 30,
            summary: {
              reviews: 1245,
              repositories: 28,
              findings: 12480,
              critical: 342,
              blocking: 0,
              incomplete: 0,
              fixed: 4190,
              dismissed: 1120,
              tokensIn: 0,
              tokensOut: 0,
              costUsd: 1643.25,
            },
            spend: [{ day: "2026-12-30", usd: 1643.25 }],
            unpricedCalls: 0,
            reviewers: {},
            reviews: [],
          });
        }
        return Response.json({ error: "internal" }, { status: 500 });
      }),
    );
    const { container } = render(<Insights runner={false} platforms={["github"]} />);
    expect(await screen.findByText("$1643.25")).toBeTruthy();
    expect(container.querySelector(".stats.insights-kpis")).toBeTruthy();
  });

  it("stacks Breakdowns rows with named columns and keyline-aligned rule footnote", () => {
    const row = (key: string) => ({
      key,
      total: 1420,
      open: 620,
      fixed: 690,
      dismissed: 110,
      addressed: 0,
      merged: 0,
      accepted: 690,
      thumbsUp: 180,
      thumbsDown: 14,
      reacted: 194,
      acceptanceRate: 690 / 800,
      thumbsUpRate: 180 / 194,
      downvoteRate: 14 / 194,
    });
    const { key: _, ...total } = row("security");
    const data: FindingInsightsView = {
      days: 30,
      total,
      byReviewer: [row("security")],
      bySeverity: [],
      byCategory: [],
      byVerification: [],
      byRule: [
        {
          ...row("rule:require-idempotency-key-on-settlement-mutations"),
          rule: { kind: "rule", id: "require-idempotency-key-on-settlement-mutations" },
          label: "require-idempotency-key-on-settlement-mutations",
        },
      ],
      otherRules: { ...total, rules: 18 },
      dismissReasons: [],
    };
    const { container } = render(<Breakdowns data={data} />);
    expect(container.querySelector(".table-wrap.stack table.insights-table")).toBeTruthy();
    const names = [...container.querySelectorAll("td .cell-name")].map((e) => e.textContent);
    expect(names).toEqual([
      "Findings",
      "Open",
      "Fixed",
      "Dismissed",
      "Accepted",
      "Upvoted",
      "Downvoted",
    ]);

    fireEvent.click(within(screen.getByRole("group", { name: "Findings by" })).getByText("Rule"));
    const footnote = screen.getByText(/And 18 more rules/);
    expect(footnote.classList.contains("card-pad")).toBe(true);
  });

  it("stacks ImpactSection, FlowSection, ReviewLoadSection, AtRiskSection, and Cycle tables with cell names", async () => {
    const counts = {
      pulls: 1240,
      reviewedPulls: 1185,
      reviews: 2410,
      findings: { critical: 480, warning: 1890, suggestion: 2340 },
      fixedOnRereview: 1820,
      dismissedOnRereview: 420,
      actedOn: null,
    };
    const impactView: InsightsImpactView = {
      repo: null,
      days: 30,
      sharesFindings: false,
      total: counts,
      weeks: [{ start: "2026-12-14T00:00:00.000Z", ...counts }],
      repos: [
        { repo: LONG_REPO, enrolled: true, ...counts },
        {
          repo: "northwind-infrastructure/distributed-billing-orchestrator",
          enrolled: true,
          ...counts,
        },
      ],
      toMerge: null,
      capped: false,
    };
    const flowView: InsightsFlowView = {
      repo: null,
      days: 30,
      weeks: [{ start: "2026-12-14T00:00:00.000Z", opened: 1248, merged: 1192 }],
      toFirstReview: { median: 2 * HOUR, p90: 20 * HOUR, count: 1420 },
      toFirstApproval: { median: 5 * HOUR, p90: 30 * HOUR, count: 1295 },
      approvalToMerge: { median: HOUR, p90: 12 * HOUR, count: 1192 },
      waiting: [
        {
          repo: LONG_REPO,
          number: 18492,
          title: "Enforce strict idempotency window checks",
          author: "alexandra-staff-eng",
          waitingMs: 84 * HOUR,
          reviewRequested: true,
        },
      ],
      reviewers: [
        { login: "principal-security-reviewer", reviews: 1420, approvals: 1105, pulls: 1240 },
      ],
      sizes: { xs: 10, s: 20, m: 30, l: 0, xl: 0, unknown: 0 },
      capped: false,
    };
    const loadView: ReviewLoadView = {
      repo: null,
      days: 30,
      capped: false,
      weeks: [
        {
          start: "2026-12-14",
          turnaround: { median: 3 * HOUR, p90: 30 * HOUR, count: 1420 },
          waitingOver24h: 148,
        },
      ],
      reviewers: [
        {
          login: "principal-security-reviewer",
          reviews: 1420,
          asked: 1580,
          toFirstReview: { median: 3 * HOUR, p90: 30 * HOUR, count: 1390 },
          openRequests: 42,
          authored: 128,
        },
      ],
    };
    const atRiskView: AtRiskView = {
      repo: null,
      targetsSet: true,
      capped: false,
      pulls: [
        {
          platform: "github",
          repo: LONG_REPO,
          number: 18492,
          title: "Enforce strict idempotency window checks",
          author: "alexandra-staff-eng",
          target: "first_review",
          state: "past",
          since: "2026-12-27T00:00:00.000Z",
          due: "2026-12-28T00:00:00.000Z",
          waitingOn: ["principal-security-reviewer"],
        },
      ],
    };
    const targetsView: ReviewTargetsView = {
      default: { firstReviewHours: 24, mergeDays: 5 },
      repos: [
        { reviewRepoId: "r1", platform: "github", fullName: LONG_REPO, targets: null },
        {
          reviewRepoId: "r2",
          platform: "github",
          fullName: "northwind-infrastructure/distributed-billing-orchestrator",
          targets: null,
        },
      ],
    };
    const cycleView: CycleView = {
      platform: "github",
      repo: null,
      days: 30,
      unreviewed: 12,
      capped: false,
      toFirstReview: { median: 3 * HOUR, p90: 24 * HOUR },
      toMerge: { median: 18 * HOUR, p90: 72 * HOUR },
      pulls: [
        {
          repo: LONG_REPO,
          number: 18410,
          title: "Migrate settlement workers",
          url: "https://example.com/pr/18410",
          author: "ada",
          createdAt: "2026-12-20T00:00:00.000Z",
          mergedAt: "2026-12-28T00:00:00.000Z",
          firstReviewAt: "2026-12-21T00:00:00.000Z",
          toFirstReviewMs: 24 * HOUR,
          toMergeMs: 192 * HOUR,
        },
      ],
    };
    const knowledgeView: KnowledgeView = {
      repositories: [LONG_REPO],
      repository: LONG_REPO,
      plans: 1,
      more: false,
      entries: [],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.startsWith("/api/insights/impact")) return Response.json(impactView);
        if (url.startsWith("/api/insights/flow")) return Response.json(flowView);
        if (url.startsWith("/api/insights/reviewers")) return Response.json(loadView);
        if (url.startsWith("/api/insights/at-risk")) return Response.json(atRiskView);
        if (url.startsWith("/api/review-targets")) return Response.json(targetsView);
        if (url.startsWith("/api/insights/cycle")) return Response.json(cycleView);
        if (url.startsWith("/api/insights/knowledge")) return Response.json(knowledgeView);
        return Response.json({ error: "not_found" }, { status: 404 });
      }),
    );

    const { container } = render(
      <>
        <KnowledgeSection days={30} />
        <ImpactSection days={30} />
        <AtRiskSection />
        <FlowSection days={30} />
        <ReviewLoadSection days={30} />
        <Cycle days={30} platforms={["github"]} />
      </>,
    );

    expect(await screen.findByText("Migrate settlement workers")).toBeTruthy();
    expect(
      await within(screen.getByRole("region", { name: "What ocra changed" })).findByText(LONG_REPO),
    ).toBeTruthy();
    expect(await screen.findByRole("combobox", { name: "Repository at risk" })).toBeTruthy();
    expect(container.querySelectorAll(".table-wrap.stack table.insights-table")).toHaveLength(6);

    const knowledgeSelect = screen.getByRole("combobox", { name: "Knowledge repository" });
    expect(knowledgeSelect.getAttribute("title")).toBe(LONG_REPO);

    const atRiskSelect = screen.getByRole("combobox", { name: "Repository at risk" });
    expect(atRiskSelect.getAttribute("title")).toBeNull();
    fireEvent.change(atRiskSelect, { target: { value: LONG_REPO } });
    expect(atRiskSelect.getAttribute("title")).toBe(LONG_REPO);
    expect(
      await within(screen.getByRole("region", { name: "At risk" })).findByText(
        "Enforce strict idempotency window checks",
      ),
    ).toBeTruthy();

    const namesIn = (label: string) => {
      const section = screen.getByRole("region", { name: label });
      return [...section.querySelectorAll("tbody tr:first-child td .cell-name")].map(
        (el) => el.textContent,
      );
    };
    expect(namesIn("What ocra changed")).toEqual(["Opened", "Reviewed", "Findings", "Fixed"]);
    expect(namesIn("At risk")).toEqual(["Target", "Waiting on", "Due"]);
    expect(namesIn("Review flow")).toEqual([
      "Author",
      "Waiting",
      "Reviews",
      "Approvals",
      "Pull requests",
    ]);
    expect(namesIn("Reviewer workload")).toEqual([
      "Reviews",
      "Asked",
      "To first review",
      "Waiting now",
      "Opened",
    ]);
    expect(namesIn("Pull request cycle")).toEqual(["Merged", "First review", "Merge"]);
  });
});
