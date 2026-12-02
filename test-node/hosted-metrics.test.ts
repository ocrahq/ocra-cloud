import { expect, it } from "vitest";
import { unstable_readConfig as readConfig } from "wrangler";

// Only a self-hosted server serves /metrics. On the hosted service the
// Worker answers it, with the API's 404, rather than the web app's page.
it("leaves /metrics to the Worker, not the single-page app", () => {
  const { assets } = readConfig({ config: "wrangler.jsonc" });
  expect(assets?.not_found_handling).toBe("single-page-application");
  expect(assets?.run_worker_first).toContain("/metrics");
});
