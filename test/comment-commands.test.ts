import { describe, expect, it } from "vitest";
import { parseCommand } from "../src/auto-review/commands.js";

// What makes an @ocra-cloud comment a command rather than a question.

describe("reading a command", () => {
  it("takes a line that is only the mention and a command word", () => {
    expect(parseCommand("@ocra-cloud review")).toBe("review");
    expect(parseCommand("Thanks!\n  @ocra-cloud Pause.  \nlater")).toBe("pause");
    expect(parseCommand("@ocra-cloud generate   tests")).toBe("generate_tests");
    expect(parseCommand("@ocra-cloud generate docstrings")).toBe("generate_docstrings");
    expect(parseCommand("@ocra-cloud help!")).toBe("help");
    expect(parseCommand("@ocra-cloud fix")).toBe("fix");
    expect(parseCommand("@ocra-cloud stop.")).toBe("stop");
  });

  it("takes the earlier @ocra spelling, and no longer name", () => {
    expect(parseCommand("@ocra review")).toBe("review");
    expect(parseCommand("@OCRA-Cloud pause")).toBe("pause");
    expect(parseCommand("@ocra-cloudy review")).toBeNull();
  });

  it("leaves a question, an unknown word, a quote and a code block to the question path", () => {
    for (const body of [
      "@ocra-cloud review this function, is it safe?",
      "@ocra-cloud frobnicate",
      "@ocra-cloud generate poems",
      "@ocra-cloud fix the null check here",
      "> @ocra-cloud pause",
      "```\n@ocra resolve\n```",
      "please @ocra-cloud resume",
    ]) {
      expect(parseCommand(body)).toBeNull();
    }
  });
});
