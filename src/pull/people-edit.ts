import type { Context } from "hono";
import { z } from "zod";
import { audit } from "../audit.js";
import { LOGIN } from "../platforms/reviewers.js";
import type { PeopleEdit } from "../platforms/roster.js";
import { MAX_PEOPLE_PREFIX } from "../shared/index.js";
import type { AppEnv } from "../types.js";

/** A login as people write one, `@` and spaces included, checked once they are dropped. */
export const normalised = (s: string) => s.normalize("NFC").trim().replace(/^@/, "");

export const login = z
  .string()
  .max(MAX_PEOPLE_PREFIX + 2)
  .transform(normalised)
  .pipe(z.string().regex(LOGIN));

export type Field = "reviewers" | "assignees";

/** Audits a change the platform made; `pull` as the other pull request entries write it. */
export async function auditPeople(
  c: Context<AppEnv>,
  field: Field,
  at: { repo: string; number: number },
  edit: PeopleEdit,
) {
  await audit(c.var.data, `pull.${field}_changed`, {
    pull: `${at.repo}#${at.number}`,
    added: [...edit.add],
    removed: [...edit.remove],
  });
}
