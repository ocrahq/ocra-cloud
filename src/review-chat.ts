import { cloudModelSchema } from "@open-cr-agent/cloud-contract";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { defaultModel, HISTORY, MAX_QUESTION, streamAnswer } from "./chat/answer.js";
import { chatModelOf, tierModels } from "./chat/call.js";
import type { Turn } from "./chat/model.js";
import { type ChatContext, makeNonce, systemPrompt } from "./chat/prompt.js";
import type { ChatMessageRow } from "./db/review-chat.js";
import type { Row } from "./db/scoped.js";
import { keepsFindings } from "./findings-kept.js";
import { apiError, jsonBody } from "./http.js";
import { platformAccess } from "./platforms/links.js";
import { platformsOf } from "./platforms/registry.js";
import { perMinute } from "./rate.js";
import { pullOfReview, pullOnPlatform } from "./review-pull.js";
import { requireSession } from "./session.js";
import type { ReviewChatMessageView, ReviewChatView } from "./shared/index.js";
import { trustedPath } from "./test-plan-history.js";
import type { AppEnv } from "./types.js";

// "Ask ocra" about one review (docs/self-hosting.md, Ask ocra): a question
// is answered through ./chat/answer.ts from what the review stored and, with
// a platform connection, the pull request's diff read now as the user. The
// question and the answer are kept with the review.

export const reviewChat = new Hono<AppEnv>();

/** The most messages a review's conversation keeps: questions and answers. */
export const MAX_CHAT_MESSAGES = 100;

const askBody = z.object({
  focus: z.string().min(1).max(512).optional(),
  message: z.string().trim().min(1).max(MAX_QUESTION),
  model: cloudModelSchema.optional(),
});

const messageDto = (m: ChatMessageRow) =>
  ({
    id: m.id,
    role: m.role,
    text: m.text,
    createdAt: m.createdAt.toISOString(),
  }) satisfies ReviewChatMessageView;

async function candidate(c: Context<AppEnv>, review: Row<"reviews">) {
  if (c.var.session.kind !== "web" || !c.var.session.account.shareFindings || !pullOfReview(review))
    return;
  try {
    return await trustedPath(c.var.data, review.id);
  } catch {
    return;
  }
}

reviewChat.get("/:id/chat", requireSession(), async (c) => {
  const data = c.var.data;
  const review = await data.get("reviews", c.req.param("id"));
  if (!review) return apiError(c, "not_found");
  const loadFocus = async () => {
    const focus = await candidate(c, review);
    return (focus ? { focus: { source: focus.source, count: focus.count } } : {}) satisfies Pick<
      ReviewChatView,
      "focus"
    >;
  };
  // A feedback change only refreshes the option. Do not read the conversation.
  if (c.req.query("only") === "focus") return c.json(await loadFocus());
  const [messages, prefs, focus] = await Promise.all([
    data.chat.latest(review.id, MAX_CHAT_MESSAGES),
    data.findOne("preferences", {}),
    loadFocus(),
  ]);
  return c.json({
    ...focus,
    messages: messages.map(messageDto),
    sharing: await keepsFindings(c),
    model: defaultModel(prefs),
    models: tierModels(prefs),
    limit: MAX_CHAT_MESSAGES,
  } satisfies ReviewChatView);
});

reviewChat.delete("/:id/chat", requireSession(), async (c) => {
  const review = await c.var.data.get("reviews", c.req.param("id"));
  if (!review) return apiError(c, "not_found");
  return c.json({
    removed: await c.var.data.removeWhere("reviewChatMessages", { reviewId: review.id }),
  });
});

/** The pull request's changes read now as the user, when the account reaches its platform. */
async function liveChanges(
  c: Context<AppEnv>,
  review: Row<"reviews">,
): Promise<ChatContext["live"]> {
  const reviewed = pullOfReview(review);
  const on = reviewed && pullOnPlatform(platformsOf(c.env, c.req.url), reviewed);
  if (!on) return null;
  const { platform, pull } = on;
  try {
    const { token, linked } = await platformAccess(c.var.data, c.env, platform);
    if (!token) return linked ? "unreachable" : null;
    return (await platform.changes.patches(token, pull.repo, pull.number)) ?? "unreachable";
  } catch {
    return "unreachable";
  }
}

reviewChat.post(
  "/:id/chat",
  requireSession(),
  perMinute("gateway"),
  jsonBody(askBody, { max: 32 * 1024 }),
  async (c) => {
    const data = c.var.data;
    const body = c.req.valid("json");
    const review = await data.get("reviews", c.req.param("id"));
    if (!review) return apiError(c, "not_found");

    const model = await chatModelOf(c, body.model);
    if ("refusal" in model) return model.refusal;

    const [history, findings, walkthrough, live] = await Promise.all([
      data.chat.latest(review.id, HISTORY),
      data.findingsOf(review.id),
      data.findOne("reviewWalkthroughs", { reviewId: review.id }),
      liveChanges(c, review),
    ]);
    const sharing = await keepsFindings(c);
    const ctx = { review, findings, walkthrough, sharing, live };
    const nonce = makeNonce();
    const original = systemPrompt(ctx, nonce);
    const choice =
      body.focus && sharing && live && live !== "unreachable" && !live.truncated
        ? await candidate(c, review)
        : undefined;
    const match =
      choice &&
      choice.source === body.focus &&
      live &&
      live !== "unreachable" &&
      live.head === choice.head &&
      live.base === choice.base &&
      live.files.filter((f) => f.path === choice.source).length === 1;
    const system = match ? systemPrompt({ ...ctx, focus: choice.source }, nonce) : original;
    const turns: Turn[] = [
      ...history.map((m) => ({ role: m.role, text: m.text })),
      { role: "user", text: body.message },
    ];

    // The question is kept only with room left for its answer, checked in
    // the statement that adds it; it goes again when no answer comes.
    const asked = new Date();
    const questionId = await data.chat.add(
      review.id,
      "user",
      body.message,
      asked,
      MAX_CHAT_MESSAGES - 1,
    );
    if (!questionId) return apiError(c, "memory_full", { limit: MAX_CHAT_MESSAGES });
    const result = await streamAnswer(c, {
      model,
      system,
      turns,
      asked,
      unask: () => data.remove("reviewChatMessages", questionId),
      keep: async (answer, at) => {
        const id = await data.chat.add(review.id, "assistant", answer, at, MAX_CHAT_MESSAGES);
        return id
          ? ({ id, role: "assistant", text: answer, createdAt: at.toISOString() } as const)
          : null;
      },
    });
    if (body.focus && result.ok)
      result.headers.set("X-Ocra-Focus", system === original ? "unchanged" : "moved");
    return result;
  },
);
