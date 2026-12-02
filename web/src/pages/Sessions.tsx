import Globe from "lucide-react/icons/globe";
import Terminal from "lucide-react/icons/terminal";
import { useState } from "react";
import { Status } from "@/components/status";
import { Button } from "@/components/ui/button";
import { api, type Session, why } from "../api.js";
import { useRead } from "../cache.js";
import { ago, count, date } from "../format.js";
import { StackTable } from "../stack-table.js";
import { LoadError, Loading, PageHead, useAction } from "../ui.js";

const signedIn = (sessions: Session[]) =>
  [
    count(sessions.filter((s) => s.kind === "web").length, "browser"),
    count(sessions.filter((s) => s.kind !== "web").length, "terminal"),
  ].join(" · ");

export function Sessions() {
  const { data, error: loadError, reload } = useRead<{ sessions: Session[] }>("/sessions");
  const [target, setTarget] = useState<Session | null>(null);
  const end = useAction((s: Session) => api(`/sessions/${s.id}`, { method: "DELETE" }));
  const revoke = async (s: Session) => {
    setTarget(s);
    if ((await end.run(s)) === undefined) return;
    if (s.current) location.href = "/";
    else reload();
  };
  const busy = end.busy ? target?.id : null;
  const failed =
    end.error && target
      ? `Could not ${target.current ? "sign out" : "revoke the session"}: ${why(end.error)}.`
      : "";
  return (
    <>
      <PageHead title="CLI & sessions" sub="Browsers and terminals signed in to your account." />
      <div className="card">
        <div className="card-head">
          <h2>Sign in from the terminal</h2>
          <span className="subtle small">
            <span className="cmd">ocra login</span> opens this site to approve the terminal, then
            reviews use your keys through ocra Cloud.
          </span>
        </div>
      </div>
      {failed && (
        <p className="error" role="alert">
          {failed}
        </p>
      )}
      {loadError && !data ? (
        <LoadError what="your sessions" error={loadError} retry={reload} />
      ) : !data ? (
        <Loading what="sessions" />
      ) : (
        <div className="card section">
          <div className="card-head">
            <h2>Signed in</h2>
            <span className="subtle small">{signedIn(data.sessions)}</span>
          </div>
          <StackTable>
            <table>
              <thead>
                <tr>
                  <th>Session</th>
                  <th className="hide-narrow">Signed in</th>
                  <th>Last used</th>
                  <th className="hide-narrow">Expires</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.sessions.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <span className="session-name">
                        {s.kind === "web" ? (
                          <Globe size={14} aria-label="Browser" />
                        ) : (
                          <Terminal size={14} aria-label="Terminal" />
                        )}
                        {s.label ?? (s.kind === "web" ? "Web session" : "Terminal")}
                        {s.current && <Status tone="ok">This session</Status>}
                      </span>
                    </td>
                    <td className="muted hide-narrow">{date(s.createdAt)}</td>
                    <td className="muted">{ago(s.lastUsedAt)}</td>
                    <td className="muted hide-narrow">{date(s.expiresAt)}</td>
                    <td className="num">
                      <Button
                        type="button"
                        variant="destructive-outline"
                        size="sm"
                        disabled={busy === s.id}
                        onClick={() => revoke(s)}
                      >
                        {s.current ? "Sign out" : "Revoke"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </StackTable>
        </div>
      )}
    </>
  );
}
