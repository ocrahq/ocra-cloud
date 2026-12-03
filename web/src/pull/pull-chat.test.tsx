import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PullChatView, PullFindingView } from "../../../src/shared/index.js";
import { AskOcraButton, AskOcraDock } from "./pull-chat.js";

const A = "ocra-openrouter/vendor/model-a";
const asked = {
  id: "m1",
  role: "user",
  text: "Why critical?",
  finding: "f1",
  file: null,
  createdAt: "x",
};
const answer = {
  id: "m2",
  role: "assistant",
  text: "It drops the cache.",
  finding: null,
  file: null,
  createdAt: "y",
};
const finding = {
  id: "f1",
  severity: "critical",
  title: "Cache disabled",
  file: "src/cache.ts",
} as PullFindingView;
const pull = { platform: "github", repo: "octo/api", number: 7 } as const;

function Head() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <AskOcraButton open={open} onOpen={() => setOpen(true)} />
      <p>The pull request's description</p>
      {open && <AskOcraDock pull={pull} findings={[]} files={[]} onClose={() => setOpen(false)} />}
    </>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Ask ocra on a pull request", () => {
  it("asks about the finding chosen, and shows what each question was about", async () => {
    const sent: { url: string; body: unknown }[] = [];
    let messages: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if ((init?.method ?? "GET") === "GET") {
          return Response.json({
            messages,
            sharing: true,
            model: A,
            models: [A],
            limit: 100,
          } satisfies Omit<PullChatView, "messages"> & { messages: unknown[] });
        }
        sent.push({ url, body: JSON.parse(String(init?.body)) });
        messages = [asked, answer];
        const event = `data: ${JSON.stringify({ type: "done", message: answer })}\n\n`;
        return new Response(event, { headers: { "content-type": "text/event-stream" } });
      }),
    );
    render(
      <AskOcraDock pull={pull} findings={[finding]} files={["src/cache.ts"]} onClose={() => {}} />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "What the question is about: This pull request" }),
    );
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Cache disabled" }));
    expect(
      screen.getByRole("button", { name: "What the question is about: Finding: Cache disabled" }),
    ).toBeTruthy();
    expect(screen.getByPlaceholderText("Ask about this finding")).toBeTruthy();
    const box = await screen.findByLabelText("Question about this pull request");
    fireEvent.change(box, { target: { value: "Why critical?" } });
    await act(async () => void fireEvent.keyDown(box, { key: "Enter" }));
    await waitFor(() =>
      expect(document.querySelector(".chat-asked-about")?.textContent).toBe("Cache disabled"),
    );
    expect(sent).toEqual([
      {
        url: "/api/pulls/chat",
        body: {
          platform: "github",
          repo: "octo/api",
          number: 7,
          finding: "f1",
          message: "Why critical?",
        },
      },
    ]);
  });

  it("opens beside the page from the head's button, leaves the page usable, puts the keys in its field, and closes on Escape back to the button", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ messages: [], sharing: true, model: A, models: [A], limit: 100 }),
      ),
    );
    render(<Head />);
    const button = screen.getByRole("button", { name: "Ask ocra" });
    expect(button.getAttribute("aria-keyshortcuts")).toBe("q");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const dock = screen.getByRole("complementary", { name: "Ask ocra" });
    // Beside the page, not over it: nothing waits on it, and nothing covers the page.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector(".scrim")).toBeNull();
    expect(screen.getByText("The pull request's description")).toBeTruthy();
    const field = await screen.findByLabelText("Question about this pull request");
    expect(dock.contains(field)).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(field));
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.queryByRole("complementary", { name: "Ask ocra" })).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
