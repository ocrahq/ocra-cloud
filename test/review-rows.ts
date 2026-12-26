export const reviewRows = {
  reviewWalkthroughs: (id: string) => ({
    id,
    reviewId: "review-of-a",
    overview: "o",
    groups: [{ title: "g", files: ["a.ts"], note: "n" }],
  }),
  reviewTestPlans: (id: string) => ({
    id,
    reviewId: "review-of-a",
    repository: "https://github.com/acme/app",
    number: 5,
    head: "a".repeat(40),
    base: "b".repeat(40),
    evidence: {
      version: 1 as const,
      baseSha: "b".repeat(40),
      historyDepth: 0,
      suggestions: [{ path: "a.test.ts", via: ["a.ts"] }],
    },
    decisions: [],
  }),
  reviewTraces: (id: string) => ({
    id,
    reviewId: "review-of-a",
    trace: {
      startedAt: "2026-11-24T08:00:00.000Z",
      ms: 1,
      stages: [],
      tasks: [],
      calls: [],
      findings: [],
    },
  }),
};
