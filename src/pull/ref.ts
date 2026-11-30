import { z } from "zod";
import { COMMIT_ID } from "../platforms/contents.js";
import { CODE_PLATFORMS } from "../shared/domain.js";

const SEGMENT = /^(?!\.{1,2}$)[\w.-]+$/;

/** `owner/repo` or `group/subgroup/repo`, each part a plain name. */
export const repoName = z
  .string()
  .max(255)
  .refine((name) => {
    const parts = name.split("/");
    return parts.length >= 2 && parts.every((part) => SEGMENT.test(part));
  }, "not a repository path");

export const repoRef = { platform: z.enum(CODE_PLATFORMS), repo: repoName };
export const pullRef = {
  ...repoRef,
  number: z.coerce
    .number()
    .int()
    .min(1)
    .max(2 ** 31 - 1),
};
export const sha = z.string().regex(COMMIT_ID);

/** A platform's id for a thread or suggestion: GitHub node ids, GitLab hex and numbers. */
export const platformId = z.string().regex(/^[\w=:-]{1,160}$/);

/** A sha as a link or a hand writes it: any case, spaces around. */
export const shaOf = z.string().max(80).trim().toLowerCase().pipe(sha);
