import type { CodeGraph } from "@open-cr-agent/code-graph";
import type { Hono } from "hono";
import type { GraphPolicy } from "../shared/index.js";
import type { AppEnv } from "../types.js";

/** What a host that keeps graphs gives the API. */
export type GraphService = {
  policy: Exclude<GraphPolicy, "off">;
  /** Wakes the build runner after a build is queued. */
  kick: () => void;
  /** GET /repos/:id/impact, as this host answers it: from the graph, or from what a runner kept. */
  impact: Hono<AppEnv>;
  /** Set where remote runners build the graphs (./runner-api.ts) and the database is small. */
  remote?: RemoteGraphs;
};

export type RemoteGraphs = {
  /** Repositories an account may keep a graph of. */
  maxRepos: number;
  /** The largest gzipped graph kept. */
  maxGraphBytes: number;
};

/** Reads a stored graph's text; undefined for one of a format it does not read. */
export type GraphParser = (text: string) => CodeGraph | undefined;
