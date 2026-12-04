import { Hono } from "hono";
import { z } from "zod";
import { automatePullEvents, gitlabPullEvents } from "../automations/pull-events.js";
import { sameText, sha256Hex } from "../crypto.js";
import { reviewRepoFor } from "../db/review-jobs.js";
import { MAX_HOOK_BODY } from "../graph/push-hooks.js";
import { apiError, jsonBody } from "../http.js";
import { gitlabFields } from "../inbound/fields.js";
import { receive } from "../inbound/receive.js";
import { gitlabSteps } from "../inbound/steps.js";
import { gitlabSignal } from "../merge-when-ready/hooks.js";
import { gitlabCiFailure } from "../notify/ci-hooks.js";
import { gitlabDraftChange, leftDraft } from "../platforms/gitlab-draft.js";
import { gitlabClientOf } from "../platforms/registry.js";
import { gitlabPullsTouched } from "../pull/changes.js";
import { touchAndPublish } from "../pull/events/publish.js";
import { indexGitlabEvent } from "../pull/index/hooks.js";
import { recordGitlabVersion } from "../pull/versions/hooks.js";
import { gitlabMerged, gitlabRetargeted } from "../stack-merge/hooks.js";
import type { AppEnv } from "../types.js";
import { recordGitlabClose } from "./closes.js";
import { unlabelGitlabClose } from "./fix-label.js";
import { recordGitlabFlow } from "./flows.js";
import { queue } from "./pull-hooks.js";
import { gitlabNote, queueGitlabNote } from "./replies.js";
import { recordGitlabRequests } from "./requests.js";
import type { AutoReviewService } from "./service.js";
import { shipsDraft } from "./ship.js";
import { commentSkip } from "./skip-note.js";

// GitLab says an update gained commits by naming the head it had before.
const gitlabMergeRequest = z.object({
  object_attributes: z.object({
    iid: z.number().int().min(1),
    action: z.string().optional(),
    draft: z.boolean().optional(),
    // What GitLab before 15.0 sends instead of draft.
    work_in_progress: z.boolean().optional(),
    description: z.string().nullish(),
    oldrev: z.string().optional(),
    last_commit: z.object({ id: z.string() }),
    title: z.string().optional(),
    target_branch: z.string().optional(),
  }),
  project: z.object({ id: z.number(), path_with_namespace: z.string() }),
  // Who caused the event: the author only when the merge request opens.
  user: z.object({ username: z.string() }).optional(),
  labels: z.array(z.object({ title: z.string() })).optional(),
  changes: z.object({ draft: gitlabDraftChange }).optional(),
});

const gitlabProject = z.object({ project: z.object({ id: z.number() }) });

type MergeRequestChange = z.infer<typeof gitlabMergeRequest>["object_attributes"];

const isDraft = (a: MergeRequestChange) => a.draft ?? a.work_in_progress ?? false;

/** Whether the change queues a review; a draft's only where Ship takes it (`drafts`). */
const gitlabQueues = (a: MergeRequestChange, drafts: boolean, ready: boolean) =>
  (drafts || !isDraft(a)) &&
  (a.action === "open" ||
    a.action === "reopen" ||
    (a.action === "update" && (!!a.oldrev || ready)));

/** An update without new commits: its title or description may have changed. */
const gitlabEdited = (a: MergeRequestChange, drafts: boolean) =>
  (drafts || !isDraft(a)) && a.action === "update" && !a.oldrev;

