import { describe, expect, it } from "vitest";
import { mailAttempt, mailBody } from "../src/notify/email.js";
import { hostedMailer } from "../src/notify/hosted-mailer.js";

// The hosted Worker's mailer: when it exists, what Resend is sent, and
// how its refusals read to the delivery queue. No address reaches an error.

const TO = "dev@example.com";
const FROM = "ocra@mail.example.com";
const body = mailBody(
  { subject: "Review done", lines: [["octo/api#7 was reviewed."]] },
  "https://app.example.com/u/1",
);
const attempt = (mailer: NonNullable<ReturnType<typeof hostedMailer>>) =>
  mailAttempt(mailer, TO)({ payload: JSON.stringify(body) } as never, new Date());

type Sent = { url: string; headers: Record<string, string>; body: unknown };
function api(answer: () => Response | Promise<Response>) {
  const sent: Sent[] = [];
  const send = (async (url: RequestInfo | URL, init?: RequestInit) => {
    sent.push({
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(String(init?.body)),
    });
    return answer();
  }) as typeof fetch;
  return { sent, send };
}
describe("the hosted mailer", () => {
  it("is absent without a sender or without a key, and refuses a bad sender", () => {
    expect(hostedMailer({})).toBeUndefined();
    expect(hostedMailer({ EMAIL_FROM: FROM })).toBeUndefined();
    expect(hostedMailer({ RESEND_API_KEY: "re_test" })).toBeUndefined();
    expect(() => hostedMailer({ EMAIL_FROM: "ocra", RESEND_API_KEY: "re_test" })).toThrow(
      "EMAIL_FROM",
    );
  });

  it("sends through Resend with its key", async () => {
    const { sent, send } = api(() => Response.json({ id: "x" }));
    const mailer = hostedMailer({ EMAIL_FROM: FROM, RESEND_API_KEY: "re_test" }, send);
    expect(await attempt(mailer as never)).toMatchObject({ error: null });
    expect(sent).toEqual([
      {
        url: "https://api.resend.com/emails",
        headers: { authorization: "Bearer re_test", "content-type": "application/json" },
        body: { from: FROM, to: [TO], ...body },
      },
    ]);
  });

  it("reads Resend's 429 and 5xx as worth another try, its other refusals as final", async () => {
    const answering = (status: number) =>
      hostedMailer(
        { EMAIL_FROM: FROM, RESEND_API_KEY: "re_test" },
        api(() => new Response(`no mail for ${TO}`, { status })).send,
      );
    for (const status of [429, 503]) {
      expect(await attempt(answering(status) as never)).toMatchObject({
        status: 451,
        transient: true,
      });
    }
    expect(await attempt(answering(422) as never)).toMatchObject({ status: 550, transient: false });
  });

  it("reads an API that was not reached, or took too long, as worth another try", async () => {
    const failing = (error: Error) =>
      hostedMailer(
        { EMAIL_FROM: FROM, RESEND_API_KEY: "re_test" },
        api(() => Promise.reject(error)).send,
      );
    expect(await attempt(failing(new TypeError("fetch failed")) as never)).toEqual({
      status: null,
      error: "network",
      transient: true,
    });
    const late = Object.assign(new Error("late"), { name: "TimeoutError" });
    expect(await attempt(failing(late) as never)).toEqual({
      status: null,
      error: "timeout",
      transient: true,
    });
  });
});
