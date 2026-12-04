import { emailAddress, type Mail, type Mailer } from "./email.js";

// Email on the hosted Worker, which opens no SMTP connection: Resend's API
// over fetch, with RESEND_API_KEY and EMAIL_FROM as the sender. A refusal
// throws with the SMTP reply code the delivery queue reads
// (./email.ts): 550 for one that will not change, 451 for one worth
// another try. No error keeps Resend's text, which can name the address.

const API = "https://api.resend.com/emails";
const TIMEOUT_MS = 15_000;
const PERMANENT = 550;
const TRANSIENT = 451;

type HostedMailEnv = { EMAIL_FROM?: string; RESEND_API_KEY?: string };

/** The Worker's mailer, or undefined without a sender and a key; throws on a bad EMAIL_FROM. */
export function hostedMailer(env: HostedMailEnv, send: typeof fetch = fetch): Mailer | undefined {
  const key = env.RESEND_API_KEY;
  if (!env.EMAIL_FROM || !key) return undefined;
  const from = emailAddress(env.EMAIL_FROM);
  if (!from) throw new Error("EMAIL_FROM must be the address email is sent from");
  return {
    async send(mail: Mail) {
      let res: Response;
      try {
        res = await send(API, {
          method: "POST",
          headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
          body: JSON.stringify({
            from,
            to: [mail.to],
            subject: mail.subject,
            text: mail.text,
            html: mail.html,
            headers: mail.headers,
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (err) {
        const timedOut = (err as { name?: unknown } | null)?.name === "TimeoutError";
        throw Object.assign(new Error("email not sent"), timedOut ? { code: "ETIMEDOUT" } : {});
      }
      await res.body?.cancel();
      if (res.ok) return true;
      const responseCode = res.status === 429 || res.status >= 500 ? TRANSIENT : PERMANENT;
      throw Object.assign(new Error("email refused"), { responseCode });
    },
  };
}
