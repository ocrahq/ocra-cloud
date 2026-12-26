export function pullRepository(pullUrl: string | null) {
  if (!pullUrl) return null;
  let url: URL;
  try {
    url = new URL(pullUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const github = /^(.*)\/pull\/(\d+)\/?$/.exec(url.pathname);
  const gitlab = /^(.*)\/-\/merge_requests\/(\d+)\/?$/.exec(url.pathname);
  const repo = github?.[1] ?? gitlab?.[1];
  if (!repo) return null;
  return {
    repository: url.origin + repo,
    platform: github ? "github" : "gitlab",
    number: Number(github?.[2] ?? gitlab?.[2]),
  };
}
