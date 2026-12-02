/**
 * A repository's path as a row names it: the owner quiet, the repository's own
 * name in ink, so the eye lands on the name. The owner gives way first when the
 * row narrows.
 */
export function RepoPath(props: { repo: string }) {
  const cut = props.repo.lastIndexOf("/") + 1;
  return (
    <span className="repo-path">
      {cut > 0 && <span className="repo-owner">{props.repo.slice(0, cut)}</span>}
      <span className="repo-own">{props.repo.slice(cut)}</span>
    </span>
  );
}
