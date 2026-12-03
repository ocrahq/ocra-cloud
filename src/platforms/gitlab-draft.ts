import { z } from "zod";

export const gitlabDraftChange = z
  .object({ previous: z.boolean().nullish(), current: z.boolean().nullish() })
  .optional();

export function leftDraft(change: z.infer<typeof gitlabDraftChange>) {
  return change?.previous === true && change.current === false;
}
