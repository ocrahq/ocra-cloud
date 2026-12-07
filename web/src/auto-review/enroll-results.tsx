import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type {
  BulkEnrollResult,
  CodePlatformKind,
  EnrollRefusal,
} from "../../../src/shared/index.js";
import { count } from "../format.js";
import { SecretOnce } from "../notifications/deliveries-drawer.js";

// What became of repositories added in bulk: how many went in, why any did
// not, and a GitLab project's webhook to add by hand, its secret shown once.

export type Enrolled = { platform: CodePlatformKind; result: BulkEnrollResult };

const UNREACHED: Record<CodePlatformKind, string> = {
  github: "the GitHub App does not reach it",
  gitlab: "you do not reach it on GitLab",
};

const REFUSED: Record<Exclude<EnrollRefusal, "not_found">, string> = {
  taken: "another account reviews it",
  limit: "this account reviews as many as it may",
  unavailable: "the platform could not answer; try again later",
};

const repos = (n: number) => count(n, "repository", "repositories");

export function EnrollResults(props: {
  results: Enrolled[];
  onDone: () => void;
  /** What follows adding them, beside Done: a setup step. */
  next?: ReactNode;
}) {
  const results = props.results.map((e) => e.result);
  const refused = props.results.flatMap((e) =>
    e.result.outcome === "refused" ? [{ platform: e.platform, ...e.result }] : [],
  );
  const added = results.filter((r) => r.outcome === "enrolled").length;
  const already = results.filter((r) => r.outcome === "already").length;
  const byHand = results.flatMap((r) =>
    r.outcome === "enrolled" && r.webhook && !r.webhook.managed
      ? [{ fullName: r.fullName, ...r.webhook }]
      : [],
  );
  return (
    <section className="section card card-pad stack" aria-label="Added repositories">
      <div className="stack-tight" role="status">
        <span>
          Added {repos(added)}
          {already > 0 && `; ${already} already under review`}
          {refused.length > 0 && `; ${refused.length} not added`}.
        </span>
        {refused.length > 0 && (
          <ul className="enroll-refused small">
            {refused.map((r) => (
              <li key={`${r.platform}:${r.fullName}`}>
                <span className="strong">{r.fullName}</span>:{" "}
                {r.reason === "not_found" ? UNREACHED[r.platform] : REFUSED[r.reason]}
              </li>
            ))}
          </ul>
        )}
      </div>
      {byHand.length > 0 && (
        <section className="stack" aria-label="Webhooks to add by hand">
          <p className="note m-0" role="status">
            <span>
              ocra could not add the webhook of {count(byHand.length, "project")} itself. In each
              one, open Settings, Webhooks, and add the address below with the project's own secret
              token. Turn on Merge request events, Comments and Pipeline events.
            </span>
          </p>
          <label className="stack-tight">
            <span className="subtle small">Address</span>
            <input
              className="input mono"
              readOnly
              value={byHand[0]?.url ?? ""}
              aria-label="Webhook address"
            />
          </label>
          {byHand.map((h) => (
            <div key={h.fullName} className="stack-tight">
              <span className="small">
                <span>{h.fullName}</span>
                {h.problem && <span className="subtle">: {h.problem}</span>}
              </span>
              {h.secret && <SecretOnce secret={h.secret} what="Secret token" />}
            </div>
          ))}
        </section>
      )}
      <div className="row-gap">
        <Button type="button" variant="outline" size="sm" onClick={props.onDone}>
          Done
        </Button>
        {added + already > 0 && props.next}
      </div>
    </section>
  );
}
