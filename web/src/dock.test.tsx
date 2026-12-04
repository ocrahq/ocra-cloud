import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Dock } from "./dock.js";

// Beside the page the dock is one more region to Tab through; where it
// covers the page, the page behind it takes no focus.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const covering = (matches: boolean) =>
  vi.stubGlobal("matchMedia", () => ({
    matches,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

const show = () =>
  render(
    <Dock title="Ask ocra" onClose={() => undefined}>
      <textarea aria-label="Ask" />
    </Dock>,
  );

it("keeps the page usable beside it on a wide window", () => {
  covering(false);
  const { container } = show();
  expect(screen.getByRole("complementary", { name: "Ask ocra" })).toBeTruthy();
  expect(container.inert).toBe(false);
});

it("is a modal dialog over a page that takes no focus on a narrow window, until it closes", () => {
  covering(true);
  const { container, unmount } = show();
  const dialog = screen.getByRole("dialog", { name: "Ask ocra" });
  expect(dialog.getAttribute("aria-modal")).toBe("true");
  expect(container.inert).toBe(true);
  expect(dialog.closest("[inert]")).toBeNull();
  unmount();
  expect(container.inert).toBe(false);
});

it("keeps the focus where the user moved it when the page renders again", () => {
  covering(false);
  const panel = (onClose: () => void) => (
    <>
      <button type="button">Elsewhere</button>
      <Dock title="Ask ocra" onClose={onClose}>
        <textarea aria-label="Question" />
      </Dock>
    </>
  );
  const { rerender } = render(panel(() => {}));
  expect(document.activeElement).toBe(screen.getByLabelText("Question"));
  screen.getByRole("button", { name: "Elsewhere" }).focus();
  const close = vi.fn();
  rerender(panel(close));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Elsewhere" }));
  screen.getByLabelText("Question").focus();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(close).toHaveBeenCalledOnce();
});

it("brings Tab round from either end of the panel while it covers the page", () => {
  covering(true);
  render(
    <Dock title="Ask ocra" onClose={() => undefined}>
      <textarea aria-label="Ask" />
      <button type="button">Send</button>
    </Dock>,
  );
  const close = screen.getByRole("button", { name: "Close" });
  const send = screen.getByRole("button", { name: "Send" });
  send.focus();
  fireEvent.keyDown(document, { key: "Tab" });
  expect(document.activeElement).toBe(close);
  fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(send);
});