/** GitLab's merge request hooks, each proven by the secret of the repository it names. */
export function autoReviewWebhooks(service: AutoReviewService) {
  const hooks = new Hono<AppEnv>();
  hooks.post("/gitlab", jsonBody(z.looseObject({}), { max: MAX_HOOK_BODY }), async (c) => {
    const client = gitlabClientOf(c.env);
    if (!client) return apiError(c, "not_found");
    const token = c.req.header("x-gitlab-token");
    if (!token) return apiError(c, "unauthenticated");
    const kind = c.req.header("x-gitlab-event");
    const body = c.req.valid("json");
    const mr = kind === "Merge Request Hook" ? gitlabMergeRequest.safeParse(body) : undefined;
    const note = kind === "Note Hook" ? gitlabNote.safeParse(body) : undefined;
    const pipeline = kind === "Pipeline Hook" ? gitlabProject.safeParse(body) : undefined;
    const projectId = mr?.data?.project.id ?? note?.data?.project.id ?? pipeline?.data?.project.id;
    if (projectId === undefined) return c.json({ queued: 0 }, 202);
    const host = new URL(client.url).host;
    const repo = await reviewRepoFor(c.var.db, "gitlab", host, String(projectId));
    const hash = await sha256Hex(token);
    if (!repo?.webhookSecretHash || !sameText(repo.webhookSecretHash, hash)) {
      return apiError(c, "unauthenticated");
    }
    const signal = gitlabSignal(kind, body);
    const merged = gitlabMerged(kind, body);
    const ci = gitlabCiFailure(kind, body);
    const tells = !!note?.data || !!mr;
    const retargeted = gitlabRetargeted(kind, body);
    const steps = await gitlabSteps(
      c.var.db,
      repo,
      tells || !!ci,
      signal?.signal,
      merged,
      retargeted,
    );
    const received = await receive(c, {
      platform: "gitlab",
      host,
      deliveryId: c.req.header("idempotency-key") ?? c.req.header("x-gitlab-event-uuid"),
      event: kind ?? "",
      repo: String(projectId),
      work: {
        steps,
        ...(tells ? { body: gitlabFields(body) } : {}),
        // The secret proves this project only: its intents are moved, whatever path the body names.
        ...(signal && steps.includes("intents")
          ? { signal: { fullName: repo.fullName, signal: signal.signal } }
          : {}),
        ...(merged && steps.includes("intents") ? { merged } : {}),
        ...(retargeted && steps.includes("intents") ? { retargeted } : {}),
        ...(ci ? { ci } : {}),
      },
    });
    if (!received) return c.json({ queued: 0, duplicate: true }, 202);
    const queued = await received.answer(async () => {
      const touched = gitlabPullsTouched(kind, body);
      if (touched) {
        await touchAndPublish(c, "gitlab", host, String(projectId), touched);
        await indexGitlabEvent(c.var.db, repo, kind, body);
      }
      if (note?.data) return queueGitlabNote(c, service, repo, note.data);
      if (mr) {
        received.reviewed(await recordGitlabFlow(c.var.db, repo, body));
        await recordGitlabRequests(c.var.db, repo, body);
        await recordGitlabVersion(c.var.db, repo, body);
      }
      await automatePullEvents(c, await gitlabPullEvents(c.var.db, repo, kind, body));
      if (mr && (await recordGitlabClose(c.var.db, repo, client.url, body))) {
        const labels = mr.data?.labels?.map((l) => l.title) ?? [];
        if (mr.data) await unlabelGitlabClose(c, repo, mr.data.object_attributes.iid, labels);
        return 0;
      }
      const event = mr?.data;
      if (!event) return 0;
      const a = event.object_attributes;
      const author =
        a.action === "open" && event.user ? { id: null, login: event.user.username } : undefined;
      const drafts =
        isDraft(a) &&
        (await shipsDraft(c.var.db, repo, a.iid, { author, description: a.description }));
      const ready = leftDraft(event.changes?.draft);
      if (a.action === "open" && isDraft(a) && !drafts && repo.automatic && !repo.paused) {
        commentSkip(c, repo, event.project.path_with_namespace, a.iid, "draft");
      }
      if (!gitlabQueues(a, drafts, ready)) {
        if (gitlabEdited(a, drafts)) service.checkPull?.(repo.accountId, repo.id, a.iid);
        return 0;
      }
      return queue(c, service, repo, {
        fullName: event.project.path_with_namespace,
        number: a.iid,
        head: a.last_commit.id,
        opened: a.action !== "update" || ready,
        facts: {
          ...(a.action === "open" && event.user ? { author: event.user.username } : {}),
          ...(a.target_branch !== undefined ? { baseBranch: a.target_branch } : {}),
          ...(a.title !== undefined ? { title: a.title } : {}),
          ...(event.labels ? { labels: event.labels.map((l) => l.title) } : {}),
        },
      });
    });
    await received.start();
    return c.json({ queued }, 202);
  });
  return hooks;
}
