import type { AutoReviewService } from "./auto-review/service.js";
import type { AppBindings } from "./bindings.js";
import type { SessionAccount } from "./db/accounts.js";
import type { Db } from "./db/client.js";
import type { Scoped } from "./db/scoped.js";
import type { Mailer } from "./notify/email.js";
import type { WebhookPost } from "./notify/webhooks.js";
import type { BotTokens } from "./platforms/bot.js";
import type { PullsHub } from "./pull-events/hub.js";
import type { PullGuides } from "./pull-guide-service.js";

export type AppEnv = {
  Bindings: AppBindings;
  Variables: {
    db: Db;
    clientAddress: string;
    /** The ocra bot, on a self-hosted server that has one. */
    bots: BotTokens | undefined;
    /** Set by requireSession: the signed-in account and its scoped data. */
    session: SessionAccount;
    data: Scoped;
    /** Where the host reviews pull requests itself (src/node/). */
    autoReview?: AutoReviewService;
    /** The host's mailer; undefined where it sends no email (the Worker). */
    mailer: Mailer | undefined;
    /** How the host posts webhooks; fetch where it gives none (the Worker). */
    webhookPost: WebhookPost | undefined;
    /** Where webhooks tell open consoles of pull request changes; undefined where the host has none. */
    pullsHub: PullsHub | undefined;
    /** What writes pull requests' tours and highlights; undefined where the host has nothing. */
    pullGuides: PullGuides | undefined;
  };
};
