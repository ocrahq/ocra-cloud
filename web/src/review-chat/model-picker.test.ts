import { describe, expect, it } from "vitest";
import { modelTitle } from "./model-picker.js";

describe("a model's name as a reader says it", () => {
  it.each([
    ["ocra-anthropic/claude-sonnet-5-5", "Claude Sonnet 5.5"],
    ["ocra-anthropic/claude-3-5-haiku-20241022", "Claude 3.5 Haiku 20241022"],
    ["ocra-openai/gpt-4o-mini", "GPT 4o Mini"],
    ["ocra-openrouter/qwen/qwen3-coder", "Qwen3 Coder"],
    ["internal-model", "Internal Model"],
  ])("%s reads %s", (id, title) => {
    expect(modelTitle(id)).toBe(title);
  });
});
