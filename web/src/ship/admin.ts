import type { AutoReviewRepoView, ShipAdminView } from "../../../src/shared/index.js";
import { useRead } from "../cache.js";
import { PLATFORM_NAME } from "../platform-names.js";

// Which repositories' Ship settings the signed-in user may change: those
// they administer on GitHub or GitLab. The server refuses the others too.

export function useShipAdmin() {
  const read = useRead<ShipAdminView>("/auto-review/ship/admin");
  return {
    known: read.data !== undefined || read.error !== null,
    may: (r: AutoReviewRepoView) => read.data?.repos[r.id] === true,
  };
}

/** Why a repository's Ship settings are read only here. */
export const adminsOnly = (r: AutoReviewRepoView) =>
  `Only admins of this repository on ${PLATFORM_NAME[r.platform]} change its Ship settings.`;
