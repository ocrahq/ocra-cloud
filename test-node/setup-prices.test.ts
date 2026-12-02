import { describe, expect, it } from "vitest";
import { checkSettings, varsOf } from "../src/node/setup/settings.js";

const gateway = { "models.base": "https://llm.example.com/v1", "models.key": "k" };

describe("model prices on the setup page", () => {
  it("prices each tier's model in the gateway's declaration", () => {
    const vars = varsOf({
      ...gateway,
      "models.top": "coder",
      "models.topPrice": "0.6 / 2.4",
      "models.standard": "coder",
      "models.standardPrice": "9 / 9",
      "models.light": "coder-small",
      "models.lightPrice": "0.1 / 0.4 / 0.01",
    });
    const [endpoint] = JSON.parse(vars.MODEL_ENDPOINTS ?? "[]");
    expect(endpoint.prices).toEqual({
      coder: { input: 0.6, output: 2.4 },
      "coder-small": { input: 0.1, output: 0.4, cachedInput: 0.01 },
    });
  });

  it("declares no prices when none is set", () => {
    const [endpoint] = JSON.parse(
      varsOf({ ...gateway, "models.top": "coder" }).MODEL_ENDPOINTS ?? "[]",
    );
    expect(endpoint).not.toHaveProperty("prices");
  });

  it("takes input and output, refusing anything else", () => {
    const { values, issues } = checkSettings({
      "models.topPrice": " 0.60/2.4 ",
      "models.lightPrice": "2.4",
      "models.standardPrice": "-1 / 2",
    });
    expect(values["models.topPrice"]).toBe("0.6 / 2.4");
    expect(issues.map((i) => i.path[0]).sort()).toEqual([
      "models.lightPrice",
      "models.standardPrice",
    ]);
  });
});
